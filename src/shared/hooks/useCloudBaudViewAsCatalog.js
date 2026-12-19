import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/shared/contexts/AuthContext';
import { supabaseHub } from '@/shared/lib/supabase';

const FINANCE_DOMAIN_ROLES = new Set([
  'cpa',
  'cpa_external',
  'spouse',
  'spouse_cofiler',
  'tax_reviewer',
  'accountant',
  'finance_admin',
  'cfo',
]);

const STATUS_SORT_ORDER = { accepted: 0, owner: 1, invited: 2, expired: 3 };

function resolvePersonRoute({ workspaceSlug, workspaceKind, role }) {
  if (workspaceSlug && (workspaceKind === 'job_application' || role === 'recruiter')) {
    return `/apply/${workspaceSlug}`;
  }
  if (workspaceSlug === 'finance' || FINANCE_DOMAIN_ROLES.has(role)) {
    return '/collaboration/finance';
  }
  if (workspaceSlug) {
    return `/collaboration/${workspaceSlug}`;
  }
  return '/collaboration';
}

function normalizeStatus(rawStatus) {
  const s = String(rawStatus || '').trim().toLowerCase();
  if (s === 'revoked') return null;
  if (s === 'owner') return { status: 'owner', statusLabel: 'Owner' };
  if (s === 'accepted') return { status: 'accepted', statusLabel: 'Accepted' };
  if (s === 'expired') return { status: 'expired', statusLabel: 'Expired' };
  if (s === 'pending' || s === 'invited') return { status: 'invited', statusLabel: 'Invited' };
  return null;
}

function normalizeWorkspaceMemberAccounts(items, wsSlug, wsName, wsKind, currentUserEmail) {
  if (!Array.isArray(items)) return [];
  const selfEmail = String(currentUserEmail || '').trim().toLowerCase();
  const out = [];

  for (const m of items) {
    if (!m || typeof m !== 'object') continue;
    const mapped = normalizeStatus(m.invite_status || m.status);
    if (!mapped) continue;

    const email = String(m.email || '').trim();
    const emailLower = email.toLowerCase();
    // Skip redundant self-owner rows; keep real collaborators invited to / accepted into this workspace.
    if (selfEmail && emailLower === selfEmail && mapped.status === 'owner') continue;

    const role = String(m.role || m.access || 'member').trim().toLowerCase();
    const cleanWsSlug = wsSlug ? String(wsSlug).trim().toLowerCase() : null;
    const cleanWsName = wsName ? String(wsName).trim() : cleanWsSlug;
    const cleanWsKind = wsKind ? String(wsKind).trim().toLowerCase() : null;
    const baseId = String(m.id || emailLower || m.name || '').trim();
    if (!baseId) continue;

    const id = cleanWsSlug && !baseId.includes(':') ? `${cleanWsSlug}:${baseId}` : baseId;
    out.push({
      id,
      name: String(m.name || email.split('@')[0] || email || 'Account').trim(),
      email: email || `${cleanWsSlug || 'workspace'} member`,
      role,
      roleLabel: role,
      workspaceSlug: cleanWsSlug,
      workspaceName: cleanWsName,
      workspaceKind: cleanWsKind,
      status: mapped.status,
      statusLabel: mapped.statusLabel,
      invitePath: m.invite_path ? String(m.invite_path).trim() : null,
      route: resolvePersonRoute({
        workspaceSlug: cleanWsSlug,
        workspaceKind: cleanWsKind,
        role,
      }),
    });
  }

  out.sort((a, b) => {
    const diff = (STATUS_SORT_ORDER[a.status] ?? 9) - (STATUS_SORT_ORDER[b.status] ?? 9);
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name);
  });

  return out;
}

/**
 * Shared workspace-scoped View As catalog hook.
 * Strictly loads REAL accounts invited to or accepted into the active/selected workspace
 * (no generic role-only switching). Always omits X-Synolic-View-As-* headers so admins
 * and workspace owners can switch between real accounts freely even while Viewing As.
 */
export function useCloudBaudViewAsCatalog({ activeWorkspaceSlug = null } = {}) {
  const { user, session, viewAs, startViewAs, stopViewAs } = useAuth();
  const navigate = useNavigate();

  const normalizedActiveWs = activeWorkspaceSlug
    ? String(activeWorkspaceSlug).trim().toLowerCase()
    : null;
  const isWorkspaceScoped = Boolean(normalizedActiveWs);

  const [isAdmin, setIsAdmin] = useState(false);
  const [workspaces, setWorkspaces] = useState([]);
  const [selectedWorkspaceSlug, setSelectedWorkspaceSlug] = useState(
    () => normalizedActiveWs || viewAs?.workspace || ''
  );
  const [peopleRecords, setPeopleRecords] = useState([]);
  const [targetWorkspaceName, setTargetWorkspaceName] = useState(null);
  const [canManageTargetWs, setCanManageTargetWs] = useState(false);
  const [metaLoading, setMetaLoading] = useState(false);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [metaLoadedForUserId, setMetaLoadedForUserId] = useState(null);
  const [fetchedForWsKey, setFetchedForWsKey] = useState(null);

  const metaLoadingRef = useRef(false);
  const activeFetchIdRef = useRef(0);

  const targetWorkspaceSlug = isWorkspaceScoped
    ? normalizedActiveWs
    : selectedWorkspaceSlug
      ? String(selectedWorkspaceSlug).trim().toLowerCase()
      : null;

  // Reset cached state when signed-in account changes.
  useEffect(() => {
    setIsAdmin(false);
    setWorkspaces([]);
    setPeopleRecords([]);
    setTargetWorkspaceName(null);
    setCanManageTargetWs(false);
    setMetaLoadedForUserId(null);
    setFetchedForWsKey(null);
  }, [user?.id]);

  // Keep selectedWorkspaceSlug aligned when entering a workspace or when View As changes.
  useEffect(() => {
    if (normalizedActiveWs) {
      setSelectedWorkspaceSlug(normalizedActiveWs);
    } else if (viewAs?.workspace) {
      setSelectedWorkspaceSlug(viewAs.workspace);
    }
  }, [normalizedActiveWs, viewAs?.workspace]);

  const userRoles = useMemo(
    () => (Array.isArray(user?.roles) ? user.roles.map((r) => String(r || '').toLowerCase()) : []),
    [user?.roles]
  );
  const realAdminHint = useMemo(
    () => userRoles.some((r) => ['app_admin', 'app_owner', 'sys_admin', 'sysadmin'].includes(r)),
    [userRoles]
  );

  const ownedWorkspaces = useMemo(() => {
    const base = isAdmin || realAdminHint
      ? workspaces
      : workspaces.filter((w) => w?.caller_access === 'owner');
    const out = base
      .filter((w) => w?.slug)
      .map((w) => ({
        slug: String(w.slug).trim().toLowerCase(),
        name: String(w.name || w.slug).trim(),
        workspaceKind: w.workspace_kind || null,
        route: w.route || `/collaboration/${w.slug}`,
      }));
    if ((isAdmin || realAdminHint) && !out.some((w) => w.slug === 'finance')) {
      out.unshift({
        slug: 'finance',
        name: 'Finance',
        workspaceKind: 'finance',
        route: '/collaboration/finance',
      });
    }
    return out;
  }, [isAdmin, realAdminHint, workspaces]);

  const getBearerToken = useCallback(async () => {
    const { data: sessionData } = await supabaseHub.auth.getSession();
    return sessionData?.session?.access_token || session?.access_token || '';
  }, [session?.access_token]);

  const loadWorkspaceMeta = useCallback(async () => {
    if (!user?.id || metaLoadingRef.current || metaLoadedForUserId === user.id) return;
    metaLoadingRef.current = true;
    setMetaLoading(true);
    try {
      const token = await getBearerToken();
      if (!token) return;
      const authHeaders = { Authorization: `Bearer ${token}` };

      const [settingsRes, wsRes] = await Promise.all([
        fetch('/api/settings', {
          credentials: 'omit',
          cache: 'no-store',
          headers: authHeaders,
        }).catch(() => null),
        fetch('/api/entities?entity_type=workspace&limit=100', {
          credentials: 'omit',
          cache: 'no-store',
          headers: authHeaders,
        }).catch(() => null),
      ]);

      if (settingsRes && settingsRes.ok) {
        const json = await settingsRes.json().catch(() => null);
        if (json) setIsAdmin(Boolean(json?.user?.isAdmin));
      }
      if (wsRes && wsRes.ok) {
        const json = await wsRes.json().catch(() => null);
        setWorkspaces(Array.isArray(json?.items) ? json.items : []);
      }
      setMetaLoadedForUserId(user.id);
    } finally {
      metaLoadingRef.current = false;
      setMetaLoading(false);
    }
  }, [user?.id, metaLoadedForUserId, getBearerToken]);

  const fetchPeopleForWorkspace = useCallback(
    async (wsSlug, { force = false } = {}) => {
      if (!user?.id) return;
      if (!wsSlug) {
        setPeopleRecords([]);
        setTargetWorkspaceName(null);
        setCanManageTargetWs(false);
        setFetchedForWsKey(null);
        return;
      }
      const key = `${user.id}:${wsSlug}`;
      if (!force && fetchedForWsKey === key) return;

      const reqId = ++activeFetchIdRef.current;
      setPeopleLoading(true);
      try {
        const token = await getBearerToken();
        if (!token || activeFetchIdRef.current !== reqId) return;

        // Omit X-Synolic-View-As-* headers so admins/owners always retrieve real invite/member rows.
        // Omit X-Synolic-Workspace for direct 'finance' scope in case strict matching disagrees.
        const headers = { Authorization: `Bearer ${token}` };
        if (wsSlug !== 'finance') {
          headers['X-Synolic-Workspace'] = wsSlug;
        }

        const res = await fetch(
          `/api/entities?kind=workspace_members&workspace=${encodeURIComponent(wsSlug)}`,
          {
            credentials: 'omit',
            cache: 'no-store',
            headers,
          }
        );
        if (activeFetchIdRef.current !== reqId) return;
        if (!res.ok) {
          setPeopleRecords([]);
          setTargetWorkspaceName(wsSlug);
          setCanManageTargetWs(false);
          setFetchedForWsKey(key);
          return;
        }

        const json = await res.json().catch(() => null);
        if (activeFetchIdRef.current !== reqId) return;

        const wsMeta = workspaces.find(
          (w) => String(w?.slug || '').trim().toLowerCase() === wsSlug
        );
        const resolvedName = json?.workspaceName || wsMeta?.name || wsSlug;
        const resolvedKind = wsMeta?.workspace_kind || (wsSlug === 'finance' ? 'finance' : null);
        setTargetWorkspaceName(resolvedName);
        setCanManageTargetWs(Boolean(json?.canManage));
        setPeopleRecords(
          normalizeWorkspaceMemberAccounts(
            json?.items,
            wsSlug,
            resolvedName,
            resolvedKind,
            user?.email
          )
        );
        setFetchedForWsKey(key);
      } catch {
        if (activeFetchIdRef.current === reqId) {
          setPeopleRecords([]);
          setFetchedForWsKey(key);
        }
      } finally {
        if (activeFetchIdRef.current === reqId) {
          setPeopleLoading(false);
        }
      }
    },
    [user?.id, user?.email, fetchedForWsKey, getBearerToken, workspaces]
  );

  // Immediately clear stale accounts and re-fetch whenever target workspace changes after initial load.
  useEffect(() => {
    if (!user?.id || metaLoadedForUserId !== user.id) return;
    if (!targetWorkspaceSlug) {
      setPeopleRecords([]);
      setTargetWorkspaceName(null);
      setCanManageTargetWs(false);
      setFetchedForWsKey(null);
      return;
    }
    const key = `${user.id}:${targetWorkspaceSlug}`;
    if (fetchedForWsKey !== key) {
      setPeopleRecords([]);
      setTargetWorkspaceName(null);
      void fetchPeopleForWorkspace(targetWorkspaceSlug);
    }
  }, [user?.id, metaLoadedForUserId, targetWorkspaceSlug, fetchedForWsKey, fetchPeopleForWorkspace]);

  // Refresh the active workspace accounts list whenever members/invites change.
  useEffect(() => {
    if (!user?.id || metaLoadedForUserId !== user.id || !targetWorkspaceSlug) return undefined;
    const onUpdated = () => {
      void fetchPeopleForWorkspace(targetWorkspaceSlug, { force: true });
    };
    window.addEventListener('synolic:workspace-members-updated', onUpdated);
    return () => window.removeEventListener('synolic:workspace-members-updated', onUpdated);
  }, [user?.id, metaLoadedForUserId, targetWorkspaceSlug, fetchPeopleForWorkspace]);

  const ensureLoaded = useCallback(async () => {
    if (!user?.id) return;
    await loadWorkspaceMeta();
    if (targetWorkspaceSlug) {
      await fetchPeopleForWorkspace(targetWorkspaceSlug);
    }
  }, [user?.id, loadWorkspaceMeta, targetWorkspaceSlug, fetchPeopleForWorkspace]);

  const canViewAs = Boolean(
    user &&
      (isAdmin ||
        realAdminHint ||
        canManageTargetWs ||
        ownedWorkspaces.length > 0)
  );

  const resolvedWorkspaceLabel = useMemo(() => {
    if (!targetWorkspaceSlug) return null;
    if (targetWorkspaceName) return targetWorkspaceName;
    const ws = ownedWorkspaces.find((w) => w.slug === targetWorkspaceSlug);
    return ws?.name || targetWorkspaceSlug;
  }, [targetWorkspaceSlug, targetWorkspaceName, ownedWorkspaces]);

  const activeRoleLabel = useMemo(() => {
    if (!user) return 'Guest';
    if (viewAs?.personName) return viewAs.personName;
    if (viewAs?.personEmail) return viewAs.personEmail;
    if (viewAs?.role) return viewAs.role;
    return userRoles[0] || user?.email?.split('@')[0] || 'Signed in';
  }, [user, viewAs?.personName, viewAs?.personEmail, viewAs?.role, userRoles]);

  const handleSelectPerson = useCallback(
    (person) => {
      if (!person?.role) return;
      startViewAs({
        role: person.role,
        workspace: person.workspaceSlug || targetWorkspaceSlug || null,
        workspaceName: person.workspaceName || resolvedWorkspaceLabel || null,
        personId: person.id,
        personName: person.name,
        personEmail: person.email,
        personStatus: person.status,
      });
      if (person.route) {
        navigate(person.route);
      }
    },
    [startViewAs, targetWorkspaceSlug, resolvedWorkspaceLabel, navigate]
  );

  const handleOpenInvitePath = useCallback(
    (person) => {
      if (!person?.invitePath) return;
      navigate(person.invitePath);
    },
    [navigate]
  );

  const handleResetPersona = useCallback(() => {
    stopViewAs();
  }, [stopViewAs]);

  return {
    canViewAs,
    isAdmin: isAdmin || realAdminHint,
    loading: metaLoading || peopleLoading,
    loaded: Boolean(user?.id && metaLoadedForUserId === user.id),
    isWorkspaceScoped,
    targetWorkspaceSlug,
    targetWorkspaceName: resolvedWorkspaceLabel,
    workspaces: ownedWorkspaces,
    selectedWorkspaceSlug,
    setSelectedWorkspaceSlug,
    people: peopleRecords,
    activeRoleLabel,
    viewAs,
    ensureLoaded,
    handleSelectPerson,
    handleOpenInvitePath,
    handleResetPersona,
  };
}
