import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Bug,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Columns3,
  Copy,
  Flag,
  Globe,
  Layers,
  LayoutGrid,
  List,
  ListChecks,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import { MobileKpiRing } from 'synolic.core/blueprints';
import {
  L4_COUNTS_EVENT,
  createEntity,
  dedupeAssignablePeople,
  detectWorkspaceFromPath,
  notifyBacklogEpicsUpdated,
  readAggregatedBacklog,
  readAssignablePeople,
  readBacklogFederationStatus,
  readEntities,
  readTaskAssigneesForWorkspace,
  triggerSdpBacklogSync,
  updateEntity,
} from '@/shared/lib/synolicPrimitives';
import {
  buildBacklogEpicCatalog,
  normalizeItemEpicSlug,
  normalizeWorkItemStatus,
} from '@/shared/lib/backlogEpics';
import { buildClientTaskIdentity, isTaskAssignedToUser, isTaskUnassigned } from '@/shared/lib/taskAssignee';
import {
  classifyTaskGroup,
  cleanTaskDisplay,
  compareTasksByUrgency,
  extractTaskDueIso,
  formatShortDueLabel,
  getLocalTodayIso,
  resolveTaskWorkspaceSlug,
} from '@/shared/lib/taskDisplay';
import { useAuth } from '@/shared/contexts/AuthContext';
import SprintKanbanBoard from './SprintKanbanBoard';
import MyTasksKanbanView from './MyTasksKanbanView';
import MyTasksCardView from './MyTasksCardView';

const WORK_ITEM_TYPES = ['Story', 'Task', 'Bug', 'Chore'];
const PRIORITIES = ['P0', 'P1', 'P2', 'P3'];
const TASK_ENTITY_TYPES = new Set([
  'work_item',
  'backlog_item',
  'task',
  'c6951_sprint_item',
  'c6951_compliance_item',
  'c6951_logistics_item',
  'compliance_item',
  'marketing_item',
]);

function normalizeAssigneeName(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[.,]+/g, '')
    .replace(/\s+/g, ' ');
}

function resolveAssigneeOptionKey(row, people) {
  const rd = row?.data || {};
  const rawEmail = String(rd.assignee_email || '').trim().toLowerCase();
  const rawAssignee = String(rd.assignee || '').trim();
  const rawLower = rawAssignee.toLowerCase();
  const normName = normalizeAssigneeName(rawAssignee);

  if (rawEmail) {
    const byEmail = people.find((p) => p.email && p.email === rawEmail);
    if (byEmail) return byEmail.key;
  }
  if (rawAssignee) {
    const byDirect = people.find(
      (p) =>
        (p.email && p.email === rawLower) ||
        normalizeAssigneeName(p.name) === normName
    );
    if (byDirect) return byDirect.key;
    return `custom:${rawAssignee}`;
  }
  return '';
}

function buildStatusPatch(item, nextStatus) {
  const patch = { item_status: nextStatus };
  const entityType = String(item?.entity_type || '');
  if (entityType.startsWith('c6951_') || 'status' in (item?.data || {})) {
    patch.status = nextStatus === 'ready' ? 'open' : nextStatus;
  }
  return patch;
}

function sdpSyncLabel(row) {
  const origin = row?.data?.origin_layer || row?.data?.federation?.origin;
  if (origin === 'sdp_disclosed') return 'From SDP';
  const syncStatus = row?.data?.federation?.sdp_sync_status;
  if (syncStatus === 'synced') return 'SDP Synced';
  if (syncStatus === 'failed') return 'SDP Retry';
  return 'SDP Queued';
}
const WORK_ITEM_STATUSES = [
  { value: 'ready', label: 'Ready' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'done', label: 'Done' },
];
const STATUS_META = {
  all: {
    label: 'All',
    dot: 'var(--text-muted)',
    bg: 'var(--bg-secondary)',
    color: 'var(--text-primary)',
    border: 'var(--border)',
  },
  ready: {
    label: 'Ready',
    dot: 'var(--text-muted)',
    bg: 'var(--bg-secondary)',
    color: 'var(--text-secondary)',
    border: 'var(--border)',
  },
  in_progress: {
    label: 'In Progress',
    dot: 'var(--accent)',
    bg: 'var(--accent-soft)',
    color: 'var(--accent)',
    border: 'var(--accent)',
  },
  blocked: {
    label: 'Blocked',
    dot: 'var(--status-error)',
    bg: 'color-mix(in srgb, var(--status-error) 12%, var(--bg-surface))',
    color: 'var(--status-error)',
    border: 'var(--status-error)',
  },
  done: {
    label: 'Done',
    dot: 'var(--status-ok)',
    bg: 'color-mix(in srgb, var(--status-ok) 12%, var(--bg-surface))',
    color: 'var(--status-ok)',
    border: 'var(--status-ok)',
  },
};
const SPRINT_STATUSES = [
  { value: 'active', label: 'Active Sprint' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'completed', label: 'Completed' },
];
const EPIC_STATUSES = [
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
];

function resolveBacklogRoute(pathname, activeNode) {
  const path = String(pathname || '').toLowerCase();
  const key = String(activeNode?.nav_key || '').toLowerCase();

  let section = 'items';
  if (path.includes('/backlog/sprints') || key.startsWith('l3_backlog_sprints') || key.startsWith('l4_backlog_sprints')) {
    section = 'sprints';
  } else if (path.includes('/backlog/epics') || key.startsWith('l3_backlog_epics') || key.startsWith('l4_backlog_epics')) {
    section = 'epics';
  } else if (path.includes('/backlog/bugs') || key.startsWith('l3_backlog_bugs') || key.startsWith('l4_backlog_bugs')) {
    section = 'bugs';
  }

  const seg = path.split('/').filter(Boolean).pop() || 'all';
  let filter = 'all';
  if (['ready', 'in-progress', 'blocked', 'done', 'active', 'upcoming', 'completed', 'open', 'critical', 'resolved', 'assigned'].includes(seg)) {
    filter = seg;
  } else if (section === 'bugs') {
    filter = 'open';
  }

  return { section, filter };
}

function CopyableError({ message, onDismiss }) {
  const [copied, setCopied] = useState(false);
  if (!message) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable */
    }
  };
  return (
    <div
      className="px-3 py-2 rounded border flex items-center justify-between gap-2 text-xs"
      style={{ background: 'var(--bg-surface)', borderColor: 'var(--status-error)', color: 'var(--text-primary)' }}
    >
      <span className="select-text cursor-text wrap-break-word">{message}</span>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={copy}
          className="px-2 py-0.5 rounded border text-xs flex items-center gap-1 cursor-pointer"
          style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
        >
          {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="p-0.5 rounded cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

function DetailRow({ label, value }) {
  const display =
    value === undefined || value === null || value === ''
      ? null
      : Array.isArray(value)
        ? value.join(', ')
        : String(value);
  return (
    <div
      className="py-1.5 flex items-start justify-between gap-3 text-xs border-b"
      style={{ borderColor: 'var(--border)' }}
    >
      <span className="shrink-0" style={{ color: 'var(--text-muted)' }}>
        {label}
      </span>
      <span
        className="text-right font-medium wrap-break-word select-text"
        style={{ color: display ? 'var(--text-primary)' : 'var(--text-muted)' }}
      >
        {display || '—'}
      </span>
    </div>
  );
}

export default function BacklogWorkspace({ pathname, activeNode, workspaceSlug = null }) {
  const { user, viewAs } = useAuth();
  const realRoles = Array.isArray(user?.roles)
    ? user.roles.map((r) => String(r || '').trim().toLowerCase())
    : [];
  const isEffectiveAdmin = viewAs?.role
    ? ['app_admin', 'app_owner', 'sys_admin', 'sysadmin'].includes(String(viewAs.role).trim().toLowerCase())
    : realRoles.some((r) => ['app_admin', 'app_owner', 'sys_admin', 'sysadmin'].includes(r));
  const effectivePersonLabel = String(viewAs?.personName || viewAs?.personEmail || '').trim() || null;
  const effectiveUserEmail = String(viewAs?.personEmail || user?.email || '').trim().toLowerCase();
  const currentUserEmail = effectiveUserEmail;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const effectiveWorkspaceSlug = useMemo(
    () => (workspaceSlug ? String(workspaceSlug).trim().toLowerCase() : detectWorkspaceFromPath(pathname)),
    [workspaceSlug, pathname]
  );

  const { section, filter } = useMemo(
    () => resolveBacklogRoute(pathname, activeNode),
    [pathname, activeNode]
  );

  const selectedEpicSlug = String(searchParams.get('epic') || '').trim().toLowerCase();
  const assigneeParam = String(searchParams.get('assignee') || '').trim().toLowerCase();
  const lowerPath = String(pathname || '').toLowerCase().replace(/\/+$/, '');
  const isHomeTasksRoute = lowerPath.includes('/home/tasks') || lowerPath === '/collaboration/tasks';
  const isHomeCumulativeMyTasks = isHomeTasksRoute && !effectiveWorkspaceSlug;
  const unassignedOnly = section === 'items' && assigneeParam === 'unassigned';
  const assignedToMeOnly =
    section === 'items' &&
    !unassignedOnly &&
    (isHomeCumulativeMyTasks || assigneeParam === 'me' || (isHomeTasksRoute && assigneeParam !== 'all'));

  const wsParam = String(searchParams.get('ws') || '').trim().toLowerCase();
  const productParam = String(searchParams.get('product') || searchParams.get('app') || '').trim().toLowerCase();

  const handleToggleAssigneeFilter = useCallback(
    (nextMode) => {
      const nextParams = new URLSearchParams(searchParams);
      if (nextMode === 'me') nextParams.set('assignee', 'me');
      else nextParams.set('assignee', 'all');
      setSearchParams(nextParams);
    },
    [searchParams, setSearchParams]
  );

  const activeStatusFilter = useMemo(() => {
    if (section !== 'items') return 'all';
    const q = searchParams.get('status');
    if (q) {
      const norm = String(q).trim().toLowerCase().replace(/-/g, '_');
      if (['ready', 'in_progress', 'blocked', 'done', 'open'].includes(norm)) return norm;
      return 'all';
    }
    if (filter === 'ready') return 'ready';
    if (filter === 'in-progress') return 'in_progress';
    if (filter === 'blocked') return 'blocked';
    if (filter === 'done' || filter === 'completed') return 'done';
    if (filter === 'open' && isHomeTasksRoute) return 'open';
    if (isHomeCumulativeMyTasks) return 'open';
    return 'all';
  }, [section, searchParams, filter, isHomeTasksRoute, isHomeCumulativeMyTasks]);

  const handleStatusFilterChange = useCallback(
    (nextStatus) => {
      const clean = String(nextStatus || 'all').trim().toLowerCase().replace(/-/g, '_');
      const nextParams = new URLSearchParams(searchParams);
      if (clean === 'all' && !isHomeCumulativeMyTasks) nextParams.delete('status');
      else nextParams.set('status', clean);
      const basePath = String(pathname || '').replace(/\/(ready|in-progress|blocked|done|completed|open|assigned)\/?$/i, '');
      if (basePath !== String(pathname || '')) {
        const qs = nextParams.toString();
        navigate(qs ? `${basePath}?${qs}` : basePath);
        return;
      }
      setSearchParams(nextParams);
    },
    [searchParams, setSearchParams, pathname, navigate]
  );

  const [workItems, setWorkItems] = useState([]);
  const [sprints, setSprints] = useState([]);
  const [epics, setEpics] = useState([]);
  const [c6951Milestones, setC6951Milestones] = useState([]);
  const [milestones, setMilestones] = useState([]);
  const [workspaces, setWorkspaces] = useState([]);
  const [products, setProducts] = useState([]);
  const [callerIdentity, setCallerIdentity] = useState(null);
  const [federationStatus, setFederationStatus] = useState(null);
  const [syncingSdp, setSyncingSdp] = useState(false);
  const [originFilter, setOriginFilter] = useState('all');
  const [appFilter, setAppFilter] = useState(() => productParam || 'all');
  const [wsFilter, setWsFilter] = useState(() => wsParam || 'all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [priorityQuickFilter, setPriorityQuickFilter] = useState('all');
  const [collapsedGroups, setCollapsedGroups] = useState({});
  const [myTasksViewMode, setMyTasksViewMode] = useState(() => {
    const qView = String(searchParams.get('view') || '').trim().toLowerCase();
    if (qView === 'list' || qView === 'kanban' || qView === 'cards') return qView;
    if (typeof window !== 'undefined') {
      const saved = String(window.localStorage.getItem('cloudbaud_my_tasks_view_mode') || '').trim().toLowerCase();
      if (saved === 'list' || saved === 'kanban' || saved === 'cards') return saved;
    }
    return 'kanban';
  });
  const handleMyTasksViewModeChange = useCallback((nextMode) => {
    const mode = nextMode === 'list' || nextMode === 'cards' ? nextMode : 'kanban';
    setMyTasksViewMode(mode);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('cloudbaud_my_tasks_view_mode', mode);
      } catch {
        // Ignore storage quota errors.
      }
    }
  }, []);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [openSprintId, setOpenSprintId] = useState(null);

  useEffect(() => {
    setAppFilter(productParam || 'all');
  }, [productParam]);

  useEffect(() => {
    setWsFilter(wsParam || 'all');
  }, [wsParam]);

  const handleAppFilterChange = useCallback(
    (nextVal) => {
      const clean = String(nextVal || 'all').trim().toLowerCase();
      setAppFilter(clean);
      const nextParams = new URLSearchParams(searchParams);
      if (clean === 'all') {
        nextParams.delete('product');
        nextParams.delete('app');
      } else {
        nextParams.set('product', clean);
        nextParams.delete('app');
      }
      setSearchParams(nextParams);
    },
    [searchParams, setSearchParams]
  );

  const handleWsFilterChange = useCallback(
    (nextVal) => {
      const clean = String(nextVal || 'all').trim().toLowerCase();
      setWsFilter(clean);
      const nextParams = new URLSearchParams(searchParams);
      if (clean === 'all') nextParams.delete('ws');
      else nextParams.set('ws', clean);
      setSearchParams(nextParams);
    },
    [searchParams, setSearchParams]
  );

  const effectiveIdentity = useMemo(
    () => buildClientTaskIdentity(user, callerIdentity, viewAs),
    [user, callerIdentity, viewAs]
  );

  const [showCreateForm, setShowCreateForm] = useState(false);

  useEffect(() => {
    setOpenSprintId(null);
  }, [section, filter, effectiveWorkspaceSlug]);

  const handleKanbanMoveItem = async (item, nextStatus) => {
    const patch = buildStatusPatch(item, nextStatus);
    setWorkItems((prev) =>
      prev.map((w) =>
        w.id === item.id
          ? { ...w, status: nextStatus, data: { ...(w.data || {}), ...patch } }
          : w
      )
    );
    const res = await updateEntity(item.id, {
      entity_type: item.entity_type || 'work_item',
      app_slug: item.app_slug && item.app_slug !== 'cloudbaud' ? item.app_slug : undefined,
      name: item.name,
      data: patch,
    });
    if (!res?.ok) {
      setLoadError(res?.error || 'Failed to move card');
      await loadAll();
    } else {
      notifyBacklogEpicsUpdated();
    }
  };

  const handleKanbanCreateItem = async ({ title, item_type, priority, item_status, assignee, sprint_slug }) => {
    const targetWs = effectiveWorkspaceSlug || null;
    const res = await createEntity({
      entity_type: 'work_item',
      name: title,
      status: 'ACTIVE',
      data: {
        kind: 'work_item',
        title,
        item_type,
        priority,
        item_status,
        assignee,
        sprint_slug,
        ...(targetWs ? { workspace_slug: targetWs, source_workspace_slug: targetWs } : {}),
        source_app_slug: 'cloudbaud',
        app_owner: 'cbdc',
      },
    });
    if (!res?.ok) {
      setLoadError(res?.error || 'Failed to add card to sprint');
      return;
    }
    await loadAll();
    notifyBacklogEpicsUpdated();
  };
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [savedBanner, setSavedBanner] = useState('');
  const [assigneeDraft, setAssigneeDraft] = useState('');
  const [showCustomAssignee, setShowCustomAssignee] = useState(false);
  const [assignablePeople, setAssignablePeople] = useState([]);
  const [assigneesByWs, setAssigneesByWs] = useState({});

  const ensureWorkspaceAssignees = useCallback(async (wsSlug, { forceRefresh = false } = {}) => {
    const clean = wsSlug ? String(wsSlug).trim().toLowerCase() : null;
    const key = clean || '__root__';
    if (!forceRefresh) {
      let alreadyLoaded = false;
      setAssigneesByWs((prev) => {
        if (prev[key]?.loaded || prev[key]?.loading) {
          alreadyLoaded = true;
          return prev;
        }
        return {
          ...prev,
          [key]: { workspaceName: clean || 'CloudBaud Root', items: [], loading: true, loaded: false },
        };
      });
      if (alreadyLoaded) return;
    } else {
      setAssigneesByWs((prev) => ({
        ...prev,
        [key]: {
          workspaceName: prev[key]?.workspaceName || clean || 'CloudBaud Root',
          items: prev[key]?.items || [],
          loading: true,
          loaded: prev[key]?.loaded || false,
        },
      }));
    }
    const res = await readTaskAssigneesForWorkspace(clean, { forceRefresh });
    setAssigneesByWs((prev) => ({
      ...prev,
      [key]: {
        workspaceName: res.workspaceName || clean || 'CloudBaud Root',
        items: Array.isArray(res.items) ? res.items : [],
        loading: false,
        loaded: true,
      },
    }));
  }, []);

  useEffect(() => {
    if (!user?.id) {
      setAssignablePeople([]);
      setAssigneesByWs({});
      return undefined;
    }
    let alive = true;
    const loadPeople = () => {
      void readAssignablePeople({
        workspaceSlug: effectiveWorkspaceSlug || null,
        isAdmin: isEffectiveAdmin,
      }).then((list) => {
        if (alive) setAssignablePeople(Array.isArray(list) ? list : []);
      });
    };
    loadPeople();
    const onUpdated = () => {
      loadPeople();
      setAssigneesByWs({});
    };
    window.addEventListener('synolic:workspace-members-updated', onUpdated);
    return () => {
      alive = false;
      window.removeEventListener('synolic:workspace-members-updated', onUpdated);
    };
  }, [effectiveWorkspaceSlug, isEffectiveAdmin, user?.id, viewAs?.role, viewAs?.workspace]);

  const getTaskWsSlugForRow = useCallback(
    (row) => effectiveWorkspaceSlug || resolveTaskWorkspaceSlug(row, workspaces),
    [effectiveWorkspaceSlug, workspaces]
  );

  const getAssigneesForRow = useCallback(
    (row) => {
      const ws = getTaskWsSlugForRow(row);
      const key = ws || '__root__';
      const entry = assigneesByWs[key];
      if (entry?.loaded) return entry.items;
      return assignablePeople;
    },
    [getTaskWsSlugForRow, assigneesByWs, assignablePeople]
  );

  const mergedAssignablePeople = useMemo(() => {
    const extras = [];
    if (viewAs?.personEmail || viewAs?.personName) {
      extras.push({
        name: viewAs.personName || viewAs.personEmail,
        email: viewAs.personEmail || null,
        role: viewAs.role || '',
        status: viewAs.personStatus || '',
      });
    }
    if (user?.email) {
      extras.push({
        name: user.user_metadata?.full_name || user.user_metadata?.name || user.email,
        email: user.email,
      });
    }
    return dedupeAssignablePeople([...assignablePeople, ...extras]);
  }, [assignablePeople, viewAs?.personEmail, viewAs?.personName, viewAs?.role, viewAs?.personStatus, user?.email, user?.user_metadata?.full_name, user?.user_metadata?.name]);

  const [itemForm, setItemForm] = useState({
    title: '',
    item_type: section === 'bugs' ? 'Bug' : 'Story',
    priority: 'P1',
    item_status: 'ready',
    sprint_slug: '',
    epic_slug: '',
    story_points: '',
    assignee: currentUserEmail || 'jish.nath@cloudbaud.com',
    assignee_email: currentUserEmail || '',
    workspace_slug: effectiveWorkspaceSlug || '',
    app_owner: 'cbdc',
    description: '',
  });

  useEffect(() => {
    if (!currentUserEmail) return;
    setItemForm((f) => ({ ...f, assignee: currentUserEmail, assignee_email: currentUserEmail }));
  }, [currentUserEmail]);

  useEffect(() => {
    const prefill =
      selectedEpicSlug && selectedEpicSlug !== 'all' && selectedEpicSlug !== 'unassigned'
        ? selectedEpicSlug
        : '';
    setItemForm((f) => ({
      ...f,
      workspace_slug: effectiveWorkspaceSlug || '',
      epic_slug: prefill,
    }));
  }, [effectiveWorkspaceSlug, selectedEpicSlug]);

  const [sprintForm, setSprintForm] = useState({
    name: '',
    start_date: '',
    end_date: '',
    goal: '',
    sprint_status: 'active',
    cadence: '2-week Wed–Tue',
  });

  const [epicForm, setEpicForm] = useState({
    title: '',
    epic_status: 'active',
    owner: currentUserEmail || 'jish.nath@cloudbaud.com',
    target_date: '',
    description: '',
  });

  useEffect(() => {
    if (!currentUserEmail) return;
    setEpicForm((f) =>
      !f.owner || f.owner === 'jish.nath@cloudbaud.com'
        ? { ...f, owner: currentUserEmail }
        : f
    );
  }, [currentUserEmail]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [aggRes, sRes, eRes, cRes, mRes, fedRes] = await Promise.all([
        readAggregatedBacklog({
          workspaceSlug: effectiveWorkspaceSlug,
          assignee: unassignedOnly ? 'unassigned' : (isHomeCumulativeMyTasks ? 'me' : null),
        }),
        readEntities('sprint', { workspaceSlug: effectiveWorkspaceSlug }),
        readEntities('epic', { workspaceSlug: effectiveWorkspaceSlug }),
        readEntities('c6951_milestone', { workspaceSlug: effectiveWorkspaceSlug }),
        isEffectiveAdmin ? readEntities('milestone') : Promise.resolve({ ok: true, items: [] }),
        effectiveWorkspaceSlug || !isEffectiveAdmin ? Promise.resolve(null) : readBacklogFederationStatus(),
      ]);
      const errs = [];
      if (!aggRes.ok) errs.push(`aggregated_backlog: ${aggRes.error}`);
      if (!sRes.ok) errs.push(`sprint: ${sRes.error}`);
      if (!eRes.ok) errs.push(`epic: ${eRes.error}`);
      if (isEffectiveAdmin && !mRes.ok) errs.push(`milestone: ${mRes.error}`);
      if (errs.length > 0) setLoadError(errs.join(' | '));
      setWorkItems(aggRes.items || []);
      setWorkspaces(aggRes.workspaces || []);
      setProducts(aggRes.products || []);
      setCallerIdentity(aggRes.callerIdentity || null);
      setSprints(sRes.items || []);
      setEpics(eRes.items || []);
      setC6951Milestones(cRes?.ok ? cRes.items || [] : []);
      setMilestones(mRes.items || []);
      setFederationStatus(fedRes?.ok ? fedRes : null);
    } finally {
      setLoading(false);
    }
  }, [
    effectiveWorkspaceSlug,
    isHomeCumulativeMyTasks,
    unassignedOnly,
    isEffectiveAdmin,
    viewAs?.role,
    viewAs?.workspace,
    viewAs?.personEmail,
    viewAs?.personName,
  ]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    setShowCreateForm(false);
    setSaveError('');
    setSavedBanner('');
    setItemForm((f) => ({ ...f, item_type: section === 'bugs' ? 'Bug' : f.item_type === 'Bug' ? 'Story' : f.item_type }));
  }, [section, filter]);

  const combinedEpicsAndMilestones = useMemo(() => {
    return [...epics, ...milestones];
  }, [epics, milestones]);

  const availableApps = useMemo(() => {
    const map = new Map();
    for (const p of products) {
      const slug = String(p?.slug || '').trim().toLowerCase();
      if (slug && !map.has(slug)) map.set(slug, p.name || slug);
    }
    for (const w of workItems) {
      const slug = String(w.data?.source_app_slug || w.app_slug || 'cloudbaud').trim().toLowerCase();
      if (!map.has(slug)) {
        map.set(slug, w.data?.source_app_name || slug);
      }
    }
    return [...map.entries()].map(([slug, name]) => ({ slug, name }));
  }, [products, workItems]);

  const availableWorkspaces = useMemo(() => {
    const map = new Map();
    for (const ws of workspaces) {
      map.set(ws.slug, ws.name || ws.slug);
    }
    for (const w of workItems) {
      const slug = w.data?.source_workspace_slug;
      if (slug && !map.has(slug)) {
        map.set(slug, w.data?.source_workspace_name || slug);
      }
    }
    return [...map.entries()].map(([slug, name]) => ({ slug, name }));
  }, [workspaces, workItems]);

  const assignedToEffectiveUserItems = useMemo(() => {
    if (section !== 'items') return workItems;
    return workItems.filter((w) => isTaskAssignedToUser(w, effectiveIdentity));
  }, [section, workItems, effectiveIdentity]);

  const assigneeScopedBaseItems = useMemo(() => {
    if (section !== 'items') return workItems;
    if (unassignedOnly) return workItems.filter((w) => isTaskUnassigned(w));
    if (assignedToMeOnly) return assignedToEffectiveUserItems;
    return workItems;
  }, [section, unassignedOnly, assignedToMeOnly, assignedToEffectiveUserItems, workItems]);

  const originSummaryCounts = useMemo(() => {
    const base = isHomeCumulativeMyTasks ? assigneeScopedBaseItems : workItems;
    const out = { all: base.length, local: 0, workspace: 0, product: 0, sdp_disclosed: 0 };
    for (const w of base) {
      const origin = w.data?.origin_layer || 'local';
      if (origin === 'sdp_disclosed') out.sdp_disclosed += 1;
      else if (origin === 'product') out.product += 1;
      else if (origin === 'workspace') out.workspace += 1;
      else out.local += 1;
    }
    return out;
  }, [isHomeCumulativeMyTasks, assigneeScopedBaseItems, workItems]);

  const federationFilteredWorkItems = useMemo(() => {
    const base = section === 'items' && (assignedToMeOnly || unassignedOnly) ? assigneeScopedBaseItems : workItems;
    if (effectiveWorkspaceSlug) return base;
    return base.filter((w) => {
      const d = w.data || {};
      const origin = d.origin_layer || 'local';
      if (originFilter !== 'all' && origin !== originFilter) return false;
      if (appFilter !== 'all' && String(d.source_app_slug || w.app_slug || 'cloudbaud').trim().toLowerCase() !== appFilter) return false;
      if (wsFilter !== 'all' && String(d.source_workspace_slug || '').trim().toLowerCase() !== wsFilter) return false;
      return true;
    });
  }, [section, assignedToMeOnly, unassignedOnly, assigneeScopedBaseItems, workItems, effectiveWorkspaceSlug, originFilter, appFilter, wsFilter]);

  const epicCatalog = useMemo(
    () =>
      buildBacklogEpicCatalog({
        epics,
        c6951Milestones,
        milestones,
        workItems: federationFilteredWorkItems,
        workspaceSlug: effectiveWorkspaceSlug,
      }),
    [epics, c6951Milestones, milestones, federationFilteredWorkItems, effectiveWorkspaceSlug]
  );

  const epicNameBySlug = useMemo(() => {
    const map = new Map();
    for (const ep of epicCatalog.catalog) {
      const s = String(ep.slug || '').trim().toLowerCase();
      if (s) map.set(s, ep.name || ep.slug);
    }
    return map;
  }, [epicCatalog.catalog]);

  useEffect(() => {
    if (section !== 'items') return;
    if (isHomeTasksRoute) {
      if (unassignedOnly) {
        window.dispatchEvent(
          new CustomEvent(L4_COUNTS_EVENT, {
            detail: { counts: { l4_home_tasks_unassigned: workItems.length } },
          })
        );
        return;
      }
      const statusMap = { ready: 0, in_progress: 0, blocked: 0, done: 0 };
      const counts = {
        l4_home_tasks_mine: assignedToEffectiveUserItems.length,
        l4_home_tasks_all: workItems.length,
        l4_home_tasks_ready: 0,
        l4_home_tasks_in_progress: 0,
        l4_home_tasks_blocked: 0,
        l4_home_tasks_done: 0,
        ...(!isHomeCumulativeMyTasks
          ? { l4_home_tasks_unassigned: workItems.filter((w) => isTaskUnassigned(w)).length }
          : {}),
      };
      for (const w of assignedToEffectiveUserItems) {
        const norm = normalizeWorkItemStatus(w.data?.item_status || w.status);
        statusMap[norm] = (statusMap[norm] || 0) + 1;
        const wsSlug = String(w.data?.source_workspace_slug || '').trim().toLowerCase();
        if (wsSlug) {
          const k = `l4_home_tasks_ws_${wsSlug}`;
          counts[k] = (counts[k] || 0) + 1;
        }
        const prodSlug = String(w.data?.source_app_slug || w.app_slug || '').trim().toLowerCase();
        if (prodSlug && prodSlug !== 'cloudbaud') {
          const pk = `l4_home_tasks_prod_${prodSlug}`;
          counts[pk] = (counts[pk] || 0) + 1;
        }
      }
      counts.l4_home_tasks_ready = statusMap.ready;
      counts.l4_home_tasks_in_progress = statusMap.in_progress;
      counts.l4_home_tasks_blocked = statusMap.blocked;
      counts.l4_home_tasks_done = statusMap.done;
      window.dispatchEvent(new CustomEvent(L4_COUNTS_EVENT, { detail: { counts } }));
      return;
    }
    const counts = {
      l4_backlog_items_all: epicCatalog.totalCount,
      l4_backlog_epic_unassigned: epicCatalog.unassignedCount,
    };
    for (const ep of epicCatalog.catalog) {
      const s = String(ep.slug || '').trim().toLowerCase();
      counts[`l4_backlog_epic_${s}`] = epicCatalog.countsBySlug[s] || 0;
    }
    window.dispatchEvent(new CustomEvent(L4_COUNTS_EVENT, { detail: { counts } }));
  }, [section, isHomeTasksRoute, isHomeCumulativeMyTasks, unassignedOnly, assignedToEffectiveUserItems, workItems, epicCatalog]);

  const epicScopedItems = useMemo(() => {
    if (section !== 'items') return [];
    const rows = federationFilteredWorkItems;
    if (!selectedEpicSlug || selectedEpicSlug === 'all') return rows;
    if (selectedEpicSlug === 'unassigned') {
      return rows.filter((w) => !normalizeItemEpicSlug(w));
    }
    return rows.filter((w) => normalizeItemEpicSlug(w) === selectedEpicSlug);
  }, [section, selectedEpicSlug, federationFilteredWorkItems]);

  const statusCounts = useMemo(() => {
    const counts = { all: epicScopedItems.length, open: 0, ready: 0, in_progress: 0, blocked: 0, done: 0 };
    for (const w of epicScopedItems) {
      const norm = normalizeWorkItemStatus(w.data?.item_status || w.status);
      counts[norm] += 1;
      if (norm !== 'done') counts.open += 1;
    }
    return counts;
  }, [epicScopedItems]);

  const todayIso = useMemo(() => getLocalTodayIso(), []);

  const getRowDisplay = useCallback((row) => {
    const rd = row?.data || {};
    return cleanTaskDisplay(row?.name || rd.title || row?.slug || '', {
      sourceWorkspaceName: rd.source_workspace_name || null,
      sourceAppName: rd.source_app_name || null,
      sourceAppSlug: rd.source_app_slug || row?.app_slug || null,
    });
  }, []);

  const availableSources = useMemo(() => {
    if (section !== 'items') return [];
    const set = new Set();
    for (const w of federationFilteredWorkItems) {
      const { sourceTag } = getRowDisplay(w);
      if (sourceTag) set.add(sourceTag);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [section, federationFilteredWorkItems, getRowDisplay]);

  const urgentCount = useMemo(() => {
    if (section !== 'items') return 0;
    return epicScopedItems.filter((w) => {
      const st = normalizeWorkItemStatus(w.data?.item_status || w.status);
      if (st === 'done') return false;
      const prio = String(w.data?.priority || '').toUpperCase();
      const due = extractTaskDueIso(w.data);
      return st === 'blocked' || prio === 'P0' || (due && due <= todayIso);
    }).length;
  }, [section, epicScopedItems, todayIso]);

  const visibleRows = useMemo(() => {
    if (section === 'items') {
      let rows = epicScopedItems;
      if (activeStatusFilter === 'open') {
        rows = rows.filter(
          (w) => normalizeWorkItemStatus(w.data?.item_status || w.status) !== 'done'
        );
      } else if (activeStatusFilter !== 'all') {
        rows = rows.filter(
          (w) => normalizeWorkItemStatus(w.data?.item_status || w.status) === activeStatusFilter
        );
      }

      if (isHomeCumulativeMyTasks) {
        if (priorityQuickFilter === 'p0') {
          rows = rows.filter((w) => {
            const st = normalizeWorkItemStatus(w.data?.item_status || w.status);
            if (st === 'done') return false;
            const prio = String(w.data?.priority || '').toUpperCase();
            const due = extractTaskDueIso(w.data);
            return st === 'blocked' || prio === 'P0' || (due && due <= todayIso);
          });
        }
        if (sourceFilter !== 'all') {
          rows = rows.filter((w) => getRowDisplay(w).sourceTag === sourceFilter);
        }
      }

      return [...rows].sort((a, b) => compareTasksByUrgency(a, b, todayIso));
    }
    if (section === 'bugs') {
      return federationFilteredWorkItems.filter((w) => {
        if (String(w.data?.item_type || '').toLowerCase() !== 'bug') return false;
        const st = String(w.data?.item_status || w.status || 'ready').toLowerCase();
        const prio = String(w.data?.priority || '').toUpperCase();
        if (filter === 'critical') return prio === 'P0' && st !== 'done' && st !== 'resolved';
        if (filter === 'resolved') return st === 'done' || st === 'resolved';
        if (filter === 'open') return st !== 'done' && st !== 'resolved';
        return true;
      });
    }
    if (section === 'sprints') {
      return [...sprints]
        .filter((sp) => {
          if (effectiveWorkspaceSlug) {
            const spWs = String(sp.data?.workspace_slug || '').trim().toLowerCase();
            if (spWs && spWs !== effectiveWorkspaceSlug) return false;
          }
          const st = String(sp.data?.sprint_status || sp.status || 'active').toLowerCase();
          if (filter === 'active') return st === 'active';
          if (filter === 'upcoming') return st === 'upcoming' || st === 'planned';
          if (filter === 'completed') return st === 'completed' || st === 'closed';
          return true;
        })
        .sort((a, b) => {
          const na = Number(a.data?.sprint_number ?? Number.MAX_SAFE_INTEGER);
          const nb = Number(b.data?.sprint_number ?? Number.MAX_SAFE_INTEGER);
          if (na !== nb) return na - nb;
          return String(a.data?.start_date || '').localeCompare(String(b.data?.start_date || ''));
        });
    }
    return combinedEpicsAndMilestones.filter((em) => {
      const st = String(em.data?.epic_status || em.status || '').toLowerCase();
      if (filter === 'completed') return st === 'completed' || st === 'done';
      if (filter === 'active') return st !== 'completed' && st !== 'done';
      return true;
    });
  }, [section, filter, activeStatusFilter, epicScopedItems, federationFilteredWorkItems, sprints, combinedEpicsAndMilestones, effectiveWorkspaceSlug, isHomeCumulativeMyTasks, priorityQuickFilter, sourceFilter, getRowDisplay, todayIso]);

  const groupedMyTasks = useMemo(() => {
    if (!isHomeCumulativeMyTasks || section !== 'items') return [];
    const buckets = { urgent: [], high: [], backlog: [], done: [] };
    for (const row of visibleRows) {
      const grp = classifyTaskGroup(row, todayIso);
      buckets[grp].push(row);
    }
    const defs = [
      { key: 'urgent', label: 'Do First — Urgent & P0', dot: 'var(--status-error)', items: buckets.urgent },
      { key: 'high', label: 'High Priority — P1', dot: 'var(--status-warn)', items: buckets.high },
      { key: 'backlog', label: 'Later — P2 & Backlog', dot: 'var(--text-muted)', items: buckets.backlog },
      { key: 'done', label: 'Completed', dot: 'var(--status-ok)', items: buckets.done },
    ];
    return defs.filter((g) => g.items.length > 0);
  }, [isHomeCumulativeMyTasks, section, visibleRows, todayIso]);

  const kanbanRows = useMemo(() => {
    if (!isHomeCumulativeMyTasks || section !== 'items') return [];
    let rows = epicScopedItems;
    if (activeStatusFilter !== 'all' && activeStatusFilter !== 'open') {
      rows = rows.filter(
        (w) => normalizeWorkItemStatus(w.data?.item_status || w.status) === activeStatusFilter
      );
    }
    if (priorityQuickFilter === 'p0') {
      rows = rows.filter((w) => {
        const st = normalizeWorkItemStatus(w.data?.item_status || w.status);
        if (st === 'done') return false;
        const prio = String(w.data?.priority || '').toUpperCase();
        const due = extractTaskDueIso(w.data);
        return st === 'blocked' || prio === 'P0' || (due && due <= todayIso);
      });
    }
    if (sourceFilter !== 'all') {
      rows = rows.filter((w) => getRowDisplay(w).sourceTag === sourceFilter);
    }
    return [...rows].sort((a, b) => compareTasksByUrgency(a, b, todayIso));
  }, [isHomeCumulativeMyTasks, section, epicScopedItems, activeStatusFilter, priorityQuickFilter, sourceFilter, getRowDisplay, todayIso]);

  const toggleGroupCollapsed = useCallback((key) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const cycleTaskStatus = useCallback(
    (row) => {
      const cur = normalizeWorkItemStatus(row?.data?.item_status || row?.status);
      const next = cur === 'ready' ? 'in_progress' : cur === 'in_progress' ? 'blocked' : 'ready';
      void handleQuickPatch(row, buildStatusPatch(row, next));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [saving]
  );

  const openSprint = useMemo(() => {
    if (section !== 'sprints') return null;
    if (openSprintId) {
      const match = visibleRows.find((s) => s.id === openSprintId);
      if (match) return match;
    }
    if (filter === 'active') {
      return visibleRows[0] || null;
    }
    return null;
  }, [section, filter, openSprintId, visibleRows]);

  const openSprintItemCount = useMemo(() => {
    if (!openSprint) return 0;
    const slug = String(openSprint.slug || '').toLowerCase();
    const name = String(openSprint.name || '').toLowerCase();
    return workItems.filter((w) => {
      const ws = String(w.data?.sprint_slug || w.data?.sprint_name || '').toLowerCase();
      return ws && (ws === slug || ws === name);
    }).length;
  }, [openSprint, workItems]);

  const handleCloseSprintBoard = useCallback(() => {
    if (filter === 'active' && /\/active\/?$/i.test(String(pathname || ''))) {
      navigate(String(pathname).replace(/\/active\/?$/i, ''));
      return;
    }
    setOpenSprintId(null);
  }, [filter, pathname, navigate]);

  useEffect(() => {
    if (visibleRows.length === 0) {
      setSelectedId(null);
      return;
    }
    if (isHomeCumulativeMyTasks && section === 'items') {
      const activeList = myTasksViewMode === 'kanban' ? kanbanRows : visibleRows;
      if (selectedId && !activeList.some((r) => r.id === selectedId)) {
        setSelectedId(null);
      }
      return;
    }
    if (!selectedId || !visibleRows.some((r) => r.id === selectedId)) {
      setSelectedId(visibleRows[0].id);
    }
  }, [visibleRows, kanbanRows, myTasksViewMode, selectedId, isHomeCumulativeMyTasks, section]);

  const selectedRow = useMemo(() => {
    if (isHomeCumulativeMyTasks && section === 'items' && myTasksViewMode === 'kanban') {
      return kanbanRows.find((r) => r.id === selectedId) || null;
    }
    return visibleRows.find((r) => r.id === selectedId) || null;
  }, [visibleRows, kanbanRows, myTasksViewMode, selectedId, isHomeCumulativeMyTasks, section]);

  const selectedTaskWsSlug = useMemo(
    () => (selectedRow && TASK_ENTITY_TYPES.has(selectedRow.entity_type) ? getTaskWsSlugForRow(selectedRow) : null),
    [selectedRow, getTaskWsSlugForRow]
  );
  const selectedTaskWsKey = selectedTaskWsSlug || '__root__';
  const selectedTaskAssigneesEntry = assigneesByWs[selectedTaskWsKey] || null;
  const selectedTaskAssignees = selectedTaskAssigneesEntry?.loaded ? selectedTaskAssigneesEntry.items : [];
  const selectedTaskWsLabel =
    selectedTaskAssigneesEntry?.workspaceName ||
    workspaces.find((w) => String(w?.slug || '').toLowerCase() === selectedTaskWsSlug)?.name ||
    selectedTaskWsSlug ||
    'CloudBaud Root';

  const createTaskWsSlug = useMemo(
    () => effectiveWorkspaceSlug || (String(itemForm.workspace_slug || '').trim().toLowerCase() || null),
    [effectiveWorkspaceSlug, itemForm.workspace_slug]
  );
  const createTaskWsKey = createTaskWsSlug || '__root__';
  const createTaskAssigneesEntry = assigneesByWs[createTaskWsKey] || null;
  const createTaskAssignees = createTaskAssigneesEntry?.loaded ? createTaskAssigneesEntry.items : [];
  const createTaskWsLabel =
    createTaskAssigneesEntry?.workspaceName ||
    workspaces.find((w) => String(w?.slug || '').toLowerCase() === createTaskWsSlug)?.name ||
    createTaskWsSlug ||
    'CloudBaud Root';

  useEffect(() => {
    if (!user?.id || !selectedRow || !TASK_ENTITY_TYPES.has(selectedRow.entity_type)) return;
    void ensureWorkspaceAssignees(selectedTaskWsSlug);
  }, [user?.id, selectedRow, selectedTaskWsSlug, ensureWorkspaceAssignees]);

  useEffect(() => {
    if (!user?.id || !showCreateForm || (section !== 'items' && section !== 'bugs')) return;
    void ensureWorkspaceAssignees(createTaskWsSlug);
  }, [user?.id, showCreateForm, section, createTaskWsSlug, ensureWorkspaceAssignees]);

  useEffect(() => {
    const raw = String(selectedRow?.data?.assignee || '');
    setAssigneeDraft(raw);
    if (!selectedRow) {
      setShowCustomAssignee(false);
      return;
    }
    const key = resolveAssigneeOptionKey(selectedRow, selectedTaskAssignees);
    setShowCustomAssignee(key.startsWith('custom:'));
  }, [selectedRow, selectedTaskAssignees]);

  const handleAssignItem = useCallback(
    async (row, nextValue, peopleOverride = null) => {
      if (!row?.id) return;
      if (nextValue && nextValue.startsWith('custom:')) {
        setSaveError('Only members of this task\'s workspace can be assigned.');
        return;
      }
      let dataPatch;
      if (!nextValue) {
        dataPatch = {
          assignee: null,
          assignee_email: null,
          assignee_id: null,
          assigned_to: null,
          assigned_to_id: null,
          assignees: null,
        };
      } else {
        const pool = Array.isArray(peopleOverride) ? peopleOverride : getAssigneesForRow(row);
        const person = pool.find((p) => p.key === nextValue);
        if (!person) {
          setSaveError('Selected assignee does not belong to this task\'s workspace.');
          return;
        }
        dataPatch = {
          assignee: person.name || person.email,
          assignee_email: person.email || null,
        };
      }

      setWorkItems((prev) =>
        prev.map((w) =>
          w.id === row.id ? { ...w, data: { ...(w.data || {}), ...dataPatch } } : w
        )
      );
      setSaving(true);
      setSaveError('');
      setSavedBanner('');
      try {
        const res = await updateEntity(row.id, {
          entity_type: row.entity_type,
          app_slug: row.app_slug && row.app_slug !== 'cloudbaud' ? row.app_slug : undefined,
          name: row.name,
          data: dataPatch,
        });
        if (!res.ok) {
          setSaveError(res.error || 'Failed to update assignee.');
          await loadAll();
          return;
        }
        await loadAll();
        notifyBacklogEpicsUpdated();
        setSavedBanner(dataPatch.assignee ? `Assigned to ${dataPatch.assignee}` : 'Unassigned');
      } finally {
        setSaving(false);
      }
    },
    [getAssigneesForRow, loadAll]
  );

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSaveError('');
    setSavedBanner('');
    try {
      let res;
      if (section === 'items' || section === 'bugs') {
        const title = String(itemForm.title || '').trim();
        if (!title) {
          setSaveError('Title is required.');
          return;
        }
        const targetWorkspaceSlug = effectiveWorkspaceSlug || String(itemForm.workspace_slug || '').trim().toLowerCase() || null;
        const targetAppOwner = String(itemForm.app_owner || 'cbdc').trim().toLowerCase() || 'cbdc';
        res = await createEntity({
          entity_type: 'work_item',
          name: title,
          status: 'ACTIVE',
          data: {
            kind: 'work_item',
            title,
            item_type: section === 'bugs' ? 'Bug' : itemForm.item_type,
            priority: itemForm.priority,
            item_status: itemForm.item_status,
            sprint_slug: itemForm.sprint_slug || null,
            epic_slug: itemForm.epic_slug || null,
            story_points: itemForm.story_points ? Number(itemForm.story_points) : null,
            assignee: String(itemForm.assignee || '').trim() || null,
            ...(itemForm.assignee_email ? { assignee_email: String(itemForm.assignee_email).trim().toLowerCase() } : {}),
            description: String(itemForm.description || '').trim() || null,
            source_app_slug: 'cloudbaud',
            app_owner: targetAppOwner,
            ...(targetWorkspaceSlug
              ? { workspace_slug: targetWorkspaceSlug, source_workspace_slug: targetWorkspaceSlug }
              : {}),
          },
        });
      } else if (section === 'sprints') {
        const name = String(sprintForm.name || '').trim();
        if (!name) {
          setSaveError('Sprint name is required.');
          return;
        }
        res = await createEntity({
          entity_type: 'sprint',
          name,
          status: 'ACTIVE',
          data: {
            kind: 'sprint',
            name,
            sprint_status: sprintForm.sprint_status,
            start_date: sprintForm.start_date || null,
            end_date: sprintForm.end_date || null,
            cadence: String(sprintForm.cadence || '').trim() || '2-week Wed–Tue',
            goal: String(sprintForm.goal || '').trim() || null,
            ...(effectiveWorkspaceSlug ? { workspace_slug: effectiveWorkspaceSlug } : {}),
          },
        });
      } else {
        const title = String(epicForm.title || '').trim();
        if (!title) {
          setSaveError('Epic title is required.');
          return;
        }
        res = await createEntity({
          entity_type: 'epic',
          name: title,
          status: 'ACTIVE',
          data: {
            kind: 'epic',
            title,
            epic_status: epicForm.epic_status,
            owner: String(epicForm.owner || '').trim() || null,
            target_date: epicForm.target_date || null,
            description: String(epicForm.description || '').trim() || null,
          },
        });
      }

      if (!res.ok) {
        setSaveError(res.error || 'Failed to save to saas.entities.');
        return;
      }
      await loadAll();
      notifyBacklogEpicsUpdated();
      if (res.item?.id) setSelectedId(res.item.id);
      setShowCreateForm(false);
      const syncMsg =
        res.sdpSync?.status === 'synced'
          ? 'Saved & bubbled to SDP'
          : res.sdpSync?.status === 'pending_sdp_config'
            ? 'Saved & queued for SDP'
            : 'Saved to saas.entities';
      setSavedBanner(syncMsg);
      setItemForm((f) => ({ ...f, title: '', description: '', story_points: '' }));
      setSprintForm((f) => ({ ...f, name: '', goal: '' }));
      setEpicForm((f) => ({ ...f, title: '', description: '' }));
    } finally {
      setSaving(false);
    }
  };

  const handleSyncSdp = async () => {
    if (syncingSdp) return;
    setSyncingSdp(true);
    setSaveError('');
    setSavedBanner('');
    try {
      const res = await triggerSdpBacklogSync({ action: 'sync_now' });
      if (!res?.ok) {
        setSaveError(res?.error || 'SDP backlog sync failed.');
        return;
      }
      await loadAll();
      if (!res.sdp?.configured) {
        setSavedBanner(
          `SDP Queued (${res.bubbled?.pendingSdpConfig ?? 0} tasks ready · configure SDP_BACKLOG_API_URL or SDP_SUPABASE_SPOKE_URL)`
        );
      } else {
        const pushed = res.bubbled?.synced ?? 0;
        const disclosed = (res.pulled?.created ?? 0) + (res.pulled?.updated ?? 0);
        setSavedBanner(`SDP Synced: ${pushed} bubbled up · ${disclosed} disclosed from SDP`);
      }
    } finally {
      setSyncingSdp(false);
    }
  };

  const handleQuickPatch = async (row, dataPatch) => {
    setSaving(true);
    setSaveError('');
    setSavedBanner('');
    try {
      const res = await updateEntity(row.id, {
        entity_type: row.entity_type,
        app_slug: row.app_slug && row.app_slug !== 'cloudbaud' ? row.app_slug : undefined,
        name: row.name,
        data: dataPatch,
      });
      if (!res.ok) {
        setSaveError(res.error || 'Failed to update entity.');
        return;
      }
      await loadAll();
      notifyBacklogEpicsUpdated();
      setSavedBanner(
        res.sdpSync?.status === 'synced'
          ? 'Updated & synced to SDP'
          : 'Saved to saas.entities'
      );
    } finally {
      setSaving(false);
    }
  };

  const sectionMeta = {
    items: {
      label: 'Work Items',
      icon: ListChecks,
      cta: 'New Work Item',
      entityLabel: effectiveWorkspaceSlug ? 'work_item (workspace scoped)' : 'aggregated tasks + SDP (app_owner: cbdc)',
    },
    sprints: { label: 'Sprints', icon: Calendar, cta: 'Create Sprint', entityLabel: 'sprint' },
    epics: { label: 'Epics & Milestones', icon: Flag, cta: 'New Epic', entityLabel: 'epic, milestone' },
    bugs: {
      label: 'Bugs & Issues',
      icon: Bug,
      cta: 'Log Bug',
      entityLabel: effectiveWorkspaceSlug ? 'work_item (Bug · scoped)' : 'aggregated bugs + SDP',
    },
  }[section];

  const SectionIcon = sectionMeta.icon;

  return (
    <div className="flex-1 min-h-0 flex flex-col" style={{ background: 'var(--bg-primary)' }}>
      {/* Header */}
      {isHomeCumulativeMyTasks && section === 'items' ? (
        <div
          className="px-3.5 py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
        >
          {/* Left cluster: Title + Status + Urgent P0 + Source */}
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <SectionIcon className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
            <h1 className="text-sm font-semibold whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>
              {unassignedOnly ? 'Unassigned' : 'My Tasks'}
            </h1>
            {savedBanner && (
              <span
                className="px-1.5 py-0.5 rounded text-xs whitespace-nowrap"
                style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {savedBanner}
              </span>
            )}
            <select
              aria-label="Filter by status"
              value={activeStatusFilter}
              onChange={(e) => {
                setPriorityQuickFilter('all');
                handleStatusFilterChange(e.target.value);
              }}
              className="px-2 py-1 rounded-md border text-xs cursor-pointer"
              style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              <option value="open">Open ({statusCounts.open.toLocaleString()})</option>
              <option value="all">All ({statusCounts.all.toLocaleString()})</option>
              <option value="ready">Ready ({statusCounts.ready.toLocaleString()})</option>
              <option value="in_progress">In Progress ({statusCounts.in_progress.toLocaleString()})</option>
              <option value="blocked">Blocked ({statusCounts.blocked.toLocaleString()})</option>
              <option value="done">Done ({statusCounts.done.toLocaleString()})</option>
            </select>
            {urgentCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  const activating = priorityQuickFilter !== 'p0';
                  setPriorityQuickFilter(activating ? 'p0' : 'all');
                  if (activating && activeStatusFilter !== 'open') handleStatusFilterChange('open');
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border text-xs font-medium whitespace-nowrap cursor-pointer transition-colors"
                style={
                  priorityQuickFilter === 'p0'
                    ? {
                        borderColor: 'var(--status-error)',
                        background: 'color-mix(in srgb, var(--status-error) 14%, transparent)',
                        color: 'var(--status-error)',
                      }
                    : {
                        borderColor: 'var(--border)',
                        background: 'var(--bg-secondary)',
                        color: 'var(--status-error)',
                      }
                }
                title="Show only Urgent P0, blocked, or due-today tasks"
              >
                <span>Urgent P0</span>
                <span>({urgentCount.toLocaleString()})</span>
              </button>
            )}
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              aria-label="Filter by source"
              className="px-2 py-1 rounded-md border text-xs max-w-35 cursor-pointer"
              style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              <option value="all">All sources</option>
              {availableSources.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
          </div>

          {/* Right cluster: View Switcher + New + Refresh */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div
              role="tablist"
              aria-label="My Tasks view mode"
              className="inline-flex items-center rounded-md border p-0.5 gap-0.5"
              style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
            >
              {[
                { key: 'kanban', label: 'Kanban', Icon: Columns3 },
                { key: 'list', label: 'List', Icon: List },
                { key: 'cards', label: 'Cards', Icon: LayoutGrid },
              ].map((opt) => {
                const active = myTasksViewMode === opt.key;
                const ViewIcon = opt.Icon;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleMyTasksViewModeChange(opt.key)}
                    title={`${opt.label} view`}
                    aria-label={`${opt.label} view`}
                    className="px-1.5 py-1 rounded text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                    style={{
                      background: active ? 'var(--accent-soft)' : 'transparent',
                      color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    <ViewIcon className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden xl:inline">{opt.label}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                setShowCreateForm((v) => !v);
                setSaveError('');
              }}
              className="px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1 cursor-pointer transition-opacity hover:opacity-90"
              style={{
                background: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading}
              title="Refresh tasks"
              aria-label="Refresh tasks"
              className="p-1.5 rounded-md border text-xs flex items-center justify-center cursor-pointer hover:opacity-80 disabled:opacity-50"
              style={{
                borderColor: 'var(--border)',
                background: 'var(--bg-secondary)',
                color: 'var(--text-secondary)',
              }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      ) : (
      <>
      <div
        className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <SectionIcon className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                {isHomeCumulativeMyTasks ? 'My Tasks' : `Backlog · ${sectionMeta.label}`}
              </h1>
              {section === 'items' && unassignedOnly && (
                <span
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium shrink-0"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <span>Unassigned</span>
                  {!isHomeCumulativeMyTasks && (
                    <button
                      type="button"
                      onClick={() => handleToggleAssigneeFilter('all')}
                      className="underline hover:opacity-80 cursor-pointer"
                    >
                      Show all
                    </button>
                  )}
                </span>
              )}
              {section === 'items' && assignedToMeOnly && (
                <span
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium shrink-0"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <span>{effectivePersonLabel ? `Assigned to ${effectivePersonLabel}` : 'Assigned to me'}</span>
                  {!isHomeCumulativeMyTasks && (
                    <button
                      type="button"
                      onClick={() => handleToggleAssigneeFilter('all')}
                      className="underline hover:opacity-80 cursor-pointer"
                    >
                      Show all
                    </button>
                  )}
                </span>
              )}
              {section === 'items' && selectedEpicSlug && selectedEpicSlug !== 'all' && (
                <span
                  className="px-2 py-0.5 rounded-full text-xs font-medium truncate max-w-65"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                  title={selectedEpicSlug === 'unassigned' ? 'Unassigned' : (epicNameBySlug.get(selectedEpicSlug) || selectedEpicSlug)}
                >
                  {selectedEpicSlug === 'unassigned'
                    ? 'Unassigned'
                    : (epicNameBySlug.get(selectedEpicSlug) || selectedEpicSlug)}
                </span>
              )}
              {savedBanner && (
                <span
                  className="px-1.5 py-0.5 rounded text-xs font-mono"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  {savedBanner}
                </span>
              )}
            </div>
            <p className="text-xs font-mono truncate" style={{ color: 'var(--text-muted)' }}>
              {isHomeCumulativeMyTasks
                ? unassignedOnly
                  ? `${pathname || '/collaboration/home/tasks'} · Cumulative unassigned tasks across all workspaces & products`
                  : `${pathname || '/collaboration/home/tasks'} · Cumulative tasks assigned to ${effectivePersonLabel || 'me'} across all workspaces & products`
                : `${pathname || '/collaboration/engineering/backlog'} · source: saas.entities (${sectionMeta.entityLabel})`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {section === 'items' && (
            <div
              className="px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1.5 text-xs font-medium"
              style={{
                background: (STATUS_META[activeStatusFilter] || STATUS_META.all).bg,
                borderColor: (STATUS_META[activeStatusFilter] || STATUS_META.all).border,
                color: (STATUS_META[activeStatusFilter] || STATUS_META.all).color,
              }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ background: (STATUS_META[activeStatusFilter] || STATUS_META.all).dot }}
              />
              <select
                aria-label="Filter by status"
                value={activeStatusFilter}
                onChange={(e) => handleStatusFilterChange(e.target.value)}
                className="bg-transparent border-0 outline-none text-xs font-medium cursor-pointer pr-1"
                style={{ color: 'inherit' }}
              >
                <option value="all" style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}>
                  Status: All ({statusCounts.all})
                </option>
                {activeStatusFilter === 'open' && (
                  <option value="open" style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}>
                    Status: Open ({statusCounts.open})
                  </option>
                )}
                <option value="ready" style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}>
                  Status: Ready ({statusCounts.ready})
                </option>
                <option value="in_progress" style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}>
                  Status: In Progress ({statusCounts.in_progress})
                </option>
                <option value="blocked" style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}>
                  Status: Blocked ({statusCounts.blocked})
                </option>
                <option value="done" style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}>
                  Status: Done ({statusCounts.done})
                </option>
              </select>
            </div>
          )}
          <span
            className="px-2 py-0.5 rounded text-xs font-mono"
            style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            {openSprint ? `${openSprintItemCount.toLocaleString()} cards` : `${visibleRows.length.toLocaleString()} items`}
          </span>
          <button
            type="button"
            onClick={() => {
              setShowCreateForm((v) => !v);
              setSaveError('');
            }}
            className="px-2 py-1 rounded border text-xs flex items-center gap-1 cursor-pointer hover:opacity-85"
            style={{
              borderColor: 'var(--border)',
              background: showCreateForm ? 'var(--accent-soft)' : 'var(--bg-secondary)',
              color: showCreateForm ? 'var(--accent)' : 'var(--text-primary)',
            }}
          >
            <Plus className="w-3 h-3" />
            <span>{sectionMeta.cta}</span>
          </button>
          {!effectiveWorkspaceSlug && (
            <button
              type="button"
              onClick={() => void handleSyncSdp()}
              disabled={syncingSdp}
              className="px-2 py-1 rounded border text-xs flex items-center gap-1 cursor-pointer hover:opacity-85"
              style={{
                borderColor: 'var(--border)',
                background: federationStatus?.sdp?.configured ? 'var(--accent-soft)' : 'var(--bg-secondary)',
                color: federationStatus?.sdp?.configured ? 'var(--accent)' : 'var(--text-primary)',
              }}
              title="Bubble pending tasks to SDP central backlog and disclose app_owner=cbdc tasks"
            >
              <ArrowUpRight className={`w-3 h-3 ${syncingSdp ? 'animate-pulse' : ''}`} />
              <span>{syncingSdp ? 'Syncing SDP...' : 'Sync SDP'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="px-2 py-1 rounded border text-xs flex items-center gap-1 cursor-pointer hover:opacity-80"
            style={{
              borderColor: 'var(--border)',
              background: 'var(--bg-secondary)',
              color: 'var(--text-primary)',
            }}
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Aggregation & SDP Federation Bar (Desktop) */}
      {(section === 'items' || section === 'bugs') && (
        <div
          className="hidden md:flex px-4 py-2 border-b flex-wrap items-center justify-between gap-2 text-xs shrink-0"
          style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="px-2 py-0.5 rounded font-mono inline-flex items-center gap-1"
              style={{ background: 'var(--bg-surface)', color: 'var(--accent)' }}
            >
              {effectiveWorkspaceSlug ? <Building2 className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
              <span>
                {effectiveWorkspaceSlug
                  ? `Workspace Scope: ${effectiveWorkspaceSlug} · Auto-bubbles to SDP`
                  : isHomeCumulativeMyTasks
                    ? unassignedOnly
                      ? 'Home Workspace · Cumulative Unassigned Tasks (All Workspaces & Products)'
                      : `Home Workspace · Cumulative Tasks Assigned to ${effectivePersonLabel || 'Me'} (All Workspaces & Products)`
                    : 'CloudBaud Parent Backlog · All Workspaces, Products & SDP (app_owner: cbdc)'}
              </span>
            </span>

            {!effectiveWorkspaceSlug && (
              <>
                {[
                  { key: 'all', label: `All (${originSummaryCounts.all})` },
                  { key: 'workspace', label: `Workspaces (${originSummaryCounts.workspace})` },
                  { key: 'product', label: `Products (${originSummaryCounts.product})` },
                  { key: 'local', label: `Root (${originSummaryCounts.local})` },
                  ...(!isHomeCumulativeMyTasks || originSummaryCounts.sdp_disclosed > 0 || originFilter === 'sdp_disclosed'
                    ? [{ key: 'sdp_disclosed', label: `SDP Disclosed (${originSummaryCounts.sdp_disclosed})` }]
                    : []),
                ].map((tab) => {
                  const active = originFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setOriginFilter(tab.key)}
                      className="px-2 py-0.5 rounded border text-xs cursor-pointer"
                      style={{
                        borderColor: active ? 'var(--accent)' : 'var(--border)',
                        background: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                        color: active ? 'var(--accent)' : 'var(--text-muted)',
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </>
            )}
          </div>

          {!effectiveWorkspaceSlug && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={appFilter}
                onChange={(e) => handleAppFilterChange(e.target.value)}
                aria-label="Filter by product"
                className="px-2 py-0.5 rounded border text-xs"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                <option value="all">All Products</option>
                {availableApps.map((a) => (
                  <option key={a.slug} value={a.slug}>
                    Product: {a.name}
                  </option>
                ))}
              </select>
              <select
                value={wsFilter}
                onChange={(e) => handleWsFilterChange(e.target.value)}
                aria-label="Filter by workspace"
                className="px-2 py-0.5 rounded border text-xs"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                <option value="all">All Workspaces</option>
                {availableWorkspaces.map((w) => (
                  <option key={w.slug} value={w.slug}>
                    Workspace: {w.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}
      </>
      )}

      {/* Compact Visual Summary Strip (Mobile < 768px) */}
      {(section === 'items' || section === 'bugs') && (
        <div
          className="md:hidden px-3 py-2 border-b flex items-center gap-3 shrink-0"
          style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
        >
          <div className="shrink-0 w-23">
            <MobileKpiRing
              value={statusCounts.done}
              max={Math.max(1, statusCounts.all)}
              centerText={`${Math.round((statusCounts.done / Math.max(1, statusCounts.all)) * 100)}%`}
              label="Done"
              tone="ok"
              size={44}
              className="p-1.5!"
            />
          </div>
          <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
            {[
              { key: 'all', label: 'All', count: statusCounts.all },
              { key: 'ready', label: 'Ready', count: statusCounts.ready },
              { key: 'in_progress', label: 'In Progress', count: statusCounts.in_progress },
              { key: 'blocked', label: 'Blocked', count: statusCounts.blocked },
              { key: 'done', label: 'Done', count: statusCounts.done },
            ].map((st) => {
              const active = activeStatusFilter === st.key;
              const meta = STATUS_META[st.key] || STATUS_META.ready;
              return (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => handleStatusFilterChange(st.key)}
                  className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-[11px] font-semibold cursor-pointer"
                  style={{
                    borderColor: active ? meta.border : 'var(--border)',
                    background: active ? meta.bg : 'var(--bg-surface)',
                    color: active ? meta.color : 'var(--text-primary)',
                  }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ background: meta.dot }}
                  />
                  <span>{st.label}</span>
                  <span className="font-mono opacity-80">{st.count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {(loadError || saveError) && (
        <div className="px-4 pt-3 shrink-0 space-y-2">
          {loadError && <CopyableError message={`Failed to load Backlog primitives: ${loadError}`} />}
          {saveError && <CopyableError message={saveError} onDismiss={() => setSaveError('')} />}
        </div>
      )}

      {/* Inline Creation Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreate}
          className="p-4 border-b space-y-3 shrink-0"
          style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              {sectionMeta.cta}
            </div>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="p-1 rounded cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Close form"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {(section === 'items' || section === 'bugs') && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 text-xs">
              <label className="space-y-1 md:col-span-2">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Title *
                </span>
                <input
                  type="text"
                  required
                  value={itemForm.title}
                  onChange={(e) => setItemForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder={section === 'bugs' ? 'Bug summary' : 'Work item summary'}
                  className="w-full px-2 py-1 rounded border text-xs"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Type
                </span>
                <select
                  value={section === 'bugs' ? 'Bug' : itemForm.item_type}
                  disabled={section === 'bugs'}
                  onChange={(e) => setItemForm((f) => ({ ...f, item_type: e.target.value }))}
                  className="w-full px-2 py-1 rounded border text-xs"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  {WORK_ITEM_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Priority
                </span>
                <select
                  value={itemForm.priority}
                  onChange={(e) => setItemForm((f) => ({ ...f, priority: e.target.value }))}
                  className="w-full px-2 py-1 rounded border text-xs font-mono"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Status
                </span>
                <select
                  value={itemForm.item_status}
                  onChange={(e) => setItemForm((f) => ({ ...f, item_status: e.target.value }))}
                  className="w-full px-2 py-1 rounded border text-xs"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  {WORK_ITEM_STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Sprint
                </span>
                <select
                  value={itemForm.sprint_slug}
                  onChange={(e) => setItemForm((f) => ({ ...f, sprint_slug: e.target.value }))}
                  className="w-full px-2 py-1 rounded border text-xs"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  <option value="">Backlog (unassigned)</option>
                  {sprints.map((sp) => (
                    <option key={sp.id} value={sp.slug}>
                      {sp.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Epic / Milestone
                </span>
                <select
                  value={itemForm.epic_slug}
                  onChange={(e) => setItemForm((f) => ({ ...f, epic_slug: e.target.value }))}
                  className="w-full px-2 py-1 rounded border text-xs"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  <option value="">None</option>
                  {epicCatalog.catalog.map((em) => (
                    <option key={em.id} value={em.slug}>
                      {em.name || em.slug}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Story Points
                </span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={itemForm.story_points}
                  onChange={(e) => setItemForm((f) => ({ ...f, story_points: e.target.value }))}
                  placeholder="3"
                  className="w-full px-2 py-1 rounded border text-xs font-mono"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Workspace / Site
                </span>
                <select
                  value={effectiveWorkspaceSlug || itemForm.workspace_slug}
                  disabled={Boolean(effectiveWorkspaceSlug)}
                  onChange={(e) => setItemForm((f) => ({ ...f, workspace_slug: e.target.value }))}
                  className="w-full px-2 py-1 rounded border text-xs"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  <option value="">CloudBaud Root (Global)</option>
                  {availableWorkspaces.map((ws) => (
                    <option key={ws.slug} value={ws.slug}>
                      {ws.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  App Owner (cbdc = Parent Disclosure)
                </span>
                <input
                  type="text"
                  value={itemForm.app_owner}
                  onChange={(e) => setItemForm((f) => ({ ...f, app_owner: e.target.value }))}
                  placeholder="cbdc"
                  className="w-full px-2 py-1 rounded border text-xs font-mono"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1 md:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--text-muted)' }}>Assignee</span>
                  <span className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                    {createTaskWsLabel}
                  </span>
                </div>
                <select
                  aria-label="Select assignee"
                  value={
                    createTaskAssignees.find(
                      (p) =>
                        (itemForm.assignee_email && p.email === String(itemForm.assignee_email).toLowerCase()) ||
                        (itemForm.assignee && normalizeAssigneeName(p.name) === normalizeAssigneeName(itemForm.assignee))
                    )?.key || ''
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) {
                      setItemForm((f) => ({ ...f, assignee: '', assignee_email: '' }));
                      return;
                    }
                    const person = createTaskAssignees.find((p) => p.key === val);
                    if (person) {
                      setItemForm((f) => ({
                        ...f,
                        assignee: person.name || person.email,
                        assignee_email: person.email || '',
                      }));
                    }
                  }}
                  className="w-full px-2 py-1 rounded border text-xs"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  <option value="">Unassigned</option>
                  {createTaskAssignees.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 md:col-span-2">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Description
                </span>
                <input
                  type="text"
                  value={itemForm.description}
                  onChange={(e) => setItemForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Acceptance criteria or notes"
                  className="w-full px-2 py-1 rounded border text-xs"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
            </div>
          )}

          {section === 'sprints' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Sprint Name *
                </span>
                <input
                  type="text"
                  required
                  value={sprintForm.name}
                  onChange={(e) => setSprintForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Sprint 2026-12 Wed–Tue"
                  className="w-full px-2 py-1 rounded border text-xs"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Start Date
                </span>
                <input
                  type="date"
                  value={sprintForm.start_date}
                  onChange={(e) => setSprintForm((f) => ({ ...f, start_date: e.target.value }))}
                  className="w-full px-2 py-1 rounded border text-xs font-mono"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  End Date
                </span>
                <input
                  type="date"
                  value={sprintForm.end_date}
                  onChange={(e) => setSprintForm((f) => ({ ...f, end_date: e.target.value }))}
                  className="w-full px-2 py-1 rounded border text-xs font-mono"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Status
                </span>
                <select
                  value={sprintForm.sprint_status}
                  onChange={(e) => setSprintForm((f) => ({ ...f, sprint_status: e.target.value }))}
                  className="w-full px-2 py-1 rounded border text-xs"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  {SPRINT_STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Cadence
                </span>
                <input
                  type="text"
                  value={sprintForm.cadence}
                  onChange={(e) => setSprintForm((f) => ({ ...f, cadence: e.target.value }))}
                  className="w-full px-2 py-1 rounded border text-xs"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Sprint Goal
                </span>
                <input
                  type="text"
                  value={sprintForm.goal}
                  onChange={(e) => setSprintForm((f) => ({ ...f, goal: e.target.value }))}
                  placeholder="Key deliverable for this sprint"
                  className="w-full px-2 py-1 rounded border text-xs"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
            </div>
          )}

          {section === 'epics' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Epic Title *
                </span>
                <input
                  type="text"
                  required
                  value={epicForm.title}
                  onChange={(e) => setEpicForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Epic name"
                  className="w-full px-2 py-1 rounded border text-xs"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Status
                </span>
                <select
                  value={epicForm.epic_status}
                  onChange={(e) => setEpicForm((f) => ({ ...f, epic_status: e.target.value }))}
                  className="w-full px-2 py-1 rounded border text-xs"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  {EPIC_STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Target Date
                </span>
                <input
                  type="date"
                  value={epicForm.target_date}
                  onChange={(e) => setEpicForm((f) => ({ ...f, target_date: e.target.value }))}
                  className="w-full px-2 py-1 rounded border text-xs font-mono"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Owner
                </span>
                <input
                  type="text"
                  value={epicForm.owner}
                  onChange={(e) => setEpicForm((f) => ({ ...f, owner: e.target.value }))}
                  className="w-full px-2 py-1 rounded border text-xs"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1 md:col-span-2">
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Description
                </span>
                <input
                  type="text"
                  value={epicForm.description}
                  onChange={(e) => setEpicForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Scope & outcomes"
                  className="w-full px-2 py-1 rounded border text-xs"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-2.5 py-1 rounded border text-xs cursor-pointer"
              style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-3 py-1 rounded text-xs font-medium cursor-pointer"
              style={{ background: 'var(--accent)', color: 'var(--bg-primary)' }}
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      )}

      {/* Sprint Colored Kanban Board (when a sprint is clicked) */}
      {openSprint ? (
        <SprintKanbanBoard
          sprint={openSprint}
          workItems={workItems}
          availableSprints={filter === 'active' ? visibleRows : []}
          onSelectSprint={(id) => setOpenSprintId(id)}
          onBack={handleCloseSprintBoard}
          onMoveItem={handleKanbanMoveItem}
          onCreateItem={handleKanbanCreateItem}
          assignablePeople={mergedAssignablePeople}
          onAssignItem={handleAssignItem}
        />
      ) : (
      /* Main Split View */
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div
          className={
            isHomeCumulativeMyTasks && section === 'items' && myTasksViewMode === 'kanban'
              ? `${selectedRow ? 'hidden md:flex' : 'flex flex-col'} flex-1 min-w-0 min-h-0 overflow-y-auto md:overflow-hidden md:flex-col`
              : `${selectedRow ? 'hidden md:block' : 'block'} flex-1 min-w-0 overflow-auto`
          }
        >
          {loading && visibleRows.length === 0 ? (
            <div className="p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
              Loading {sectionMeta.label} from Spoke saas.entities...
            </div>
          ) : visibleRows.length === 0 ? (
            <div className="p-4 text-xs space-y-2" style={{ color: 'var(--text-muted)' }}>
              {unassignedOnly ? (
                <div>
                  No unassigned tasks
                  {activeStatusFilter !== 'all' ? (
                    <> with status <span className="font-mono">{activeStatusFilter}</span></>
                  ) : null}{' '}
                  in <span className="font-mono">saas.entities</span>.
                </div>
              ) : assignedToMeOnly ? (
                <div>
                  No tasks assigned to <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{effectivePersonLabel || 'you'}</span>
                  {activeStatusFilter !== 'all' ? (
                    <> with status <span className="font-mono">{activeStatusFilter}</span></>
                  ) : null}{' '}
                  in <span className="font-mono">saas.entities</span>.
                </div>
              ) : (
                <div>
                  No {sectionMeta.label.toLowerCase()} matching filter <span className="font-mono">{filter}</span> in{' '}
                  <span className="font-mono">saas.entities</span>.
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {assignedToMeOnly && !isHomeCumulativeMyTasks && (
                  <button
                    type="button"
                    onClick={() => handleToggleAssigneeFilter('all')}
                    className="px-2.5 py-1 rounded border text-xs inline-flex items-center gap-1 cursor-pointer"
                    style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
                  >
                    <span>Show all team tasks</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowCreateForm(true)}
                  className="px-2.5 py-1 rounded border text-xs inline-flex items-center gap-1 cursor-pointer"
                  style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)', color: 'var(--accent)' }}
                >
                  <Plus className="w-3 h-3" />
                  <span>{sectionMeta.cta}</span>
                </button>
              </div>
            </div>
          ) : isHomeCumulativeMyTasks && section === 'items' && myTasksViewMode === 'kanban' ? (
            <MyTasksKanbanView
              items={kanbanRows}
              selectedId={selectedId}
              saving={saving}
              todayIso={todayIso}
              getRowDisplay={getRowDisplay}
              onSelect={(id) => setSelectedId(id)}
              onMoveStatus={(row, nextStatus) =>
                void handleQuickPatch(row, buildStatusPatch(row, nextStatus))
              }
              onToggleDone={(row, isDone) =>
                void handleQuickPatch(row, buildStatusPatch(row, isDone ? 'ready' : 'done'))
              }
            />
          ) : isHomeCumulativeMyTasks && section === 'items' && myTasksViewMode === 'cards' ? (
            <MyTasksCardView
              groups={groupedMyTasks}
              collapsedGroups={collapsedGroups}
              onToggleGroup={toggleGroupCollapsed}
              selectedId={selectedId}
              saving={saving}
              todayIso={todayIso}
              getRowDisplay={getRowDisplay}
              onSelect={(id) => setSelectedId(id)}
              onToggleDone={(row, isDone) =>
                void handleQuickPatch(row, buildStatusPatch(row, isDone ? 'ready' : 'done'))
              }
              onCycleStatus={cycleTaskStatus}
              statusMeta={STATUS_META}
            />
          ) : isHomeCumulativeMyTasks && section === 'items' ? (
            <div className="pb-12">
              {groupedMyTasks.map((group) => {
                const isCollapsed = Boolean(collapsedGroups[group.key]);
                return (
                  <div key={group.key}>
                    <button
                      type="button"
                      onClick={() => toggleGroupCollapsed(group.key)}
                      className="w-full px-4 py-2 border-b flex items-center justify-between gap-2 text-left cursor-pointer"
                      style={{
                        background: 'var(--bg-secondary)',
                        borderColor: 'var(--border)',
                      }}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {isCollapsed ? (
                          <ChevronRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                        )}
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: group.dot }}
                        />
                        <span className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                          {group.label}
                        </span>
                      </div>
                      <span
                        className="px-1.5 py-0.5 rounded text-xs font-medium shrink-0"
                        style={{ background: 'var(--bg-surface)', color: 'var(--text-muted)' }}
                      >
                        {group.items.length.toLocaleString()}
                      </span>
                    </button>

                    {!isCollapsed && (
                      <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                        {group.items.map((row) => {
                          const rd = row.data || {};
                          const isSel = selectedRow?.id === row.id;
                          const normSt = normalizeWorkItemStatus(rd.item_status || row.status);
                          const isDone = normSt === 'done';
                          const stMeta = STATUS_META[normSt] || STATUS_META.ready;
                          const prio = String(rd.priority || 'P2').toUpperCase();
                          const prioStyle =
                            prio === 'P0'
                              ? {
                                  color: 'var(--status-error)',
                                  background: 'color-mix(in srgb, var(--status-error) 14%, transparent)',
                                  borderColor: 'color-mix(in srgb, var(--status-error) 35%, transparent)',
                                }
                              : prio === 'P1'
                                ? {
                                    color: 'var(--status-warn)',
                                    background: 'color-mix(in srgb, var(--status-warn) 14%, transparent)',
                                    borderColor: 'color-mix(in srgb, var(--status-warn) 35%, transparent)',
                                  }
                                : {
                                    color: 'var(--text-muted)',
                                    background: 'var(--bg-secondary)',
                                    borderColor: 'var(--border)',
                                  };
                          const disp = getRowDisplay(row);
                          const dueIso = extractTaskDueIso(rd);
                          const dueMeta = formatShortDueLabel(dueIso, todayIso);
                          const dueStyle =
                            dueMeta?.tone === 'error'
                              ? {
                                  color: 'var(--status-error)',
                                  background: 'color-mix(in srgb, var(--status-error) 12%, transparent)',
                                }
                              : dueMeta?.tone === 'warn'
                                ? {
                                    color: 'var(--status-warn)',
                                    background: 'color-mix(in srgb, var(--status-warn) 12%, transparent)',
                                  }
                                : {
                                    color: 'var(--text-muted)',
                                    background: 'var(--bg-secondary)',
                                  };

                          return (
                            <div
                              key={row.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => setSelectedId(row.id)}
                              onKeyDown={(e) => {
                                if (e.target !== e.currentTarget) return;
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setSelectedId(row.id);
                                }
                              }}
                              className="w-full px-4 py-2.5 flex items-center gap-3 cursor-pointer transition-colors"
                              style={{
                                background: isSel ? 'var(--accent-soft)' : 'var(--bg-surface)',
                                color: 'var(--text-primary)',
                              }}
                              onMouseEnter={(e) => {
                                if (!isSel) e.currentTarget.style.background = 'var(--bg-elevated)';
                              }}
                              onMouseLeave={(e) => {
                                if (!isSel) e.currentTarget.style.background = 'var(--bg-surface)';
                              }}
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleQuickPatch(row, buildStatusPatch(row, isDone ? 'ready' : 'done'));
                                }}
                                disabled={saving}
                                title={isDone ? 'Reopen task' : 'Mark done'}
                                aria-label={isDone ? `Reopen ${disp.title}` : `Mark ${disp.title} done`}
                                className="p-0.5 rounded-full shrink-0 cursor-pointer transition-opacity hover:opacity-80 disabled:opacity-50"
                                style={{ color: isDone ? 'var(--status-ok)' : 'var(--text-muted)' }}
                              >
                                {isDone ? <CheckCircle2 className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
                              </button>

                              <span
                                className="px-1.5 py-0.5 rounded border text-xs font-semibold shrink-0"
                                style={prioStyle}
                              >
                                {prio}
                              </span>

                              <span
                                className={`flex-1 min-w-0 text-[13px] font-medium truncate ${isDone ? 'line-through opacity-65' : ''}`}
                                style={{ color: isDone ? 'var(--text-muted)' : 'var(--text-primary)' }}
                              >
                                {disp.title}
                              </span>

                              <div className="flex items-center gap-2 shrink-0">
                                {dueMeta && (
                                  <span
                                    className="hidden sm:inline-flex px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap"
                                    style={dueStyle}
                                  >
                                    {dueMeta.label}
                                  </span>
                                )}
                                <span
                                  className="hidden sm:inline-flex px-2 py-0.5 rounded border text-xs max-w-40 truncate"
                                  style={{
                                    background: 'var(--bg-secondary)',
                                    borderColor: 'var(--border)',
                                    color: 'var(--text-secondary)',
                                  }}
                                  title={disp.sourceTag}
                                >
                                  {disp.sourceTag}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    cycleTaskStatus(row);
                                  }}
                                  disabled={saving}
                                  title="Click to cycle status (Ready → In Progress → Blocked)"
                                  className="px-2 py-0.5 rounded-full border inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer hover:opacity-85 disabled:opacity-50 shrink-0"
                                  style={{
                                    background: stMeta.bg,
                                    borderColor: stMeta.border,
                                    color: stMeta.color,
                                  }}
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full shrink-0"
                                    style={{ background: stMeta.dot }}
                                  />
                                  <span>{stMeta.label}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
              {visibleRows.map((row) => {
                const rd = row.data || {};
                const isSel = selectedRow?.id === row.id;
                const badgeLeft =
                  row.entity_type === 'milestone'
                    ? 'milestone'
                    : row.entity_type === 'epic'
                      ? 'epic'
                      : row.entity_type === 'sprint'
                        ? 'sprint'
                        : rd.item_type || 'work_item';
                const subtitle =
                  row.entity_type === 'sprint'
                    ? `${rd.start_date || 'TBD'} → ${rd.end_date || 'TBD'} · ${rd.cadence || ''}`
                    : row.entity_type === 'milestone'
                      ? `Contract ${rd.contract_number || '—'} · Seq ${rd.sequence ?? '—'} · ${rd.gate || 'Milestone'}`
                      : row.entity_type === 'epic'
                        ? `${rd.owner || 'Unassigned'} · Target ${rd.target_date || 'TBD'}`
                        : [rd.priority, rd.sprint_slug || 'Backlog']
                            .filter(Boolean)
                            .join(' · ');
                const statusText =
                  TASK_ENTITY_TYPES.has(row.entity_type)
                    ? rd.item_status || row.status
                    : row.entity_type === 'sprint'
                      ? rd.sprint_status || row.status
                      : row.entity_type === 'epic'
                        ? rd.epic_status || row.status
                        : row.status;
                const isTaskRow = TASK_ENTITY_TYPES.has(row.entity_type);
                const sourceAppSlugLower = String(rd.source_app_slug || row.app_slug || 'cloudbaud').trim().toLowerCase();
                const showProductBadge =
                  isTaskRow &&
                  (rd.origin_layer === 'product' || (sourceAppSlugLower && sourceAppSlugLower !== 'cloudbaud'));
                const productBadge = showProductBadge
                  ? rd.source_app_name || sourceAppSlugLower
                  : null;
                const workspaceBadge =
                  isTaskRow && rd.source_workspace_slug
                    ? rd.source_workspace_name || rd.source_workspace_slug
                    : null;
                const originBadge =
                  isTaskRow && rd.origin_layer === 'sdp_disclosed'
                    ? `SDP · ${rd.source_app_slug || 'child'}`
                    : null;

                const rowAssignees = isTaskRow ? getAssigneesForRow(row) : [];
                const rowAssigneeKey = isTaskRow ? resolveAssigneeOptionKey(row, rowAssignees) : '';
                const rowHasCustomAssignee = rowAssigneeKey.startsWith('custom:');

                return (
                  <div
                    key={row.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setSelectedId(row.id);
                      if (row.entity_type === 'sprint') {
                        setOpenSprintId(row.id);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedId(row.id);
                        if (row.entity_type === 'sprint') {
                          setOpenSprintId(row.id);
                        }
                      }
                    }}
                    className="w-full text-left cursor-pointer transition-colors"
                    style={{
                      background: isSel ? 'var(--accent-soft)' : 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {/* Mobile Visual Card (< 768px) */}
                    {(() => {
                      const normSt = isTaskRow ? normalizeWorkItemStatus(statusText) : 'ready';
                      const stMeta = STATUS_META[normSt] || STATUS_META.ready;
                      return (
                        <div className="md:hidden relative px-3.5 py-3 flex items-center gap-3">
                          <span
                            className="w-1 self-stretch rounded-full shrink-0"
                            style={{ background: isTaskRow ? stMeta.dot : 'var(--accent)' }}
                          />
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold shrink-0"
                                style={{ background: 'var(--bg-secondary)', color: 'var(--accent)' }}
                              >
                                {rd.priority || badgeLeft}
                              </span>
                              <span className="text-[13px] font-semibold truncate">
                                {row.name || row.slug}
                              </span>
                            </div>
                            {(productBadge || workspaceBadge || originBadge || isTaskRow) && (
                              <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-mono">
                                {productBadge && (
                                  <span
                                    className="px-1.5 py-0.5 rounded truncate max-w-35"
                                    style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                                  >
                                    {productBadge}
                                  </span>
                                )}
                                {workspaceBadge && (
                                  <span
                                    className="px-1.5 py-0.5 rounded truncate max-w-40"
                                    style={{ background: 'var(--bg-secondary)', color: 'var(--text-muted)' }}
                                  >
                                    {workspaceBadge}
                                  </span>
                                )}
                                {originBadge && (
                                  <span
                                    className="px-1.5 py-0.5 rounded truncate max-w-35"
                                    style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                                  >
                                    {originBadge}
                                  </span>
                                )}
                                {isTaskRow && (
                                  <select
                                    aria-label={`Assign ${row.name || row.slug}`}
                                    value={rowAssigneeKey}
                                    disabled={saving}
                                    onClick={(e) => e.stopPropagation()}
                                    onKeyDown={(e) => e.stopPropagation()}
                                    onFocus={() => void ensureWorkspaceAssignees(getTaskWsSlugForRow(row))}
                                    onChange={(e) => void handleAssignItem(row, e.target.value, rowAssignees)}
                                    className="px-1.5 py-0.5 rounded border text-[10px] font-sans max-w-38.75 cursor-pointer"
                                    style={{
                                      background: 'var(--bg-secondary)',
                                      borderColor: 'var(--border)',
                                      color: rowAssigneeKey ? 'var(--text-primary)' : 'var(--text-muted)',
                                    }}
                                  >
                                    <option value="">Unassigned</option>
                                    {rowAssignees.map((p) => (
                                      <option key={p.key} value={p.key}>
                                        {p.shortLabel || p.name || p.email}
                                      </option>
                                    ))}
                                    {rowHasCustomAssignee && (
                                      <option value={rowAssigneeKey} disabled>
                                        {rowAssigneeKey.slice(7)} (Not in workspace)
                                      </option>
                                    )}
                                  </select>
                                )}
                              </div>
                            )}
                          </div>
                          <span
                            className="px-2 py-0.5 rounded-full border inline-flex items-center gap-1 text-[10px] font-semibold shrink-0"
                            style={
                              isTaskRow
                                ? {
                                    background: stMeta.bg,
                                    borderColor: stMeta.border,
                                    color: stMeta.color,
                                  }
                                : {
                                    background: 'var(--bg-secondary)',
                                    borderColor: 'var(--border)',
                                    color: 'var(--text-muted)',
                                  }
                            }
                          >
                            {isTaskRow && (
                              <span
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{ background: stMeta.dot }}
                              />
                            )}
                            <span>{isTaskRow ? stMeta.label : statusText}</span>
                          </span>
                        </div>
                      );
                    })()}

                    {/* Desktop Row (>= 768px — untouched) */}
                    <div className="hidden md:flex px-4 py-2.5 items-center justify-between gap-3 text-xs">
                    <div className="min-w-0 flex items-center gap-2.5">
                      <span
                        className="px-1.5 py-0.5 rounded font-mono shrink-0"
                        style={{ background: 'var(--bg-secondary)', color: 'var(--accent)' }}
                      >
                        {badgeLeft}
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{row.name || row.slug}</div>
                        <div className="truncate" style={{ color: 'var(--text-muted)' }}>
                          {subtitle}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {productBadge && (
                        <span
                          className="px-1.5 py-0.5 rounded font-mono"
                          style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                        >
                          Product: {productBadge}
                        </span>
                      )}
                      {workspaceBadge && (
                        <span
                          className="px-1.5 py-0.5 rounded font-mono"
                          style={{ background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                        >
                          ws: {workspaceBadge}
                        </span>
                      )}
                      {originBadge && (
                        <span
                          className="px-1.5 py-0.5 rounded font-mono"
                          style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                        >
                          {originBadge}
                        </span>
                      )}
                      {isTaskRow && (
                        <select
                          aria-label={`Assign ${row.name || row.slug}`}
                          value={rowAssigneeKey}
                          disabled={saving}
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                          onFocus={() => void ensureWorkspaceAssignees(getTaskWsSlugForRow(row))}
                          onChange={(e) => void handleAssignItem(row, e.target.value, rowAssignees)}
                          className="h-6 px-1.5 rounded border text-[11px] max-w-41.25 cursor-pointer"
                          style={{
                            background: 'var(--bg-secondary)',
                            borderColor: 'var(--border)',
                            color: rowAssigneeKey ? 'var(--text-primary)' : 'var(--text-muted)',
                          }}
                          title="Assign or reassign within this workspace"
                        >
                          <option value="">Unassigned</option>
                          {rowAssignees.map((p) => (
                            <option key={p.key} value={p.key}>
                              {p.shortLabel || p.name || p.email}
                            </option>
                          ))}
                          {rowHasCustomAssignee && (
                            <option value={rowAssigneeKey} disabled>
                              {rowAssigneeKey.slice(7)} (Not in workspace)
                            </option>
                          )}
                        </select>
                      )}
                      {isTaskRow && (
                        <span
                          className="px-1.5 py-0.5 rounded font-mono"
                          style={{ background: 'var(--bg-secondary)', color: 'var(--text-muted)' }}
                        >
                          {sdpSyncLabel(row)}
                        </span>
                      )}
                      {rd.story_points !== undefined && rd.story_points !== null && (
                        <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                          {rd.story_points} pts
                        </span>
                      )}
                      {(() => {
                        if (isTaskRow) {
                          const normSt = normalizeWorkItemStatus(statusText);
                          const stMeta = STATUS_META[normSt] || STATUS_META.ready;
                          return (
                            <span
                              className="px-2 py-0.5 rounded-full border inline-flex items-center gap-1 text-[11px] font-medium"
                              style={{
                                background: stMeta.bg,
                                borderColor: stMeta.border,
                                color: stMeta.color,
                              }}
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{ background: stMeta.dot }}
                              />
                              <span>{stMeta.label}</span>
                            </span>
                          );
                        }
                        return (
                          <span
                            className="px-1.5 py-0.5 rounded font-mono"
                            style={{ background: 'var(--bg-secondary)', color: 'var(--text-muted)' }}
                          >
                            {statusText}
                          </span>
                        );
                      })()}
                    </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Inline Inspector */}
        {selectedRow && (
          <div
            className="w-full md:w-96 shrink-0 md:border-l flex flex-col overflow-hidden"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
          >
            <div
              className="px-3.5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0"
              style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                  {TASK_ENTITY_TYPES.has(selectedRow.entity_type)
                    ? getRowDisplay(selectedRow).title
                    : selectedRow.name || selectedRow.slug}
                </div>
                <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                  {TASK_ENTITY_TYPES.has(selectedRow.entity_type)
                    ? getRowDisplay(selectedRow).sourceTag
                    : `${selectedRow.entity_type} · ${selectedRow.slug}`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="p-1 rounded cursor-pointer shrink-0"
                style={{ color: 'var(--text-muted)' }}
                aria-label="Close inspector"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-3.5 flex-1 overflow-auto space-y-3 text-xs">
              {TASK_ENTITY_TYPES.has(selectedRow.entity_type) && (
                <>
                  {/* Quick Actions */}
                  {(() => {
                    const selSt = normalizeWorkItemStatus(selectedRow.data?.item_status || selectedRow.status);
                    const selDone = selSt === 'done';
                    return (
                      <div className="flex flex-wrap items-center gap-1.5 pb-1">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleQuickPatch(selectedRow, buildStatusPatch(selectedRow, selDone ? 'ready' : 'done'))}
                          className="px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          style={
                            selDone
                              ? { background: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border)' }
                              : { background: 'var(--accent)', color: 'var(--accent-fg)' }
                          }
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{selDone ? 'Reopen' : 'Mark Done'}</span>
                        </button>
                        {!selDone && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleQuickPatch(selectedRow, buildStatusPatch(selectedRow, selSt === 'in_progress' ? 'ready' : 'in_progress'))}
                            className="px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer disabled:opacity-50"
                            style={{
                              borderColor: selSt === 'in_progress' ? 'var(--accent)' : 'var(--border)',
                              background: selSt === 'in_progress' ? 'var(--accent-soft)' : 'var(--bg-secondary)',
                              color: selSt === 'in_progress' ? 'var(--accent)' : 'var(--text-secondary)',
                            }}
                          >
                            {selSt === 'in_progress' ? 'Pause' : 'Start'}
                          </button>
                        )}
                        {!selDone && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleQuickPatch(selectedRow, buildStatusPatch(selectedRow, selSt === 'blocked' ? 'ready' : 'blocked'))}
                            className="px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer disabled:opacity-50"
                            style={{
                              borderColor: selSt === 'blocked' ? 'var(--status-error)' : 'var(--border)',
                              background: selSt === 'blocked' ? 'color-mix(in srgb, var(--status-error) 12%, transparent)' : 'var(--bg-secondary)',
                              color: selSt === 'blocked' ? 'var(--status-error)' : 'var(--text-secondary)',
                            }}
                          >
                            {selSt === 'blocked' ? 'Unblock' : 'Flag Blocked'}
                          </button>
                        )}
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="block" style={{ color: 'var(--text-muted)' }}>
                        Status
                      </span>
                      <select
                        value={selectedRow.data?.item_status || 'ready'}
                        disabled={saving}
                        onChange={(e) => void handleQuickPatch(selectedRow, buildStatusPatch(selectedRow, e.target.value))}
                        className="w-full px-2 py-1 rounded border text-xs"
                        style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      >
                        {WORK_ITEM_STATUSES.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="block" style={{ color: 'var(--text-muted)' }}>
                        Priority
                      </span>
                      <select
                        value={selectedRow.data?.priority || 'P1'}
                        disabled={saving}
                        onChange={(e) => void handleQuickPatch(selectedRow, { priority: e.target.value })}
                        className="w-full px-2 py-1 rounded border text-xs font-mono"
                        style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      >
                        {PRIORITIES.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="block" style={{ color: 'var(--text-muted)' }}>
                      Due Date
                    </span>
                    <input
                      type="date"
                      value={extractTaskDueIso(selectedRow.data) || ''}
                      disabled={saving}
                      onChange={(e) => void handleQuickPatch(selectedRow, { due_date: e.target.value || null })}
                      className="w-full px-2 py-1 rounded border text-xs"
                      style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                    />
                  </label>

                  <div>
                    <div
                      className="py-1.5 space-y-1.5 text-xs border-b"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="backlog-inspector-assignee-select" className="shrink-0" style={{ color: 'var(--text-muted)' }}>
                          Assignee
                        </label>
                        <span
                          className="px-1.5 py-0.5 rounded border text-xs truncate max-w-45"
                          style={{
                            background: 'var(--bg-secondary)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-secondary)',
                          }}
                          title={selectedTaskWsLabel}
                        >
                          {selectedTaskWsLabel}
                        </span>
                      </div>
                      {(() => {
                        const selAssignKey = resolveAssigneeOptionKey(selectedRow, selectedTaskAssignees);
                        const isLegacyExternal = selAssignKey.startsWith('custom:');
                        const isLoadingList = Boolean(selectedTaskAssigneesEntry?.loading && !selectedTaskAssigneesEntry?.loaded);
                        return (
                          <select
                            id="backlog-inspector-assignee-select"
                            value={selAssignKey}
                            disabled={saving || isLoadingList}
                            onChange={(e) => {
                              const val = e.target.value;
                              void handleAssignItem(selectedRow, val, selectedTaskAssignees);
                            }}
                            className="w-full px-2 py-1.5 rounded border text-xs cursor-pointer disabled:opacity-60"
                            style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                          >
                            <option value="">
                              {isLoadingList ? 'Loading workspace members...' : 'Unassigned'}
                            </option>
                            {selectedTaskAssignees.map((p) => (
                              <option key={p.key} value={p.key}>
                                {p.label}
                              </option>
                            ))}
                            {isLegacyExternal && (
                              <option value={selAssignKey} disabled>
                                {selAssignKey.slice(7)} (Not in this workspace)
                              </option>
                            )}
                          </select>
                        );
                      })()}
                      <div className="flex items-center justify-between gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                        <span className="truncate">Only members of {selectedTaskWsLabel} can be assigned.</span>
                        <Link
                          to={selectedTaskWsSlug ? `/collaboration/${selectedTaskWsSlug}` : '/collaboration/directory'}
                          className="shrink-0 hover:underline font-medium"
                          style={{ color: 'var(--accent)' }}
                        >
                          Manage members
                        </Link>
                      </div>
                    </div>

                    {selectedRow.data?.description && (
                      <div className="py-2.5 space-y-1 border-b" style={{ borderColor: 'var(--border)' }}>
                        <div style={{ color: 'var(--text-muted)' }}>Description</div>
                        <p className="text-xs leading-relaxed whitespace-pre-wrap select-text" style={{ color: 'var(--text-primary)' }}>
                          {String(selectedRow.data.description)}
                        </p>
                      </div>
                    )}

                    <DetailRow
                      label="Source / Workspace"
                      value={
                        selectedRow.data?.source_workspace_name ||
                        getRowDisplay(selectedRow).sourceTag ||
                        'CloudBaud Root'
                      }
                    />

                    <details className="mt-2 rounded border" style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}>
                      <summary
                        className="px-2.5 py-1.5 cursor-pointer text-xs font-medium select-none"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Technical details
                      </summary>
                      <div className="px-2.5 pb-1.5">
                        <DetailRow label="Type" value={selectedRow.data?.item_type} />
                        <DetailRow label="Sprint" value={selectedRow.data?.sprint_slug || 'Backlog'} />
                        <DetailRow
                          label="Epic / Milestone"
                          value={
                            selectedRow.data?.epic_slug
                              ? epicNameBySlug.get(String(selectedRow.data.epic_slug).toLowerCase()) ||
                                selectedRow.data.epic_slug
                              : null
                          }
                        />
                        <DetailRow label="Story Points" value={selectedRow.data?.story_points} />
                        <DetailRow
                          label="Source App"
                          value={
                            selectedRow.data?.source_app_domain
                              ? `${selectedRow.data?.source_app_name || selectedRow.data?.source_app_slug} (${selectedRow.data.source_app_domain})`
                              : selectedRow.data?.source_app_name || selectedRow.data?.source_app_slug
                          }
                        />
                        <DetailRow label="App Owner" value={selectedRow.data?.app_owner || 'cbdc'} />
                        <DetailRow label="Origin Layer" value={selectedRow.data?.origin_layer} />
                        <DetailRow label="Entity Type" value={selectedRow.data?.source_entity_type || selectedRow.entity_type} />
                        <DetailRow label="SDP Sync" value={sdpSyncLabel(selectedRow)} />
                        <DetailRow label="Canonical Key" value={selectedRow.data?.canonical_task_key} />
                      </div>
                    </details>
                  </div>
                </>
              )}

              {selectedRow.entity_type === 'sprint' && (
                <>
                  <label className="block space-y-1">
                    <span className="block" style={{ color: 'var(--text-muted)' }}>
                      Sprint Status
                    </span>
                    <select
                      value={selectedRow.data?.sprint_status || 'active'}
                      disabled={saving}
                      onChange={(e) => void handleQuickPatch(selectedRow, { sprint_status: e.target.value })}
                      className="w-full px-2 py-1 rounded border text-xs"
                      style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                    >
                      {SPRINT_STATUSES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div>
                    <DetailRow label="Start Date" value={selectedRow.data?.start_date} />
                    <DetailRow label="End Date" value={selectedRow.data?.end_date} />
                    <DetailRow label="Cadence" value={selectedRow.data?.cadence} />
                    <DetailRow label="Goal" value={selectedRow.data?.goal} />
                    <DetailRow
                      label="Assigned Items"
                      value={workItems
                        .filter((w) => w.data?.sprint_slug === selectedRow.slug)
                        .length.toLocaleString()}
                    />
                  </div>
                </>
              )}

              {(selectedRow.entity_type === 'epic' || selectedRow.entity_type === 'milestone') && (
                <div className="space-y-3">
                  <div>
                    <DetailRow label="Kind" value={selectedRow.entity_type} />
                    <DetailRow label="Status" value={selectedRow.data?.epic_status || selectedRow.status} />
                    <DetailRow label="Contract #" value={selectedRow.data?.contract_number} />
                    <DetailRow label="Sequence" value={selectedRow.data?.sequence} />
                    <DetailRow label="Gate" value={selectedRow.data?.gate} />
                    <DetailRow label="Owner" value={selectedRow.data?.owner} />
                    <DetailRow label="Target Date" value={selectedRow.data?.target_date} />
                    <DetailRow label="Deliverables" value={selectedRow.data?.deliverables} />
                    <DetailRow label="Description" value={selectedRow.data?.description} />
                    <DetailRow
                      label="Linked Work Items"
                      value={workItems
                        .filter((w) => w.data?.epic_slug === selectedRow.slug)
                        .length.toLocaleString()}
                    />
                  </div>
                  {selectedRow.entity_type === 'milestone' && (
                    <Link
                      to="/collaboration/operations/legal/contracts"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium"
                      style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      <Layers className="w-3 h-3" />
                      <span>Open Contract {selectedRow.data?.contract_number || ''}</span>
                    </Link>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      )}
    </div>
  );
}
