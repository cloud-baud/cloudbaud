import React from 'react';
import { UniversalSettingsPage as CommonSettingsPage } from 'synolic.core';
import { useAuth } from '@/shared/contexts/AuthContext';
import { supabase } from '@/shared/lib/supabase';
import {
  listSpokeEntities,
  saveSpokeEntity,
  updateSpokeEntity,
  archiveSpokeEntity,
} from '@/shared/lib/spokeEntitiesClient';
import { STORAGE_BUCKET_AVATARS } from '@/shared/lib/appConfig';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';


/**
 * UniversalSettingsPage
 * 
 * A wrapper for the CommonFeatures UniversalSettingsPage component.
 * Connects the cross-app settings UI to CloudBaud's specific Auth and Supabase logic.
 * This version uses the full CommonFeatures Master Page shell for parity with NRI Essentials.
 */
const UniversalSettingsPage = () => {
  const { user, signOut, enrollMfa, verifyMfa, unenrollMfa } = useAuth();
  const navigate = useNavigate();
  
  const [orgData, setOrgData] = React.useState(null);
  const [locsData, setLocsData] = React.useState([]);

  React.useEffect(() => {
    if (!user) return;
    const fetchData = async () => {
      try {
        const [profiles, orgs, locs] = await Promise.all([
          listSpokeEntities('profile', { limit: 50 }),
          listSpokeEntities('organization', { limit: 50 }),
          listSpokeEntities('location', { limit: 100 }),
        ]);
        const myProfile = profiles.find((p) => p.id === user.id || p.user_id === user.id || p.slug === `profile-${user.id}`);
        const orgId = myProfile?.organization_id || orgs[0]?.id || null;
        if (orgId) {
          const org = orgs.find((o) => o.id === orgId) || orgs[0];
          if (org) setOrgData(org);
          setLocsData(locs.filter((l) => !l.organization_id || l.organization_id === orgId));
        } else {
          if (orgs[0]) setOrgData(orgs[0]);
          setLocsData(locs);
        }
      } catch (err) {
        console.warn('[UniversalSettingsPage] Failed to load primitive settings:', err?.message);
      }
    };
    fetchData();
  }, [user]);

  // Handlers for persistence
  const handlers = {
    onSaveProfile: async (data) => {
      // 1. Update Auth Metadata (for session) — never embed oversized/data: avatar URLs in Hub JWT metadata
      const rawAvatarUrl = String(data.avatarUrl || '');
      const isSafeMetadataUrl = !rawAvatarUrl.startsWith('data:') && rawAvatarUrl.length <= 1024;
      const { error: authError } = await supabase.auth.updateUser({
        data: {
          full_name: data.fullName,
          job_title: data.jobTitle,
          bio: data.bio,
          website: data.website,
          ...(isSafeMetadataUrl ? { avatar_url: data.avatarUrl } : {}),
        }
      });
      if (authError) throw authError;

      // 2. Persist profile in Spoke saas.entities (entity_type = 'profile')
      try {
        await saveSpokeEntity(
          'profile',
          {
            user_id: user.id,
            full_name: data.fullName,
            job_title: data.jobTitle,
            bio: data.bio,
            website: data.website,
            avatar_url: data.avatarUrl,
            updated_at: new Date().toISOString(),
          },
          {
            slug: `profile-${user.id}`,
            name: data.fullName || user.email || user.id,
          }
        );
      } catch (profileError) {
        console.error('Failed to sync profile to saas.entities:', profileError);
      }
      
      toast.success('Profile updated successfully');
    },

    onUploadAvatar: async (file) => {
      const fileExt = file.name.split('.').pop();
      const fileName = `${user.id}_${Date.now()}.${fileExt}`;
      const filePath = `avatars/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from(STORAGE_BUCKET_AVATARS)
        .upload(filePath, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from(STORAGE_BUCKET_AVATARS)
        .getPublicUrl(filePath);

      return publicUrl;
    },
    
    onSaveAppearance: async (data) => {
      if (user?.role === 'tenant-admin' || user?.role === 'client-admin' || user?.role === 'tenant_admin') {
        try {
          await saveSpokeEntity(
            'profile',
            {
              user_id: user.id,
              avatar_url: data.logoUrl,
              updated_at: new Date().toISOString(),
            },
            {
              slug: `profile-${user.id}`,
              name: user.user_metadata?.full_name || user.email || user.id,
            }
          );
        } catch (err) {
          console.error('Failed to sync branding to saas.entities:', err);
        }
      }
      toast.success('Appearance settings saved');
    },
    
    onSaveNavigation: async (navItems, sidebarSections) => {
      const { error } = await supabase.auth.updateUser({
        data: {
          portal_nav_active: navItems,
          sidebar_nav_items: sidebarSections
        }
      });
      if (error) throw error;
      
      // Dispatch events for immediate UI feedback in the layout
      window.dispatchEvent(new CustomEvent('portal-nav-update'));
      window.dispatchEvent(new CustomEvent('sidebar-nav-update'));
      
      toast.success('Navigation layout updated');
    },

    onSaveOrganization: async (data) => {
      const saved = await saveSpokeEntity(
        'organization',
        { ...data, updated_at: new Date().toISOString() },
        {
          slug: data?.slug || (data?.id ? `org-${data.id}` : 'org-primary'),
          name: data?.name || 'Organization',
        }
      );
      setOrgData(saved || data);
      toast.success('Organization profile updated');
    },

    onSaveLocations: async (locs) => {
      const existingIds = locsData.map((l) => l.id).filter(Boolean);
      const newIds = locs.map((l) => l.id).filter(Boolean);
      const toArchive = existingIds.filter((id) => !newIds.includes(id));

      for (const id of toArchive) {
        await archiveSpokeEntity(id, 'location');
      }

      const savedLocs = [];
      for (const loc of locs) {
        if (loc.id && existingIds.includes(loc.id)) {
          savedLocs.push(await updateSpokeEntity(loc.id, 'location', loc));
        } else {
          savedLocs.push(
            await saveSpokeEntity('location', loc, {
              name: loc?.name || loc?.city || 'Location',
              slug: loc?.slug || undefined,
            })
          );
        }
      }
      setLocsData(savedLocs);
      toast.success('Locations synchronized');
    },
    
    onUploadLogo: async (file) => {
      const fileExt = file.name.split('.').pop();
      const fileName = `${user.id}_${Math.random()}.${fileExt}`;
      const filePath = `logos/${fileName}`;
      
      const { error: uploadError } = await supabase.storage
        .from(STORAGE_BUCKET_AVATARS)
        .upload(filePath, file);
        
      if (uploadError) throw uploadError;
      
      const { data: { publicUrl } } = supabase.storage
        .from(STORAGE_BUCKET_AVATARS)
        .getPublicUrl(filePath);
        
      return publicUrl;
    },

    onListMfaFactors: async () => {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) throw error;
      return data || { all: [], active: [] };
    },

    onEnrollMfa: async () => {
      return await enrollMfa();
    },

    onVerifyMfa: async (factorId, code) => {
      return await verifyMfa(factorId, code);
    },

    onUnenrollMfa: async (factorId) => {
      return await unenrollMfa(factorId);
    },

    onClose: () => navigate('/workspace')
  };

  // Convert Auth user to standardized SettingsUser format
  const mappedUser = user ? {
    id: user.id || '',
    email: user.email || '',
    fullName: user.full_name || user.user_metadata?.full_name || user.email?.split('@')[0],
    jobTitle: user.job_title || user.user_metadata?.job_title || 'Team Member',
    avatarUrl: user.avatar_url || user.user_metadata?.avatar_url || '',
    role: user.role || 'user',
    user_metadata: {
      ...user.user_metadata,
      organization: orgData,
      locations: locsData
    }
  } : null;

  const CloudBaudLogo = (
    <div className="flex items-center gap-3 shrink-0 cursor-pointer" onClick={() => navigate('/workspace')}>
      <img src="/src/assets/images/CB_logo_transparent.png" className="h-10 w-auto object-contain shrink-0" alt="CloudBaud" />
      <span className="font-bold text-xl text-white hidden xl:inline tracking-tight">CloudBaud</span>
    </div>
  );

  return (
    <div className="w-full h-screen overflow-hidden">
      <CommonSettingsPage 
        user={mappedUser} 
        appId="cloudbaud"
        logo={CloudBaudLogo}
        onSignOut={signOut}
        handlers={handlers}
      />
    </div>
  );
};

export default UniversalSettingsPage;

