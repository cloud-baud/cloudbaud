import { supabaseHub } from './supabase';
import { APP_SLUG, APP_DOMAIN } from './appConfig';
import { getViewAsHeaders } from './viewAs';
export {
  MOBILE_SHELL_SCREEN_SLUG,
  DEFAULT_MOBILE_SHELL_SPEC,
  extractMobileShellSpecFromEntity,
  resolveMobileShellSpec,
} from 'synolic.core/blueprints';

export const NAV_UPDATED_EVENT = 'synolic:nav_updated';
export const L4_COUNTS_EVENT = 'synolic:l4_counts';
export const WSR_LIST_UPDATED_EVENT = 'synolic:wsr_list_updated';

export function notifyWsrListUpdated(detail = {}) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(WSR_LIST_UPDATED_EVENT, { detail }));
  }
}

export const BACKLOG_EPICS_UPDATED_EVENT = 'synolic:backlog_epics_updated';

export function notifyBacklogEpicsUpdated(detail = {}) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(BACKLOG_EPICS_UPDATED_EVENT, { detail }));
  }
}
export const TOPBAR_BRAND_SCREEN_SLUG = 'component-topbar-brand';
export const TIER2_L2_BAR_SCREEN_SLUG = 'component-tier2-l2-bar';
export const DEFAULT_TOPBAR_SEARCH_SPEC = {
  widthPx: 220,
  heightPx: 32,
  placeholder: 'Search...',
  label: 'Quick Search',
  paddingX: 8,
  borderRadiusPx: 6,
  marginLeftPx: 4,
  visible: true,
};

const EMPTY_TIER2_L2_BAR_SPEC = Object.freeze({
  loaded: false,
  heightPx: null,
  tabStyle: 'underline',
  forbidPillItems: true,
  enabled: false,
  mode: null,
  allowedRoles: [],
  allowCrossAlign: false,
  allowExternalPortals: false,
  externalPortalsAlign: 'right',
  allowIsolatedWorkspaces: false,
  allowCompactDesktop: false,
  allowSettingsL2: false,
  showGripHandle: false,
  showDropIndicator: false,
  showDragGhost: false,
  dragThresholdPx: 0,
  autoScrollEdgePx: 0,
  autoScrollStepPx: 0,
  rightZoneThresholdPx: 0,
  clickSuppressMs: 0,
  indicatorWidthPx: 0,
  indicatorInsetYPx: 0,
  reorderTooltip: '',
  settingsCategoryReorderTooltip: '',
});

function nonNegNumberOrZero(val) {
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

/**
 * Extracts Tier 2 L2 bar & mouse-reorder configuration strictly from the Supabase
 * `component-tier2-l2-bar` screen entity (zero hardcoded enablement or roles).
 */
export function extractTier2L2BarSpec(screen) {
  if (!screen || typeof screen !== 'object') {
    return { ...EMPTY_TIER2_L2_BAR_SPEC, allowedRoles: [] };
  }
  const controls = Array.isArray(screen.controls) ? screen.controls : [];
  const ctrl =
    controls.find((c) => c?.id === 't2_l2_nav') ||
    controls.find((c) => c?.kind === 'nav_bar') ||
    null;
  const ctrlProps = ctrl?.props && typeof ctrl.props === 'object' ? ctrl.props : {};
  const reorderOverrides =
    screen.reorder && typeof screen.reorder === 'object' ? screen.reorder : {};
  const merged = { ...ctrlProps, ...reorderOverrides };

  const rawHeight = Number(screen.heightPx);
  const heightPx = Number.isFinite(rawHeight) && rawHeight > 0 ? rawHeight : null;
  const rawMode = merged.mode ?? merged.reorderMode;
  const mode = typeof rawMode === 'string' && rawMode.trim() ? rawMode.trim().toLowerCase() : null;
  const rawExtAlign = String(merged.externalPortalsAlign ?? merged.external_portals_align ?? 'right')
    .trim()
    .toLowerCase();
  const externalPortalsAlign = rawExtAlign === 'left' ? 'left' : 'right';
  const allowedRoles = Array.isArray(merged.allowedRoles)
    ? [...new Set(merged.allowedRoles.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean))]
    : [];

  return {
    loaded: true,
    heightPx,
    tabStyle: 'underline',
    forbidPillItems: merged.forbidPillItems !== false,
    enabled: Boolean(merged.enabled ?? merged.reorderEnabled),
    mode,
    allowedRoles,
    allowCrossAlign: Boolean(merged.allowCrossAlign),
    allowExternalPortals: Boolean(merged.allowExternalPortals),
    externalPortalsAlign,
    allowIsolatedWorkspaces: Boolean(merged.allowIsolatedWorkspaces),
    allowCompactDesktop: Boolean(merged.allowCompactDesktop),
    allowSettingsL2: Boolean(merged.allowSettingsL2),
    showGripHandle: Boolean(merged.showGripHandle),
    showDropIndicator: Boolean(merged.showDropIndicator),
    showDragGhost: Boolean(merged.showDragGhost),
    dragThresholdPx: nonNegNumberOrZero(merged.dragThresholdPx),
    autoScrollEdgePx: nonNegNumberOrZero(merged.autoScrollEdgePx),
    autoScrollStepPx: nonNegNumberOrZero(merged.autoScrollStepPx),
    rightZoneThresholdPx: nonNegNumberOrZero(merged.rightZoneThresholdPx),
    clickSuppressMs: nonNegNumberOrZero(merged.clickSuppressMs),
    indicatorWidthPx: nonNegNumberOrZero(merged.indicatorWidthPx),
    indicatorInsetYPx: nonNegNumberOrZero(merged.indicatorInsetYPx),
    reorderTooltip: typeof merged.reorderTooltip === 'string' ? merged.reorderTooltip : '',
    settingsCategoryReorderTooltip:
      typeof merged.settingsCategoryReorderTooltip === 'string'
        ? merged.settingsCategoryReorderTooltip
        : '',
  };
}

function clampInt(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

export function extractTopbarSearchSpec(screen) {
  if (!screen || typeof screen !== 'object') return DEFAULT_TOPBAR_SEARCH_SPEC;
  const controls = Array.isArray(screen.controls) ? screen.controls : null;
  if (!controls) return DEFAULT_TOPBAR_SEARCH_SPEC;
  const ctrl =
    controls.find((c) => c?.id === 'tb_search') ||
    controls.find((c) => c?.kind === 'text_input');
  if (!ctrl) return { ...DEFAULT_TOPBAR_SEARCH_SPEC, visible: false };
  const props = ctrl.props && typeof ctrl.props === 'object' ? ctrl.props : {};
  return {
    widthPx: clampInt(ctrl.w, 100, 420, DEFAULT_TOPBAR_SEARCH_SPEC.widthPx),
    heightPx: clampInt(ctrl.h, 22, 56, DEFAULT_TOPBAR_SEARCH_SPEC.heightPx),
    placeholder:
      typeof props.placeholder === 'string'
        ? props.placeholder
        : DEFAULT_TOPBAR_SEARCH_SPEC.placeholder,
    label:
      typeof ctrl.label === 'string' && ctrl.label.trim()
        ? ctrl.label
        : DEFAULT_TOPBAR_SEARCH_SPEC.label,
    paddingX: clampInt(props.paddingX, 4, 24, DEFAULT_TOPBAR_SEARCH_SPEC.paddingX),
    borderRadiusPx: clampInt(props.borderRadiusPx, 0, 24, DEFAULT_TOPBAR_SEARCH_SPEC.borderRadiusPx),
    marginLeftPx: clampInt(props.marginLeftPx, 0, 48, DEFAULT_TOPBAR_SEARCH_SPEC.marginLeftPx),
    visible: props.visible !== false,
  };
}

const NAV_CACHE_TTL_MS = 45_000;
const NAV_CACHE_MAX = 60;
const SESSION_META_TTL_MS = 5 * 60_000;
const navContextCache = new Map();
const inflightNavRequests = new Map();
let navCacheGeneration = 0;
let avatarPolicyCache = null;
let inflightAvatarPolicy = null;
let appBrandingCache = null;
let inflightAppBranding = null;
let navListenersAttached = false;

export function invalidateNavCache() {
  navCacheGeneration += 1;
  navContextCache.clear();
}

function invalidateAllPrimitivesCache() {
  invalidateNavCache();
  avatarPolicyCache = null;
  appBrandingCache = null;
}

function ensureNavCacheListeners() {
  if (navListenersAttached || typeof window === 'undefined') return;
  navListenersAttached = true;
  window.addEventListener('synolic:primitives-updated', invalidateAllPrimitivesCache);
  if (typeof supabaseHub?.auth?.onAuthStateChange === 'function') {
    supabaseHub.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        invalidateAllPrimitivesCache();
      }
    });
  }
}

ensureNavCacheListeners();

export function notifyNavUpdated(detail = {}) {
  invalidateNavCache();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NAV_UPDATED_EVENT, { detail }));
  }
}

export function kindForNavLevel(level) {
  switch (Number(level)) {
    case 1:
      return 'hub_item';
    case 2:
      return 'app_nav_item';
    case 3:
      return 'left_nav_item';
    default:
      return 'filter_nav_item';
  }
}

export function computeNavHref(row, byNavKey, workspaceSlug = null) {
  const base = workspaceSlug ? `/collaboration/${workspaceSlug}` : '/collaboration';
  const engRow = byNavKey?.get('hub_engineering');
  const engSlug = String(engRow?.data?.slug || engRow?.slug || 'engineering').replace(/^\/+|\/+$/g, '');

  const rewriteFriendly = (p) => {
    let out = String(p || '');
    if (engSlug && engSlug !== 'engineering') {
      out = out.replace(/^\/collaboration\/engineering(?=\/|$)/, `/collaboration/${engSlug}`);
      out = out.replace(/^\/engineering(?=\/|$)/, `/${engSlug}`);
    }
    if (workspaceSlug && out.startsWith('/collaboration') && !out.startsWith(`${base}/`) && out !== base) {
      out = out.replace(/^\/collaboration/, base);
    }
    return out;
  };

  const data = row?.data || {};
  const navKey = String(data.nav_key || row.slug || '');
  if (navKey === 'hub_home' || navKey === 'app_home_portal' || navKey === 'l3_home_overview') {
    return base;
  }
  if (navKey === 'hub_finance') {
    return `${base}/finance`;
  }
  if (navKey === 'l3_ops_hr_directory') {
    return `${base}/directory`;
  }

  const landing = String(data.landing_page || data.href || '').trim();
  if (landing) {
    if (/^https?:\/\//i.test(landing)) return landing;
    if (landing === '/') return base;
    if (landing === '/settings' || landing.startsWith('/settings/')) return landing;
    if (landing === '/apply' || landing.startsWith('/apply/')) return landing;
    if (landing.startsWith('/collaboration')) return rewriteFriendly(landing);
    if (landing.startsWith('/')) return rewriteFriendly(`/collaboration${landing}`);
    return rewriteFriendly(`/collaboration/${landing}`);
  }

  const segments = [];
  let cur = row;
  const seen = new Set();
  while (cur) {
    const key = String(cur.data?.nav_key || cur.slug || '');
    if (!key || seen.has(key)) break;
    seen.add(key);
    const seg = String(cur.data?.slug || cur.slug || '').replace(/^\/+|\/+$/g, '');
    if (seg && seg !== '/') segments.unshift(seg);
    const parentKey = cur.data?.parent_id || null;
    cur = parentKey ? byNavKey.get(String(parentKey)) : null;
  }
  return segments.length > 0 ? `${base}/${segments.join('/')}` : base;
}

// Pinned shell nodes: always present regardless of what is stored in saas.entities (or role filtering).
// Unified Inbox lives at L3 under Home Workspace (L2) under Home (L1). Home itself is not a topbar tab;
// it is reached via the logo / site name.
const PINNED_NAV_ROWS = [
  { id: 'pinned:hub_home', slug: 'hub_home', name: 'Home', data: { nav_key: 'hub_home', label: 'Home', level: 1, rank: 10 } },
  {
    id: 'pinned:app_home_portal',
    slug: 'app_home_portal',
    name: 'Home Workspace',
    data: { nav_key: 'app_home_portal', label: 'Home Workspace', level: 2, rank: 10, parent_id: 'hub_home' },
  },
  {
    id: 'pinned:l3_home_inbox',
    slug: 'l3_home_inbox',
    name: 'Unified Inbox',
    data: {
      nav_key: 'l3_home_inbox',
      label: 'Unified Inbox',
      level: 3,
      rank: 15,
      parent_id: 'app_home_portal',
      landing_page: '/inbox',
    },
  },
  // L4 contextual folder & pipeline filters for Unified Inbox
  {
    id: 'pinned:l4_inbox_all',
    slug: 'l4_inbox_all',
    name: 'All Mail',
    data: { nav_key: 'l4_inbox_all', label: 'All Mail', level: 4, rank: 10, parent_id: 'l3_home_inbox', landing_page: '/inbox?folder=all', icon: 'mail', folder: 'all', group: 'Mailboxes' },
  },
  {
    id: 'pinned:l4_inbox_inbox',
    slug: 'l4_inbox_inbox',
    name: 'Inbox',
    data: { nav_key: 'l4_inbox_inbox', label: 'Inbox', level: 4, rank: 20, parent_id: 'l3_home_inbox', landing_page: '/inbox?folder=inbox', icon: 'inbox', folder: 'inbox', group: 'Mailboxes' },
  },
  {
    id: 'pinned:l4_inbox_general',
    slug: 'l4_inbox_general',
    name: 'General',
    data: { nav_key: 'l4_inbox_general', label: 'General', level: 4, rank: 30, parent_id: 'l3_home_inbox', landing_page: '/inbox?folder=inbox_general', icon: 'mail-open', folder: 'inbox_general', group: 'Mailboxes' },
  },
  {
    id: 'pinned:l4_inbox_sent',
    slug: 'l4_inbox_sent',
    name: 'Sent',
    data: { nav_key: 'l4_inbox_sent', label: 'Sent', level: 4, rank: 40, parent_id: 'l3_home_inbox', landing_page: '/inbox?folder=sent', icon: 'send', folder: 'sent', group: 'Mailboxes' },
  },
  {
    id: 'pinned:l4_inbox_prospects',
    slug: 'l4_inbox_prospects',
    name: 'Prospects',
    data: { nav_key: 'l4_inbox_prospects', label: 'Prospects', level: 4, rank: 50, parent_id: 'l3_home_inbox', landing_page: '/inbox?folder=prospects', icon: 'target', folder: 'prospects', group: 'Pipeline' },
  },
  {
    id: 'pinned:l4_inbox_qualify',
    slug: 'l4_inbox_qualify',
    name: 'Qualify',
    data: { nav_key: 'l4_inbox_qualify', label: 'Qualify', level: 4, rank: 60, parent_id: 'l3_home_inbox', landing_page: '/inbox?folder=qualify', icon: 'dollar-sign', folder: 'qualify', group: 'Pipeline' },
  },
  {
    id: 'pinned:l4_inbox_develop',
    slug: 'l4_inbox_develop',
    name: 'Develop',
    data: { nav_key: 'l4_inbox_develop', label: 'Develop', level: 4, rank: 70, parent_id: 'l3_home_inbox', landing_page: '/inbox?folder=develop', icon: 'file-text', folder: 'develop', group: 'Pipeline' },
  },
  {
    id: 'pinned:l4_inbox_solution',
    slug: 'l4_inbox_solution',
    name: 'Solution',
    data: { nav_key: 'l4_inbox_solution', label: 'Solution', level: 4, rank: 80, parent_id: 'l3_home_inbox', landing_page: '/inbox?folder=solution', icon: 'calendar', folder: 'solution', group: 'Pipeline' },
  },
  {
    id: 'pinned:l4_inbox_proof',
    slug: 'l4_inbox_proof',
    name: 'Proof',
    data: { nav_key: 'l4_inbox_proof', label: 'Proof', level: 4, rank: 90, parent_id: 'l3_home_inbox', landing_page: '/inbox?folder=proof', icon: 'flask-conical', folder: 'proof', group: 'Pipeline' },
  },
  {
    id: 'pinned:l4_inbox_applied',
    slug: 'l4_inbox_applied',
    name: 'Applied',
    data: { nav_key: 'l4_inbox_applied', label: 'Applied', level: 4, rank: 100, parent_id: 'l3_home_inbox', landing_page: '/inbox?folder=applied', icon: 'check-circle-2', folder: 'applied', group: 'Pipeline' },
  },
  {
    id: 'pinned:l4_inbox_rejected',
    slug: 'l4_inbox_rejected',
    name: 'Rejected',
    data: { nav_key: 'l4_inbox_rejected', label: 'Rejected', level: 4, rank: 110, parent_id: 'l3_home_inbox', landing_page: '/inbox?folder=rejected', icon: 'x-circle', folder: 'rejected', group: 'Archive' },
  },
  {
    id: 'pinned:l4_inbox_deleted',
    slug: 'l4_inbox_deleted',
    name: 'Deleted',
    data: { nav_key: 'l4_inbox_deleted', label: 'Deleted', level: 4, rank: 120, parent_id: 'l3_home_inbox', landing_page: '/inbox?folder=deleted', icon: 'trash-2', folder: 'deleted', group: 'Archive' },
  },
  // Policy: shell.l3_updates_l4_and_editor_only — Home-scoped L3 + L4 nodes under app_home_portal
  // so clicking My tasks or SC CE Favorites keeps L1/L2/HomeL3Rail intact and only updates L4 + center editor pane.
  {
    id: 'pinned:l3_home_tasks',
    slug: 'l3_home_tasks',
    name: 'My Tasks',
    data: { nav_key: 'l3_home_tasks', label: 'My Tasks', level: 3, rank: 16, parent_id: 'app_home_portal', landing_page: '/home/tasks' },
  },
  {
    id: 'pinned:l4_home_tasks_mine',
    slug: 'l4_home_tasks_mine',
    name: 'Assigned to Me',
    data: { nav_key: 'l4_home_tasks_mine', label: 'Assigned to Me', level: 4, rank: 10, parent_id: 'l3_home_tasks', landing_page: '/home/tasks?assignee=me', icon: 'file-text', group: 'My Tasks' },
  },
  {
    id: 'pinned:l4_home_tasks_unassigned',
    slug: 'l4_home_tasks_unassigned',
    name: 'Unassigned',
    data: { nav_key: 'l4_home_tasks_unassigned', label: 'Unassigned', level: 4, rank: 15, parent_id: 'l3_home_tasks', landing_page: '/home/tasks?assignee=unassigned', icon: 'circle', group: 'My Tasks' },
  },
  {
    id: 'pinned:l4_home_tasks_ready',
    slug: 'l4_home_tasks_ready',
    name: 'Ready',
    data: { nav_key: 'l4_home_tasks_ready', label: 'Ready', level: 4, rank: 20, parent_id: 'l3_home_tasks', landing_page: '/home/tasks?assignee=me&status=ready', icon: 'target', group: 'Status' },
  },
  {
    id: 'pinned:l4_home_tasks_in_progress',
    slug: 'l4_home_tasks_in_progress',
    name: 'In Progress',
    data: { nav_key: 'l4_home_tasks_in_progress', label: 'In Progress', level: 4, rank: 30, parent_id: 'l3_home_tasks', landing_page: '/home/tasks?assignee=me&status=in_progress', icon: 'send', group: 'Status' },
  },
  {
    id: 'pinned:l4_home_tasks_blocked',
    slug: 'l4_home_tasks_blocked',
    name: 'Blocked',
    data: { nav_key: 'l4_home_tasks_blocked', label: 'Blocked', level: 4, rank: 40, parent_id: 'l3_home_tasks', landing_page: '/home/tasks?assignee=me&status=blocked', icon: 'x-circle', group: 'Status' },
  },
  {
    id: 'pinned:l4_home_tasks_done',
    slug: 'l4_home_tasks_done',
    name: 'Done',
    data: { nav_key: 'l4_home_tasks_done', label: 'Done', level: 4, rank: 50, parent_id: 'l3_home_tasks', landing_page: '/home/tasks?assignee=me&status=done', icon: 'check-circle-2', group: 'Status' },
  },
  {
    id: 'pinned:l4_home_tasks_all',
    slug: 'l4_home_tasks_all',
    name: 'All Team Tasks',
    data: { nav_key: 'l4_home_tasks_all', label: 'All Team Tasks', level: 4, rank: 60, parent_id: 'l3_home_tasks', landing_page: '/home/tasks?assignee=all', icon: 'inbox', group: 'Scope' },
  },
  {
    id: 'pinned:l3_home_backlog',
    slug: 'l3_home_backlog',
    name: 'Project Backlog',
    data: { nav_key: 'l3_home_backlog', label: 'Project Backlog', level: 3, rank: 17, parent_id: 'app_home_portal', landing_page: '/home/backlog' },
  },
  {
    id: 'pinned:l3_home_it_alignment',
    slug: 'l3_home_it_alignment',
    name: 'IT Alignment',
    data: { nav_key: 'l3_home_it_alignment', label: 'IT Alignment', level: 3, rank: 18, parent_id: 'app_home_portal', landing_page: '/home/it-alignment' },
  },
  {
    id: 'pinned:l4_home_it_overview',
    slug: 'l4_home_it_overview',
    name: 'Overview',
    data: { nav_key: 'l4_home_it_overview', label: 'Overview', level: 4, rank: 10, parent_id: 'l3_home_it_alignment', landing_page: '/home/it-alignment?tab=overview', icon: 'file-text', group: 'IT Alignment' },
  },
  {
    id: 'pinned:l4_home_it_deck',
    slug: 'l4_home_it_deck',
    name: 'Briefing Deck',
    data: { nav_key: 'l4_home_it_deck', label: 'Briefing Deck', level: 4, rank: 20, parent_id: 'l3_home_it_alignment', landing_page: '/home/it-alignment?tab=deck', icon: 'file-text', group: 'IT Alignment' },
  },
  {
    id: 'pinned:l4_home_it_federation',
    slug: 'l4_home_it_federation',
    name: 'Federation',
    data: { nav_key: 'l4_home_it_federation', label: 'Federation', level: 4, rank: 30, parent_id: 'l3_home_it_alignment', landing_page: '/home/it-alignment?tab=federation', icon: 'target', group: 'IT Alignment' },
  },
  {
    id: 'pinned:l4_home_it_graph',
    slug: 'l4_home_it_graph',
    name: 'Graph API',
    data: { nav_key: 'l4_home_it_graph', label: 'Graph API', level: 4, rank: 40, parent_id: 'l3_home_it_alignment', landing_page: '/home/it-alignment?tab=graph-api', icon: 'send', group: 'IT Alignment' },
  },
  {
    id: 'pinned:l4_home_it_azure',
    slug: 'l4_home_it_azure',
    name: 'Azure DevTest',
    data: { nav_key: 'l4_home_it_azure', label: 'Azure DevTest', level: 4, rank: 50, parent_id: 'l3_home_it_alignment', landing_page: '/home/it-alignment?tab=azure-devtest', icon: 'flask-conical', group: 'IT Alignment' },
  },
  {
    id: 'pinned:l3_home_classroom_design',
    slug: 'l3_home_classroom_design',
    name: 'Classroom Design',
    data: { nav_key: 'l3_home_classroom_design', label: 'Classroom Design', level: 3, rank: 19, parent_id: 'app_home_portal', landing_page: '/home/classroom-design' },
  },
  {
    id: 'pinned:l4_home_classroom_setup',
    slug: 'l4_home_classroom_setup',
    name: 'Classroom Setup',
    data: { nav_key: 'l4_home_classroom_setup', label: 'Classroom Setup', level: 4, rank: 10, parent_id: 'l3_home_classroom_design', landing_page: '/home/classroom-design', icon: 'file-text', group: 'Classroom Design' },
  },
  {
    id: 'pinned:l4_home_classroom_logistics',
    slug: 'l4_home_classroom_logistics',
    name: 'All Logistics',
    data: { nav_key: 'l4_home_classroom_logistics', label: 'All Logistics', level: 4, rank: 20, parent_id: 'l3_home_classroom_design', landing_page: '/home/classroom-design?view=all', icon: 'target', group: 'Classroom Design' },
  },
];

const PIPELINE_INBOX_NAV_KEYS = new Set([
  'l4_inbox_prospects',
  'l4_inbox_qualify',
  'l4_inbox_develop',
  'l4_inbox_solution',
  'l4_inbox_proof',
  'l4_inbox_applied',
  'l4_inbox_rejected',
]);

const LEGACY_HOME_TASKS_NAV_KEYS = new Set([
  'l4_home_tasks_open',
  'l4_home_tasks_assigned',
  'l4_home_tasks_completed',
]);

function ensurePinnedNavRows(rows, workspaceSlug = null, { isAdmin = false } = {}) {
  const wsLower = String(workspaceSlug || '').trim().toLowerCase();
  const keyOf = (r) => String(r?.data?.nav_key || r?.slug || '');
  const list = (Array.isArray(rows) ? rows : []).filter((r) => {
    const k = keyOf(r);
    if (LEGACY_HOME_TASKS_NAV_KEYS.has(k)) return false;
    if (!wsLower && k === 'l4_home_tasks_all') return false;
    if (!isAdmin && (k === 'l3_home_inbox' || k.startsWith('l4_inbox_'))) return false;
    if (!wsLower) return true;
    if (!PIPELINE_INBOX_NAV_KEYS.has(k)) return true;
    const rowWs = String(r?.data?.workspace_slug || '').trim().toLowerCase();
    return rowWs === wsLower;
  });
  for (const pinned of PINNED_NAV_ROWS) {
    const pinnedKey = pinned.data.nav_key;
    if (wsLower && PIPELINE_INBOX_NAV_KEYS.has(pinnedKey)) continue;
    if (!wsLower && pinnedKey === 'l4_home_tasks_all') continue;
    if (!isAdmin && (pinnedKey === 'l3_home_inbox' || pinnedKey.startsWith('l4_inbox_'))) continue;
    if (!isAdmin && pinnedKey === 'app_home_portal') {
      // Never inject "Home Workspace" for non-admins; preserve server-relabeled node if present.
      continue;
    }
    const idx = list.findIndex((r) => keyOf(r) === pinnedKey);
    if (idx === -1) {
      list.push(pinned);
    } else if (pinned.data.landing_page || pinned.data.parent_id) {
      // Keep the stored row (label/rank edits allowed) but lock placement and route.
      const row = list[idx];
      const isHomeTasksItem = pinnedKey.startsWith('l4_home_tasks_');
      list[idx] = {
        ...row,
        ...(isHomeTasksItem ? { name: pinned.name } : {}),
        data: {
          ...(row.data || {}),
          level: pinned.data.level,
          ...(pinned.data.parent_id ? { parent_id: pinned.data.parent_id } : {}),
          ...(pinned.data.landing_page ? { landing_page: pinned.data.landing_page } : {}),
          ...(isHomeTasksItem
            ? {
                label: pinned.data.label,
                rank: pinned.data.rank,
                group: pinned.data.group,
                icon: pinned.data.icon,
              }
            : {}),
        },
      };
    }
  }
  return list;
}

function normalizeNavRows(rows, { pin = true, workspaceSlug = null, isAdmin = false } = {}) {
  const list = pin ? ensurePinnedNavRows(rows, workspaceSlug, { isAdmin }) : Array.isArray(rows) ? rows : [];
  const byNavKey = new Map();
  for (const r of list) {
    const key = String(r?.data?.nav_key || r?.slug || '');
    if (key) byNavKey.set(key, r);
  }

  return list
    .map((row) => {
      const data = row?.data || {};
      const level = Number(data.level ?? 1);
      const rank = Number(data.rank ?? data.sort_order ?? 100);
      const navKey = String(data.nav_key || row.slug || '');
      const href = computeNavHref(row, byNavKey, workspaceSlug);
      return {
        id: row.id,
        nav_key: navKey,
        slug: String(data.slug || row.slug || ''),
        parent_id: data.parent_id ? String(data.parent_id) : null,
        label: String(data.label || row.name || row.slug || ''),
        kind: String(data.kind || kindForNavLevel(level)),
        nav_group: String(data.nav_group || `shell_l${level}`),
        level,
        rank,
        sort_order: rank,
        icon: data.icon || null,
        roles: Array.isArray(data.roles) ? data.roles : [],
        landing_page: data.landing_page ? String(data.landing_page) : null,
        href,
        is_external: Boolean(data.open_in_new_tab || data.external_url || /^https?:\/\//i.test(href)),
        pin_in_l2_all_domains: Boolean(data.pin_in_l2_all_domains),
        l2_align: data.l2_align || data.align || null,
        app_group: data.app_group || null,
        is_placeholder: Boolean(data.is_placeholder),
        data,
      };
    })
    .sort((a, b) => a.level - b.level || a.rank - b.rank || a.label.localeCompare(b.label));
}

async function getBearerToken() {
  const {
    data: { session },
  } = await supabaseHub.auth.getSession();
  return session?.access_token || '';
}

const RESERVED_COLLAB_SEGMENTS = new Set([
  'app', 'home', 'engineering', 'curriculum', 'finance', 'sales-marketing', 'operations',
  'settings', 'inbox', 'calendar', 'directory', 'people', 'teams', 'consulting', 'sites',
]);

export function detectWorkspaceFromPath(pathname) {
  const p = String(pathname || (typeof window !== 'undefined' ? window.location.pathname : '') || '');
  const applyMatch = p.match(/^\/apply\/([a-z0-9][a-z0-9_-]{1,63})(?:\/|$)/i);
  if (applyMatch) return applyMatch[1].toLowerCase();
  const m = p.match(/^\/collaboration\/([a-z0-9][a-z0-9_-]{1,63})(?:\/|$)/i);
  if (!m) return null;
  const seg = m[1].toLowerCase();
  return RESERVED_COLLAB_SEGMENTS.has(seg) ? null : seg;
}

/**
 * Reads role-filtered canonical nav_item primitives from Spoke saas.entities via /api/nav.
 */
export async function readNavContext({ includeAll = false, workspaceSlug = null, forceRefresh = false } = {}) {
  const token = await getBearerToken();
  if (!token) {
    return {
      items: [],
      user: null,
      source: 'unauthenticated',
      topbarScreen: null,
      mobileShellScreen: null,
      tier2L2Screen: null,
      screens: null,
    };
  }

  const urlWs = includeAll ? null : (workspaceSlug || detectWorkspaceFromPath());
  const qs = includeAll ? '?includeAll=1' : '';
  const viewAsHeaders = includeAll ? {} : getViewAsHeaders();
  const viewAsKey = Object.keys(viewAsHeaders)
    .sort()
    .map((k) => `${k.toLowerCase()}=${String(viewAsHeaders[k] ?? '')}`)
    .join('&');
  const tokenFp = `${token.length}:${token.slice(-16)}`;
  const cacheKey = `${includeAll ? 'all' : 'scoped'}|${urlWs || ''}|${viewAsKey}|${tokenFp}`;

  if (!forceRefresh) {
    const cached = navContextCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return { ...cached.value, items: [...cached.value.items] };
    }
    if (cached) navContextCache.delete(cacheKey);

    const inflight = inflightNavRequests.get(cacheKey);
    if (inflight) {
      const ctx = await inflight;
      return { ...ctx, items: [...ctx.items] };
    }
  }

  const startGen = navCacheGeneration;
  const reqPromise = (async () => {
    const res = await fetch(`/api/nav${qs}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        ...viewAsHeaders,
        ...(urlWs ? { 'X-Synolic-Workspace': urlWs } : {}),
      },
      credentials: 'omit',
      cache: 'no-store',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.ok === false) {
      console.warn('[synolicPrimitives] Failed to load /api/nav:', json?.error || `HTTP ${res.status}`);
      return {
        items: [],
        user: json?.user || null,
        source: json?.source || 'error',
        status: res.status,
        code: json?.code || null,
        error: json?.error || `HTTP ${res.status}`,
        assignedWorkspace: json?.assignedWorkspace || null,
        navMode: json?.navMode || 'inherit',
        navAppSlug: json?.navAppSlug || null,
        targetDomain: json?.targetDomain || null,
        topbarScreen: null,
        mobileShellScreen: null,
        tier2L2Screen: null,
        screens: null,
      };
    }

    const activeWorkspace = !includeAll ? (json.activeWorkspace || json.viewAs?.workspace || urlWs || null) : null;
    const adminRoles = new Set(['app_admin', 'app_owner', 'sys_admin', 'sysadmin']);
    const effectiveNavRoles = Array.isArray(json.user?.roles)
      ? json.user.roles.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean)
      : [];
    const viewAsRole = String(json.viewAs?.role || '').trim().toLowerCase();
    const isAdminForPin = viewAsRole
      ? adminRoles.has(viewAsRole)
      : effectiveNavRoles.some((r) => adminRoles.has(r));
    const result = {
      // Admin editor (includeAll) sees only real stored rows; the live shell always gets pinned nodes.
      items: normalizeNavRows(json.items, {
        pin: !includeAll,
        workspaceSlug: activeWorkspace,
        isAdmin: isAdminForPin,
      }),
      user: json.user || null,
      viewAs: json.viewAs || null,
      activeWorkspace,
      workspaceTargetRole: json.workspaceTargetRole || null,
      topbarScreen: json.topbarScreen || null,
      mobileShellScreen: json.mobileShellScreen || null,
      tier2L2Screen: json.tier2L2Screen || json.screens?.[TIER2_L2_BAR_SCREEN_SLUG] || null,
      userNavPrefs: json.userNavPrefs || null,
      screens: json.screens || null,
      source: json.source || 'saas.entities',
      status: res.status,
      code: null,
      navMode: json.navMode || 'inherit',
      navAppSlug: json.navAppSlug || null,
      targetDomain: json.targetDomain || null,
    };

    if (startGen === navCacheGeneration) {
      const now = Date.now();
      if (navContextCache.size >= NAV_CACHE_MAX) {
        for (const [k, v] of navContextCache.entries()) {
          if (now >= v.expiresAt) navContextCache.delete(k);
        }
        while (navContextCache.size >= NAV_CACHE_MAX) {
          const oldestKey = navContextCache.keys().next().value;
          if (oldestKey === undefined) break;
          navContextCache.delete(oldestKey);
        }
      }
      navContextCache.set(cacheKey, { value: result, expiresAt: now + NAV_CACHE_TTL_MS });
    }
    return result;
  })().finally(() => {
    if (inflightNavRequests.get(cacheKey) === reqPromise) {
      inflightNavRequests.delete(cacheKey);
    }
  });

  inflightNavRequests.set(cacheKey, reqPromise);
  const ctx = await reqPromise;
  return { ...ctx, items: [...ctx.items] };
}

/**
 * Reads nav_item entities for CloudBaud via /api/nav.
 */
export async function readAllNavItems(options = {}) {
  const ctx = await readNavContext(options);
  return ctx.items;
}

/**
 * Reads navigation items filtered by nav_group (backwards-compatible helper).
 */
export async function readNavItems(navGroup, options = {}) {
  const all = await readAllNavItems(options);
  return all.filter((item) => !navGroup || item.nav_group === navGroup);
}

/**
 * Reads mapped CONFIG rows from Hub primitives (udm.entities, entity_type = 'row').
 */
export async function readMappedConfigRows(sourceSchema, sourceTable) {
  const { data, error } = await supabaseHub
    .schema('udm')
    .from('entities')
    .select('id, slug, name, data')
    .eq('app_slug', APP_SLUG)
    .eq('entity_type', 'row')
    .eq('is_active', true)
    .filter('data->>source_schema', 'eq', sourceSchema)
    .filter('data->>source_table', 'eq', sourceTable);

  if (error) {
    console.warn(`[synolicPrimitives] Failed to read mapped rows (${sourceSchema}.${sourceTable}):`, error.message);
    return [];
  }

  return (Array.isArray(data) ? data : [])
    .map((row) => row?.data?.data || null)
    .filter(Boolean);
}

/**
 * Reads the avatar menu policy (shell.avatar_menu) from Hub udm.policies.
 */
export async function readAvatarMenuPolicy({ forceRefresh = false } = {}) {
  if (!forceRefresh && avatarPolicyCache && Date.now() < avatarPolicyCache.expiresAt) {
    return { items: [...avatarPolicyCache.value.items] };
  }
  if (!forceRefresh && inflightAvatarPolicy) {
    const res = await inflightAvatarPolicy;
    return { items: [...res.items] };
  }

  const fallback = [
    { key: 'settings', label: 'Settings', order: 10, action: 'open_settings' },
    { key: 'portal', label: 'Back to Portal', order: 20, action: 'go_portal' },
    { key: 'sign_out', label: 'Sign out', order: 30, action: 'sign_out' },
  ];

  const reqPromise = (async () => {
    const { data, error } = await supabaseHub
      .schema('udm')
      .from('policies')
      .select('rule')
      .eq('app_slug', APP_SLUG)
      .eq('policy_type', 'shell.avatar_menu')
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();

    if (error || !data?.rule?.items) {
      return { items: fallback };
    }
    const items = Array.isArray(data.rule.items) ? [...data.rule.items] : fallback;
    items.sort((a, b) => Number(a.order ?? 99) - Number(b.order ?? 99));
    const val = { items };
    avatarPolicyCache = { value: val, expiresAt: Date.now() + SESSION_META_TTL_MS };
    return val;
  })().finally(() => {
    if (inflightAvatarPolicy === reqPromise) inflightAvatarPolicy = null;
  });

  inflightAvatarPolicy = reqPromise;
  const val = await reqPromise;
  return { items: [...val.items] };
}

/**
 * Reads app branding metadata from Hub udm.entities (entity_type = 'app').
 */
export async function readAppBranding({ forceRefresh = false } = {}) {
  if (!forceRefresh && appBrandingCache && Date.now() < appBrandingCache.expiresAt) {
    return { ...appBrandingCache.value };
  }
  if (!forceRefresh && inflightAppBranding) {
    const res = await inflightAppBranding;
    return { ...res };
  }

  const reqPromise = (async () => {
    const { data, error } = await supabaseHub
      .schema('udm')
      .from('entities')
      .select('name, data')
      .eq('app_slug', APP_SLUG)
      .eq('entity_type', 'app')
      .eq('slug', APP_SLUG)
      .limit(1)
      .maybeSingle();

    if (error || !data) {
      return { name: 'CloudBaud', domain: APP_DOMAIN };
    }
    const val = {
      name: data.name || 'CloudBaud',
      domain: data.data?.domain || APP_DOMAIN,
    };
    appBrandingCache = { value: val, expiresAt: Date.now() + SESSION_META_TTL_MS };
    return val;
  })().finally(() => {
    if (inflightAppBranding === reqPromise) inflightAppBranding = null;
  });

  inflightAppBranding = reqPromise;
  const val = await reqPromise;
  return { ...val };
}

/**
 * Creates or updates a nav_item entity in Spoke saas.entities via /api/nav.
 */
export async function upsertNavItem({
  id,
  nav_key,
  label,
  slug,
  href,
  landing_page,
  level = 2,
  parent_id = null,
  sort_order = 10,
  rank,
  roles = ['app_admin', 'sys_admin'],
}) {
  const token = await getBearerToken();
  if (!token) throw new Error('Hub session required to modify navigation.');

  const resolvedLanding = String(landing_page ?? href ?? '').trim();
  if (!resolvedLanding || !/^(\/|https?:\/\/)/i.test(resolvedLanding)) {
    throw new Error(
      'Landing page is required for every menu item and must start with "/" or "http(s)://" (Policy: nav.every_item_requires_landing_page).'
    );
  }

  const res = await fetch('/api/nav', {
    method: 'POST',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      id: id || undefined,
      nav_key,
      label,
      slug,
      landing_page: resolvedLanding,
      level,
      parent_id: parent_id || null,
      rank: rank ?? sort_order,
      roles,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    throw new Error(json?.error || `HTTP ${res.status}`);
  }
  notifyNavUpdated();
  return json.item;
}

/**
 * Soft-archives a nav_item in Spoke saas.entities via /api/nav (is_active = false, never hard DELETE).
 */
export async function softArchiveNavItem(id) {
  const token = await getBearerToken();
  if (!token) throw new Error('Hub session required to archive navigation.');

  const res = await fetch('/api/nav', {
    method: 'PATCH',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ id }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    throw new Error(json?.error || `HTTP ${res.status}`);
  }
  notifyNavUpdated();
  return json.item;
}

/**
 * Pure helper to compute a sibling reorder and rank assignments after dragging `sourceId`
 * before or after `targetId`. Preserves existing rank slots when strictly increasing.
 */
export function computeReorderedSiblings(siblings, sourceId, targetId, placement = 'after') {
  const list = Array.isArray(siblings) ? siblings : [];
  const srcKey = String(sourceId ?? '');
  const tgtKey = String(targetId ?? '');
  if (!srcKey || !tgtKey || srcKey === tgtKey) {
    return { changed: false, nextSiblings: list, updates: [] };
  }

  const fromIdx = list.findIndex((item) => String(item?.id) === srcKey);
  const tgtOrigIdx = list.findIndex((item) => String(item?.id) === tgtKey);
  if (fromIdx === -1 || tgtOrigIdx === -1) {
    return { changed: false, nextSiblings: list, updates: [] };
  }

  const nextSiblings = [...list];
  const [moved] = nextSiblings.splice(fromIdx, 1);
  const adjustedTargetIdx = nextSiblings.findIndex((item) => String(item?.id) === tgtKey);
  if (adjustedTargetIdx === -1) {
    return { changed: false, nextSiblings: list, updates: [] };
  }
  const insertIdx = placement === 'before' ? adjustedTargetIdx : adjustedTargetIdx + 1;
  nextSiblings.splice(insertIdx, 0, moved);

  const prevOrder = list.map((x) => String(x?.id)).join(',');
  const nextOrder = nextSiblings.map((x) => String(x?.id)).join(',');
  if (prevOrder === nextOrder) {
    return { changed: false, nextSiblings: list, updates: [] };
  }

  const rawRanks = list
    .map((item) => Number(item?.rank ?? item?.sort_order ?? item?.data?.rank ?? item?.data?.sort_order))
    .filter((n) => Number.isFinite(n));
  const sortedRanks = [...rawRanks].sort((a, b) => a - b);
  const strictlyIncreasing =
    sortedRanks.length === list.length &&
    sortedRanks.every((val, idx) => idx === 0 || val > sortedRanks[idx - 1]);

  const targetRanks = strictlyIncreasing
    ? sortedRanks
    : nextSiblings.map((_, idx) => (idx + 1) * 10);

  const updates = nextSiblings.map((item, idx) => buildReorderUpdateEntry(item, targetRanks[idx]));

  return { changed: true, nextSiblings, updates };
}

function buildReorderUpdateEntry(item, rank, extra = null) {
  const idStr = String(item.id);
  const base = {
    id: idStr,
    nav_key: item.nav_key || item.slug || null,
    rank,
    sort_order: rank,
    ...(extra || {}),
  };
  if (idStr.startsWith('pinned:')) {
    return {
      ...base,
      label: item.label || item.name || item.slug || '',
      slug: item.slug || item.nav_key || '',
      level: Number(item.level ?? 4),
      parent_id: item.parent_id || null,
      landing_page: item.landing_page || item.data?.landing_page || item.href || null,
      roles: Array.isArray(item.roles) ? item.roles : [],
      data: item.data && typeof item.data === 'object' ? item.data : {},
    };
  }
  return base;
}

/**
 * Pure helper to reorder internal L2 tabs across both left-aligned and right-aligned zones.
 * Preserves strictly increasing rank slots when possible and updates `l2_align` (`'right'` vs `null`).
 */
export function computeReorderedL2Groups({
  leftItems = [],
  rightItems = [],
  sourceId,
  targetZone = 'left',
  targetId = null,
  placement = 'after',
}) {
  const left = Array.isArray(leftItems) ? [...leftItems] : [];
  const right = Array.isArray(rightItems) ? [...rightItems] : [];
  const srcKey = String(sourceId ?? '');
  const tgtKey = targetId !== null && targetId !== undefined ? String(targetId) : '';
  const zone = targetZone === 'right' ? 'right' : 'left';
  if (!srcKey || (tgtKey && srcKey === tgtKey)) {
    return { changed: false, nextLeft: left, nextRight: right, updates: [] };
  }

  let moved = null;
  const nextLeft = [];
  for (const item of left) {
    if (String(item?.id) === srcKey && !moved) {
      moved = item;
    } else {
      nextLeft.push(item);
    }
  }
  const nextRight = [];
  for (const item of right) {
    if (String(item?.id) === srcKey && !moved) {
      moved = item;
    } else {
      nextRight.push(item);
    }
  }
  if (!moved) {
    return { changed: false, nextLeft: left, nextRight: right, updates: [] };
  }

  const destList = zone === 'right' ? nextRight : nextLeft;
  if (tgtKey) {
    const tgtIdx = destList.findIndex((item) => String(item?.id) === tgtKey);
    if (tgtIdx === -1) {
      return { changed: false, nextLeft: left, nextRight: right, updates: [] };
    }
    const insertIdx = placement === 'before' ? tgtIdx : tgtIdx + 1;
    destList.splice(insertIdx, 0, moved);
  } else if (placement === 'before') {
    destList.unshift(moved);
  } else {
    destList.push(moved);
  }

  const prevLeftKey = left.map((x) => String(x?.id)).join(',');
  const prevRightKey = right.map((x) => String(x?.id)).join(',');
  const nextLeftKey = nextLeft.map((x) => String(x?.id)).join(',');
  const nextRightKey = nextRight.map((x) => String(x?.id)).join(',');
  if (prevLeftKey === nextLeftKey && prevRightKey === nextRightKey) {
    return { changed: false, nextLeft: left, nextRight: right, updates: [] };
  }

  const combined = [...nextLeft, ...nextRight];
  const rawRanks = [...left, ...right]
    .map((item) => Number(item?.rank ?? item?.sort_order ?? item?.data?.rank ?? item?.data?.sort_order))
    .filter((n) => Number.isFinite(n));
  const sortedRanks = [...rawRanks].sort((a, b) => a - b);
  const strictlyIncreasing =
    sortedRanks.length === combined.length &&
    sortedRanks.every((val, idx) => idx === 0 || val > sortedRanks[idx - 1]);

  const targetRanks = strictlyIncreasing
    ? sortedRanks
    : combined.map((_, idx) => (idx + 1) * 10);

  const updates = [
    ...nextLeft.map((item, idx) => buildReorderUpdateEntry(item, targetRanks[idx], { l2_align: null })),
    ...nextRight.map((item, idx) =>
      buildReorderUpdateEntry(item, targetRanks[nextLeft.length + idx], { l2_align: 'right' })
    ),
  ];

  return { changed: true, nextLeft, nextRight, updates };
}

/**
 * Immutably applies reordered rank values (and optional l2_align) onto a flat navItems list and re-sorts it.
 */
export function applyReorderedRanksToNavList(navItems, updates) {
  if (!Array.isArray(navItems) || !Array.isArray(updates) || updates.length === 0) {
    return Array.isArray(navItems) ? navItems : [];
  }
  const byId = new Map();
  const byNavKey = new Map();
  for (const u of updates) {
    if (u?.id !== undefined && u?.id !== null) byId.set(String(u.id), u);
    if (u?.nav_key) byNavKey.set(String(u.nav_key), u);
  }
  return navItems
    .map((item) => {
      const upd =
        byId.get(String(item?.id)) ||
        (item?.nav_key ? byNavKey.get(String(item.nav_key)) : undefined);
      if (!upd) return item;
      const nextRank = Number(upd.rank);
      const hasAlign = Object.prototype.hasOwnProperty.call(upd, 'l2_align');
      const nextAlign = hasAlign ? (upd.l2_align === 'right' ? 'right' : null) : item.l2_align;
      const nextData = {
        ...(item.data || {}),
        rank: nextRank,
        sort_order: nextRank,
      };
      if (hasAlign) {
        if (nextAlign === 'right') {
          nextData.l2_align = 'right';
          delete nextData.align;
        } else {
          delete nextData.l2_align;
          delete nextData.align;
        }
      }
      return {
        ...item,
        rank: nextRank,
        sort_order: nextRank,
        ...(hasAlign ? { l2_align: nextAlign } : {}),
        data: nextData,
      };
    })
    .sort(
      (a, b) =>
        Number(a.level ?? 1) - Number(b.level ?? 1) ||
        Number(a.rank ?? 100) - Number(b.rank ?? 100) ||
        String(a.label || '').localeCompare(String(b.label || ''))
    );
}

/**
 * Persists a batch of reordered nav_item ranks to Spoke saas.entities via PATCH /api/nav.
 */
export async function reorderNavItems({
  level = null,
  parent_id = null,
  items = [],
  notify = true,
  workspaceSlug = null,
  appSlug = null,
} = {}) {
  const token = await getBearerToken();
  if (!token) throw new Error('Hub session required to reorder navigation.');
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: true, updated: 0, items: [] };
  }

  const cleanWs = workspaceSlug ? String(workspaceSlug).trim().toLowerCase() : null;
  const cleanApp = appSlug ? String(appSlug).trim().toLowerCase() : null;
  const res = await fetch('/api/nav', {
    method: 'PATCH',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(cleanWs ? { 'X-Synolic-Workspace': cleanWs } : {}),
    },
    body: JSON.stringify({
      action: 'reorder',
      level,
      parent_id,
      ...(cleanApp ? { app_slug: cleanApp } : {}),
      items,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    throw new Error(json?.error || `HTTP ${res.status}`);
  }
  invalidateNavCache();
  if (notify === 'external') {
    notifyNavUpdated({ source: 'shell_optimistic_reorder' });
  } else if (notify) {
    notifyNavUpdated();
  }
  return json;
}

/**
 * Saves per-user navigation overrides (Policy: nav.user_navigation_builder) without mutating shared tenant nav.
 */
export async function saveUserNavPrefs({
  workspaceSlug = null,
  overrides = {},
  notify = 'external',
} = {}) {
  const token = await getBearerToken();
  if (!token) throw new Error('Hub session required to save navigation preferences.');
  const cleanWs = workspaceSlug ? String(workspaceSlug).trim().toLowerCase() : null;
  const res = await fetch('/api/nav', {
    method: 'POST',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(cleanWs ? { 'X-Synolic-Workspace': cleanWs } : {}),
    },
    body: JSON.stringify({
      action: 'save_user_prefs',
      workspace_slug: cleanWs,
      overrides: overrides && typeof overrides === 'object' ? overrides : {},
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    throw new Error(json?.error || `HTTP ${res.status}`);
  }
  invalidateNavCache();
  if (notify === 'external') {
    notifyNavUpdated({ source: 'shell_optimistic_reorder' });
  } else if (notify) {
    notifyNavUpdated();
  }
  return json;
}

/**
 * Reads active Spoke saas.entities rows of a given entity_type via /api/entities.
 */
export async function readEntities(entityType, { limit = 200, workspaceSlug = null } = {}) {
  const token = await getBearerToken();
  if (!token) {
    return { ok: false, items: [], error: 'Hub session required to read Spoke entities.' };
  }
  const cleanWs = workspaceSlug ? String(workspaceSlug).trim().toLowerCase() : '';
  const qs = new URLSearchParams({
    entity_type: String(entityType || '').trim(),
    limit: String(limit),
  });
  if (cleanWs) qs.set('workspace', cleanWs);
  const res = await fetch(`/api/entities?${qs.toString()}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      ...(cleanWs ? { 'X-Synolic-Workspace': cleanWs } : {}),
    },
    credentials: 'omit',
    cache: 'no-store',
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    return { ok: false, items: [], error: json?.error || `HTTP ${res.status}` };
  }
  return {
    ok: true,
    items: Array.isArray(json.items) ? json.items : [],
  };
}

/**
 * Formats a 9-digit WA UBI for display (XXX-XXX-XXX), or returns null when absent.
 */
export function formatUbiDisplay(ubi) {
  if (ubi === null || ubi === undefined) return null;
  const digits = String(ubi).replace(/[\s-]+/g, '').trim();
  if (!digits) return null;
  if (/^\d{9}$/.test(digits)) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return String(ubi).trim();
}

/**
 * Validates and normalizes WA UBI, Federal EIN, and state of formation for organization entities.
 */
export function validateAndNormalizeTaxIds({ ubi, ein, state_of_formation }) {
  let normalizedUbi = null;
  if (ubi !== null && ubi !== undefined && String(ubi).trim() !== '') {
    const digits = String(ubi).replace(/[\s-]+/g, '').trim();
    if (!/^\d{9}$/.test(digits)) {
      return {
        ok: false,
        error: 'WA UBI must be exactly 9 digits (e.g. 604077179 or 604-077-179).',
      };
    }
    normalizedUbi = digits;
  }

  let normalizedEin = null;
  if (ein !== null && ein !== undefined && String(ein).trim() !== '') {
    const digits = String(ein).replace(/[\s-]+/g, '').trim();
    if (!/^\d{9}$/.test(digits)) {
      return {
        ok: false,
        error: 'Federal EIN must be 9 digits (XX-XXXXXXX).',
      };
    }
    normalizedEin = `${digits.slice(0, 2)}-${digits.slice(2)}`;
  }

  const normalizedState =
    state_of_formation !== null && state_of_formation !== undefined && String(state_of_formation).trim() !== ''
      ? String(state_of_formation).trim().toUpperCase()
      : null;

  const isWa = normalizedState === 'WA';
  const tax_id_status =
    !normalizedUbi && !normalizedEin
      ? 'MISSING'
      : normalizedEin && (!isWa || normalizedUbi)
        ? 'COMPLETE'
        : 'PARTIAL';

  return {
    ok: true,
    ubi: normalizedUbi,
    ein: normalizedEin,
    state_of_formation: normalizedState,
    tax_id_status,
  };
}

/**
 * Creates or upserts an entity in Spoke saas.entities via POST /api/entities.
 */
export async function createEntity({ entity_type, slug, name, status, data }) {
  const token = await getBearerToken();
  if (!token) {
    return { ok: false, item: null, error: 'Hub session required to create Spoke entities.' };
  }
  const res = await fetch('/api/entities', {
    method: 'POST',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      entity_type,
      ...(slug ? { slug } : {}),
      name,
      ...(status ? { status } : {}),
      data,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    return { ok: false, item: null, error: json?.error || `HTTP ${res.status}` };
  }
  return { ok: true, item: json.item || null, sdpSync: json.sdpSync || null };
}

/**
 * Updates an existing entity in Spoke saas.entities via PATCH /api/entities.
 */
export async function updateEntity(id, { entity_type, name, data, app_slug }) {
  const token = await getBearerToken();
  if (!token) {
    return { ok: false, item: null, error: 'Hub session required to update Spoke entities.' };
  }
  const res = await fetch('/api/entities', {
    method: 'PATCH',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      id,
      entity_type,
      ...(app_slug ? { app_slug } : {}),
      ...(name ? { name } : {}),
      data,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    return { ok: false, item: null, error: json?.error || `HTTP ${res.status}` };
  }
  return { ok: true, item: json.item || null, sdpSync: json.sdpSync || null };
}

/**
 * Reads aggregated tasks from across all workspaces/sites, accessible products, and SDP parent disclosures
 * (strictly scoped when workspaceSlug is supplied).
 */
export async function readAggregatedBacklog({ workspaceSlug = null, assignee = null, limit = 1000 } = {}) {
  const token = await getBearerToken();
  if (!token) {
    return {
      ok: false,
      scope: workspaceSlug ? 'workspace' : 'parent_aggregated',
      workspace: workspaceSlug || null,
      items: [],
      workspaces: [],
      products: [],
      callerIdentity: null,
      summary: null,
      error: 'Hub session required to read aggregated backlog.',
    };
  }
  const qs = new URLSearchParams({
    kind: 'aggregated_backlog',
    limit: String(limit),
  });
  if (workspaceSlug) qs.set('workspace', String(workspaceSlug).trim().toLowerCase());
  if (assignee) qs.set('assignee', String(assignee).trim().toLowerCase());
  const res = await fetch(`/api/entities?${qs.toString()}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      ...getViewAsHeaders(),
      ...(workspaceSlug ? { 'X-Synolic-Workspace': String(workspaceSlug).trim().toLowerCase() } : {}),
    },
    credentials: 'omit',
    cache: 'no-store',
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    return {
      ok: false,
      scope: workspaceSlug ? 'workspace' : 'parent_aggregated',
      workspace: workspaceSlug || null,
      items: [],
      workspaces: [],
      products: [],
      callerIdentity: null,
      summary: null,
      error: json?.error || `HTTP ${res.status}`,
    };
  }
  return {
    ok: true,
    scope: json.scope || (workspaceSlug ? 'workspace' : 'parent_aggregated'),
    workspace: json.workspace || workspaceSlug || null,
    items: Array.isArray(json.items) ? json.items : [],
    workspaces: Array.isArray(json.workspaces) ? json.workspaces : [],
    products: Array.isArray(json.products) ? json.products : [],
    callerIdentity: json.callerIdentity || null,
    summary: json.summary || null,
  };
}

/**
 * Reads SDP backlog federation status and task sync counters.
 */
export async function readBacklogFederationStatus() {
  const token = await getBearerToken();
  if (!token) {
    return { ok: false, error: 'Hub session required to read SDP federation status.' };
  }
  const res = await fetch('/api/backlog-federation', {
    headers: { Authorization: `Bearer ${token}` },
    credentials: 'omit',
    cache: 'no-store',
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    return { ok: false, error: json?.error || `HTTP ${res.status}` };
  }
  return json;
}

/**
 * Triggers SDP backlog synchronization (bubble pending tasks up to SDP and pull cbdc-owned tasks down).
 */
export async function triggerSdpBacklogSync({ action = 'sync_now', task = null } = {}) {
  const token = await getBearerToken();
  if (!token) {
    return { ok: false, error: 'Hub session required to sync SDP backlog.' };
  }
  const res = await fetch('/api/backlog-federation', {
    method: 'POST',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action,
      ...(task ? { task } : {}),
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    return { ok: false, error: json?.error || `HTTP ${res.status}` };
  }
  return json;
}

const ASSIGNEE_STATUS_RANK = { owner: 4, accepted: 3, pending: 2, invited: 2, expired: 1 };

export function normalizePersonName(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[.,]+/g, '')
    .replace(/\s+/g, ' ');
}

function isDisplayNameBetter(candidateName, existingName) {
  const c = String(candidateName || '').trim();
  const e = String(existingName || '').trim();
  if (!c) return false;
  if (!e) return true;
  const cHasEmail = c.includes('@');
  const eHasEmail = e.includes('@');
  if (!cHasEmail && eHasEmail) return true;
  if (cHasEmail && !eHasEmail) return false;
  if (c.length > e.length) return true;
  return false;
}

/**
 * Deduplicates assignable people by email/userId, collapses matching name-only entries
 * into email-backed entries, prefers real display names over raw emails, and adds
 * domain-disambiguated `shortLabel` when distinct emails share a normalized name.
 */
export function dedupeAssignablePeople(rawEntries) {
  const list = Array.isArray(rawEntries) ? rawEntries : [];
  const byEmailOrUser = new Map();
  const nameOnly = [];

  for (const r of list) {
    if (!r || typeof r !== 'object') continue;
    const status = String(r.invite_status || r.status || '').trim().toLowerCase();
    if (status === 'revoked') continue;
    const email = String(r.email || r.invitee_email || '').trim().toLowerCase() || null;
    const userId = String(r.userId || r.user_id || '').trim() || null;
    const rawName = String(r.name || r.full_name || r.display_name || '').trim();
    if (!email && !rawName && !userId) continue;

    const candidate = {
      key: email ? `email:${email}` : userId ? `uid:${userId}` : `name:${normalizePersonName(rawName)}`,
      name: rawName || email || '',
      email,
      userId,
      role: String(r.role || '').trim().toLowerCase(),
      status,
    };

    if (!email && !userId) {
      nameOnly.push(candidate);
      continue;
    }

    // Match by email first, else by userId
    let mergeKey = email ? `email:${email}` : `uid:${userId}`;
    if (!byEmailOrUser.has(mergeKey) && userId) {
      for (const [k, existing] of byEmailOrUser.entries()) {
        if (existing.userId && existing.userId === userId) {
          mergeKey = k;
          break;
        }
      }
    }

    const existing = byEmailOrUser.get(mergeKey);
    if (!existing) {
      byEmailOrUser.set(mergeKey, candidate);
      continue;
    }
    const exRank = ASSIGNEE_STATUS_RANK[existing.status] || 0;
    const candRank = ASSIGNEE_STATUS_RANK[candidate.status] || 0;
    const nextEmail = existing.email || candidate.email;
    const nextKey = nextEmail ? `email:${nextEmail}` : existing.key;
    const merged = {
      key: nextKey,
      name: isDisplayNameBetter(candidate.name, existing.name) ? candidate.name : existing.name,
      email: nextEmail,
      userId: existing.userId || candidate.userId,
      role: candRank > exRank ? candidate.role || existing.role : existing.role || candidate.role,
      status: candRank > exRank ? candidate.status : existing.status,
    };
    if (nextKey !== mergeKey) {
      byEmailOrUser.delete(mergeKey);
    }
    byEmailOrUser.set(nextKey, merged);
  }

  // Pass 2: Collapse name-only entries into matching email-backed entries (or dedupe among themselves)
  const emailEntriesByNormName = new Map();
  for (const entry of byEmailOrUser.values()) {
    const norm = normalizePersonName(entry.name);
    if (!norm) continue;
    if (!emailEntriesByNormName.has(norm)) emailEntriesByNormName.set(norm, []);
    emailEntriesByNormName.get(norm).push(entry);
  }

  const standaloneNames = new Map();
  for (const entry of nameOnly) {
    const norm = normalizePersonName(entry.name);
    if (!norm) continue;
    const matches = emailEntriesByNormName.get(norm);
    if (matches && matches.length > 0) {
      // Already represented by an email-backed entry; upgrade its name/role/status if needed
      const target = matches[0];
      if (isDisplayNameBetter(entry.name, target.name)) target.name = entry.name;
      if (!target.role && entry.role) target.role = entry.role;
      continue;
    }
    const existing = standaloneNames.get(norm);
    if (!existing) {
      standaloneNames.set(norm, { ...entry, key: `name:${norm}` });
    } else if (isDisplayNameBetter(entry.name, existing.name)) {
      existing.name = entry.name;
    }
  }

  const combined = [...byEmailOrUser.values(), ...standaloneNames.values()];

  // Pass 3: Disambiguate identical display names across distinct emails
  const nameCounts = new Map();
  const nameDomainCounts = new Map();
  for (const p of combined) {
    const norm = normalizePersonName(p.name || p.email);
    if (!norm) continue;
    nameCounts.set(norm, (nameCounts.get(norm) || 0) + 1);
    if (p.email) {
      const dom = p.email.split('@')[1] || '';
      const ndKey = `${norm}|${dom}`;
      nameDomainCounts.set(ndKey, (nameDomainCounts.get(ndKey) || 0) + 1);
    }
  }

  return combined
    .map((p) => {
      const displayName = p.name || p.email;
      const norm = normalizePersonName(displayName);
      const hasDupName = (nameCounts.get(norm) || 0) > 1;
      const dom = p.email ? p.email.split('@')[1] || '' : '';
      const hasDupDomain = p.email && (nameDomainCounts.get(`${norm}|${dom}`) || 0) > 1;
      let shortLabel = displayName;
      if (hasDupName && p.email && displayName.toLowerCase() !== p.email.toLowerCase()) {
        shortLabel = hasDupDomain ? `${displayName} (${p.email})` : `${displayName} (${dom})`;
      }
      const label =
        p.name && p.email && p.name.toLowerCase() !== p.email.toLowerCase()
          ? `${p.name} (${p.email})`
          : p.name || p.email;
      return {
        key: p.key,
        name: p.name,
        email: p.email,
        role: p.role,
        status: p.status,
        label,
        shortLabel,
      };
    })
    .sort((a, b) => String(a.shortLabel || a.name || a.email).localeCompare(String(b.shortLabel || b.name || b.email)));
}

/**
 * Reads deduplicated assignable workspace members or global collaborators for task assignment pickers.
 */
export async function readAssignablePeople({ workspaceSlug = null, isAdmin = false } = {}) {
  const token = await getBearerToken();
  if (!token) return [];
  const ws = workspaceSlug ? String(workspaceSlug).trim().toLowerCase() : '';
  let rawList = [];

  try {
    if (ws) {
      const res = await fetch(
        `/api/entities?kind=workspace_members&workspace=${encodeURIComponent(ws)}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'X-Synolic-Workspace': ws,
            ...getViewAsHeaders(),
          },
          credentials: 'omit',
          cache: 'no-store',
        }
      );
      if (res.ok) {
        const json = await res.json().catch(() => null);
        rawList = Array.isArray(json?.items) ? json.items : [];
      }
    } else if (isAdmin) {
      const res = await fetch('/api/workspace-access', {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'omit',
        cache: 'no-store',
      });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        rawList = Array.isArray(json?.records) ? json.records : [];
      }
    }
  } catch {
    return [];
  }

  return dedupeAssignablePeople(rawList);
}

const taskAssigneesCache = new Map();
const TASK_ASSIGNEES_TTL_MS = 45_000;
let taskAssigneesListenersAttached = false;

function ensureTaskAssigneesCacheListener() {
  if (taskAssigneesListenersAttached || typeof window === 'undefined') return;
  taskAssigneesListenersAttached = true;
  window.addEventListener('synolic:workspace-members-updated', () => {
    taskAssigneesCache.clear();
  });
}

export function invalidateTaskAssigneesCache(workspaceSlug = null) {
  if (workspaceSlug === null) {
    taskAssigneesCache.clear();
    return;
  }
  const key = String(workspaceSlug || '').trim().toLowerCase() || 'root';
  taskAssigneesCache.delete(key);
}

/**
 * Reads allowed assignees strictly scoped to a specific workspace (or CloudBaud Root when null).
 * Enforces server-side membership scoping so cross-workspace assignment is impossible.
 */
export async function readTaskAssigneesForWorkspace(workspaceSlug = null, { forceRefresh = false } = {}) {
  ensureTaskAssigneesCacheListener();
  const ws = workspaceSlug ? String(workspaceSlug).trim().toLowerCase() : '';
  const key = ws || 'root';
  const fallbackName = ws || 'CloudBaud Root';

  if (!forceRefresh) {
    const cached = taskAssigneesCache.get(key);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.value;
    }
  }

  const token = await getBearerToken();
  if (!token) {
    return { workspace: ws || null, workspaceName: fallbackName, items: [] };
  }

  try {
    const res = await fetch(
      `/api/entities?kind=task_assignees&workspace=${encodeURIComponent(key)}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          ...(ws ? { 'X-Synolic-Workspace': ws } : {}),
          ...getViewAsHeaders(),
        },
        credentials: 'omit',
        cache: 'no-store',
      }
    );
    if (!res.ok) {
      return { workspace: ws || null, workspaceName: fallbackName, items: [] };
    }
    const json = await res.json().catch(() => null);
    const value = {
      workspace: json?.workspace || ws || null,
      workspaceName: json?.workspaceName || fallbackName,
      items: dedupeAssignablePeople(Array.isArray(json?.items) ? json.items : []),
    };
    taskAssigneesCache.set(key, { value, expiresAt: Date.now() + TASK_ASSIGNEES_TTL_MS });
    return value;
  } catch {
    return { workspace: ws || null, workspaceName: fallbackName, items: [] };
  }
}
