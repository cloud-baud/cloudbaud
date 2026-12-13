import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Bug,
  Building2,
  Calendar,
  Check,
  Copy,
  Flag,
  Globe,
  Layers,
  ListChecks,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  createEntity,
  detectWorkspaceFromPath,
  readAggregatedBacklog,
  readBacklogFederationStatus,
  readEntities,
  triggerSdpBacklogSync,
  updateEntity,
} from '@/shared/lib/synolicPrimitives';
import SprintKanbanBoard from './SprintKanbanBoard';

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
  if (['ready', 'in-progress', 'blocked', 'done', 'active', 'upcoming', 'completed', 'open', 'critical', 'resolved'].includes(seg)) {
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
    } catch {}
  };
  return (
    <div
      className="px-3 py-2 rounded border flex items-center justify-between gap-2 text-xs"
      style={{ background: 'var(--bg-surface)', borderColor: 'var(--status-error)', color: 'var(--text-primary)' }}
    >
      <span className="select-text cursor-text break-words">{message}</span>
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
        className="text-right font-medium break-words select-text"
        style={{ color: display ? 'var(--text-primary)' : 'var(--text-muted)' }}
      >
        {display || '—'}
      </span>
    </div>
  );
}

export default function BacklogWorkspace({ pathname, activeNode, workspaceSlug = null }) {
  const effectiveWorkspaceSlug = useMemo(
    () => (workspaceSlug ? String(workspaceSlug).trim().toLowerCase() : detectWorkspaceFromPath(pathname)),
    [workspaceSlug, pathname]
  );

  const { section, filter } = useMemo(
    () => resolveBacklogRoute(pathname, activeNode),
    [pathname, activeNode]
  );

  const [workItems, setWorkItems] = useState([]);
  const [sprints, setSprints] = useState([]);
  const [epics, setEpics] = useState([]);
  const [milestones, setMilestones] = useState([]);
  const [workspaces, setWorkspaces] = useState([]);
  const [aggSummary, setAggSummary] = useState(null);
  const [federationStatus, setFederationStatus] = useState(null);
  const [syncingSdp, setSyncingSdp] = useState(false);
  const [originFilter, setOriginFilter] = useState('all');
  const [appFilter, setAppFilter] = useState('all');
  const [wsFilter, setWsFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [openSprintId, setOpenSprintId] = useState(null);

  const [showCreateForm, setShowCreateForm] = useState(false);

  useEffect(() => {
    if (section !== 'sprints') setOpenSprintId(null);
  }, [section]);

  const openSprint = useMemo(
    () => (section === 'sprints' && openSprintId ? sprints.find((s) => s.id === openSprintId) || null : null),
    [section, openSprintId, sprints]
  );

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
      name: item.name,
      data: patch,
    });
    if (!res?.ok) {
      setLoadError(res?.error || 'Failed to move card');
      await loadAll();
    }
  };

  const handleKanbanCreateItem = async ({ title, item_type, priority, item_status, assignee, sprint_slug }) => {
    const targetWs = effectiveWorkspaceSlug || null;
    const res = await createEntity({
      entity_type: 'work_item',
      name: title,
      status: item_status,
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
  };
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [savedBanner, setSavedBanner] = useState('');

  const [itemForm, setItemForm] = useState({
    title: '',
    item_type: section === 'bugs' ? 'Bug' : 'Story',
    priority: 'P1',
    item_status: 'ready',
    sprint_slug: '',
    epic_slug: '',
    story_points: '',
    assignee: 'jish.nath@cloudbaud.com',
    workspace_slug: effectiveWorkspaceSlug || '',
    app_owner: 'cbdc',
    description: '',
  });

  useEffect(() => {
    setItemForm((f) => ({
      ...f,
      workspace_slug: effectiveWorkspaceSlug || '',
    }));
  }, [effectiveWorkspaceSlug]);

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
    owner: 'jish.nath@cloudbaud.com',
    target_date: '',
    description: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [aggRes, sRes, eRes, mRes, fedRes] = await Promise.all([
        readAggregatedBacklog({ workspaceSlug: effectiveWorkspaceSlug }),
        readEntities('sprint'),
        readEntities('epic'),
        readEntities('milestone'),
        effectiveWorkspaceSlug ? Promise.resolve(null) : readBacklogFederationStatus(),
      ]);
      const errs = [];
      if (!aggRes.ok) errs.push(`aggregated_backlog: ${aggRes.error}`);
      if (!sRes.ok) errs.push(`sprint: ${sRes.error}`);
      if (!eRes.ok) errs.push(`epic: ${eRes.error}`);
      if (!mRes.ok) errs.push(`milestone: ${mRes.error}`);
      if (errs.length > 0) setLoadError(errs.join(' | '));
      setWorkItems(aggRes.items || []);
      setWorkspaces(aggRes.workspaces || []);
      setAggSummary(aggRes.summary || null);
      setSprints(sRes.items || []);
      setEpics(eRes.items || []);
      setMilestones(mRes.items || []);
      setFederationStatus(fedRes?.ok ? fedRes : null);
    } finally {
      setLoading(false);
    }
  }, [effectiveWorkspaceSlug]);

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
    for (const w of workItems) {
      const slug = String(w.data?.source_app_slug || 'cloudbaud').toLowerCase();
      if (!map.has(slug)) {
        map.set(slug, w.data?.source_app_name || slug);
      }
    }
    return [...map.entries()].map(([slug, name]) => ({ slug, name }));
  }, [workItems]);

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

  const visibleRows = useMemo(() => {
    const matchesFederationFilters = (w) => {
      if (effectiveWorkspaceSlug) return true;
      const d = w.data || {};
      const origin = d.origin_layer || 'local';
      if (originFilter !== 'all' && origin !== originFilter) return false;
      if (appFilter !== 'all' && String(d.source_app_slug || 'cloudbaud').toLowerCase() !== appFilter) return false;
      if (wsFilter !== 'all' && String(d.source_workspace_slug || '') !== wsFilter) return false;
      return true;
    };

    if (section === 'items') {
      return workItems.filter((w) => {
        if (!matchesFederationFilters(w)) return false;
        const st = String(w.data?.item_status || w.status || 'ready').toLowerCase();
        if (filter === 'ready') return st === 'ready';
        if (filter === 'in-progress') return st === 'in_progress' || st === 'in-progress';
        if (filter === 'blocked') return st === 'blocked';
        if (filter === 'done') return st === 'done' || st === 'completed';
        return true;
      });
    }
    if (section === 'bugs') {
      return workItems.filter((w) => {
        if (!matchesFederationFilters(w)) return false;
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
  }, [section, filter, workItems, sprints, combinedEpicsAndMilestones, effectiveWorkspaceSlug, originFilter, appFilter, wsFilter]);

  useEffect(() => {
    if (visibleRows.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !visibleRows.some((r) => r.id === selectedId)) {
      setSelectedId(visibleRows[0].id);
    }
  }, [visibleRows, selectedId]);

  const selectedRow = useMemo(
    () => visibleRows.find((r) => r.id === selectedId) || null,
    [visibleRows, selectedId]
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
        name: row.name,
        data: dataPatch,
      });
      if (!res.ok) {
        setSaveError(res.error || 'Failed to update entity.');
        return;
      }
      await loadAll();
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
      <div
        className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <SectionIcon className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                Backlog · {sectionMeta.label}
              </h1>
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
              {pathname || '/collaboration/engineering/backlog'} · source: saas.entities ({sectionMeta.entityLabel})
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className="px-2 py-0.5 rounded text-xs font-mono"
            style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            {visibleRows.length.toLocaleString()} items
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

      {/* Aggregation & SDP Federation Bar */}
      {(section === 'items' || section === 'bugs') && (
        <div
          className="px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs shrink-0"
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
                  : 'CloudBaud Parent Backlog · All Workspaces, Sites & SDP (app_owner: cbdc)'}
              </span>
            </span>

            {!effectiveWorkspaceSlug && (
              <>
                {[
                  { key: 'all', label: `All (${aggSummary?.total ?? workItems.length})` },
                  { key: 'local', label: `Root (${aggSummary?.local ?? 0})` },
                  { key: 'workspace', label: `Workspaces & Sites (${aggSummary?.workspace ?? 0})` },
                  { key: 'sdp_disclosed', label: `SDP Disclosed (${aggSummary?.sdpDisclosed ?? 0})` },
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
                onChange={(e) => setAppFilter(e.target.value)}
                aria-label="Filter by source app"
                className="px-2 py-0.5 rounded border text-xs"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                <option value="all">All Apps</option>
                {availableApps.map((a) => (
                  <option key={a.slug} value={a.slug}>
                    App: {a.name}
                  </option>
                ))}
              </select>
              <select
                value={wsFilter}
                onChange={(e) => setWsFilter(e.target.value)}
                aria-label="Filter by workspace or site"
                className="px-2 py-0.5 rounded border text-xs"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                <option value="all">All Workspaces / Sites</option>
                {availableWorkspaces.map((w) => (
                  <option key={w.slug} value={w.slug}>
                    WS: {w.name}
                  </option>
                ))}
              </select>
            </div>
          )}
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
                  {combinedEpicsAndMilestones.map((em) => (
                    <option key={em.id} value={em.slug}>
                      {em.name}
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
                <span className="block" style={{ color: 'var(--text-muted)' }}>
                  Assignee
                </span>
                <input
                  type="text"
                  value={itemForm.assignee}
                  onChange={(e) => setItemForm((f) => ({ ...f, assignee: e.target.value }))}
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
          onBack={() => setOpenSprintId(null)}
          onMoveItem={handleKanbanMoveItem}
          onCreateItem={handleKanbanCreateItem}
        />
      ) : (
      /* Main Split View */
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 overflow-auto">
          {loading && visibleRows.length === 0 ? (
            <div className="p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
              Loading {sectionMeta.label} from Spoke saas.entities...
            </div>
          ) : visibleRows.length === 0 ? (
            <div className="p-4 text-xs space-y-2" style={{ color: 'var(--text-muted)' }}>
              <div>
                No {sectionMeta.label.toLowerCase()} matching filter <span className="font-mono">{filter}</span> in{' '}
                <span className="font-mono">saas.entities</span>.
              </div>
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
                        : [rd.priority, rd.sprint_slug || 'Backlog', rd.assignee || 'Unassigned']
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
                const originBadge =
                  isTaskRow && rd.origin_layer === 'sdp_disclosed'
                    ? `SDP · ${rd.source_app_slug || 'child'}`
                    : isTaskRow && rd.source_workspace_slug
                      ? `ws: ${rd.source_workspace_name || rd.source_workspace_slug}`
                      : null;

                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(row.id);
                      if (row.entity_type === 'sprint') {
                        setOpenSprintId(row.id);
                      }
                    }}
                    className="w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 text-xs cursor-pointer transition-colors"
                    style={{
                      background: isSel ? 'var(--accent-soft)' : 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                    }}
                  >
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
                      {originBadge && (
                        <span
                          className="px-1.5 py-0.5 rounded font-mono"
                          style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                        >
                          {originBadge}
                        </span>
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
                      <span
                        className="px-1.5 py-0.5 rounded font-mono"
                        style={{ background: 'var(--bg-secondary)', color: 'var(--text-muted)' }}
                      >
                        {statusText}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Inline Inspector */}
        {selectedRow && (
          <div
            className="w-96 shrink-0 border-l flex flex-col overflow-hidden"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
          >
            <div
              className="px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0"
              style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                  {selectedRow.name || selectedRow.slug}
                </div>
                <div className="text-xs font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                  {selectedRow.entity_type} · {selectedRow.slug}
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

            <div className="p-3 flex-1 overflow-auto space-y-3 text-xs">
              {TASK_ENTITY_TYPES.has(selectedRow.entity_type) && (
                <>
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
                  <div>
                    <DetailRow label="Type" value={selectedRow.data?.item_type} />
                    <DetailRow label="Sprint" value={selectedRow.data?.sprint_slug || 'Backlog'} />
                    <DetailRow label="Epic / Milestone" value={selectedRow.data?.epic_slug} />
                    <DetailRow label="Story Points" value={selectedRow.data?.story_points} />
                    <DetailRow label="Assignee" value={selectedRow.data?.assignee} />
                    <DetailRow label="Description" value={selectedRow.data?.description} />
                    <DetailRow
                      label="Source App"
                      value={
                        selectedRow.data?.source_app_domain
                          ? `${selectedRow.data?.source_app_name || selectedRow.data?.source_app_slug} (${selectedRow.data.source_app_domain})`
                          : selectedRow.data?.source_app_name || selectedRow.data?.source_app_slug
                      }
                    />
                    <DetailRow
                      label="Workspace / Site"
                      value={selectedRow.data?.source_workspace_name || selectedRow.data?.source_workspace_slug || 'CloudBaud Root'}
                    />
                    <DetailRow label="App Owner" value={selectedRow.data?.app_owner || 'cbdc'} />
                    <DetailRow label="Origin Layer" value={selectedRow.data?.origin_layer} />
                    <DetailRow label="Entity Type" value={selectedRow.data?.source_entity_type || selectedRow.entity_type} />
                    <DetailRow label="SDP Sync" value={sdpSyncLabel(selectedRow)} />
                    <DetailRow label="Canonical Key" value={selectedRow.data?.canonical_task_key} />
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
