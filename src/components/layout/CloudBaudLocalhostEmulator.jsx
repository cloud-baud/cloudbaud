import React, { useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  LocalhostDevToolbar,
  isLocalhostEmulatorAllowed,
} from 'synolic.core/blueprints';
import { useAuth } from '@/shared/contexts/AuthContext';
import { detectWorkspaceFromPath } from '@/shared/lib/synolicPrimitives';
import { useCloudBaudViewAsCatalog } from '@/shared/hooks/useCloudBaudViewAsCatalog';

const QUICK_MOBILE_SCREENS = [
  { id: 'portal', label: 'Portal Home', path: '/' },
  { id: 'sc-ce', label: 'SC CE Hub', path: '/collaboration/sc-cont-education' },
  { id: 'tasks', label: 'My Tasks', path: '/collaboration/home/tasks?assignee=me' },
  { id: 'capabilities', label: 'Capabilities', path: '/capabilities' },
];

function resolveRouteWorkspaceSlug(pathname, viewAsWorkspace) {
  const clean = String(pathname || '').replace(/\/+$/, '');
  const applyMatch = clean.match(/^\/apply\/([^/]+)/i);
  if (applyMatch) return applyMatch[1].toLowerCase();
  if (/^\/collaboration\/(finance|synolic-in)(\/|$)/i.test(clean)) {
    return 'finance';
  }
  return viewAsWorkspace || detectWorkspaceFromPath(clean) || null;
}

export default function CloudBaudLocalhostEmulator() {
  const { user, viewAs, stopViewAs, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const enabled = Boolean(import.meta.env.DEV && isLocalhostEmulatorAllowed());
  const activeWorkspaceSlug = useMemo(
    () => resolveRouteWorkspaceSlug(location.pathname, viewAs?.workspace),
    [location.pathname, viewAs?.workspace]
  );

  const catalog = useCloudBaudViewAsCatalog({ activeWorkspaceSlug });

  const handleGuestSignOut = useCallback(async () => {
    stopViewAs();
    await signOut();
    if (
      location.pathname.startsWith('/collaboration') ||
      location.pathname.startsWith('/settings')
    ) {
      navigate('/', { replace: true });
    }
  }, [stopViewAs, signOut, location.pathname, navigate]);

  const handleOpenChange = useCallback(
    (nextOpen) => {
      if (nextOpen && user?.id) {
        void catalog.ensureLoaded();
      }
    },
    [user?.id, catalog.ensureLoaded]
  );

  if (!enabled) return null;

  const peopleEmptyHint = !user
    ? 'Sign in as an app admin or workspace owner to View As accounts invited to this workspace.'
    : !catalog.canViewAs && catalog.loaded
      ? 'View As is available to app admins and workspace owners.'
      : catalog.targetWorkspaceSlug
        ? `No accounts invited to ${catalog.targetWorkspaceName || catalog.targetWorkspaceSlug} yet.`
        : 'Select a workspace to see its invited & accepted accounts.';

  return (
    <LocalhostDevToolbar
      enabled={enabled}
      title="CloudBaud Localhost Emulator"
      activeRoleLabel={catalog.activeRoleLabel}
      activePersonaId={viewAs?.role || null}
      onResetPersona={viewAs?.role ? catalog.handleResetPersona : undefined}
      resetPersonaLabel="Exit View As (Return to Self)"
      workspaces={
        !catalog.isWorkspaceScoped && catalog.canViewAs
          ? catalog.workspaces
          : undefined
      }
      activeWorkspaceSlug={catalog.selectedWorkspaceSlug}
      onSelectWorkspace={catalog.setSelectedWorkspaceSlug}
      people={catalog.people}
      peopleLoading={catalog.loading}
      peopleEmptyHint={peopleEmptyHint}
      activePersonId={viewAs?.personId || null}
      onSelectPerson={catalog.handleSelectPerson}
      onOpenInvitePath={catalog.handleOpenInvitePath}
      isAuthenticated={Boolean(user)}
      onGuestSignOut={handleGuestSignOut}
      currentPath={`${location.pathname}${location.search}` || '/'}
      quickScreens={QUICK_MOBILE_SCREENS}
      onOpenChange={handleOpenChange}
    />
  );
}
