import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Bot,
  Boxes,
  Building2,
  Check,
  Copy,
  Database,
  GitBranch,
  Key,
  MessagesSquare,
  Moon,
  Palette,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sun,
  Terminal,
  User,
} from 'lucide-react';
import {
  AI_SETTINGS_ENTITY_SLUG,
  AI_SETTINGS_ENTITY_TYPE,
  AI_SETTINGS_UPDATED_EVENT,
  AiSettingsStudio,
  ProfileAvatarControl,
  ThemeBrandingWorkspace,
  createDefaultAiSettingsConfig,
  mergeAiSettingsConfig,
} from 'synolic.core/blueprints';
import { toast } from 'sonner';
import { useAuth } from '@/shared/contexts/AuthContext';
import { getViewAsHeaders } from '@/shared/lib/viewAs';
import { supabaseHub } from '@/shared/lib/supabase';
import { listSpokeEntities, saveSpokeEntity, updateSpokeEntity } from '@/shared/lib/spokeEntitiesClient';
import CorporateEntitiesWorkspace from '@/workspace/shared/CorporateEntitiesWorkspace';
import SettingsNavigationPage from './SettingsNavigationPage';
import CommunicationChannelsWorkspace from './CommunicationChannelsWorkspace';
import LoginActivityPanel from './LoginActivityPanel';

const ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'sys_admin', 'sysadmin']);
const PRONOUN_PRESETS = ['He/Him', 'She/Her', 'They/Them', 'He/They', 'She/They'];

function resolveWorkspaceHref(w) {
  if (!w) return '/collaboration';
  const route = String(w.route || w.href || w.landing_page || '').trim();
  if (route.startsWith('/')) return route;
  if (String(w.workspace_kind || '').trim().toLowerCase() === 'job_application') {
    return `/apply/${w.slug}`;
  }
  return `/collaboration/${w.slug}`;
}

const BLADE_META = {
  profile: {
    label: 'Profile & Roles',
    category: 'General',
    icon: User,
    adminOnly: false,
    filters: [
      { label: 'Account Info', slug: 'account-info' },
      { label: 'Credentials', slug: 'credentials' },
      { label: 'Session History', slug: 'session-history' },
      { label: 'Login Activity', slug: 'login-activity', appOwnerOrAdminOnly: true },
    ],
  },
  company: {
    label: 'Company Profile',
    category: 'General',
    icon: Building2,
    adminOnly: false,
    filters: [
      { label: 'Legal Entity', slug: 'legal-entity' },
      { label: 'Tax IDs (UBI & EIN)', slug: 'tax-ids' },
      { label: 'Officers & Signatories', slug: 'officers' },
      { label: 'All Owned Entities', slug: 'owned-entities' },
    ],
  },
  theme: {
    label: 'Theme & Branding',
    category: 'General',
    icon: Palette,
    adminOnly: false,
    filters: [
      { label: 'All Studio', slug: 'all' },
      { label: 'Brand Identity', slug: 'branding' },
      { label: 'Color & Theme', slug: 'colors' },
      { label: 'Typography', slug: 'typography' },
      { label: 'Layout & Shell', slug: 'layout' },
    ],
  },
  navigation: {
    label: 'Navigation Builder',
    category: 'Shell',
    icon: GitBranch,
    adminOnly: false,
    filters: [
      { label: 'All Menus', slug: 'all' },
      { label: 'App Menu', slug: 'app-menu' },
      { label: 'Settings Menu', slug: 'settings-menu' },
    ],
  },
  channels: {
    label: 'Communication Channels',
    category: 'Integrations',
    icon: MessagesSquare,
    adminOnly: false,
    filters: [
      { label: 'Email', slug: 'email' },
      { label: 'SMS', slug: 'sms' },
      { label: 'WhatsApp', slug: 'whatsapp' },
      { label: 'Slack', slug: 'slack' },
      { label: 'Telegram', slug: 'telegram' },
    ],
  },
  primitives: {
    label: 'Primitives (Core)',
    category: 'Admin',
    icon: Boxes,
    adminOnly: true,
    filters: [
      { label: 'Entities', slug: 'entities' },
      { label: 'Relationships', slug: 'relationships' },
      { label: 'Policies', slug: 'policies' },
      { label: 'Events', slug: 'events' },
    ],
  },
  env: {
    label: 'Environment (.env)',
    category: 'Admin',
    icon: Key,
    adminOnly: true,
    filters: [
      { label: 'Hub Keys', slug: 'hub-keys' },
      { label: 'Spoke Proxy', slug: 'spoke-proxy' },
      { label: 'Application Identity', slug: 'application-identity' },
    ],
  },
  llm: {
    label: 'LLM & Bots',
    category: 'Admin',
    icon: Bot,
    adminOnly: true,
    filters: [
      { label: 'Appearance & Messaging', slug: 'appearance' },
      { label: 'Gemini Model', slug: 'gemini-model' },
      { label: 'Temperature', slug: 'temperature' },
      { label: 'Token Limits', slug: 'token-limits' },
      { label: 'Tools', slug: 'tools' },
    ],
  },
  storage: {
    label: 'Storage & DB',
    category: 'Admin',
    icon: Database,
    adminOnly: true,
    filters: [
      { label: 'Buckets', slug: 'buckets' },
      { label: 'Schemas', slug: 'schemas' },
      { label: 'Replication', slug: 'replication' },
      { label: 'Backups', slug: 'backups' },
    ],
  },
  cli: {
    label: 'CLI Connect',
    category: 'Admin',
    icon: Terminal,
    adminOnly: true,
    filters: [
      { label: 'Access Tokens', slug: 'access-tokens' },
      { label: 'API Keys', slug: 'api-keys' },
      { label: 'Provisioning Scripts', slug: 'provisioning-scripts' },
    ],
  },
};

function toSlug(val) {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function formatTimeWithZone(isoOrDate) {
  try {
    const d = isoOrDate ? new Date(isoOrDate) : new Date();
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short' });
  } catch {
    return String(isoOrDate || '');
  }
}

export default function CloudBaudSettingsPage() {
  const { blade: rawBlade, filter: rawFilter } = useParams();
  const navigate = useNavigate();
  const { user, session, viewAs } = useAuth();

  const activeBlade = BLADE_META[rawBlade] ? rawBlade : 'profile';
  const meta = BLADE_META[activeBlade];

  const activeFilterObj = useMemo(() => {
    const opts = meta.filters;
    if (!rawFilter) return opts[0];
    const norm = rawFilter.trim().toLowerCase();
    return opts.find((o) => o.slug === norm || toSlug(o.label) === norm) || opts[0];
  }, [meta, rawFilter]);
  const activeFilter = activeFilterObj.label;

  // Canonicalize /settings or /settings/:blade to /settings/:blade/:defaultFilter (nav.route_and_page_mapping)
  useEffect(() => {
    if (!rawBlade || !BLADE_META[rawBlade] || !rawFilter) {
      navigate(`/settings/${activeBlade}/${activeFilterObj.slug}`, { replace: true });
    }
  }, [rawBlade, rawFilter, activeBlade, activeFilterObj.slug, navigate]);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [copiedKey, setCopiedKey] = useState(null);
  const [primitivePlane, setPrimitivePlane] = useState('hub');
  const [workspaces, setWorkspaces] = useState([]);
  const [newWorkspaceName, setNewWorkspaceName] = useState('');
  const [newWorkspaceBotName, setNewWorkspaceBotName] = useState('');
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);

  const [profileFullName, setProfileFullName] = useState('');
  const [profileNickname, setProfileNickname] = useState('');
  const [profilePronounsPreset, setProfilePronounsPreset] = useState('');
  const [profileCustomPronouns, setProfileCustomPronouns] = useState('');
  const [aiSettingsConfig, setAiSettingsConfig] = useState(() =>
    createDefaultAiSettingsConfig('cloudbaud')
  );
  const [aiSettingsEntityId, setAiSettingsEntityId] = useState(null);
  const [savingAiSettings, setSavingAiSettings] = useState(false);

  const loadAiSettings = useCallback(async () => {
    try {
      const rows = await listSpokeEntities(AI_SETTINGS_ENTITY_TYPE, {
        slug: AI_SETTINGS_ENTITY_SLUG,
        limit: 5,
      });
      const existing = Array.isArray(rows)
        ? rows.find((r) => r?.slug === AI_SETTINGS_ENTITY_SLUG) || rows[0]
        : null;
      if (existing) {
        setAiSettingsEntityId(existing.id || null);
        setAiSettingsConfig(
          mergeAiSettingsConfig(createDefaultAiSettingsConfig('cloudbaud'), existing.data || existing)
        );
      } else {
        setAiSettingsEntityId(null);
        setAiSettingsConfig(createDefaultAiSettingsConfig('cloudbaud'));
      }
    } catch {
      // Keep default config if Spoke ai_profile cannot be read yet
    }
  }, []);

  useEffect(() => {
    if (activeBlade === 'llm' && isAdmin) {
      void loadAiSettings();
    }
  }, [activeBlade, isAdmin, loadAiSettings]);

  const handleSaveAiSettings = useCallback(async () => {
    setSavingAiSettings(true);
    try {
      const normalized = mergeAiSettingsConfig(
        createDefaultAiSettingsConfig('cloudbaud'),
        aiSettingsConfig
      );
      if (aiSettingsEntityId) {
        await updateSpokeEntity(aiSettingsEntityId, AI_SETTINGS_ENTITY_TYPE, {
          name: 'AI & Bot Settings',
          data: normalized,
        });
      } else {
        const created = await saveSpokeEntity(AI_SETTINGS_ENTITY_TYPE, normalized, {
          slug: AI_SETTINGS_ENTITY_SLUG,
          name: 'AI & Bot Settings',
        });
        if (created?.id) setAiSettingsEntityId(created.id);
      }
      setAiSettingsConfig(normalized);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent(AI_SETTINGS_UPDATED_EVENT, {
            detail: { appSlug: 'cloudbaud', config: normalized },
          })
        );
      }
      toast.success('LLM & Bot settings saved.');
    } catch (err) {
      toast.error(err?.message || 'Could not save LLM & Bot settings.');
    } finally {
      setSavingAiSettings(false);
    }
  }, [aiSettingsConfig, aiSettingsEntityId]);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSaveMsg, setProfileSaveMsg] = useState('');
  const [viewAsAvatarUrl, setViewAsAvatarUrl] = useState('');

  const loadWorkspaces = useCallback(async () => {
    try {
      const list = await listSpokeEntities('workspace', { limit: 100 });
      setWorkspaces(Array.isArray(list) ? list : []);
    } catch {
      setWorkspaces([]);
    }
  }, []);

  useEffect(() => {
    void loadWorkspaces();
  }, [loadWorkspaces, viewAs?.role, viewAs?.workspace]);

  const handleCreateWorkspace = async (e) => {
    e.preventDefault();
    const trimmed = newWorkspaceName.trim();
    if (!trimmed || creatingWorkspace) return;
    setCreatingWorkspace(true);
    setError(null);
    try {
      const slug = trimmed
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      const botName = newWorkspaceBotName.trim() || null;
      await saveSpokeEntity(
        'workspace',
        { name: trimmed, slug, status: 'active', ...(botName ? { bot_name: botName } : {}) },
        { slug, name: trimmed }
      );
      setNewWorkspaceName('');
      setNewWorkspaceBotName('');
      await loadWorkspaces();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('synolic:workspaces-updated', { detail: { slug, name: trimmed } })
        );
      }
      const wsHref = resolveWorkspaceHref({ slug });
      toast.success(`Workspace "${trimmed}" created`, {
        action: {
          label: 'Open',
          onClick: () => navigate(wsHref),
        },
      });
    } catch (err) {
      setError(err?.message || 'Failed to create workspace');
    } finally {
      setCreatingWorkspace(false);
    }
  };

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: sessionData } = await supabaseHub.auth.getSession();
      const token = sessionData?.session?.access_token || session?.access_token || '';
      if (!token) {
        throw new Error('Sign in with a Hub session to load Settings from CBDC-HUB and CBDC-SPOKE.');
      }
      const res = await fetch('/api/settings', {
        headers: { Authorization: `Bearer ${token}`, ...getViewAsHeaders() },
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.ok === false) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      setData(json);
    } catch (err) {
      setError(err?.message || 'Failed to load Settings');
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, viewAs?.role, viewAs?.workspace, viewAs?.personEmail, viewAs?.personName]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const applyProfileFields = useCallback((fullNameVal, nicknameVal, pronounsVal) => {
    const cleanFull = String(fullNameVal || '').trim();
    const cleanNick = String(nicknameVal || '').trim();
    const cleanPronouns = String(pronounsVal || '').trim();
    setProfileFullName(cleanFull);
    setProfileNickname(cleanNick);
    if (!cleanPronouns) {
      setProfilePronounsPreset('');
      setProfileCustomPronouns('');
    } else if (PRONOUN_PRESETS.includes(cleanPronouns)) {
      setProfilePronounsPreset(cleanPronouns);
      setProfileCustomPronouns('');
    } else {
      setProfilePronounsPreset('__custom__');
      setProfileCustomPronouns(cleanPronouns);
    }
  }, []);

  const isViewAsActive = Boolean(viewAs?.role);
  const isViewAsPerson = Boolean(viewAs?.personEmail || viewAs?.personName);
  const effectiveUserEmail = (isViewAsActive && viewAs?.personEmail) || data?.user?.email || user?.email || '';
  const effectiveUserName =
    (isViewAsActive && viewAs?.personName) ||
    data?.user?.fullName ||
    (isViewAsPerson ? '' : (user?.user_metadata?.display_name || user?.user_metadata?.full_name || user?.full_name || ''));

  useEffect(() => {
    const metaFull = isViewAsActive
      ? (viewAs?.personName || data?.user?.fullName || '')
      : (data?.user?.fullName ||
          user?.user_metadata?.display_name ||
          user?.user_metadata?.full_name ||
          user?.full_name ||
          '');
    const metaNick = isViewAsActive ? '' : (data?.user?.nickname || user?.user_metadata?.nickname || '');
    const metaPronouns = isViewAsActive ? '' : (data?.user?.pronouns || user?.user_metadata?.pronouns || '');
    applyProfileFields(metaFull, metaNick, metaPronouns);

    if (isViewAsActive) {
      setViewAsAvatarUrl('');
      const targetEmail = String(viewAs?.personEmail || '').trim().toLowerCase();
      if (!targetEmail) return undefined;
      let active = true;
      listSpokeEntities('profile', { limit: 50 })
        .then((rows) => {
          if (!active || !Array.isArray(rows)) return;
          const match = rows.find(
            (r) => String(r?.email || '').trim().toLowerCase() === targetEmail && r?.avatar_url
          );
          if (match?.avatar_url) {
            setViewAsAvatarUrl(match.avatar_url);
            return;
          }
          return listSpokeEntities('contact', { limit: 100 }).then((cRows) => {
            if (!active || !Array.isArray(cRows)) return;
            const cMatch = cRows.find(
              (r) => String(r?.email || '').trim().toLowerCase() === targetEmail && r?.avatar_url
            );
            if (cMatch?.avatar_url) setViewAsAvatarUrl(cMatch.avatar_url);
          });
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }
    const uid = user?.id;
    if (!uid) return undefined;
    let active = true;
    listSpokeEntities('profile', { slug: `profile-${uid}`, limit: 1 })
      .then((rows) => {
        if (!active || !Array.isArray(rows) || !rows[0]) return;
        const p = rows[0];
        applyProfileFields(
          p.full_name || metaFull,
          p.nickname ?? metaNick,
          p.pronouns ?? metaPronouns
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [
    isViewAsActive,
    viewAs?.personName,
    viewAs?.personEmail,
    user?.id,
    user?.full_name,
    user?.user_metadata?.display_name,
    user?.user_metadata?.full_name,
    user?.user_metadata?.nickname,
    user?.user_metadata?.pronouns,
    data?.user?.fullName,
    data?.user?.nickname,
    data?.user?.pronouns,
    applyProfileFields,
  ]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (isViewAsActive) {
      toast.info('Profile editing is disabled during View As preview.');
      return;
    }
    if (!user?.id || profileSaving) return;
    setProfileSaving(true);
    setProfileSaveMsg('');
    const fullName = profileFullName.trim();
    const nickname = profileNickname.trim() || null;
    const rawPronouns =
      profilePronounsPreset === '__custom__' ? profileCustomPronouns : profilePronounsPreset;
    const pronouns = String(rawPronouns || '').trim() || null;

    try {
      const { error: authErr } = await supabaseHub.auth.updateUser({
        data: {
          full_name: fullName,
          display_name: fullName,
          nickname,
          pronouns,
        },
      });
      if (authErr) throw authErr;

      await saveSpokeEntity(
        'profile',
        {
          user_id: user.id,
          owner_id: user.id,
          email: user.email || null,
          full_name: fullName,
          nickname,
          pronouns,
          updated_at: new Date().toISOString(),
        },
        {
          slug: `profile-${user.id}`,
          name: fullName || user.email || user.id,
        }
      );

      try {
        localStorage.setItem(`cbdc_user_${user.id}_display_name`, fullName);
        if (nickname) localStorage.setItem(`cbdc_user_${user.id}_nickname`, nickname);
        else localStorage.removeItem(`cbdc_user_${user.id}_nickname`);
        if (pronouns) localStorage.setItem(`cbdc_user_${user.id}_pronouns`, pronouns);
        else localStorage.removeItem(`cbdc_user_${user.id}_pronouns`);
      } catch {}

      window.dispatchEvent(
        new CustomEvent('synolic:profile_updated', {
          detail: { full_name: fullName, nickname, pronouns },
        })
      );
      toast.success('Profile updated');
      setProfileSaveMsg('Saved');
      await loadSettings();
    } catch (err) {
      const msg = err?.message || 'Failed to save profile';
      toast.error(msg);
      setProfileSaveMsg(msg);
    } finally {
      setProfileSaving(false);
    }
  };

  const copyCommand = async (key, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } catch {}
  };

  const Icon = meta.icon;
  const isAdmin = Boolean(data?.user?.isAdmin);
  const viewAsRoleNorm = String(viewAs?.role || '').trim().toLowerCase();
  const effectiveRoleList = viewAsRoleNorm
    ? [viewAsRoleNorm]
    : (data?.user?.roles || user?.roles || []).map((r) => String(r || '').trim().toLowerCase());
  const isAppOwnerOrAdmin =
    !viewAsRoleNorm
      ? Boolean(data?.user?.isAppOwnerOrAdmin) ||
        effectiveRoleList.some((r) => r === 'app_admin' || r === 'app_owner')
      : viewAsRoleNorm === 'app_admin' || viewAsRoleNorm === 'app_owner';
  const visibleFilters = useMemo(
    () => meta.filters.filter((opt) => !opt.appOwnerOrAdminOnly || isAppOwnerOrAdmin),
    [meta.filters, isAppOwnerOrAdmin]
  );

  const avatarProfileHub = useMemo(() => {
    if (!supabaseHub?.auth) return null;
    const isOversizedAvatar = (val) =>
      typeof val === 'string' && (val.startsWith('data:') || val.length > 1024);

    return {
      auth: {
        getSession: () => supabaseHub.auth.getSession(),
        getUser: async () => {
          const res = await supabaseHub.auth.getUser();
          const hubUser = res?.data?.user;
          if (hubUser?.id && !hubUser.user_metadata?.avatar_url) {
            try {
              const rows = await listSpokeEntities('profile', {
                slug: `profile-${hubUser.id}`,
                limit: 1,
              });
              const spokeAvatar = rows?.[0]?.avatar_url;
              if (spokeAvatar) {
                return {
                  ...res,
                  data: {
                    ...res.data,
                    user: {
                      ...hubUser,
                      user_metadata: {
                        ...(hubUser.user_metadata || {}),
                        avatar_url: spokeAvatar,
                      },
                    },
                  },
                };
              }
            } catch {
              // Keep Hub user metadata if Spoke lookup fails
            }
          }
          return res;
        },
        updateUser: async ({ data: nextData } = {}) => {
          const payload = nextData && typeof nextData === 'object' ? { ...nextData } : {};
          const uid = user?.id;

          if (isOversizedAvatar(payload.avatar_url)) {
            if (!uid) {
              throw new Error('Hub user ID is required to save profile avatar.');
            }
            const displayName =
              user?.user_metadata?.display_name || user?.user_metadata?.full_name || '';
            await saveSpokeEntity(
              'profile',
              {
                user_id: uid,
                owner_id: uid,
                email: user?.email || null,
                full_name: displayName,
                avatar_url: payload.avatar_url,
                avatar_storage: 'spoke_entity',
                updated_at: new Date().toISOString(),
              },
              {
                slug: `profile-${uid}`,
                name: displayName || user?.email || uid,
              }
            );
            return supabaseHub.auth.updateUser({
              data: {
                ...payload,
                avatar_url: null,
                avatar_storage: 'spoke_entity',
              },
            });
          }

          if ('avatar_url' in payload && payload.avatar_url === null && uid) {
            try {
              const displayName =
                user?.user_metadata?.display_name || user?.user_metadata?.full_name || '';
              await saveSpokeEntity(
                'profile',
                {
                  user_id: uid,
                  owner_id: uid,
                  email: user?.email || null,
                  full_name: displayName,
                  avatar_url: null,
                  avatar_storage: null,
                  updated_at: new Date().toISOString(),
                },
                {
                  slug: `profile-${uid}`,
                  name: displayName || user?.email || uid,
                }
              );
            } catch {
              // Best-effort clear on Spoke profile
            }
          }

          return supabaseHub.auth.updateUser({ data: payload });
        },
      },
    };
  }, [user?.id, user?.email, user?.user_metadata?.display_name, user?.user_metadata?.full_name]);

  const navScopeFilter =
    activeFilter === 'App Menu'
      ? 'App Menu'
      : activeFilter === 'Settings Menu'
      ? 'Settings Menu'
      : 'All Menus';

  if (activeBlade === 'navigation') {
    return (
      <div className="flex-1 min-h-0 flex flex-col">
        <SettingsNavigationPage
          scopeFilter={navScopeFilter}
          isAdmin={isAdmin && !isViewAsActive}
          workspaceSlug={viewAs?.workspace || null}
          isViewAsReadOnly={isViewAsActive}
        />
      </div>
    );
  }

  if (activeBlade === 'company') {
    return (
      <div className="flex-1 min-h-0 flex flex-col">
        <CorporateEntitiesWorkspace mode="settings" filterSlug={activeFilterObj.slug} />
      </div>
    );
  }

  if (activeBlade === 'theme') {
    const resolvedRole = (data?.user?.roles || [])[0] || user?.user_metadata?.role || 'app_admin';
    return (
      <div className="flex-1 min-h-0 flex flex-col">
        <ThemeBrandingWorkspace
          selectedFilter={activeFilter}
          routePath={`/settings/theme/${activeFilterObj.slug}`}
          userEmail={data?.user?.email || user?.email}
          userRole={resolvedRole}
          storageKey="cbdc-theme-workspace"
        />
      </div>
    );
  }

  if (activeBlade === 'channels') {
    return (
      <CommunicationChannelsWorkspace
        channelKey={activeFilterObj.slug}
        session={session}
        headerIcon={meta.icon}
        filters={meta.filters}
        activeFilter={activeFilter}
        onFilterChange={(slug) => navigate(`/settings/channels/${slug}`)}
      />
    );
  }

  const isStrictPrimitivesUser =
    !isViewAsActive &&
    isAppOwnerOrAdmin &&
    String(user?.email || '').trim().toLowerCase() === 'jish.nath@cloudbaud.com';

  if (activeBlade === 'primitives' && !isStrictPrimitivesUser) {
    return (
      <div className="flex-1 min-h-0 flex flex-col p-6" style={{ background: 'var(--bg-primary)' }}>
        <div
          className="p-4 rounded-lg border flex items-center gap-2.5 text-xs max-w-2xl"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--status-warn)' }}
        >
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>
            <strong>Primitives (Core)</strong> is strictly restricted to{' '}
            <code className="font-mono">app_admin</code> (<code className="font-mono">jish.nath@cloudbaud.com</code>).
          </span>
        </div>
      </div>
    );
  }

  const activePrimitiveKey = toSlug(activeFilter) || 'entities';
  const currentPlaneData = primitivePlane === 'spoke' ? data?.primitives?.spoke : data?.primitives?.hub;
  const activePrimitiveSlice = currentPlaneData?.[activePrimitiveKey] || null;

  return (
    <div className="flex-1 min-h-0 flex flex-col" style={{ background: 'var(--bg-primary)' }}>
      {/* Office-Flush Header */}
      <div
        className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Icon className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                Settings · {meta.label}
              </h1>
              <span
                className="px-1.5 py-0.5 rounded text-xs"
                style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {activeFilter}
              </span>
            </div>
            <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
              {meta.category} blade · governed by settings.shell_housing &amp; settings.blades_order
              {data?.checkedAt ? ` · synced ${formatTimeWithZone(data.checkedAt)}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 overflow-x-auto">
            {visibleFilters.map((opt) => {
              const selected = opt.label === activeFilter;
              return (
                <button
                  key={opt.slug}
                  type="button"
                  onClick={() => navigate(`/settings/${activeBlade}/${opt.slug}`)}
                  className="px-2 py-1 rounded border text-xs cursor-pointer whitespace-nowrap"
                  style={
                    selected
                      ? { background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }
                      : { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => void loadSettings()}
            disabled={loading}
            className="h-7 px-2.5 rounded border text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 text-xs">
        {error && (
          <div
            className="px-3 py-2 rounded border flex items-center justify-between select-text"
            style={{ borderColor: 'var(--status-error)', color: 'var(--status-error)', background: 'var(--bg-surface)' }}
          >
            <span>{error}</span>
          </div>
        )}

        {meta.adminOnly && data && !isAdmin && (
          <div
            className="p-4 rounded border flex items-center gap-2.5"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--status-warn)' }}
          >
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              The {meta.label} blade is restricted to app_admin or sys_admin roles. Signed in as{' '}
              <span className="font-mono">{data.user?.email}</span> ({(data.user?.roles || []).join(', ') || 'no role'}).
            </span>
          </div>
        )}

        {/* 1. Profile & Roles */}
        {activeBlade === 'profile' && activeFilterObj.slug === 'login-activity' && (
          isAppOwnerOrAdmin ? (
            <LoginActivityPanel />
          ) : (
            <div
              className="p-4 rounded border flex items-center gap-2.5"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--status-warn)' }}
            >
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>
                Login Activity is restricted to <code className="font-mono">app_admin</code> or{' '}
                <code className="font-mono">app_owner</code> roles.
              </span>
            </div>
          )
        )}

        {activeBlade === 'profile' && activeFilterObj.slug !== 'login-activity' && (
          <div className="space-y-3">
            {isViewAsActive && (
              <div
                className="p-3 rounded-lg border flex items-center gap-2 text-xs"
                style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--text-primary)' }}
              >
                <User className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                <span>
                  Viewing Settings as{' '}
                  <strong className="font-semibold">
                    {effectiveUserName || effectiveUserEmail || viewAs?.role}
                  </strong>
                  {effectiveUserEmail && effectiveUserName ? ` (${effectiveUserEmail})` : ''} —{' '}
                  <span className="font-mono">{viewAs?.role}</span>
                  {viewAs?.workspace ? ` in ${viewAs.workspaceName || viewAs.workspace}` : ''}. Read-only preview.
                </span>
              </div>
            )}
            {activeFilterObj.slug === 'account-info' && (
              <div className="space-y-3">
                <div
                  className="p-4 rounded-xl border space-y-3"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                >
                  {isViewAsActive ? (
                    <div className="flex items-center gap-3">
                      {viewAsAvatarUrl ? (
                        <img
                          src={viewAsAvatarUrl}
                          alt={effectiveUserName || effectiveUserEmail || 'Preview User'}
                          className="w-12 h-12 rounded-full object-cover shrink-0 border"
                          style={{ borderColor: 'var(--border)' }}
                        />
                      ) : (
                        <div
                          className="w-12 h-12 rounded-full flex items-center justify-center font-semibold text-sm shrink-0"
                          style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                        >
                          {(effectiveUserName || effectiveUserEmail || '?')
                            .split(/[\s.@]+/)
                            .filter(Boolean)
                            .slice(0, 2)
                            .map((p) => p[0]?.toUpperCase())
                            .join('')}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                          {effectiveUserName || effectiveUserEmail || 'Preview User'}
                        </div>
                        <div className="text-xs truncate font-mono" style={{ color: 'var(--text-muted)' }}>
                          {effectiveUserEmail || '—'}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <ProfileAvatarControl
                      key={user?.id || 'anon'}
                      supabaseHub={avatarProfileHub}
                      name={data?.user?.fullName || user?.user_metadata?.full_name || user?.full_name}
                      email={data?.user?.email || user?.email}
                      uploadEndpoint={null}
                      cacheKeyPrefix={user?.id ? `cbdc_user_${user.id}` : 'cbdc_user_anon'}
                    />
                  )}
                </div>

                <form
                  onSubmit={handleSaveProfile}
                  className="p-4 rounded-xl border space-y-3"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-xs" style={{ color: 'var(--text-primary)' }}>
                      Profile Details
                    </span>
                    {profileSaveMsg && (
                      <span className="text-[11px] font-mono" style={{ color: 'var(--accent)' }}>
                        {profileSaveMsg}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <label className="block space-y-1">
                      <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        Full Name
                      </span>
                      <input
                        type="text"
                        value={profileFullName}
                        onChange={(e) => setProfileFullName(e.target.value)}
                        placeholder="Full name"
                        className="w-full h-8 px-2.5 rounded border text-xs"
                        style={{
                          background: 'var(--bg-elevated)',
                          borderColor: 'var(--border)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        Nickname
                      </span>
                      <input
                        type="text"
                        value={profileNickname}
                        onChange={(e) => setProfileNickname(e.target.value)}
                        placeholder="Preferred name / nickname (optional)"
                        className="w-full h-8 px-2.5 rounded border text-xs"
                        style={{
                          background: 'var(--bg-elevated)',
                          borderColor: 'var(--border)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        Pronouns
                      </span>
                      <select
                        value={profilePronounsPreset}
                        onChange={(e) => setProfilePronounsPreset(e.target.value)}
                        className="w-full h-8 px-2.5 rounded border text-xs"
                        style={{
                          background: 'var(--bg-elevated)',
                          borderColor: 'var(--border)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <option value="">Prefer not to say</option>
                        {PRONOUN_PRESETS.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                        <option value="__custom__">Custom...</option>
                      </select>
                    </label>
                  </div>

                  {profilePronounsPreset === '__custom__' && (
                    <label className="block space-y-1 max-w-xs">
                      <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        Custom Pronouns
                      </span>
                      <input
                        type="text"
                        value={profileCustomPronouns}
                        onChange={(e) => setProfileCustomPronouns(e.target.value)}
                        placeholder="e.g. Ze/Zir"
                        className="w-full h-8 px-2.5 rounded border text-xs"
                        style={{
                          background: 'var(--bg-elevated)',
                          borderColor: 'var(--border)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </label>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={profileSaving || !user?.id}
                      className="h-8 px-3 rounded border text-xs font-semibold cursor-pointer disabled:opacity-50"
                      style={{
                        background: 'var(--accent)',
                        borderColor: 'var(--accent)',
                        color: 'var(--accent-fg, #ffffff)',
                      }}
                    >
                      {profileSaving ? 'Saving...' : 'Save Profile'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3 rounded border space-y-1" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
                <div style={{ color: 'var(--text-muted)' }}>Account</div>
                <div className="font-semibold flex items-center gap-1.5 flex-wrap" style={{ color: 'var(--text-primary)' }}>
                  <span>{profileFullName || data?.user?.fullName || user?.user_metadata?.full_name || 'CloudBaud User'}</span>
                  {profileNickname.trim() && (
                    <span className="text-[11px] font-normal" style={{ color: 'var(--text-muted)' }}>
                      “{profileNickname.trim()}”
                    </span>
                  )}
                  {(profilePronounsPreset === '__custom__' ? profileCustomPronouns.trim() : profilePronounsPreset) && (
                    <span
                      className="px-1.5 py-0.5 rounded-full text-[10px] font-medium"
                      style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      {profilePronounsPreset === '__custom__' ? profileCustomPronouns.trim() : profilePronounsPreset}
                    </span>
                  )}
                </div>
                <div className="font-mono" style={{ color: 'var(--text-muted)' }}>
                  {data?.user?.email || user?.email || 'Not signed in'}
                </div>
              </div>
              {isAdmin && (
                <>
                  <div className="p-3 rounded border space-y-1" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
                    <div style={{ color: 'var(--text-muted)' }}>Resolved Hub Roles (udm.current_roles)</div>
                    <div className="font-mono font-semibold" style={{ color: 'var(--accent)' }}>
                      {(data?.user?.roles || []).join(', ') || 'Pending Hub session'}
                    </div>
                    <div style={{ color: 'var(--text-muted)' }}>App: {data?.app?.domain || 'Configured via env'}</div>
                  </div>
                  <div className="p-3 rounded border space-y-1" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
                    <div style={{ color: 'var(--text-muted)' }}>Hub &amp; Spoke Refs</div>
                    <div className="font-mono" style={{ color: 'var(--text-primary)' }}>
                      Hub: {data?.app?.hubRef || 'Unconfigured'}
                    </div>
                    <div className="font-mono" style={{ color: 'var(--text-muted)' }}>
                      Spoke: {data?.app?.spokeRef || 'Unconfigured'}
                    </div>
                  </div>
                </>
              )}
            </div>

            {isAdmin && (
            <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
              <div
                className="px-3 py-2 border-b flex items-center justify-between gap-2"
                style={{ borderColor: 'var(--border)' }}
              >
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Workspaces ({workspaces.length.toLocaleString()})
                </span>
                <span style={{ color: 'var(--text-muted)' }}>
                  Any signed-in user can create a workspace and becomes its owner member
                </span>
              </div>
              <div className="p-3 space-y-2.5">
                <form onSubmit={handleCreateWorkspace} className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={newWorkspaceName}
                    onChange={(e) => setNewWorkspaceName(e.target.value)}
                    placeholder="New workspace name (e.g. SC Bootcamp)"
                    className="h-7 px-2 rounded border text-xs min-w-55"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                  <input
                    type="text"
                    value={newWorkspaceBotName}
                    onChange={(e) => setNewWorkspaceBotName(e.target.value)}
                    placeholder="Bot alias (optional, e.g. SC Assistant)"
                    className="h-7 px-2 rounded border text-xs min-w-52.5"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                  <button
                    type="submit"
                    disabled={!newWorkspaceName.trim() || creatingWorkspace}
                    className="h-7 px-2.5 rounded border text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{creatingWorkspace ? 'Creating...' : 'Create workspace'}</span>
                  </button>
                </form>

                {workspaces.length === 0 ? (
                  <div style={{ color: 'var(--text-muted)' }}>No workspaces yet. Create one above to start scoping projects and collaborators.</div>
                ) : (
                  <div className="divide-y border rounded" style={{ borderColor: 'var(--border)' }}>
                    {workspaces.map((w) => {
                      const wsHref = resolveWorkspaceHref(w);
                      return (
                        <div key={w.id} className="px-3 py-1.5 flex items-center justify-between gap-2">
                          <Link
                            to={wsHref}
                            title={`Open ${w.name || w.slug} (${wsHref})`}
                            className="group flex items-center gap-2 min-w-0 rounded hover:opacity-90"
                          >
                            <span
                              className="font-medium truncate group-hover:underline"
                              style={{ color: 'var(--accent)' }}
                            >
                              {w.name || w.slug}
                            </span>
                            <span className="font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                              {w.slug}
                            </span>
                            <ArrowUpRight
                              className="w-3.5 h-3.5 shrink-0 opacity-70 group-hover:opacity-100 transition-opacity"
                              style={{ color: 'var(--accent)' }}
                            />
                          </Link>
                          <div className="flex items-center gap-2 shrink-0">
                            <input
                              type="text"
                              defaultValue={w.bot_name || ''}
                              placeholder="Bot: Vidur (default)"
                              onBlur={async (e) => {
                                const next = e.target.value.trim();
                                if (next === String(w.bot_name || '')) return;
                                await updateSpokeEntity(w.id, 'workspace', { bot_name: next || null });
                                await loadWorkspaces();
                              }}
                              className="h-6 px-2 rounded border text-xs w-40"
                              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                              title="Optional workspace bot alias (ai.workspace_bot_alias)"
                            />
                            <span
                              className="px-1.5 py-0.5 rounded border shrink-0"
                              style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                            >
                              {w.status || 'active'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            )}

            {isAdmin && (
            <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
              <div className="px-3 py-2 border-b font-semibold" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                Hub Role Catalog ({(data?.rolesCatalog || []).length.toLocaleString()})
              </div>
              {(data?.rolesCatalog || []).length === 0 ? (
                <div className="px-3 py-2" style={{ color: 'var(--text-muted)' }}>
                  {loading ? 'Loading roles from Hub udm.entities...' : 'No roles returned.'}
                </div>
              ) : (
                <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                  {(data?.rolesCatalog || []).map((r) => (
                    <div key={r.id} className="px-3 py-1.5 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                          {r.name || r.slug}
                        </span>
                        <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                          {r.slug}
                        </span>
                      </span>
                      <span
                        className="px-1.5 py-0.5 rounded border shrink-0"
                        style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                      >
                        {r.app_slug}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            )}
          </div>
        )}

        {/* 4. Primitives (Core) */}
        {activeBlade === 'primitives' && isAdmin && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPrimitivePlane('hub')}
                className="px-2.5 py-1 rounded border cursor-pointer"
                style={
                  primitivePlane === 'hub'
                    ? { background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }
                    : { background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }
                }
              >
                Hub (udm.*)
              </button>
              <button
                type="button"
                onClick={() => setPrimitivePlane('spoke')}
                className="px-2.5 py-1 rounded border cursor-pointer"
                style={
                  primitivePlane === 'spoke'
                    ? { background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }
                    : { background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }
                }
              >
                Spoke (saas.*)
              </button>
            </div>

            {currentPlaneData?.blocked ? (
              <div className="p-3 rounded border" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--status-warn)' }}>
                {currentPlaneData.reason}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {['entities', 'relationships', 'policies', 'events'].map((tbl) => {
                    const count = Number(currentPlaneData?.[tbl]?.count || 0);
                    return (
                      <div
                        key={tbl}
                        className="p-3 rounded border"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                      >
                        <div style={{ color: 'var(--text-muted)' }}>
                          {primitivePlane === 'spoke' ? `saas.${tbl}` : `udm.${tbl}`}
                        </div>
                        <div className="text-base font-semibold mt-0.5" style={{ color: 'var(--text-primary)' }}>
                          {count.toLocaleString()}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
                  <div className="px-3 py-2 border-b font-semibold" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                    Recent {primitivePlane === 'spoke' ? 'saas' : 'udm'}.{activePrimitiveKey}
                  </div>
                  {(activePrimitiveSlice?.rows || []).length === 0 ? (
                    <div className="px-3 py-2" style={{ color: 'var(--text-muted)' }}>
                      {loading ? 'Loading rows...' : activePrimitiveSlice?.error || 'No rows returned.'}
                    </div>
                  ) : (
                    <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                      {activePrimitiveSlice.rows.map((row) => (
                        <div key={row.id} className="px-3 py-1.5 flex items-center justify-between gap-2">
                          <span className="truncate font-mono" style={{ color: 'var(--text-primary)' }}>
                            {row.policy_type || row.event_type || row.relationship_type || `${row.entity_type}: ${row.slug}`}
                          </span>
                          <span className="truncate shrink-0" style={{ color: 'var(--text-muted)' }}>
                            {row.name || row.actor || row.scope || ''} · {formatTimeWithZone(row.updated_at || row.created_at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* 5. Environment (.env) */}
        {activeBlade === 'env' && isAdmin && (
          <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
            <div className="px-3 py-2 border-b font-semibold" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
              Environment Key Presence Matrix (values never exposed — security.never_read_env_secrets_in_ide)
            </div>
            <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
              {(data?.envStatus || [])
                .filter((e) => !activeFilter || activeFilter === e.group || !['Hub Keys', 'Spoke Proxy', 'Application Identity'].includes(activeFilter))
                .map((e) => (
                  <div key={e.key} className="px-3 py-1.5 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="font-mono truncate" style={{ color: 'var(--text-primary)' }}>
                        {e.key}
                      </span>
                      <span style={{ color: 'var(--text-muted)' }}>{e.group}</span>
                    </span>
                    <span
                      className="px-1.5 py-0.5 rounded border font-mono shrink-0"
                      style={
                        e.status === 'PASSED'
                          ? { borderColor: 'var(--status-ok)', color: 'var(--status-ok)' }
                          : { borderColor: 'var(--status-warn)', color: 'var(--status-warn)' }
                      }
                    >
                      {e.status}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* 6. LLM & Bots */}
        {activeBlade === 'llm' && isAdmin && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Active section:{' '}
                <strong style={{ color: 'var(--text-primary)' }}>
                  {BLADES.llm.filters.find((f) => f.slug === activeFilter)?.label || activeFilter}
                </strong>
              </div>
              <button
                type="button"
                onClick={handleSaveAiSettings}
                disabled={savingAiSettings}
                className="h-8 px-3 rounded-md text-xs font-semibold cursor-pointer disabled:opacity-50"
                style={{
                  background: 'var(--accent)',
                  color: 'var(--accent-fg)',
                }}
              >
                {savingAiSettings ? 'Saving...' : 'Save LLM & Bot Settings'}
              </button>
            </div>
            <AiSettingsStudio
              config={aiSettingsConfig}
              onChange={setAiSettingsConfig}
              selectedFilter={activeFilter}
              appSlug="cloudbaud"
            />
          </div>
        )}

        {/* 7. Storage & DB */}
        {activeBlade === 'storage' && (
          <div className="border rounded overflow-hidden" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
            <div className="px-3 py-2 border-b font-semibold" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
              Database &amp; Schema Isolation Posture ({activeFilter})
            </div>
            <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
              {(data?.storage?.schemas || []).map((s) => (
                <div key={s.name} className="px-3 py-1.5 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <span className="font-mono font-semibold" style={{ color: 'var(--accent)' }}>
                      {s.name}
                    </span>
                    <span style={{ color: 'var(--text-primary)' }}>{s.plane}</span>
                  </span>
                  <span style={{ color: 'var(--text-muted)' }}>pgvector: {s.pgvector}</span>
                </div>
              ))}
              <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2" style={{ color: 'var(--text-muted)' }}>
                <span>Backups: {data?.storage?.backups || 'Supabase PITR'}</span>
                <span>Replication: {data?.storage?.replication || 'Single-primary'}</span>
              </div>
            </div>
          </div>
        )}

        {/* 8. CLI Connect */}
        {activeBlade === 'cli' && isAdmin && (
          <div className="space-y-3">
            <div className="p-3 rounded border flex items-center justify-between gap-2" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
              <div>
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Org CLI Credential ({data?.cli?.patKey || 'SUPABASE_PAT'})
                </div>
                <div style={{ color: 'var(--text-muted)' }}>
                  Hub {data?.app?.hubRef || 'Unconfigured'} · Spoke {data?.app?.spokeRef || 'Unconfigured'}
                </div>
              </div>
              <span
                className="px-2 py-0.5 rounded border font-mono"
                style={
                  data?.cli?.patStatus === 'PASSED'
                    ? { borderColor: 'var(--status-ok)', color: 'var(--status-ok)' }
                    : { borderColor: 'var(--status-warn)', color: 'var(--status-warn)' }
                }
              >
                {data?.cli?.patStatus || 'MISSING'}
              </span>
            </div>

            <div className="border rounded overflow-hidden divide-y" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
              {(data?.cli?.commands || []).map((c) => (
                <div key={c.label} className="px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      {c.label}
                    </div>
                    <div className="font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                      {c.command}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyCommand(c.label, c.command)}
                    className="px-2 py-1 rounded border flex items-center gap-1 cursor-pointer shrink-0"
                    style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
                  >
                    {copiedKey === c.label ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedKey === c.label ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
