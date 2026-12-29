import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Briefcase,
  Calendar,
  FileText,
  Github,
  GripVertical,
  Home,
  Linkedin,
  ListChecks,
  Mail,
  MapPin,
  Megaphone,
  MessageSquare,
  PanelLeftOpen,
  Phone,
  PieChart,
  Pin,
  PinOff,
  Plus,
  Rocket,
  Server,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  computeDropPlacement,
  endNavDrag,
  readNavDragFromDrop,
  startNavDrag,
  wasRecentlyDragged,
} from 'synolic.core/blueprints';
import { useAuth } from '@/shared/contexts/AuthContext';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';
import { getViewAsHeaders } from '@/shared/lib/viewAs';
import { supabase } from '@/shared/lib/supabase';

function iconForNavKey(navKey, label) {
  const k = String(navKey || '').toLowerCase();
  const l = String(label || '').toLowerCase();
  if (k.includes('cover_letter') || l.includes('cover letter')) return FileText;
  if (
    k.includes('doc') ||
    k.includes('attach') ||
    k.includes('file') ||
    k.includes('knowledge') ||
    l.includes('doc') ||
    l.includes('attach') ||
    l.includes('knowledge')
  ) return FileText;
  if (k.includes('qa') || k.includes('demo') || l.includes('q&a') || l.includes('demo')) return BookOpen;
  if (k.includes('inbox') || l.includes('inbox')) return MessageSquare;
  if (k.includes('finance') || k.includes('billing') || l.includes('finance')) return PieChart;
  if (k.includes('marketing') || l.includes('marketing')) return Megaphone;
  if (k.includes('sales') || l.includes('sales')) return Rocket;
  if (k.includes('legal') || l.includes('legal') || l.includes('compliance')) return ShieldCheck;
  if (k.includes('hr') || l.includes('people') || l.includes('hr')) return Users;
  if (l.includes('curriculum') || l.includes('classroom')) return BookOpen;
  return Server;
}

function initialsOf(name) {
  const s = String(name || '').trim();
  if (!s) return 'U';
  const parts = s.split(/[\s@._-]+/).filter(Boolean);
  return (parts[0]?.[0] || 'U').toUpperCase();
}

export default function HomeL3Rail({
  l3Collapsed,
  onToggleL3,
  navItems = [],
  activeWorkspace = null,
  effectiveRoles = [],
  workspaceTargetRole = null,
  canReorderNav = false,
  onReorderNavGroup,
  onSelectL3,
  onOpenShareModal,
}) {
  const location = useLocation();
  const { user, viewAs } = useAuth();
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const [workspaces, setWorkspaces] = useState([]);
  const [jobApps, setJobApps] = useState([]);
  const [people, setPeople] = useState([]);
  const [workspaceMembers, setWorkspaceMembers] = useState([]);
  const [canManageMembers, setCanManageMembers] = useState(false);
  const dragSourceIdRef = useRef(null);
  const [draggingId, setDraggingId] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);

  const userRoles = Array.isArray(user?.roles) ? user.roles.map((r) => String(r || '').toLowerCase()) : [];
  const effectiveRoleList = Array.isArray(effectiveRoles)
    ? effectiveRoles.map((r) => String(r || '').toLowerCase()).filter(Boolean)
    : [];
  const isAdminReal = userRoles.some((r) => ['app_admin', 'app_owner', 'sys_admin', 'sysadmin'].includes(r));
  const resolvedTargetRole = String(
    viewAs?.role || workspaceTargetRole || (!user && location.pathname.startsWith('/apply') ? 'recruiter' : '')
  )
    .trim()
    .toLowerCase();
  const isRecruiterView =
    resolvedTargetRole === 'recruiter' ||
    effectiveRoleList.includes('recruiter') ||
    (!viewAs?.role && userRoles.includes('recruiter') && !isAdminReal);
  const targetWsSlug = viewAs?.workspace || activeWorkspace || null;

  const activeWsLower = String(activeWorkspace || '').trim().toLowerCase();
  const base = activeWorkspace ? `/collaboration/${activeWorkspace}` : '/collaboration';

  useEffect(() => {
    let active = true;
    const canFetchAdminHome = Boolean(user) && isAdminReal && !viewAs?.role && !isRecruiterView;
    const isScopedWorkspace = Boolean(activeWorkspace);
    const fetchWorkspaceMembers = async () => {
      if (!activeWorkspace) return { items: [], canManage: false };
      try {
        const headers = {
          'X-Synolic-Workspace': activeWorkspace,
          ...getViewAsHeaders(),
        };
        if (user) {
          const { data } = await supabase.auth.getSession();
          const token = data?.session?.access_token;
          if (token) headers.Authorization = `Bearer ${token}`;
        }
        const res = await fetch(
          `/api/entities?kind=workspace_members&workspace=${encodeURIComponent(activeWorkspace)}`,
          { headers, credentials: 'omit', cache: 'no-store' }
        );
        if (!res.ok) return { items: [], canManage: false };
        const json = await res.json();
        return {
          items: Array.isArray(json?.items) ? json.items : [],
          canManage: Boolean(json?.canManage),
        };
      } catch {
        return { items: [], canManage: false };
      }
    };
    const loadMembersAndMeta = () => {
      Promise.all([
        !isScopedWorkspace && canFetchAdminHome
          ? listSpokeEntities('workspace', { limit: 50 }).catch(() => [])
          : Promise.resolve([]),
        isRecruiterView || (canFetchAdminHome && !isScopedWorkspace)
          ? listSpokeEntities('job_application', { publicRead: !user, limit: 20 }).catch(() => [])
          : Promise.resolve([]),
        !isScopedWorkspace && canFetchAdminHome
          ? listSpokeEntities('account', { limit: 8 }).catch(() => [])
          : Promise.resolve([]),
        fetchWorkspaceMembers(),
      ]).then(([wsRows, appRows, acctRows, memberPayload]) => {
        if (!active) return;
        setWorkspaces(Array.isArray(wsRows) ? wsRows : []);
        setJobApps(Array.isArray(appRows) ? appRows : []);
        setPeople(Array.isArray(acctRows) ? acctRows : []);
        setWorkspaceMembers(Array.isArray(memberPayload?.items) ? memberPayload.items : []);
        setCanManageMembers(Boolean(memberPayload?.canManage));
      });
    };

    loadMembersAndMeta();

    const onMembersUpdated = () => {
      if (!active) return;
      void fetchWorkspaceMembers().then((memberPayload) => {
        if (!active) return;
        setWorkspaceMembers(Array.isArray(memberPayload?.items) ? memberPayload.items : []);
        setCanManageMembers(Boolean(memberPayload?.canManage));
      });
    };
    window.addEventListener('synolic:workspace-members-updated', onMembersUpdated);
    return () => {
      active = false;
      window.removeEventListener('synolic:workspace-members-updated', onMembersUpdated);
    };
  }, [activeWorkspace, user, isRecruiterView, viewAs?.role, viewAs?.workspace]);

  // Role-filtered L3 items explicitly parented under hub_home (no duplicate Operations/L1 shortcuts)
  const homeL3Shortcuts = useMemo(() => {
    const out = [];
    const seen = new Set();

    const homeChildren = navItems
      .filter(
        (n) =>
          Number(n.level) === 3 &&
          n.parent_id === 'hub_home' &&
          n.nav_key !== 'l3_home_inbox' &&
          n.nav_key !== 'recruiter_app_resume' &&
          n.nav_key !== 'recruiter_about_contact' &&
          !seen.has(n.nav_key)
      )
      .sort((a, b) => Number(a.rank ?? 100) - Number(b.rank ?? 100));
    for (const item of homeChildren) {
      seen.add(item.nav_key);
      const href =
        targetWsSlug && typeof item.href === 'string' && item.href.startsWith('/apply/')
          ? item.href.replace(/^\/apply\/[^/?#]+/i, `/apply/${targetWsSlug}`)
          : item.href;
      out.push({
        id: item.id,
        label: item.label,
        href,
        section: item.section || null,
        icon: iconForNavKey(item.nav_key, item.label),
        navItem: item,
      });
    }
    return out;
  }, [navItems, targetWsSlug]);

  const homeL3Siblings = useMemo(
    () => homeL3Shortcuts.map((s) => s.navItem).filter(Boolean),
    [homeL3Shortcuts]
  );

  const clearHomeDrag = () => {
    dragSourceIdRef.current = null;
    setDraggingId(null);
    setDropTarget(null);
    endNavDrag();
  };

  const overviewItems = useMemo(() => {
    const items = [
      { id: 'ov_feed', label: 'My Feed', href: base, icon: FileText },
      { id: 'ov_tasks', label: 'My Tasks', href: `${base}/home/tasks?assignee=me`, icon: ListChecks },
    ];
    if (isAdminReal && !viewAs?.role) {
      items.push({ id: 'ov_inbox', label: 'Unified Inbox', href: `${base}/inbox`, icon: Mail });
    }
    items.push({ id: 'ov_cal', label: 'Calendar', href: `${base}/calendar`, icon: Calendar });
    if (!activeWorkspace && isAdminReal && !viewAs?.role) {
      items.push({ id: 'ov_net', label: 'My Network', href: '/collaboration/directory', icon: Users });
    }
    return items;
  }, [activeWorkspace, base, isAdminReal, viewAs?.role]);

  const isScCeWorkspace = activeWsLower === 'sc-cont-education';
  const workspaceFavorites = useMemo(() => {
    if (!activeWsLower || isScCeWorkspace) return [];
    return (navItems || [])
      .filter((n) => {
        if (Number(n.level) !== 3 || !n.href || n.parent_id === 'hub_home') return false;
        const itemWs = String(n.data?.workspace_slug || '').trim().toLowerCase();
        const visList = Array.isArray(n.data?.visible_in_workspaces)
          ? n.data.visible_in_workspaces.map((s) => String(s || '').trim().toLowerCase())
          : [];
        return itemWs === activeWsLower || visList.includes(activeWsLower);
      })
      .sort((a, b) => {
        const favDiff = Number(Boolean(b.data?.is_favorite)) - Number(Boolean(a.data?.is_favorite));
        if (favDiff !== 0) return favDiff;
        const ovDiff =
          Number(String(b.parent_id || '').includes('overview')) -
          Number(String(a.parent_id || '').includes('overview'));
        if (ovDiff !== 0) return ovDiff;
        return Number(a.rank ?? 100) - Number(b.rank ?? 100);
      })
      .slice(0, 6);
  }, [activeWsLower, isScCeWorkspace, navItems]);

  const backlogItem = navItems.find((n) => n.nav_key === 'app_backlog');
  const [pinnedFavorites, setPinnedFavorites] = useState(() => {
    try {
      const raw = window.localStorage.getItem(`synolic:favorites:${activeWsLower || 'home'}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const syncPinned = () => {
      try {
        const raw = window.localStorage.getItem(`synolic:favorites:${activeWsLower || 'home'}`);
        const parsed = raw ? JSON.parse(raw) : [];
        setPinnedFavorites(Array.isArray(parsed) ? parsed : []);
      } catch {
        setPinnedFavorites([]);
      }
    };
    syncPinned();
    window.addEventListener('synolic:favorites-updated', syncPinned);
    return () => window.removeEventListener('synolic:favorites-updated', syncPinned);
  }, [activeWsLower]);

  const unpinFavorite = (href) => {
    const key = `synolic:favorites:${activeWsLower || 'home'}`;
    const next = pinnedFavorites.filter((item) => item.href !== href);
    setPinnedFavorites(next);
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    window.dispatchEvent(new CustomEvent('synolic:favorites-updated'));
  };

  const favoriteItems = useMemo(() => {
    if (!isScCeWorkspace) return [];
    const baseItems = [
      {
        id: 'fav_project_backlog',
        label: 'Project Backlog',
        href: `${base}/home/backlog`,
        icon: FileText,
      },
      {
        id: 'fav_it_alignment',
        label: 'IT Alignment',
        href: `${base}/home/it-alignment`,
        icon: ShieldCheck,
      },
      {
        id: 'fav_classroom_design',
        label: 'Classroom Design',
        href: `${base}/home/classroom-design`,
        icon: BookOpen,
      },
      {
        id: 'fav_rag_lab',
        label: 'AI & RAG Lab',
        href: `${base}/rag-lab`,
        icon: FileText,
      },
    ];
    const existingHrefs = new Set(baseItems.map((i) => i.href));
    const custom = pinnedFavorites
      .filter((p) => p?.href && p?.label && !existingHrefs.has(p.href))
      .map((p) => ({
        id: `pin_${p.href}`,
        label: p.label,
        href: p.href,
        icon: Pin,
        isCustomPin: true,
      }));
    return [...baseItems, ...custom];
  }, [base, isScCeWorkspace, pinnedFavorites]);
  const displayPeople = useMemo(() => {
    if (activeWorkspace) {
      if (workspaceMembers.length > 0) return workspaceMembers;
      if (user?.email) {
        return [
          {
            id: 'self',
            name: user.user_metadata?.full_name || user.email.split('@')[0],
            email: user.email,
            access: 'owner',
          },
        ];
      }
      return [];
    }
    if (people.length > 0) return people.slice(0, 5);
    if (user?.email) {
      return [
        {
          id: 'self',
          name: user.user_metadata?.full_name || user.email.split('@')[0],
          email: user.email,
          access: 'owner',
        },
      ];
    }
    return [];
  }, [activeWorkspace, workspaceMembers, people, user]);

  const isPathActive = (href) => {
    const [tgtPath, tgtQuery] = String(href || '').split('?');
    const cur = location.pathname.replace(/\/+$/, '');
    const tgt = tgtPath.replace(/\/+$/, '');
    if (cur !== tgt) return false;
    if (tgtQuery) {
      const curSearch = location.search.replace(/^\?/, '');
      if (!curSearch && tgtQuery === 'tab=alignment') return true;
      const curParams = new URLSearchParams(curSearch);
      const tgtParams = new URLSearchParams(tgtQuery);
      const entries = Array.from(tgtParams.entries());
      return entries.length > 0 && entries.every(([k, v]) => curParams.get(k) === v);
    }
    return true;
  };

  if (l3Collapsed) {
    return (
      <div className="p-2 flex flex-col items-center gap-2 flex-1">
        <button
          type="button"
          onClick={onToggleL3}
          title="Expand sidebar"
          className="p-1.5 rounded border cursor-pointer"
          style={{ borderColor: 'color-mix(in srgb, currentColor 18%, transparent)' }}
        >
          <PanelLeftOpen className="w-4 h-4" />
        </button>
        {activeWorkspace && isAdminReal && !viewAs?.role && !isRecruiterView && (
          <Link
            to="/collaboration"
            title="Back to Home Workspace"
            aria-label="Back to Home Workspace"
            className="p-1.5 rounded border transition-colors hover:opacity-85"
            style={{
              borderColor: 'color-mix(in srgb, currentColor 18%, transparent)',
              color: 'var(--text-primary)',
            }}
          >
            <Home className="w-4 h-4" />
          </Link>
        )}
        {!isRecruiterView && isAdminReal && !viewAs?.role && (
          <Link
            to="/settings/profile/account-info"
            title="Create New"
            className="p-1.5 rounded-lg"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg, #ffffff)' }}
          >
            <Plus className="w-4 h-4" />
          </Link>
        )}
        {!isRecruiterView &&
          overviewItems.map((it) => {
            const Icon = it.icon;
            return (
              <Link key={it.id} to={it.href} title={it.label} onClick={() => onSelectL3?.()} className="p-1.5 rounded">
                <Icon className="w-4 h-4" />
              </Link>
            );
          })}
        {homeL3Shortcuts.map((it) => {
          const Icon = it.icon;
          return (
            <Link key={it.id} to={it.href} title={it.label} onClick={() => onSelectL3?.()} className="p-1.5 rounded">
              <Icon className="w-4 h-4" />
            </Link>
          );
        })}
      </div>
    );
  }

  return (
    <div className="p-2.5 space-y-2.5 flex-1 overflow-y-auto">
      {activeWorkspace && isAdminReal && !viewAs?.role && !isRecruiterView && (
        <Link
          to="/collaboration"
          className="w-full h-8 px-2.5 rounded-lg border flex items-center gap-2 font-medium transition-colors hover:opacity-90"
          style={{
            fontSize: 'var(--font-l3-size, 13px)',
            borderColor: 'color-mix(in srgb, currentColor 16%, transparent)',
            background: 'var(--bg-elevated)',
            color: 'var(--text-primary)',
          }}
          title="Return to Home Workspace"
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
          <Home className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Home Workspace</span>
        </Link>
      )}
      {/* Upper Card: Create New + Overview + Operations */}
      <div
        className="rounded-xl border p-3 space-y-3"
        style={{
          borderColor: 'color-mix(in srgb, currentColor 14%, transparent)',
          background: 'color-mix(in srgb, currentColor 3%, transparent)',
        }}
      >
        {/* Create New Accent CTA (hidden for external recruiter view) */}
        {!isRecruiterView && (
          <button
            type="button"
            onClick={() => setShowCreateMenu((v) => !v)}
            className="w-full h-9 px-3 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            style={{
              fontSize: 'var(--font-l3-size, 13px)',
              background: 'var(--accent)',
              color: 'var(--accent-fg, #ffffff)',
            }}
          >
            <Plus className="w-4 h-4" />
            <span>Create New</span>
          </button>
        )}

        {/* Inline Quick-Create Menu (zero modals, workspace-scoped when inside a project) */}
        {!isRecruiterView && showCreateMenu && (
          <div
            className="rounded-lg border p-1.5 space-y-1"
            style={{
              fontSize: 'var(--font-l3-size, 13px)',
              borderColor: 'color-mix(in srgb, currentColor 16%, transparent)',
              background: 'color-mix(in srgb, currentColor 6%, transparent)',
            }}
          >
            {activeWorkspace ? (
              <>
                <Link
                  to={backlogItem?.href || `${base}/engineering/backlog/items`}
                  onClick={() => setShowCreateMenu(false)}
                  className="block px-2 py-1.5 rounded hover:opacity-90"
                >
                  + New Backlog Item
                </Link>
                <Link
                  to={`${base}/engineering/backlog/wsr?wsr=new`}
                  onClick={() => setShowCreateMenu(false)}
                  className="block px-2 py-1.5 rounded hover:opacity-90"
                >
                  + Weekly Status Report
                </Link>
                {onOpenShareModal && canManageMembers && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateMenu(false);
                      onOpenShareModal();
                    }}
                    className="w-full text-left block px-2 py-1.5 rounded hover:opacity-90 cursor-pointer"
                  >
                    + Share &amp; Invite
                  </button>
                )}
              </>
            ) : (
              <>
                {isAdminReal && !viewAs?.role && (
                  <Link
                    to="/settings/profile/account-info"
                    onClick={() => setShowCreateMenu(false)}
                    className="block px-2 py-1.5 rounded hover:opacity-90"
                  >
                    + New Workspace
                  </Link>
                )}
                <Link
                  to={backlogItem?.href || `${base}/curriculum/backlog/sprints`}
                  onClick={() => setShowCreateMenu(false)}
                  className="block px-2 py-1.5 rounded hover:opacity-90"
                >
                  + New Sprint Card
                </Link>
                {isAdminReal && !viewAs?.role && (
                  <Link
                    to={`${base}/finance`}
                    onClick={() => setShowCreateMenu(false)}
                    className="block px-2 py-1.5 rounded hover:opacity-90"
                  >
                    + Log Revenue / Expense
                  </Link>
                )}
              </>
            )}
          </div>
        )}

        {/* My Dashboard Section (hidden for external recruiter view) */}
        {!isRecruiterView && (
          <div className="space-y-1">
            <div
              className="px-1.5 pb-1 font-semibold"
              style={{ fontSize: 'var(--font-meta-size, 10px)', color: 'color-mix(in srgb, currentColor 90%, transparent)' }}
            >
              My Dashboard
            </div>
            {overviewItems.map((it) => {
              const Icon = it.icon;
              const active =
                it.id === 'ov_tasks'
                  ? (() => {
                      const norm = location.pathname.replace(/\/+$/, '').toLowerCase();
                      const onTasksRoute =
                        norm.endsWith('/home/tasks') ||
                        norm.includes('/home/tasks/') ||
                        norm === '/collaboration/tasks';
                      if (!onTasksRoute) return false;
                      if (!activeWorkspace) return true;
                      return new URLSearchParams(location.search || '').get('assignee') !== 'all';
                    })()
                  : isPathActive(it.href);
              return (
                <Link
                  key={it.id}
                  to={it.href}
                  onClick={() => onSelectL3?.()}
                  className="flex items-center gap-2.5 px-2 py-1.5 rounded-md font-medium"
                  style={
                    active
                      ? { fontSize: 'var(--font-l3-size, 13px)', fontWeight: 600, background: 'var(--accent-soft)', color: 'var(--accent)' }
                      : { fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{it.label}</span>
                </Link>
              );
            })}
          </div>
        )}

        {/* Home / Application L3 Section (strictly hub_home L3 children, no Operations shortcuts) */}
        {homeL3Shortcuts.length > 0 && (
          <div className="space-y-1 pt-1">
            <div
              className="px-1.5 pb-1 font-semibold"
              style={{ fontSize: 'var(--font-meta-size, 10px)', color: 'color-mix(in srgb, currentColor 90%, transparent)' }}
            >
              {homeL3Shortcuts.find((s) => s.section)?.section ||
                (isRecruiterView ? 'Application' : 'Workspace')}
            </div>
            {homeL3Shortcuts.map((it) => {
              const Icon = it.icon;
              const active = isPathActive(it.href);
              const itemId = String(it.id);
              const draggableEnabled =
                canReorderNav &&
                typeof onReorderNavGroup === 'function' &&
                homeL3Siblings.length > 1 &&
                Boolean(it.navItem);
              const isDragging = draggingId === itemId;
              const placement = dropTarget?.id === itemId ? dropTarget.placement : null;
              const dropShadow =
                placement === 'before'
                  ? 'inset 0 2px 0 0 var(--accent)'
                  : placement === 'after'
                    ? 'inset 0 -2px 0 0 var(--accent)'
                    : undefined;
              return (
                <Link
                  key={it.id}
                  to={it.href}
                  draggable={draggableEnabled}
                  onDragStart={
                    draggableEnabled
                      ? (e) => {
                          dragSourceIdRef.current = itemId;
                          setDraggingId(itemId);
                          startNavDrag(e, {
                            nodeId: itemId,
                            label: String(it.label || 'Workspace'),
                            level: 3,
                            parentId: 'hub_home',
                            scope: 'app',
                          });
                        }
                      : undefined
                  }
                  onDragOver={
                    draggableEnabled
                      ? (e) => {
                          const srcId = dragSourceIdRef.current;
                          if (!srcId || srcId === itemId) return;
                          e.preventDefault();
                          if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                          const nextPlacement = computeDropPlacement(e, 'vertical', false);
                          setDropTarget((prev) =>
                            prev?.id === itemId && prev.placement === nextPlacement
                              ? prev
                              : { id: itemId, placement: nextPlacement }
                          );
                        }
                      : undefined
                  }
                  onDragLeave={
                    draggableEnabled
                      ? (e) => {
                          if (e.currentTarget.contains(e.relatedTarget)) return;
                          setDropTarget((prev) => (prev?.id === itemId ? null : prev));
                        }
                      : undefined
                  }
                  onDrop={
                    draggableEnabled
                      ? (e) => {
                          const dropped = readNavDragFromDrop(e);
                          const srcId = dragSourceIdRef.current || dropped?.nodeId;
                          if (!srcId || srcId === itemId) {
                            clearHomeDrag();
                            return;
                          }
                          e.preventDefault();
                          const nextPlacement = computeDropPlacement(e, 'vertical', false);
                          clearHomeDrag();
                          void onReorderNavGroup({
                            siblings: homeL3Siblings,
                            sourceId: srcId,
                            targetId: itemId,
                            placement: nextPlacement,
                            level: 3,
                            parentId: 'hub_home',
                          });
                        }
                      : undefined
                  }
                  onDragEnd={draggableEnabled ? clearHomeDrag : undefined}
                  onClick={(e) => {
                    if (wasRecentlyDragged()) {
                      e.preventDefault();
                      return;
                    }
                    onSelectL3?.();
                  }}
                  title={draggableEnabled ? 'Drag up/down to reorder' : undefined}
                  className={`group flex items-center gap-2.5 px-2 py-1.5 rounded-md font-medium transition-opacity select-none ${
                    isDragging ? 'opacity-50' : ''
                  } ${draggableEnabled ? 'cursor-grab active:cursor-grabbing' : ''}`}
                  style={
                    active
                      ? {
                          fontSize: 'var(--font-l3-size, 13px)',
                          fontWeight: 600,
                          background: 'var(--accent-soft)',
                          color: 'var(--accent)',
                          boxShadow: dropShadow,
                        }
                      : {
                          fontSize: 'var(--font-l3-size, 13px)',
                          color: 'color-mix(in srgb, currentColor 76%, transparent)',
                          boxShadow: dropShadow,
                        }
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate flex-1 min-w-0">{it.label}</span>
                  {draggableEnabled && (
                    <GripVertical className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-60 transition-opacity" />
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Lower Card: Favorites + People */}
      <div
        className="rounded-xl border p-3 space-y-3"
        style={{
          borderColor: 'color-mix(in srgb, currentColor 14%, transparent)',
          background: 'color-mix(in srgb, currentColor 3%, transparent)',
        }}
      >
        {(() => {
          const nonJobAppWorkspaces =
            !isRecruiterView && !activeWorkspace
              ? workspaces.filter((w) => w.workspace_kind !== 'job_application')
              : [];
          const visibleJobApps =
            !activeWorkspace || isRecruiterView
              ? (workspaces.filter((w) => w.workspace_kind === 'job_application').length > 0
                  ? workspaces.filter((w) => w.workspace_kind === 'job_application')
                  : jobApps
                ).filter((app) => !isRecruiterView || !targetWsSlug || app.slug === targetWsSlug)
              : [];
          const showFavoritesSection = isRecruiterView
            ? visibleJobApps.length > 0
            : isScCeWorkspace
              ? favoriteItems.length > 0
              : (activeWorkspace && workspaceFavorites.length > 0) ||
                nonJobAppWorkspaces.length > 0 ||
                visibleJobApps.length > 0;
          if (!showFavoritesSection) return null;
          return (
            <div className="space-y-1">
              <div
                className="px-1.5 pb-1 font-semibold"
                style={{ fontSize: 'var(--font-meta-size, 10px)', color: 'color-mix(in srgb, currentColor 90%, transparent)' }}
              >
                {isRecruiterView ? 'Workspace' : 'Favorites'}
              </div>
              {!isRecruiterView &&
                (isScCeWorkspace ? (
                  favoriteItems.map((fav) => {
                    const FavIcon = fav.icon;
                    const curPath = location.pathname.replace(/\/+$/, '');
                    const targetPath = String(fav.href || '').split('?')[0].replace(/\/+$/, '');
                    const active =
                      isPathActive(fav.href) ||
                      Boolean(targetPath && curPath.startsWith(`${targetPath}/`));
                    return (
                      <div key={fav.id} className="group flex items-center gap-1">
                        <Link
                          to={fav.href}
                          onClick={() => onSelectL3?.()}
                          className="flex-1 min-w-0 flex items-center gap-2.5 px-2 py-1.5 rounded-md font-medium"
                          style={
                            active
                              ? { fontSize: 'var(--font-l3-size, 13px)', fontWeight: 600, background: 'var(--accent-soft)', color: 'var(--accent)' }
                              : { fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }
                          }
                        >
                          <FavIcon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{fav.label}</span>
                        </Link>
                        {fav.isCustomPin && (
                          <button
                            type="button"
                            onClick={() => unpinFavorite(fav.href)}
                            title={`Unpin ${fav.label}`}
                            aria-label={`Unpin ${fav.label}`}
                            className="opacity-0 group-hover:opacity-100 p-1 rounded cursor-pointer transition-opacity shrink-0"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <PinOff className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })
                ) : (
                  activeWorkspace &&
                  workspaceFavorites.map((fav) => {
                    const FavIcon = iconForNavKey(fav.nav_key, fav.label);
                    const active = isPathActive(fav.href);
                    return (
                      <Link
                        key={fav.id || fav.nav_key}
                        to={fav.href}
                        onClick={() => onSelectL3?.()}
                        className="flex items-center gap-2.5 px-2 py-1.5 rounded-md font-medium"
                        style={
                          active
                            ? { fontSize: 'var(--font-l3-size, 13px)', fontWeight: 600, background: 'var(--accent-soft)', color: 'var(--accent)' }
                            : { fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }
                        }
                      >
                        <FavIcon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{fav.label}</span>
                      </Link>
                    );
                  })
                ))}
              {nonJobAppWorkspaces.map((w) => (
                <Link
                  key={w.id}
                  to={w.route || `/collaboration/${w.slug}`}
                  className="flex items-center gap-2.5 px-2 py-1.5 rounded-md font-medium"
                  style={
                    activeWorkspace === w.slug
                      ? { fontSize: 'var(--font-l3-size, 13px)', fontWeight: 600, background: 'var(--accent-soft)', color: 'var(--accent)' }
                      : { fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }
                  }
                >
                  <Users className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {activeWorkspace === w.slug && w.l3_label ? w.l3_label : (w.name || w.slug)}
                  </span>
                </Link>
              ))}
              {visibleJobApps.map((app) => {
                const href = app.route || `/apply/${app.slug}`;
                const active = location.pathname === href;
                return (
                  <Link
                    key={app.id || app.slug}
                    to={href}
                    className="flex items-center gap-2.5 px-2 py-1.5 rounded-md font-medium"
                    style={
                      active
                        ? { fontSize: 'var(--font-l3-size, 13px)', fontWeight: 600, background: 'var(--accent-soft)', color: 'var(--accent)' }
                        : { fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }
                    }
                  >
                    <Briefcase className="w-4 h-4 shrink-0" />
                    <span className="truncate">{app.name || `${app.company} — ${app.roleTitle}`}</span>
                  </Link>
                );
              })}
            </div>
          );
        })()}

        {isRecruiterView && (
          <div className="space-y-1.5 pt-1">
            <div
              className="px-1.5 pb-1 font-semibold"
              style={{ fontSize: 'var(--font-meta-size, 10px)', color: 'color-mix(in srgb, currentColor 90%, transparent)' }}
            >
              Contact Details
            </div>
            <a
              href="mailto:jish.nath@cloudbaud.com"
              className="flex items-center gap-2.5 px-2 py-1.5 rounded-md font-medium hover:opacity-90"
              style={{ fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }}
            >
              <Mail className="w-4 h-4 shrink-0" />
              <span className="truncate">jish.nath@cloudbaud.com</span>
            </a>
            <a
              href="tel:+14257492101"
              className="flex items-center gap-2.5 px-2 py-1.5 rounded-md font-medium hover:opacity-90"
              style={{ fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }}
            >
              <Phone className="w-4 h-4 shrink-0" />
              <span className="truncate">+1 (425) 749-2101</span>
            </a>
            {(() => {
              const targetApplyPath = location.pathname.startsWith('/apply/')
                ? location.pathname
                : targetWsSlug
                  ? `/apply/${targetWsSlug}`
                  : jobApps[0]?.slug
                    ? `/apply/${jobApps[0].slug}`
                    : null;
              const linkedinHref = targetApplyPath ? `${targetApplyPath}?tab=linkedin` : null;
              const linkedinActive = linkedinHref ? isPathActive(linkedinHref) : false;
              const githubHref = targetApplyPath ? `${targetApplyPath}?tab=github` : null;
              const githubActive = githubHref ? isPathActive(githubHref) : false;
              return (
                <>
                  {linkedinHref ? (
                    <Link
                      to={linkedinHref}
                      className="flex items-center gap-2.5 px-2 py-1.5 rounded-md font-medium hover:opacity-90"
                      style={
                        linkedinActive
                          ? { fontSize: 'var(--font-l3-size, 13px)', fontWeight: 600, background: 'var(--accent-soft)', color: 'var(--accent)' }
                          : { fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }
                      }
                    >
                      <Linkedin className="w-4 h-4 shrink-0" />
                      <span className="truncate">linkedin.com/in/jishnunath</span>
                    </Link>
                  ) : (
                    <a
                      href="https://www.linkedin.com/in/jishnunath"
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2.5 px-2 py-1.5 rounded-md font-medium hover:opacity-90"
                      style={{ fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }}
                    >
                      <Linkedin className="w-4 h-4 shrink-0" />
                      <span className="truncate">linkedin.com/in/jishnunath</span>
                    </a>
                  )}
                  {githubHref ? (
                    <Link
                      to={githubHref}
                      className="flex items-center gap-2.5 px-2 py-1.5 rounded-md font-medium hover:opacity-90"
                      style={
                        githubActive
                          ? { fontSize: 'var(--font-l3-size, 13px)', fontWeight: 600, background: 'var(--accent-soft)', color: 'var(--accent)' }
                          : { fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }
                      }
                    >
                      <Github className="w-4 h-4 shrink-0" />
                      <span className="truncate">github.com/jishnunath</span>
                    </Link>
                  ) : (
                    <a
                      href="https://github.com/jishnunath"
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2.5 px-2 py-1.5 rounded-md font-medium hover:opacity-90"
                      style={{ fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }}
                    >
                      <Github className="w-4 h-4 shrink-0" />
                      <span className="truncate">github.com/jishnunath</span>
                    </a>
                  )}
                </>
              );
            })()}
            <div
              className="flex items-center gap-2.5 px-2 py-1.5 rounded-md font-medium"
              style={{ fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 65%, transparent)' }}
            >
              <MapPin className="w-4 h-4 shrink-0" />
              <span className="truncate">Bellevue, WA (US Citizen)</span>
            </div>
          </div>
        )}

        {/* People Section — shows everyone invited into / member of this workspace */}
        <div className="space-y-1 pt-1">
          <div
            className="px-1.5 pb-1 font-semibold flex items-center justify-between gap-2"
            style={{ fontSize: 'var(--font-meta-size, 10px)', color: 'color-mix(in srgb, currentColor 90%, transparent)' }}
          >
            <span>People</span>
            <div className="flex items-center gap-1">
              {onOpenShareModal && user && !isRecruiterView && canManageMembers && (
                <button
                  type="button"
                  onClick={onOpenShareModal}
                  title="Share & Invite Members"
                  aria-label="Share and invite members"
                  className="p-0.5 rounded cursor-pointer hover:opacity-80"
                  style={{ color: 'var(--accent)' }}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                </button>
              )}
              <span
                className="px-1.5 py-0.5 rounded font-mono"
                style={{
                  fontSize: 'var(--font-meta-size, 10px)',
                  background: 'color-mix(in srgb, currentColor 10%, transparent)',
                  color: 'color-mix(in srgb, currentColor 70%, transparent)',
                }}
              >
                {displayPeople.length.toLocaleString()}
              </span>
            </div>
          </div>
          {displayPeople.length === 0 ? (
            <div
              className="px-2 py-1"
              style={{ fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 55%, transparent)' }}
            >
              No workspace collaborators yet
            </div>
          ) : (
            displayPeople.map((p) => {
              const label = p.name || p.email || p.slug;
              const inviteStatus = p.invite_status || '';
              const badge =
                inviteStatus === 'pending'
                  ? 'pending'
                  : inviteStatus === 'expired'
                  ? 'expired'
                  : inviteStatus === 'accepted'
                  ? 'accepted'
                  : p.access || p.role || '';
              const badgeLabel = badge ? badge.charAt(0).toUpperCase() + badge.slice(1) : '';
              const badgeStyle =
                badge === 'pending'
                  ? {
                      fontSize: 'var(--font-meta-size, 10px)',
                      background: 'color-mix(in srgb, var(--status-warn, #f59e0b) 16%, transparent)',
                      color: 'var(--status-warn, #f59e0b)',
                    }
                  : badge === 'expired'
                  ? {
                      fontSize: 'var(--font-meta-size, 10px)',
                      background: 'color-mix(in srgb, var(--status-error, #ef4444) 16%, transparent)',
                      color: 'var(--status-error, #ef4444)',
                    }
                  : badge === 'accepted'
                  ? {
                      fontSize: 'var(--font-meta-size, 10px)',
                      background: 'color-mix(in srgb, var(--status-ok, #10b981) 16%, transparent)',
                      color: 'var(--status-ok, #10b981)',
                    }
                  : badge === 'invited'
                  ? {
                      fontSize: 'var(--font-meta-size, 10px)',
                      background: 'var(--accent-soft)',
                      color: 'var(--accent)',
                    }
                  : {
                      fontSize: 'var(--font-meta-size, 10px)',
                      background: 'color-mix(in srgb, currentColor 10%, transparent)',
                      color: 'color-mix(in srgb, currentColor 72%, transparent)',
                    };
              const rowContent = (
                <>
                  <span
                    className="w-6 h-6 rounded-full flex items-center justify-center font-semibold shrink-0"
                    style={{
                      fontSize: 'var(--font-meta-size, 10px)',
                      background: 'color-mix(in srgb, currentColor 16%, transparent)',
                      color: 'color-mix(in srgb, currentColor 90%, transparent)',
                    }}
                  >
                    {initialsOf(label)}
                  </span>
                  <span className="truncate flex-1 min-w-0">{label}</span>
                  {badgeLabel && (
                    <span className="px-1.5 py-0.5 rounded font-medium shrink-0" style={badgeStyle}>
                      {badgeLabel}
                    </span>
                  )}
                </>
              );
              const appSuffix =
                Array.isArray(p.allowed_apps) && p.allowed_apps.length > 0
                  ? ` · Apps: ${p.allowed_apps.join(', ')}`
                  : '';
              const statusSuffix = p.accepted_at
                ? ` · Accepted ${new Date(p.accepted_at).toLocaleDateString()}`
                : p.invited_at && (inviteStatus === 'pending' || inviteStatus === 'expired')
                ? ` · Invited ${new Date(p.invited_at).toLocaleDateString()}`
                : '';
              const memberTitle = (p.email ? `${label} (${p.email})` : label) + statusSuffix + appSuffix;
              return isRecruiterView ? (
                <div
                  key={p.id}
                  title={memberTitle}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-md font-medium"
                  style={{ fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }}
                >
                  {rowContent}
                </div>
              ) : activeWorkspace ? (
                onOpenShareModal && user && canManageMembers ? (
                  <button
                    key={p.id}
                    type="button"
                    onClick={onOpenShareModal}
                    title={memberTitle}
                    className="w-full text-left flex items-center gap-2 px-2 py-1.5 rounded-md font-medium cursor-pointer"
                    style={{ fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }}
                  >
                    {rowContent}
                  </button>
                ) : (
                  <div
                    key={p.id}
                    title={memberTitle}
                    className="flex items-center gap-2 px-2 py-1.5 rounded-md font-medium"
                    style={{ fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }}
                  >
                    {rowContent}
                  </div>
                )
              ) : isAdminReal && !viewAs?.role ? (
                <Link
                  key={p.id}
                  to="/collaboration/directory"
                  title={memberTitle}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-md font-medium"
                  style={{ fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }}
                >
                  {rowContent}
                </Link>
              ) : (
                <div
                  key={p.id}
                  title={memberTitle}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-md font-medium"
                  style={{ fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }}
                >
                  {rowContent}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
