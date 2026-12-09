import { supabaseHub } from './supabase';
import { APP_SLUG, APP_DOMAIN } from './appConfig';

export const NAV_UPDATED_EVENT = 'synolic:nav_updated';
export const TOPBAR_BRAND_SCREEN_SLUG = 'component-topbar-brand';
export const DEFAULT_TOPBAR_SEARCH_SPEC = {
  widthPx: 436,
  heightPx: 32,
  placeholder: 'Search...',
  label: 'Quick Search',
  paddingX: 8,
  borderRadiusPx: 6,
  marginLeftPx: 4,
  visible: true,
};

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
    widthPx: clampInt(ctrl.w, 80, 480, DEFAULT_TOPBAR_SEARCH_SPEC.widthPx),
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

export function notifyNavUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NAV_UPDATED_EVENT));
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

export function computeNavHref(row, byNavKey) {
  const data = row?.data || {};
  const navKey = String(data.nav_key || row.slug || '');
  if (navKey === 'hub_home' || navKey === 'app_home_portal' || navKey === 'l3_home_overview') {
    return '/collaboration';
  }
  if (navKey === 'hub_finance') {
    return '/collaboration/finance';
  }
  if (navKey === 'l3_ops_hr_directory') {
    return '/collaboration/directory';
  }

  const landing = data.landing_page ? String(data.landing_page).trim() : '';
  if (landing) {
    if (landing === '/') return '/collaboration';
    if (landing === '/settings' || landing.startsWith('/settings/')) return landing;
    if (landing.startsWith('/collaboration')) return landing;
    if (landing.startsWith('/')) return `/collaboration${landing}`;
    return `/collaboration/${landing}`;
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
  return segments.length > 0 ? `/collaboration/${segments.join('/')}` : '/collaboration';
}

function normalizeNavRows(rows) {
  const list = Array.isArray(rows) ? rows : [];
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
        href: computeNavHref(row, byNavKey),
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

/**
 * Reads role-filtered canonical nav_item primitives from Spoke saas.entities via /api/nav.
 */
export async function readNavContext({ includeAll = false } = {}) {
  const token = await getBearerToken();
  if (!token) {
    return { items: [], user: null, source: 'unauthenticated' };
  }

  const qs = includeAll ? '?includeAll=1' : '';
  const res = await fetch(`/api/nav${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    console.warn('[synolicPrimitives] Failed to load /api/nav:', json?.error || `HTTP ${res.status}`);
    return { items: [], user: json?.user || null, source: json?.source || 'error', error: json?.error };
  }

  return {
    items: normalizeNavRows(json.items),
    user: json.user || null,
    topbarScreen: json.topbarScreen || null,
    source: json.source || 'saas.entities',
  };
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
export async function readAvatarMenuPolicy() {
  const fallback = [
    { key: 'settings', label: 'Settings', order: 10, action: 'open_settings' },
    { key: 'portal', label: 'Back to Portal', order: 20, action: 'go_portal' },
    { key: 'sign_out', label: 'Sign out', order: 30, action: 'sign_out' },
  ];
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
  return { items };
}

/**
 * Reads app branding metadata from Hub udm.entities (entity_type = 'app').
 */
export async function readAppBranding() {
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
  return {
    name: data.name || 'CloudBaud',
    domain: data.data?.domain || APP_DOMAIN,
  };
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

  const res = await fetch('/api/nav', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      id: id || undefined,
      nav_key,
      label,
      slug,
      landing_page: landing_page ?? href ?? null,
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
 * Reads active Spoke saas.entities rows of a given entity_type via /api/entities.
 */
export async function readEntities(entityType, { limit = 200 } = {}) {
  const token = await getBearerToken();
  if (!token) {
    return { ok: false, items: [], error: 'Hub session required to read Spoke entities.' };
  }
  const qs = new URLSearchParams({
    entity_type: String(entityType || '').trim(),
    limit: String(limit),
  });
  const res = await fetch(`/api/entities?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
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
  return { ok: true, item: json.item || null };
}

/**
 * Updates an existing entity in Spoke saas.entities via PATCH /api/entities.
 */
export async function updateEntity(id, { entity_type, name, data }) {
  const token = await getBearerToken();
  if (!token) {
    return { ok: false, item: null, error: 'Hub session required to update Spoke entities.' };
  }
  const res = await fetch('/api/entities', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      id,
      entity_type,
      ...(name ? { name } : {}),
      data,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    return { ok: false, item: null, error: json?.error || `HTTP ${res.status}` };
  }
  return { ok: true, item: json.item || null };
}
