import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  Check,
  ChevronRight,
  FileText,
  Landmark,
  Layers,
  Plus,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  UserCheck,
} from 'lucide-react';
import { formatTimeWithZone } from 'synolic.core/footer';
import {
  NAV_UPDATED_EVENT,
  detectWorkspaceFromPath,
  readNavContext,
} from '@/shared/lib/synolicPrimitives';
import {
  listSpokeEntities,
  saveSpokeEntity,
  updateSpokeEntity,
} from '@/shared/lib/spokeEntitiesClient';
import { useAuth } from '@/shared/contexts/AuthContext';
import { getLocalGreeting } from 'synolic.core/footer';
import { getChartOfAccounts } from './api/taxService';
import { useTaxYears } from './hooks/useTaxYears';
import { useViewAs } from './ViewAsContext';
import './FinanceHomePage.css';

const LAYOUT_STORAGE_KEY = 'cloudbaud_finance_home_layout';

const LAYOUT_OPTIONS = [
  { id: 'overview', label: '1 · Overview' },
  { id: 'hub', label: '2 · Workspace Hub' },
  { id: 'cockpit', label: '3 · Executive Cockpit' },
];

const FINANCE_KEYWORDS = [
  'finance',
  'tax',
  'cpa',
  '1040',
  '1099',
  'w-2',
  'k-1',
  'irs',
  'ledger',
  'bank',
  'invoice',
  'billing',
  'accounting',
  'bookkeeping',
  'receipt',
  'subscription',
  'schedule',
];

function normalizeLayoutId(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === '2' || s === 'teamspace' || s === 'hub') return 'hub';
  if (s === '3' || s === 'cockpit') return 'cockpit';
  return 'overview';
}

function readSavedLayout(searchParams) {
  const fromQuery = searchParams?.get('layout');
  if (fromQuery) return normalizeLayoutId(fromQuery);
  try {
    const saved = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (saved) return normalizeLayoutId(saved);
  } catch {
    // ignore storage access errors
  }
  return 'overview';
}

function isDoneStatus(status) {
  const s = String(status || '').trim().toLowerCase();
  return s === 'done' || s === 'completed' || s === 'closed' || s === 'resolved';
}

function matchesFinanceScope(item) {
  const haystack = [
    item?.domain,
    item?.category,
    item?.module,
    item?.title,
    item?.name,
    Array.isArray(item?.tags) ? item.tags.join(' ') : item?.tags,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return FINANCE_KEYWORDS.some((kw) => haystack.includes(kw));
}

function parseDateSafe(raw) {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatShortMonthDay(dateObj) {
  if (!dateObj) return { month: 'TBD', day: '—' };
  return {
    month: dateObj.toLocaleDateString(undefined, { month: 'short' }),
    day: String(dateObj.getDate()),
  };
}

function daysUntil(dateObj) {
  if (!dateObj) return null;
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetDay = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()).getTime();
  return Math.round((targetDay - startToday) / 86_400_000);
}

function monthKeyFromDate(raw) {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}/.test(s)) return s.slice(0, 7);
  const d = parseDateSafe(raw);
  if (!d) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMoney(n) {
  const num = Number(n || 0);
  if (!Number.isFinite(num)) return '$0';
  const rounded = Math.round(num);
  return rounded < 0 ? `-$${Math.abs(rounded).toLocaleString()}` : `$${rounded.toLocaleString()}`;
}

function buildRecentMonthsFallback() {
  const now = new Date();
  const out = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    out.push({
      key,
      shortLabel: d.toLocaleDateString(undefined, { month: 'short' }),
      fullLabel: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      inflow: 0,
      outflow: 0,
    });
  }
  return out;
}

export default function FinanceHomePage() {
  const { workspaceSlug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const detectedWorkspace = workspaceSlug || detectWorkspaceFromPath();
  const basePath = detectedWorkspace
    ? `/collaboration/${detectedWorkspace}/finance`
    : '/collaboration/finance';

  const { user } = useAuth();
  const { years, loading: yearsLoading, reload: reloadYears } = useTaxYears();
  const { activePersona, isViewingAs } = useViewAs();

  const [layoutId, setLayoutId] = useState(() => readSavedLayout(searchParams));
  const [navItems, setNavItems] = useState([]);
  const [navLoading, setNavLoading] = useState(true);
  const [accounts, setAccounts] = useState([]);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [tasks, setTasks] = useState([]);
  const [events, setEvents] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [financeEntries, setFinanceEntries] = useState([]);
  const [taxDocs, setTaxDocs] = useState([]);
  const [lastSyncedAt, setLastSyncedAt] = useState(() => new Date());

  const [taskFilter, setTaskFilter] = useState('All');
  const [cockpitQueueTab, setCockpitQueueTab] = useState('open');
  const [showCustomizeTray, setShowCustomizeTray] = useState(false);
  const [widgets, setWidgets] = useState({
    recent: true,
    glance: true,
    schedule: true,
    tasks: true,
    modules: true,
  });

  const [showTaskComposer, setShowTaskComposer] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [savingTask, setSavingTask] = useState(false);
  const [togglingTaskId, setTogglingTaskId] = useState(null);
  const [statusNotice, setStatusNotice] = useState('');
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState(5);

  useEffect(() => {
    const q = searchParams.get('layout');
    if (q) {
      const normalized = normalizeLayoutId(q);
      setLayoutId(normalized);
      try {
        localStorage.setItem(LAYOUT_STORAGE_KEY, normalized);
      } catch {
        // ignore storage errors
      }
    }
  }, [searchParams]);

  const handleSelectLayout = (nextId) => {
    const normalized = normalizeLayoutId(nextId);
    setLayoutId(normalized);
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, normalized);
    } catch {
      // ignore storage errors
    }
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('layout', normalized);
    setSearchParams(nextParams, { replace: true });
  };

  const lastTaxYear = useMemo(() => {
    try {
      const raw = localStorage.getItem('cloudbaud_tax_active_year');
      const parsed = raw ? parseInt(raw, 10) : NaN;
      return Number.isInteger(parsed) && parsed >= 1990 && parsed <= 2100 ? parsed : null;
    } catch {
      return null;
    }
  }, []);

  const loadFinanceSummary = useCallback(
    async ({ forceRefresh = false } = {}) => {
      setNavLoading(true);
      setAccountsLoading(true);
      try {
        const [
          navRes,
          coaRows,
          workItems,
          taskRows,
          eventRows,
          subRows,
          entryRows,
          docRows,
        ] = await Promise.all([
          readNavContext({ workspaceSlug: detectedWorkspace || null, forceRefresh }),
          getChartOfAccounts().catch(() => []),
          listSpokeEntities('work_item', { limit: 60, forceRefresh }).catch(() => []),
          listSpokeEntities('task', { limit: 60, forceRefresh }).catch(() => []),
          listSpokeEntities('calendar_event', { limit: 30, forceRefresh }).catch(() => []),
          listSpokeEntities('workspace_subscription', { limit: 60, forceRefresh }).catch(() => []),
          listSpokeEntities('workspace_finance_entry', { limit: 200, forceRefresh }).catch(() => []),
          listSpokeEntities('tax_document', { limit: 300, forceRefresh }).catch(() => []),
        ]);

        setNavItems(Array.isArray(navRes?.items) ? navRes.items : []);
        setAccounts(Array.isArray(coaRows) ? coaRows : []);

        const merged = [];
        const seen = new Set();
        for (const row of [...(workItems || []), ...(taskRows || [])]) {
          if (!row?.id || seen.has(row.id)) continue;
          seen.add(row.id);
          merged.push(row);
        }
        const financeScoped = merged.filter(matchesFinanceScope);
        setTasks(financeScoped.length > 0 ? financeScoped : merged);

        setEvents(Array.isArray(eventRows) ? eventRows : []);
        setSubscriptions(Array.isArray(subRows) ? subRows : []);
        setFinanceEntries(Array.isArray(entryRows) ? entryRows : []);
        setTaxDocs(Array.isArray(docRows) ? docRows : []);
        setLastSyncedAt(new Date());
      } finally {
        setNavLoading(false);
        setAccountsLoading(false);
      }
    },
    [detectedWorkspace]
  );

  useEffect(() => {
    void loadFinanceSummary();
    const handleNavUpdate = () => {
      void loadFinanceSummary({ forceRefresh: true });
    };
    window.addEventListener(NAV_UPDATED_EVENT, handleNavUpdate);
    return () => window.removeEventListener(NAV_UPDATED_EVENT, handleNavUpdate);
  }, [loadFinanceSummary]);

  const handleRefreshAll = () => {
    setStatusNotice('');
    void Promise.all([loadFinanceSummary({ forceRefresh: true }), reloadYears()]);
  };

  const handleToggleTask = async (item) => {
    if (!item?.id || togglingTaskId) return;
    const currentlyDone = isDoneStatus(item.status);
    const nextStatus = currentlyDone ? 'open' : 'done';
    setTogglingTaskId(item.id);
    setStatusNotice('');
    setTasks((prev) => prev.map((t) => (t.id === item.id ? { ...t, status: nextStatus } : t)));
    try {
      await updateSpokeEntity(item.id, item.entity_type || 'work_item', { status: nextStatus });
    } catch (err) {
      setTasks((prev) => prev.map((t) => (t.id === item.id ? { ...t, status: item.status } : t)));
      setStatusNotice(err?.message || 'Unable to update task status in Spoke.');
    } finally {
      setTogglingTaskId(null);
    }
  };

  const handleCreateTask = async (e) => {
    e.preventDefault();
    const title = newTaskTitle.trim();
    if (!title || savingTask) return;
    setSavingTask(true);
    setStatusNotice('');
    try {
      const created = await saveSpokeEntity(
        'work_item',
        { title, domain: 'finance', status: 'open', priority: 'normal' },
        { name: title }
      );
      if (created) {
        setTasks((prev) => [created, ...prev]);
      }
      setNewTaskTitle('');
      setShowTaskComposer(false);
    } catch (err) {
      setStatusNotice(err?.message || 'Unable to save task to Spoke.');
    } finally {
      setSavingTask(false);
    }
  };

  const financeHub = useMemo(
    () =>
      navItems.find(
        (n) =>
          Number(n.level) === 1 &&
          (n.nav_key === 'hub_finance' || String(n.slug || '').toLowerCase() === 'finance')
      ) || null,
    [navItems]
  );

  const l2Modules = useMemo(() => {
    if (!financeHub) return [];
    const hubId = financeHub.nav_key || financeHub.id;
    return navItems
      .filter(
        (n) =>
          Number(n.level) === 2 &&
          (n.parent_id === hubId || n.parent_id === financeHub.id || n.parent_id === 'hub_finance')
      )
      .sort((a, b) => Number(a.rank ?? 999) - Number(b.rank ?? 999));
  }, [navItems, financeHub]);

  const l3ByL2Key = useMemo(() => {
    const map = new Map();
    for (const l2 of l2Modules) {
      const keys = new Set([l2.nav_key, l2.id].filter(Boolean));
      const children = navItems
        .filter((n) => Number(n.level) === 3 && keys.has(n.parent_id))
        .sort((a, b) => Number(a.rank ?? 999) - Number(b.rank ?? 999));
      map.set(l2.id, children);
    }
    return map;
  }, [navItems, l2Modules]);

  const totalL3Count = useMemo(() => {
    let total = 0;
    for (const children of l3ByL2Key.values()) {
      total += children.length;
    }
    return total;
  }, [l3ByL2Key]);

  const sortedYears = useMemo(
    () =>
      [...(Array.isArray(years) ? years : [])]
        .map((y) => Number(y))
        .filter((y) => Number.isInteger(y))
        .sort((a, b) => b - a),
    [years]
  );

  const taxYearSummaryRows = useMemo(() => {
    const byYear = new Map();
    for (const doc of taxDocs) {
      const yr = Number(doc?.tax_year ?? doc?.year);
      if (!Number.isInteger(yr)) continue;
      const bucket = byYear.get(yr) || { total: 0, verified: 0, openCpa: 0, latestAt: null };
      bucket.total += 1;
      const statusLower = String(doc?.status || '').toLowerCase();
      if (doc?.verified === true || statusLower === 'verified' || statusLower === 'filed' || doc?.doc_type === 'RETURN') {
        bucket.verified += 1;
      }
      if (statusLower === 'cpa_review' || statusLower === 'needs_review' || statusLower === 'pending') {
        bucket.openCpa += 1;
      }
      const ts = doc?.updated_at || doc?.created_at || null;
      if (ts && (!bucket.latestAt || String(ts) > String(bucket.latestAt))) {
        bucket.latestAt = ts;
      }
      byYear.set(yr, bucket);
    }

    return sortedYears.map((yr) => {
      const info = byYear.get(yr) || { total: 0, verified: 0, openCpa: 0, latestAt: null };
      const pct = info.total > 0 ? Math.round((info.verified / info.total) * 100) : 0;
      let statusLabel = 'Pending docs';
      let tone = 'muted';
      if (info.total > 0 && pct >= 90) {
        statusLabel = 'Ready for CPA';
        tone = 'ok';
      } else if (info.total > 0 && info.openCpa > 0) {
        statusLabel = 'CPA review';
        tone = 'warn';
      } else if (info.total > 0) {
        statusLabel = 'In progress';
        tone = 'accent';
      }
      const updatedDate = parseDateSafe(info.latestAt);
      return {
        year: yr,
        status: statusLabel,
        tone,
        docsVerified: info.verified,
        docsTotal: info.total,
        openCpa: info.openCpa,
        pct,
        updatedLabel: updatedDate
          ? `${updatedDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · ${formatTimeWithZone(updatedDate)}`
          : 'No uploads yet',
      };
    });
  }, [sortedYears, taxDocs]);

  const normalizedTasks = useMemo(
    () =>
      tasks.map((t) => {
        const title = String(t.title || t.name || 'Untitled item');
        const done = isDoneStatus(t.status);
        const dueDate = parseDateSafe(t.due_date || t.target_date);
        const days = daysUntil(dueDate);
        const overdue = Boolean(!done && days !== null && days < 0);
        const assignee = String(t.assignee || t.owner || t.assigned_to || '').trim();
        return {
          ...t,
          title,
          done,
          dueLabel: dueDate
            ? dueDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
            : String(t.status || 'Open'),
          overdue,
          assignee,
        };
      }),
    [tasks]
  );

  const filteredTasks = useMemo(() => {
    if (taskFilter === 'Open') return normalizedTasks.filter((t) => !t.done);
    if (taskFilter === 'Completed') return normalizedTasks.filter((t) => t.done);
    if (taskFilter === 'Overdue') return normalizedTasks.filter((t) => t.overdue);
    return normalizedTasks;
  }, [normalizedTasks, taskFilter]);

  const upcomingEvents = useMemo(
    () =>
      [...events]
        .map((ev) => {
          const dt = parseDateSafe(ev.start_time || ev.date || ev.created_at);
          return {
            ...ev,
            title: String(ev.title || ev.name || 'Calendar event'),
            dt,
            badge: formatShortMonthDay(dt),
            timeLabel: dt ? formatTimeWithZone(dt) : 'Time TBD',
          };
        })
        .sort((a, b) => (a.dt?.getTime() || 0) - (b.dt?.getTime() || 0))
        .slice(0, 4),
    [events]
  );

  const activeSubscriptions = useMemo(
    () => subscriptions.filter((s) => String(s.status || 'active').toLowerCase() === 'active'),
    [subscriptions]
  );

  const monthlyBurn = useMemo(
    () =>
      activeSubscriptions.reduce((sum, s) => {
        const amt = Number(s.amount || 0);
        if (!Number.isFinite(amt)) return sum;
        return sum + (String(s.cadence || '').toLowerCase() === 'annual' ? amt / 12 : amt);
      }, 0),
    [activeSubscriptions]
  );

  const upcomingDeadlines = useMemo(() => {
    const items = [];
    for (const sub of activeSubscriptions) {
      const dt = parseDateSafe(sub.next_renewal_date || sub.renewal_date || sub.billing_date);
      const d = daysUntil(dt);
      if (dt && d !== null && d >= -7 && d <= 45) {
        items.push({
          id: `sub-${sub.id}`,
          title: `${sub.name || 'Subscription'} renewal (${formatMoney(sub.amount)})`,
          dateLabel: dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
          daysLabel: d < 0 ? `${Math.abs(d)}d overdue` : d === 0 ? 'Today' : `${d} days`,
          tone: d <= 7 ? 'warn' : 'accent',
          sortKey: dt.getTime(),
        });
      }
    }
    for (const t of normalizedTasks) {
      const dt = parseDateSafe(t.due_date || t.target_date);
      const d = daysUntil(dt);
      if (!t.done && dt && d !== null && d <= 45) {
        items.push({
          id: `task-dl-${t.id}`,
          title: t.title,
          dateLabel: dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
          daysLabel: d < 0 ? `${Math.abs(d)}d overdue` : d === 0 ? 'Today' : `${d} days`,
          tone: d < 0 ? 'error' : d <= 7 ? 'warn' : 'accent',
          sortKey: dt.getTime(),
        });
      }
    }
    return items.sort((a, b) => a.sortKey - b.sortKey).slice(0, 5);
  }, [activeSubscriptions, normalizedTasks]);

  const cashflowSeries = useMemo(() => {
    const buckets = new Map();
    for (const entry of financeEntries) {
      const amt = Number(entry.amount || 0);
      if (!Number.isFinite(amt)) continue;
      const key = monthKeyFromDate(entry.entry_date || entry.created_at);
      if (!key) continue;
      const [yStr, mStr] = key.split('-');
      const d = new Date(Number(yStr), Number(mStr) - 1, 1);
      const bucket = buckets.get(key) || {
        key,
        shortLabel: d.toLocaleDateString(undefined, { month: 'short' }),
        fullLabel: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
        inflow: 0,
        outflow: 0,
      };
      if (String(entry.entry_type || '').toLowerCase() === 'revenue') {
        bucket.inflow += amt;
      } else {
        bucket.outflow += amt;
      }
      buckets.set(key, bucket);
    }
    if (buckets.size === 0) return buildRecentMonthsFallback();
    const sorted = Array.from(buckets.values()).sort((a, b) => a.key.localeCompare(b.key)).slice(-6);
    if (sorted.length < 6) {
      const fallback = buildRecentMonthsFallback();
      const map = new Map(fallback.map((f) => [f.key, f]));
      for (const s of sorted) map.set(s.key, s);
      return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key)).slice(-6);
    }
    return sorted;
  }, [financeEntries]);

  const workbenchHref = lastTaxYear ? `${basePath}/taxes?year=${String(lastTaxYear)}` : `${basePath}/taxes`;
  const isLoading = navLoading || accountsLoading || yearsLoading;
  const openTasksCount = normalizedTasks.filter((t) => !t.done).length;
  const overdueTasksCount = normalizedTasks.filter((t) => t.overdue).length;
  const displayName =
    activePersona?.name && !activePersona.name.startsWith('Me (')
      ? activePersona.name
      : String(user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Jishnu').trim();

  const recentCards = useMemo(() => {
    const list = [];
    if (lastTaxYear || sortedYears[0]) {
      const yr = lastTaxYear || sortedYears[0];
      list.push({
        title: `${String(yr)} Tax Workbench`,
        sub: 'Federal Form 1040 & schedules',
        meta: 'Tax years',
        href: `${basePath}/taxes?year=${String(yr)}`,
        coverClass: 'fh-cover-1',
      });
    }
    l2Modules.slice(0, 3).forEach((m, idx) => {
      const children = l3ByL2Key.get(m.id) || [];
      list.push({
        title: m.label,
        sub: `${children.length.toLocaleString()} sections`,
        meta: m.landing_page || m.href,
        href: m.href,
        coverClass: idx === 0 ? 'fh-cover-2' : idx === 1 ? 'fh-cover-3' : 'fh-cover-4',
      });
    });
    return list.slice(0, 4);
  }, [lastTaxYear, sortedYears, l2Modules, l3ByL2Key, basePath]);

  const kpiCards = [
    {
      label: 'Open finance tasks',
      value: openTasksCount.toLocaleString(),
      note: overdueTasksCount > 0 ? `${overdueTasksCount.toLocaleString()} overdue` : 'Synced from work items',
      spark: '2,16 14,14 26,17 38,11 50,13 62,7',
      colorVar: overdueTasksCount > 0 ? 'rgb(var(--tw-status-warn))' : 'var(--accent)',
    },
    {
      label: 'Tax years tracked',
      value: yearsLoading ? '—' : sortedYears.length.toLocaleString(),
      note: sortedYears[0] ? `Latest: ${String(sortedYears[0])}` : 'No years configured',
      spark: '2,18 14,15 26,13 38,10 50,7 62,4',
      colorVar: 'rgb(var(--tw-status-ok))',
    },
    {
      label: 'Chart of accounts',
      value: accountsLoading ? '—' : accounts.length.toLocaleString(),
      note: `${l2Modules.length.toLocaleString()} L2 modules · ${totalL3Count.toLocaleString()} L3`,
      spark: '2,14 14,11 26,13 38,9 50,11 62,8',
      colorVar: 'rgb(var(--tw-status-info))',
    },
    {
      label: 'Monthly recurring burn',
      value: formatMoney(monthlyBurn),
      note: `${activeSubscriptions.length.toLocaleString()} active subscriptions`,
      spark: '2,11 14,10 26,12 38,9 50,8 62,9',
      colorVar: 'rgb(var(--tw-status-warn))',
    },
  ];

  const renderTaskRow = (t) => (
    <div key={t.id} className="fh-row-divider fh-row-hover flex items-center justify-between gap-3 py-2.5 px-2 rounded-md">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          role="checkbox"
          aria-checked={t.done ? 'true' : 'false'}
          disabled={togglingTaskId === t.id}
          onClick={() => void handleToggleTask(t)}
          className="fh-check-btn"
          title="Toggle task status"
        >
          {t.done ? <Check className="w-3 h-3" /> : null}
        </button>
        <span
          className={`text-sm truncate ${t.done ? 'line-through' : ''}`}
          style={{ color: t.done ? 'var(--text-muted)' : 'var(--text-primary)' }}
        >
          {t.title}
        </span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span
          className="text-xs tabular-nums"
          style={{ color: t.overdue ? 'rgb(var(--tw-status-error))' : 'var(--text-muted)' }}
        >
          {t.dueLabel}
        </span>
        {t.assignee ? (
          <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-xs font-medium fh-tag-accent">
            {t.assignee}
          </span>
        ) : null}
      </div>
    </div>
  );

  const renderEventTile = (ev) => (
    <div key={ev.id} className="fh-row-divider fh-row-hover flex items-center justify-between gap-3 py-2.5 px-2 rounded-md">
      <div className="flex items-center gap-3 min-w-0">
        <div
          className="w-10 h-11 rounded-lg flex flex-col items-center justify-center shrink-0"
          style={{ background: 'var(--bg-secondary)' }}
        >
          <span className="text-xs leading-none" style={{ color: 'var(--text-muted)' }}>
            {ev.badge.month}
          </span>
          <span className="text-sm font-semibold tabular-nums leading-tight mt-0.5" style={{ color: 'var(--text-primary)' }}>
            {ev.badge.day}
          </span>
        </div>
        <div className="w-0.5 h-8 rounded-full shrink-0" style={{ background: 'var(--accent)' }} />
        <div className="min-w-0">
          <div className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
            {ev.title}
          </div>
          <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
            {ev.timeLabel}
          </div>
        </div>
      </div>
      <Link to="/collaboration/calendar" className="fh-ghost-btn px-2.5 py-1 rounded-md text-xs font-medium shrink-0">
        Calendar
      </Link>
    </div>
  );

  const renderFilterTabs = () => (
    <div className="flex items-center gap-4 border-b fh-hairline overflow-x-auto whitespace-nowrap">
      {['All', 'Open', 'Completed', 'Overdue'].map((tab) => {
        const active = taskFilter === tab;
        return (
          <button
            key={tab}
            type="button"
            onClick={() => setTaskFilter(tab)}
            className="pb-2 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap"
            style={
              active
                ? { borderColor: 'var(--accent)', color: 'var(--text-primary)' }
                : { borderColor: 'transparent', color: 'var(--text-muted)' }
            }
          >
            {tab}
          </button>
        );
      })}
    </div>
  );

  const renderTaskSectionBody = () => (
    <div>
      {filteredTasks.length > 0 ? (
        filteredTasks.slice(0, 8).map(renderTaskRow)
      ) : (
        <div className="py-4 px-2 text-xs" style={{ color: 'var(--text-muted)' }}>
          {normalizedTasks.length === 0
            ? 'No finance work items found in Spoke saas.entities yet.'
            : 'No tasks match this filter.'}
        </div>
      )}

      {showTaskComposer ? (
        <form onSubmit={(e) => void handleCreateTask(e)} className="pt-2 flex items-center gap-2">
          <input
            type="text"
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            placeholder="Describe finance or CPA task..."
            className="flex-1 min-w-0 h-8 px-2.5 rounded-md border text-xs"
            style={{
              background: 'var(--bg-primary)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
            autoFocus
          />
          <button
            type="submit"
            disabled={savingTask || !newTaskTitle.trim()}
            className="h-8 px-3 rounded-md text-xs font-medium cursor-pointer disabled:opacity-50"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            {savingTask ? 'Saving...' : 'Save'}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowTaskComposer(false);
              setNewTaskTitle('');
            }}
            className="fh-ghost-btn h-8 px-2.5 rounded-md text-xs font-medium cursor-pointer"
          >
            Cancel
          </button>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setShowTaskComposer(true)}
          className="w-full text-left py-2.5 px-2 text-xs fh-row-hover rounded-md flex items-center gap-2 cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New finance task</span>
        </button>
      )}
    </div>
  );

  const renderDeadlinesBody = () => (
    <div>
      {upcomingDeadlines.length > 0 ? (
        upcomingDeadlines.map((d) => (
          <div key={d.id} className="fh-row-divider fh-row-hover flex items-center justify-between gap-3 py-3 px-2 rounded-md">
            <div className="min-w-0">
              <div className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                {d.title}
              </div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Due {d.dateLabel}
              </div>
            </div>
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium shrink-0 fh-tag-${d.tone}`}>
              {d.daysLabel}
            </span>
          </div>
        ))
      ) : (
        <div className="py-4 px-2 text-xs space-y-2" style={{ color: 'var(--text-muted)' }}>
          <div>No dated subscription renewals or task deadlines in the next 45 days.</div>
          <Link to={`${basePath}/billing`} className="inline-flex items-center gap-1 font-medium hover:underline" style={{ color: 'var(--accent)' }}>
            <span>Manage billing schedules</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}
    </div>
  );

  const renderEventsBody = () => (
    <div>
      {upcomingEvents.length > 0 ? (
        upcomingEvents.map(renderEventTile)
      ) : (
        <div className="py-4 px-2 text-xs space-y-2" style={{ color: 'var(--text-muted)' }}>
          <div>No upcoming calendar events found in saas.entities.</div>
          <Link to="/collaboration/calendar" className="inline-flex items-center gap-1 font-medium hover:underline" style={{ color: 'var(--accent)' }}>
            <span>Schedule CPA review in Calendar</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}
    </div>
  );

  const renderInteractiveCashflow = () => {
    const activePt = cashflowSeries[hoveredMonthIdx] || cashflowSeries[cashflowSeries.length - 1];
    const maxVal = Math.max(1000, ...cashflowSeries.flatMap((p) => [p.inflow, p.outflow]));
    const netVal = activePt.inflow - activePt.outflow;
    const chartTop = 14;
    const chartHeight = 128;
    const baselineY = chartTop + chartHeight;
    const leftPad = 48;
    const groupWidth = 66;
    const hasEntries = financeEntries.length > 0;

    return (
      <section className="fh-surface rounded-xl p-4 flex flex-col justify-between gap-3 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {hasEntries ? 'Cashflow · Hover bars to inspect' : 'Cashflow trend (no finance ledger entries yet)'}
            </div>
            <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1 mt-1">
              <span className="text-base font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                {activePt.fullLabel}
              </span>
              <span className="text-xs tabular-nums" style={{ color: 'var(--text-primary)' }}>
                Inflow <strong>{formatMoney(activePt.inflow)}</strong>
              </span>
              <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                Outflow <strong style={{ color: 'var(--text-primary)' }}>{formatMoney(activePt.outflow)}</strong>
              </span>
              <span className={`px-2 py-0.5 rounded-full text-xs font-medium tabular-nums ${netVal >= 0 ? 'fh-tag-ok' : 'fh-tag-warn'}`}>
                Net {netVal >= 0 ? '+' : ''}{formatMoney(netVal)}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs shrink-0" style={{ color: 'var(--text-muted)' }}>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ background: 'var(--accent)' }} />
              Inflow
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ background: 'rgb(var(--tw-status-info))' }} />
              Outflow
            </span>
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <svg viewBox="0 0 460 174" className="w-full h-44" role="img" aria-label="6-month cashflow trend">
            {[
              { label: formatMoney(maxVal), y: chartTop },
              { label: formatMoney(maxVal / 2), y: chartTop + chartHeight / 2 },
              { label: '$0', y: baselineY },
            ].map((g) => (
              <g key={g.label}>
                <text x="2" y={g.y + 4} fill="var(--text-muted)" fontSize={12} className="tabular-nums">
                  {g.label}
                </text>
                <line
                  x1={leftPad}
                  y1={g.y}
                  x2={452}
                  y2={g.y}
                  stroke="var(--border)"
                  strokeOpacity={0.5}
                  strokeWidth={1}
                  strokeDasharray={g.label === '$0' ? undefined : '3 3'}
                />
              </g>
            ))}

            {cashflowSeries.map((pt, idx) => {
              const gx = leftPad + 12 + idx * groupWidth;
              const incH = Math.max(hasEntries && pt.inflow > 0 ? 4 : 0, Math.round((pt.inflow / maxVal) * chartHeight));
              const expH = Math.max(hasEntries && pt.outflow > 0 ? 4 : 0, Math.round((pt.outflow / maxVal) * chartHeight));
              const isSelected = hoveredMonthIdx === idx;
              return (
                <g
                  key={pt.key}
                  onMouseEnter={() => setHoveredMonthIdx(idx)}
                  onClick={() => setHoveredMonthIdx(idx)}
                  className="cursor-pointer"
                >
                  <rect
                    x={gx - 8}
                    y={chartTop}
                    width={groupWidth - 8}
                    height={chartHeight + 24}
                    rx={6}
                    fill="var(--text-primary)"
                    fillOpacity={isSelected ? 0.045 : 0}
                  />
                  <rect
                    x={gx}
                    y={baselineY - incH}
                    width={18}
                    height={incH}
                    rx={4}
                    fill="var(--accent)"
                    fillOpacity={isSelected ? 1 : 0.85}
                  />
                  <rect
                    x={gx + 22}
                    y={baselineY - expH}
                    width={18}
                    height={expH}
                    rx={4}
                    fill="rgb(var(--tw-status-info))"
                    fillOpacity={isSelected ? 1 : 0.85}
                  />
                  <text
                    x={gx + 20}
                    y={baselineY + 18}
                    textAnchor="middle"
                    fill={isSelected ? 'var(--text-primary)' : 'var(--text-muted)'}
                    fontWeight={isSelected ? 600 : 400}
                    fontSize={12}
                  >
                    {pt.shortLabel}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </section>
    );
  };

  /* ── LAYOUT 1: OVERVIEW ─────────────────────────────────────────────── */
  const renderOverview = () => (
    <div className="max-w-4xl mx-auto py-4 space-y-8">
      <section className="text-center space-y-3.5">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {isViewingAs
              ? `Welcome, ${displayName}`
              : `${getLocalGreeting()}, ${displayName}`}
          </h1>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {financeHub?.label || 'Finance'} workspace · Federal taxes, accounting, deadlines &amp; CPA collaboration
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <Link
            to={workbenchHref}
            className="px-3.5 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 hover:opacity-90"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <span>{lastTaxYear ? `Resume ${String(lastTaxYear)} Tax Workbench` : 'Open Tax Workbench'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>

          <button
            type="button"
            onClick={() => setShowCustomizeTray((v) => !v)}
            className="fh-ghost-btn px-3 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
            <span>Customize</span>
          </button>
        </div>

        {showCustomizeTray ? (
          <div className="inline-flex flex-wrap items-center justify-center gap-1.5 pt-1">
            {[
              { key: 'recent', label: 'Recently visited' },
              { key: 'glance', label: 'At a glance' },
              { key: 'schedule', label: 'Events & deadlines' },
              { key: 'tasks', label: 'My tasks' },
              { key: 'modules', label: 'Modules' },
            ].map((w) => {
              const on = widgets[w.key];
              return (
                <button
                  key={w.key}
                  type="button"
                  onClick={() => setWidgets((prev) => ({ ...prev, [w.key]: !prev[w.key] }))}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer ${on ? 'fh-tag-accent' : 'fh-tag-muted'}`}
                >
                  {on ? '✓ ' : '+ '}{w.label}
                </button>
              );
            })}
          </div>
        ) : null}
      </section>

      {widgets.recent && recentCards.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
            Recently visited
          </h2>
          <div className="fh-recent-grid">
            {recentCards.map((c) => (
              <Link
                key={c.href + c.title}
                to={c.href}
                className="text-left fh-surface rounded-xl overflow-hidden hover:opacity-95 transition-opacity block"
              >
                <div className={`h-10 ${c.coverClass}`} />
                <div className="px-3.5 pb-3.5 -mt-3.5 space-y-2">
                  <div className="w-7 h-7 rounded-lg fh-surface flex items-center justify-center">
                    <FileText className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                  </div>
                  <div>
                    <div className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                      {c.title}
                    </div>
                    <div className="text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {c.sub}
                    </div>
                  </div>
                  <div className="text-xs font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                    {c.meta}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {widgets.glance ? (
        <section className="py-4 border-y fh-hairline fh-glance-strip">
          {kpiCards.map((k) => (
            <div key={k.label} className="space-y-1 min-w-0">
              <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                {k.label}
              </div>
              <div className="text-2xl font-semibold tracking-tight tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {k.value}
              </div>
              <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                {k.note}
              </div>
            </div>
          ))}
        </section>
      ) : null}

      {widgets.schedule ? (
        <section className="fh-two-col-even">
          <div className="space-y-2.5 min-w-0">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Upcoming events
              </h2>
              <Link to="/collaboration/calendar" className="text-xs hover:underline" style={{ color: 'var(--accent)' }}>
                + Schedule
              </Link>
            </div>
            {renderEventsBody()}
          </div>

          <div className="space-y-2.5 min-w-0">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Deadlines &amp; renewals
              </h2>
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Next 45 days
              </span>
            </div>
            {renderDeadlinesBody()}
          </div>
        </section>
      ) : null}

      {widgets.tasks ? (
        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              My finance tasks
            </h2>
            {renderFilterTabs()}
          </div>
          {renderTaskSectionBody()}
        </section>
      ) : null}

      {widgets.modules ? (
        <section className="pt-3 border-t fh-hairline flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Finance pages
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {l2Modules.map((m) => (
              <Link
                key={m.id}
                to={m.href}
                className="fh-ghost-btn px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5"
              >
                <span>{m.label}</span>
                <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {(l3ByL2Key.get(m.id) || []).length.toLocaleString()}
                </span>
              </Link>
            ))}
            <Link to="/settings/navigation/app-menu" className="fh-ghost-btn px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5">
              <Settings className="w-3.5 h-3.5" />
              <span>Menu builder</span>
            </Link>
          </div>
        </section>
      ) : null}
    </div>
  );

  /* ── LAYOUT 2: WORKSPACE HUB ─────────────────────────────────────────── */
  const renderWorkspaceHub = () => (
    <div className="max-w-5xl mx-auto py-2 space-y-6">
      <section className="fh-surface rounded-2xl overflow-hidden">
        <div className="h-20 fh-hero-wash" />
        <div className="px-5 pb-4 -mt-5 flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-end gap-3">
            <div className="w-11 h-11 rounded-xl fh-surface flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5" style={{ color: 'var(--accent)' }} />
            </div>
            <div className="pt-3">
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                  {financeHub?.label || 'Finance'}
                </h1>
                <span className="px-2 py-0.5 rounded-full text-xs font-medium fh-tag-accent">
                  {isViewingAs ? 'Shared view' : 'Workspace hub'}
                </span>
              </div>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Federal taxes, accounting ledger, bank statements &amp; CPA collaboration
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={workbenchHref}
              className="px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 hover:opacity-90"
              style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <span>{lastTaxYear ? `Resume ${String(lastTaxYear)} Workbench` : 'Open Tax Workbench'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => setShowTaskComposer(true)}
              className="fh-ghost-btn px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
            >
              + Task
            </button>
            <Link to="/settings/navigation/app-menu" className="fh-ghost-btn px-3 py-1.5 rounded-lg text-xs font-medium">
              Configure menu
            </Link>
          </div>
        </div>
      </section>

      <section className="fh-kpi-grid">
        {kpiCards.map((k) => (
          <div key={k.label} className="fh-surface rounded-xl p-3.5 flex items-end justify-between gap-2 min-w-0">
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                {k.label}
              </div>
              <div className="text-xl font-semibold tracking-tight tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {k.value}
              </div>
              <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                {k.note}
              </div>
            </div>
            <svg viewBox="0 0 64 22" className="w-12 h-5 shrink-0" aria-hidden="true">
              <polyline fill="none" stroke={k.colorVar} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" points={k.spark} />
            </svg>
          </div>
        ))}
      </section>

      <div className="fh-two-col items-start">
        <div className="space-y-5 min-w-0">
          <section className="fh-surface rounded-xl p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Tasks &amp; CPA requests
              </h2>
              {renderFilterTabs()}
            </div>
            {renderTaskSectionBody()}
          </section>

          <section className="fh-surface rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Tax years
              </h2>
              <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {sortedYears.length.toLocaleString()} years
              </span>
            </div>
            {taxYearSummaryRows.length > 0 ? (
              <div>
                {taxYearSummaryRows.map((y) => (
                  <Link
                    key={y.year}
                    to={`${basePath}/taxes?year=${String(y.year)}`}
                    className="w-full fh-row-divider fh-row-hover py-2.5 px-2 rounded-md flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-sm font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                        {String(y.year)}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium fh-tag-${y.tone}`}>
                        {y.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="w-24 h-1 rounded-full fh-progress-track overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${y.pct}%`, background: 'var(--accent)' }} />
                      </div>
                      <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {y.docsVerified.toLocaleString()}/{y.docsTotal.toLocaleString()} docs
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                No tax years configured yet.
              </div>
            )}
          </section>

          <section className="fh-surface rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
              <Layers className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <span>Workspace pages</span>
            </h2>
            {l2Modules.length > 0 ? (
              <div className="fh-pages-grid">
                {l2Modules.map((m) => {
                  const children = l3ByL2Key.get(m.id) || [];
                  return (
                    <Link
                      key={m.id}
                      to={m.href}
                      className="text-left fh-row-hover p-2.5 rounded-lg flex items-start justify-between gap-2.5 min-w-0"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-md flex items-center justify-center shrink-0 mt-0.5" style={{ background: 'var(--bg-secondary)' }}>
                          <FileText className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                            {m.label}
                          </div>
                          <div className="text-xs font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                            {m.landing_page || m.href}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs tabular-nums shrink-0 mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {children.length.toLocaleString()}
                      </span>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                No active L2 modules under Finance yet.
              </div>
            )}
          </section>
        </div>

        <div className="space-y-5 min-w-0">
          <section className="fh-surface rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Schedule
              </h2>
              <Link to="/collaboration/calendar" className="text-xs hover:underline" style={{ color: 'var(--accent)' }}>
                Calendar
              </Link>
            </div>
            {renderEventsBody()}
          </section>

          <section className="fh-surface rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Deadlines &amp; renewals
              </h2>
              <Calendar className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
            </div>
            {renderDeadlinesBody()}
          </section>
        </div>
      </div>
    </div>
  );

  /* ── LAYOUT 3: EXECUTIVE COCKPIT ─────────────────────────────────────── */
  const renderCockpit = () => {
    const queueTasks =
      cockpitQueueTab === 'open'
        ? normalizedTasks.filter((t) => !t.done)
        : normalizedTasks.filter((t) => t.done);

    return (
      <div className="max-w-5xl mx-auto py-2 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b fh-hairline">
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {isViewingAs ? 'CPA Review Cockpit' : 'Finance Cockpit'}
            </h1>
            <span className="px-2 py-0.5 rounded-full text-xs font-medium fh-tag-accent">
              {displayName}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {sortedYears.slice(0, 5).map((yr) => (
              <Link
                key={yr}
                to={`${basePath}/taxes?year=${String(yr)}`}
                className="fh-ghost-btn px-2.5 py-1 rounded-md text-xs font-medium tabular-nums"
              >
                {String(yr)}
              </Link>
            ))}
            <Link
              to={workbenchHref}
              className="ml-1 px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 hover:opacity-90"
              style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <span>{lastTaxYear ? `Resume ${String(lastTaxYear)}` : 'Taxes'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        <div className="fh-hero-row items-stretch">
          {renderInteractiveCashflow()}

          <div className="grid grid-cols-2 gap-3.5 min-w-0">
            {kpiCards.map((k, idx) => (
              <div key={k.label} className="fh-surface rounded-xl p-3.5 flex flex-col justify-between gap-1.5 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                    {k.label}
                  </span>
                  <span className={`px-1.5 py-0.5 rounded text-xs font-medium shrink-0 ${idx === 0 && overdueTasksCount > 0 ? 'fh-tag-warn' : idx === 1 ? 'fh-tag-ok' : 'fh-tag-muted'}`}>
                    Live
                  </span>
                </div>
                <div className="text-xl font-semibold tracking-tight tabular-nums" style={{ color: 'var(--text-primary)' }}>
                  {k.value}
                </div>
                <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                  {k.note}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="fh-two-col-even items-start">
          <section className="fh-surface rounded-xl p-4 space-y-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Action queue
              </h2>
              <div className="inline-flex rounded-lg p-0.5 border fh-hairline" style={{ background: 'var(--bg-primary)' }}>
                {[
                  { id: 'open', label: 'Open' },
                  { id: 'completed', label: 'Completed' },
                ].map((tab) => {
                  const active = cockpitQueueTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCockpitQueueTab(tab.id)}
                      className="px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer"
                      style={
                        active
                          ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
                          : { color: 'var(--text-muted)' }
                      }
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
            {queueTasks.length > 0 ? (
              <div>{queueTasks.slice(0, 6).map(renderTaskRow)}</div>
            ) : (
              <div className="py-4 px-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                No {cockpitQueueTab} tasks found in Spoke saas.entities.
              </div>
            )}
          </section>

          <section className="fh-surface rounded-xl p-4 space-y-3.5 min-w-0">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Meetings &amp; upcoming renewals
              </h2>
              <Link to="/collaboration/calendar" className="text-xs font-medium hover:underline" style={{ color: 'var(--accent)' }}>
                + Book call
              </Link>
            </div>
            {renderEventsBody()}
            <div className="pt-2 border-t fh-hairline">{renderDeadlinesBody()}</div>
          </section>
        </div>

        <section className="fh-surface rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b fh-hairline flex items-center justify-between">
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Tax year readiness
            </h2>
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {sortedYears.length.toLocaleString()} years tracked
            </span>
          </div>
          {taxYearSummaryRows.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b fh-hairline" style={{ color: 'var(--text-muted)' }}>
                    <th className="py-2.5 px-4 font-medium">Year</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium">Coverage</th>
                    <th className="py-2.5 px-4 font-medium">Docs</th>
                    <th className="py-2.5 px-4 font-medium">CPA open</th>
                    <th className="py-2.5 px-4 font-medium">Updated</th>
                    <th className="py-2.5 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {taxYearSummaryRows.map((y) => (
                    <tr key={y.year} className="fh-row-divider fh-row-hover">
                      <td className="py-2.5 px-4 font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                        {String(y.year)}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium fh-tag-${y.tone}`}>
                          {y.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2">
                          <div className="w-20 h-1 rounded-full fh-progress-track overflow-hidden">
                            <div className="h-full rounded-full" style={{ width: `${y.pct}%`, background: 'var(--accent)' }} />
                          </div>
                          <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
                            {y.pct.toLocaleString()}%
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 tabular-nums" style={{ color: 'var(--text-primary)' }}>
                        {y.docsVerified.toLocaleString()}/{y.docsTotal.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 tabular-nums" style={{ color: 'var(--text-primary)' }}>
                        {y.openCpa.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                        {y.updatedLabel}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <Link to={`${basePath}/taxes?year=${String(y.year)}`} className="font-medium hover:underline" style={{ color: 'var(--accent)' }}>
                          Open →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
              No tax years found yet.
            </div>
          )}
        </section>
      </div>
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden" style={{ background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
      {/* Slim Layout Switcher + Sync Strip */}
      <div
        className="px-4 py-2 border-b fh-hairline flex flex-wrap items-center justify-between gap-2 shrink-0"
        style={{ background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-1 overflow-x-auto whitespace-nowrap" role="tablist" aria-label="Finance landing page layout">
          {LAYOUT_OPTIONS.map((opt) => {
            const active = layoutId === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active ? 'true' : 'false'}
                onClick={() => handleSelectLayout(opt.id)}
                className="px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                style={
                  active
                    ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
                    : { color: 'var(--text-muted)' }
                }
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <span
            className="px-2 py-0.5 rounded-full text-xs inline-flex items-center gap-1.5 fh-tag-muted"
            title={activePersona?.email || ''}
          >
            <UserCheck className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            <span>{activePersona?.name || displayName}</span>
          </span>

          <span className="text-xs font-mono hidden sm:inline" style={{ color: 'var(--text-muted)' }}>
            Synced {formatTimeWithZone(lastSyncedAt)}
          </span>

          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={isLoading}
            className="fh-ghost-btn h-7 px-2.5 rounded-md text-xs inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <Link
            to={
              detectedWorkspace
                ? `/collaboration/${detectedWorkspace}/finance/synolic-in`
                : '/collaboration/finance/synolic-in'
            }
            className="h-7 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <span>CloudBaud India (Synolic.in)</span>
          </Link>
        </div>
      </div>

      {statusNotice ? (
        <div
          className="px-4 py-2 border-b fh-hairline text-xs flex items-center justify-between gap-2 shrink-0 fh-tag-warn"
          role="status"
        >
          <span>{statusNotice}</span>
          <button type="button" onClick={() => setStatusNotice('')} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Container-Responsive Center Canvas */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 fh-canvas">
        {layoutId === 'overview'
          ? renderOverview()
          : layoutId === 'hub'
            ? renderWorkspaceHub()
            : renderCockpit()}
      </div>
    </div>
  );
}
