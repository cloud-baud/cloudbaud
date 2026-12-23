// Server-side /api/nav endpoint for CloudBaud (Netlify Functions v2 + Vite dev middleware)
// Policies: nav.source_is_primitives, nav.every_item_requires_landing_page, security.api_routes_hub_auth_required,
// security.sysadmin_no_business_data, preserve_existing_content, events.immutable_append_only,
// perf.workspace_switch_and_api_hydration, workspace.cross_app_transparency.

import crypto from 'crypto';

const APP_SLUG = String(process.env.APP_SLUG || process.env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase();
const APP_DOMAIN = String(process.env.APP_DOMAIN || process.env.VITE_APP_DOMAIN || 'cloudbaud.com').trim().toLowerCase();
const ENTITY_TYPE = 'nav_item';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HUB_CALLER_CACHE_TTL_MS = 45_000;
const HUB_CALLER_CACHE_MAX = 200;
const NAV_META_CACHE_TTL_MS = 45_000;
const hubCallerCache = new Map();
const workspaceConfigCache = new Map();
const targetAppRoleCache = new Map();
const roleL1TemplateCache = new Map();

function getCachedEntry(map, key) {
  const entry = map.get(key);
  if (!entry) return undefined;
  if (Date.now() >= entry.expiresAt) {
    map.delete(key);
    return undefined;
  }
  return entry.value;
}

function setCachedEntry(map, key, value, ttlMs, maxEntries = HUB_CALLER_CACHE_MAX) {
  const now = Date.now();
  if (map.size >= maxEntries) {
    for (const [k, v] of map.entries()) {
      if (now >= v.expiresAt) map.delete(k);
    }
    while (map.size >= maxEntries) {
      const oldestKey = map.keys().next().value;
      if (oldestKey === undefined) break;
      map.delete(oldestKey);
    }
  }
  map.set(key, { value, expiresAt: now + ttlMs });
}

function kindForNavLevel(level) {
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

function getHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return headers.get(name) || headers.get(name.toLowerCase()) || '';
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return Array.isArray(v) ? v[0] || '' : String(v || '');
  }
  return '';
}

function resolveEnv(env = process.env) {
  return {
    hubUrl: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || env.VITE_SUPABASE_HUB_URL || '')
      .trim()
      .replace(/\/$/, ''),
    hubKey: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY || env.VITE_SUPABASE_HUB_PUBLISHABLE_KEY || '').trim(),
    hubServiceKey: String(env.CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY || env.SUPABASE_HUB_SERVICE_ROLE_KEY || '').trim(),
    spokeUrl: String(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '')
      .trim()
      .replace(/\/$/, ''),
    spokeKey: String(env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim(),
  };
}

function hubServiceHeaders(hubServiceKey, write = false) {
  const headers = {
    apikey: hubServiceKey,
    'Accept-Profile': 'udm',
  };
  if (!String(hubServiceKey || '').startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${hubServiceKey}`;
  }
  if (write) {
    headers['Content-Profile'] = 'udm';
    headers['Content-Type'] = 'application/json';
    headers.Prefer = 'return=representation';
  }
  return headers;
}

function spokeHeaders(spokeKey, write = false) {
  const headers = {
    apikey: spokeKey,
    'Accept-Profile': 'saas',
  };
  if (!String(spokeKey || '').startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${spokeKey}`;
  }
  if (write) {
    headers['Content-Profile'] = 'saas';
    headers['Content-Type'] = 'application/json';
    headers.Prefer = 'return=representation';
  }
  return headers;
}

function extractBearerToken(headers) {
  const auth = getHeader(headers, 'authorization');
  return auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
}

async function verifyHubCaller(headers, cfg) {
  const token = extractBearerToken(headers);
  if (!token) {
    return { ok: false, status: 401, error: 'Hub JWT Bearer token required.' };
  }

  const cacheKey = crypto.createHash('sha256').update(`${token}|${APP_SLUG}|${APP_DOMAIN}`).digest('hex');
  const cached = getCachedEntry(hubCallerCache, cacheKey);
  if (cached) return cached;

  const [userRes, rpcRes] = await Promise.all([
    fetch(`${cfg.hubUrl}/auth/v1/user`, {
      headers: { apikey: cfg.hubKey, Authorization: `Bearer ${token}` },
    }),
    fetch(`${cfg.hubUrl}/rest/v1/rpc/current_roles`, {
      method: 'POST',
      headers: {
        apikey: cfg.hubKey,
        Authorization: `Bearer ${token}`,
        'Content-Profile': 'udm',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_app_slug: APP_SLUG }),
    }).catch(() => null),
  ]);

  if (!userRes.ok) {
    return { ok: false, status: 401, error: `Invalid or expired Hub session (HTTP ${userRes.status}).` };
  }
  const user = await userRes.json();
  const email = String(user?.email || '').trim().toLowerCase();
  if (!email) {
    return { ok: false, status: 401, error: 'Hub session user has no email.' };
  }

  let roles = [];
  if (rpcRes && rpcRes.ok) {
    try {
      const parsed = await rpcRes.json();
      if (Array.isArray(parsed)) {
        roles = parsed.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean);
      }
    } catch {
      // Fall back below only if RPC returned nothing.
    }
  }

  if (roles.length === 0) {
    if (email === `admin@${APP_DOMAIN}` || (APP_SLUG === 'cloudbaud' && email === 'jish.nath@cloudbaud.com')) {
      roles = ['app_admin'];
    } else if (email === 'admin@synolic.tech') {
      roles = ['sys_admin'];
    }
  }

  const caller = { ok: true, email, userId: user.id || null, roles };
  setCachedEntry(hubCallerCache, cacheKey, caller, HUB_CALLER_CACHE_TTL_MS);
  return caller;
}

function sortNavRows(rows) {
  return [...rows].sort((a, b) => {
    const da = a.data || {};
    const db = b.data || {};
    const la = Number(da.level ?? 1);
    const lb = Number(db.level ?? 1);
    if (la !== lb) return la - lb;
    const ra = Number(da.rank ?? da.sort_order ?? 100);
    const rb = Number(db.rank ?? db.sort_order ?? 100);
    if (ra !== rb) return ra - rb;
    const nameA = String(da.label || a.name || a.slug || '');
    const nameB = String(db.label || b.name || b.slug || '');
    return nameA.localeCompare(nameB);
  });
}

function expandRoleAliases(callerRoles) {
  const roleSet = new Set(
    (Array.isArray(callerRoles) ? callerRoles : [])
      .map((r) => String(r || '').trim().toLowerCase())
      .filter(Boolean)
  );
  if (roleSet.has('app_owner')) roleSet.add('app_admin');
  if (roleSet.has('app_admin')) roleSet.add('app_owner');
  if (roleSet.has('sysadmin')) roleSet.add('sys_admin');
  if (roleSet.has('sys_admin')) roleSet.add('sysadmin');
  return roleSet;
}

const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const APP_ADMIN_ROLE_SET = new Set(['app_admin', 'app_owner', 'sys_admin', 'sysadmin']);
const ADMIN_ROLE_SET = new Set(['app_admin', 'app_owner', 'client_admin', 'sys_admin', 'sysadmin']);
const FINANCE_DOMAIN_ROLES = new Set(['spouse_cofiler', 'cpa_external', 'accountant', 'finance_admin', 'cfo']);

async function resolveOwnedWorkspaces(cfg, caller) {
  if (!caller?.email && !caller?.userId) return [];
  try {
    const acctRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(APP_SLUG)}&entity_type=eq.account&is_active=eq.true&select=id,data`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!acctRes.ok) return [];
    const accounts = (await acctRes.json()) || [];
    const acct = accounts.find(
      (a) =>
        String(a?.data?.email || '').trim().toLowerCase() === caller.email ||
        (caller.userId && String(a?.data?.user_id || '') === String(caller.userId))
    );
    if (!acct?.id) return [];

    const relRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(APP_SLUG)}&from_entity_id=eq.${encodeURIComponent(acct.id)}&relationship_type=eq.member_of&is_active=eq.true&select=to_entity_id,metadata`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!relRes.ok) return [];
    const rels = (await relRes.json()) || [];
    const ownedIds = [
      ...new Set(
        rels
          .filter((r) => String(r?.metadata?.access || '').trim().toLowerCase() === 'owner')
          .map((r) => r.to_entity_id)
          .filter(Boolean)
      ),
    ];
    if (!ownedIds.length) return [];

    const wsRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(APP_SLUG)}&entity_type=eq.workspace&is_active=eq.true&id=in.(${ownedIds.join(',')})&select=slug`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!wsRes.ok) return [];
    const workspaces = (await wsRes.json()) || [];
    return workspaces.map((w) => String(w.slug || '').trim().toLowerCase()).filter(Boolean);
  } catch {
    return [];
  }
}

async function fetchTargetAppRoles(cfg, token, targetAppSlug) {
  const cleanApp = String(targetAppSlug || '').trim().toLowerCase();
  if (!token || !cleanApp || !SLUG_RE.test(cleanApp)) return [];
  const cacheKey = crypto.createHash('sha256').update(`${token}|${cleanApp}`).digest('hex');
  const cached = getCachedEntry(targetAppRoleCache, cacheKey);
  if (cached !== undefined) return cached;
  try {
    const rpcRes = await fetch(`${cfg.hubUrl}/rest/v1/rpc/current_roles`, {
      method: 'POST',
      headers: {
        apikey: cfg.hubKey,
        Authorization: `Bearer ${token}`,
        'Content-Profile': 'udm',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_app_slug: cleanApp }),
    });
    if (!rpcRes.ok) return [];
    const parsed = await rpcRes.json().catch(() => null);
    const roles = Array.isArray(parsed)
      ? [...new Set(parsed.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean))]
      : [];
    // Zero fallback: never infer app_admin/sys_admin for a target app when Hub returns [].
    setCachedEntry(targetAppRoleCache, cacheKey, roles, NAV_META_CACHE_TTL_MS);
    return roles;
  } catch {
    return [];
  }
}

async function fetchHubWorkspaceMembership(cfg, caller, workspaceSlug, targetAppSlug = null) {
  const empty = { isMember: false, access: null, roles: [], allowedApps: null };
  const wsSlug = String(workspaceSlug || '').trim().toLowerCase();
  if (!cfg.hubUrl || !cfg.hubServiceKey || !wsSlug || !caller?.email) return empty;
  try {
    const h = hubServiceHeaders(cfg.hubServiceKey, false);
    const [acctRes, wsRes] = await Promise.all([
      fetch(`${cfg.hubUrl}/rest/v1/entities?entity_type=eq.account&is_active=eq.true&select=id,slug,data`, { headers: h }),
      fetch(
        `${cfg.hubUrl}/rest/v1/entities?app_slug=eq.synolic-hub&entity_type=eq.workspace&slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&select=id,slug,data&limit=1`,
        { headers: h }
      ),
    ]);
    if (!acctRes.ok || !wsRes.ok) return empty;
    const accounts = (await acctRes.json()) || [];
    const acct = accounts.find(
      (a) =>
        String(a?.data?.email || '').trim().toLowerCase() === caller.email ||
        (caller.userId && String(a?.data?.user_id || '') === String(caller.userId))
    );
    const ws = ((await wsRes.json()) || [])[0] || null;
    if (!acct?.id || !ws?.id) return empty;

    const relRes = await fetch(
      `${cfg.hubUrl}/rest/v1/relationships?app_slug=eq.synolic-hub&from_entity_id=eq.${encodeURIComponent(acct.id)}&to_entity_id=eq.${encodeURIComponent(ws.id)}&relationship_type=eq.member_of&is_active=eq.true&select=id,metadata`,
      { headers: h }
    );
    if (!relRes.ok) return empty;
    const rels = (await relRes.json()) || [];
    if (!Array.isArray(rels) || rels.length === 0) return empty;

    const matchApps = [APP_SLUG, targetAppSlug]
      .map((x) => String(x || '').trim().toLowerCase())
      .filter(Boolean);

    let access = null;
    const roleList = [];
    let matchedAnyEdge = false;
    for (const r of rels) {
      const meta = r?.metadata && typeof r.metadata === 'object' ? r.metadata : {};
      const allowedApps = Array.isArray(meta.allowed_apps)
        ? meta.allowed_apps.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)
        : [];
      if (allowedApps.length > 0 && !allowedApps.some((a) => matchApps.includes(a))) {
        continue;
      }
      matchedAnyEdge = true;
      const edgeAccess = String(meta.access || 'member').trim().toLowerCase();
      if (access !== 'owner') access = edgeAccess;
      if (typeof meta.role === 'string') {
        const clean = meta.role.trim().toLowerCase();
        if (clean && SLUG_RE.test(clean)) roleList.push(clean);
      }
      if (Array.isArray(meta.roles)) {
        for (const item of meta.roles) {
          const clean = String(item || '').trim().toLowerCase();
          if (clean && SLUG_RE.test(clean)) roleList.push(clean);
        }
      }
    }
    if (!matchedAnyEdge) return empty;
    return {
      isMember: true,
      access: access || 'member',
      roles: [...new Set(roleList)],
      allowedApps: null,
    };
  } catch {
    return empty;
  }
}

async function fetchSpokeWorkspaceMembership(cfg, caller, workspaceSlug) {
  const empty = { isMember: false, access: null, roles: [] };
  const wsSlug = String(workspaceSlug || '').trim().toLowerCase();
  if (!wsSlug || (!caller?.email && !caller?.userId)) return empty;
  try {
    const [acctRes, wsRes] = await Promise.all([
      fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(APP_SLUG)}&entity_type=eq.account&is_active=eq.true&select=id,slug,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      ),
      fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(APP_SLUG)}&entity_type=eq.workspace&slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&select=id,slug&limit=1`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      ),
    ]);
    if (!acctRes.ok || !wsRes.ok) return empty;
    const accounts = (await acctRes.json()) || [];
    const acct = accounts.find(
      (a) =>
        String(a?.data?.email || '').trim().toLowerCase() === caller.email ||
        (caller.userId && String(a?.data?.user_id || '') === String(caller.userId))
    );
    const workspaces = (await wsRes.json()) || [];
    const ws = workspaces?.[0] || null;
    if (!acct?.id || !ws?.id) return empty;

    const relRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(APP_SLUG)}&from_entity_id=eq.${encodeURIComponent(acct.id)}&to_entity_id=eq.${encodeURIComponent(ws.id)}&relationship_type=eq.member_of&is_active=eq.true&select=id,metadata`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!relRes.ok) return empty;
    const rels = (await relRes.json()) || [];
    if (!Array.isArray(rels) || rels.length === 0) return empty;

    let access = null;
    const roleList = [];
    for (const r of rels) {
      const meta = r?.metadata && typeof r.metadata === 'object' ? r.metadata : {};
      const edgeAccess = String(meta.access || 'member').trim().toLowerCase();
      if (access !== 'owner') access = edgeAccess;
      if (typeof meta.role === 'string') {
        const clean = meta.role.trim().toLowerCase();
        if (clean && SLUG_RE.test(clean)) roleList.push(clean);
      }
      if (Array.isArray(meta.roles)) {
        for (const item of meta.roles) {
          const clean = String(item || '').trim().toLowerCase();
          if (clean && SLUG_RE.test(clean)) roleList.push(clean);
        }
      }
    }
    // Zero inference from access='owner': only explicit metadata.role / metadata.roles grants roles.
    return {
      isMember: true,
      access: access || 'member',
      roles: [...new Set(roleList)],
    };
  } catch {
    return empty;
  }
}

async function fetchWorkspaceMembership(cfg, caller, workspaceSlug, targetAppSlug = null) {
  const [spokeMem, hubMem] = await Promise.all([
    fetchSpokeWorkspaceMembership(cfg, caller, workspaceSlug),
    fetchHubWorkspaceMembership(cfg, caller, workspaceSlug, targetAppSlug),
  ]);
  const isMember = Boolean(spokeMem.isMember || hubMem.isMember);
  const access =
    spokeMem.access === 'owner' || hubMem.access === 'owner'
      ? 'owner'
      : spokeMem.access || hubMem.access || null;
  const roles = [...new Set([...(spokeMem.roles || []), ...(hubMem.roles || [])])];
  return { isMember, access, roles };
}

async function resolveViewAs(headers, cfg, caller, { isolatedContext = null } = {}) {
  const rawRole = String(getHeader(headers, 'x-synolic-view-as-role') || '').trim().toLowerCase();
  const rawWorkspace = String(getHeader(headers, 'x-synolic-view-as-workspace') || '').trim().toLowerCase();
  if (!rawRole || !SLUG_RE.test(rawRole)) return null;
  const workspace = rawWorkspace && SLUG_RE.test(rawWorkspace) ? rawWorkspace : null;

  if (isolatedContext) {
    const { activeWorkspace, isolatedRoles, isTargetAdmin, memberAccess } = isolatedContext;
    if (isTargetAdmin && (!workspace || workspace === activeWorkspace)) {
      return {
        active: true,
        role: rawRole,
        workspace: workspace || activeWorkspace,
        realRoles: isolatedRoles,
        scope: 'admin',
      };
    }
    if (
      memberAccess === 'owner' &&
      !ADMIN_ROLE_SET.has(rawRole) &&
      (!workspace || workspace === activeWorkspace)
    ) {
      return {
        active: true,
        role: rawRole,
        workspace: workspace || activeWorkspace,
        realRoles: isolatedRoles,
        scope: 'workspace_owner',
      };
    }
    return null;
  }

  const realSet = expandRoleAliases(caller.roles);
  const realIsAdmin = realSet.has('app_admin') || realSet.has('sys_admin');
  if (realIsAdmin) {
    return { active: true, role: rawRole, workspace, realRoles: caller.roles, scope: 'admin' };
  }

  // Workspace owners may View As non-admin roles strictly within a workspace they own.
  if (!workspace || ADMIN_ROLE_SET.has(rawRole)) return null;
  const owned = await resolveOwnedWorkspaces(cfg, caller);
  if (!owned.includes(workspace)) return null;
  return { active: true, role: rawRole, workspace, realRoles: caller.roles, scope: 'workspace_owner' };
}

async function fetchRoleL1Template(cfg, roleSlug) {
  if (!roleSlug) return null;
  const cacheKey = `${APP_SLUG}|${String(roleSlug).trim().toLowerCase()}`;
  const cached = getCachedEntry(roleL1TemplateCache, cacheKey);
  if (cached !== undefined) return cached;
  try {
    const policyType = `role_l1_template::${roleSlug}`;
    const res = await fetch(
      `${cfg.hubUrl}/rest/v1/policies?policy_type=eq.${encodeURIComponent(policyType)}&is_active=eq.true&select=rule&limit=1`,
      {
        headers: {
          apikey: cfg.hubKey,
          Authorization: `Bearer ${cfg.hubKey}`,
          'Accept-Profile': 'udm',
        },
      }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    const rule = rows?.[0]?.rule;
    if (!rule || typeof rule !== 'object') {
      setCachedEntry(roleL1TemplateCache, cacheKey, null, NAV_META_CACHE_TTL_MS);
      return null;
    }
    const list = rule.l1_nav_keys || rule.l1_slugs || rule.allowed_l1 || rule.l1 || null;
    if (!Array.isArray(list) || list.length === 0) {
      setCachedEntry(roleL1TemplateCache, cacheKey, null, NAV_META_CACHE_TTL_MS);
      return null;
    }
    const allowlist = new Set(list.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean));
    setCachedEntry(roleL1TemplateCache, cacheKey, allowlist, NAV_META_CACHE_TTL_MS);
    return allowlist;
  } catch {
    return null;
  }
}

async function fetchWorkspaceConfig(cfg, workspaceSlug) {
  if (!workspaceSlug) return null;
  const wsKey = `${APP_SLUG}|${String(workspaceSlug).trim().toLowerCase()}`;
  const cached = getCachedEntry(workspaceConfigCache, wsKey);
  if (cached !== undefined) return cached;
  try {
    const res = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(APP_SLUG)}&entity_type=eq.workspace&slug=eq.${encodeURIComponent(workspaceSlug)}&is_active=eq.true&select=data&limit=1`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    let data = rows?.[0]?.data;
    let matchedViaJobApp = false;
    if (!data || typeof data !== 'object') {
      const jobRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(APP_SLUG)}&entity_type=eq.job_application&slug=eq.${encodeURIComponent(workspaceSlug)}&is_active=eq.true&select=data&limit=1`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      if (jobRes.ok) {
        const jobRows = await jobRes.json().catch(() => []);
        if (jobRows?.[0]?.data && typeof jobRows[0].data === 'object') {
          data = jobRows[0].data;
          matchedViaJobApp = true;
        }
      }
    }
    if (!data || typeof data !== 'object') {
      setCachedEntry(workspaceConfigCache, wsKey, null, NAV_META_CACHE_TTL_MS);
      return null;
    }
    const workspaceKind = String(data.workspace_kind || '').trim().toLowerCase() || null;
    const explicit = String(data.target_role || data.required_role || '').trim().toLowerCase();
    let targetRole = null;
    if (explicit && SLUG_RE.test(explicit)) {
      targetRole = explicit;
    } else if (workspaceKind === 'job_application' || matchedViaJobApp) {
      targetRole = 'recruiter';
    }
    const isJobApplication = Boolean(
      workspaceKind === 'job_application' || targetRole === 'recruiter' || matchedViaJobApp
    );
    const rawNavMode = String(data.nav_mode || '').trim().toLowerCase();
    const navMode = rawNavMode === 'isolated' || rawNavMode === 'app_owned' ? 'isolated' : 'inherit';
    const rawTargetApp = String(data.target_app_slug || '').trim().toLowerCase();
    const targetAppSlug = rawTargetApp && SLUG_RE.test(rawTargetApp) ? rawTargetApp : null;
    const rawTargetDomain = String(data.target_domain || '').trim().toLowerCase();
    const targetDomain = rawTargetDomain || null;
    const resolved = {
      targetRole,
      navMode,
      targetAppSlug,
      targetDomain,
      workspaceKind,
      isJobApplication,
      name: String(data.name || '').trim() || null,
    };
    setCachedEntry(workspaceConfigCache, wsKey, resolved, NAV_META_CACHE_TTL_MS);
    return resolved;
  } catch {
    return null;
  }
}

async function resolveMemberWorkspaceSlugs(cfg, caller) {
  if (!caller?.email && !caller?.userId) return [];
  try {
    const acctRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(APP_SLUG)}&entity_type=eq.account&is_active=eq.true&select=id,data`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!acctRes.ok) return [];
    const accounts = (await acctRes.json()) || [];
    const acct = accounts.find(
      (a) =>
        String(a?.data?.email || '').trim().toLowerCase() === caller.email ||
        (caller.userId && String(a?.data?.user_id || '') === String(caller.userId))
    );
    if (!acct?.id) return [];

    const relRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(APP_SLUG)}&from_entity_id=eq.${encodeURIComponent(acct.id)}&relationship_type=in.(member_of,invited_to)&is_active=eq.true&select=to_entity_id,relationship_type,metadata`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!relRes.ok) return [];
    const rels = (await relRes.json()) || [];
    const nowMs = Date.now();
    const wsIds = [
      ...new Set(
        rels
          .filter((r) => {
            if (!r?.to_entity_id) return false;
            if (r.relationship_type === 'member_of') return true;
            const meta = r?.metadata && typeof r.metadata === 'object' ? r.metadata : {};
            const st = String(meta.status || '').trim().toLowerCase();
            if (st === 'revoked' || st === 'expired') return false;
            const exp = meta.expires_at ? Date.parse(meta.expires_at) : NaN;
            return !Number.isFinite(exp) || exp >= nowMs;
          })
          .map((r) => r.to_entity_id)
      ),
    ];
    if (!wsIds.length) return [];

    const wsRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(APP_SLUG)}&entity_type=eq.workspace&is_active=eq.true&id=in.(${wsIds.join(',')})&select=slug`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!wsRes.ok) return [];
    const workspaces = (await wsRes.json()) || [];
    return [...new Set(workspaces.map((w) => String(w.slug || '').trim().toLowerCase()).filter(Boolean))];
  } catch {
    return [];
  }
}

const WORKSPACE_MEMBER_ALLOWED_L1_KEYS = new Set([
  'hub_home',
  'hub_engineering',
  'hub_finance',
  'hub_sales',
  'hub_marketing',
  'hub_operations',
  'hub_settings',
]);

const WORKSPACE_MEMBER_DENIED_NAV_KEYS = new Set([
  'ops_legal',
  'ops_hr',
  'ops_procurement',
  'ops_supply_chain',
  'app_taxes',
  'app_accounting',
  'app_investments',
  'app_crm',
  'app_cloudbaud',
  'app_infra',
  'app_ai_agents',
  'app_home_realwize',
  'app_home_mergers360',
  'app_home_nriessentials',
  'app_home_legalbench',
  'app_home_rb',
  'app_home_seattle_tech',
  'app_eng_seattle_tech',
  'settings_cat_admin',
  'l3_ops_log_shipments',
  'l3_ops_log_warehousing',
  'l3_ops_log_routing',
  'l3_ops_log_carriers',
]);

function isDeniedForWorkspaceMember(navKey, slug) {
  const candidates = [navKey, slug].filter(Boolean);
  for (const k of candidates) {
    if (WORKSPACE_MEMBER_DENIED_NAV_KEYS.has(k)) return true;
    if (
      k.startsWith('recruiter_') ||
      k.startsWith('l3_ops_sc_') ||
      k.startsWith('l4_ops_sc_') ||
      k.startsWith('l3_fin_') ||
      (k.startsWith('l4_fin_') && !k.startsWith('l4_fin_inv_') && !k.startsWith('l4_fin_sub_')) ||
      k.startsWith('settings_blade_admin') ||
      k.startsWith('settings_blade_shell') ||
      k.startsWith('settings_blade_storage')
    ) {
      return true;
    }
  }
  return false;
}

const USER_NAV_PREF_TYPE = 'user_nav_preference';
const ALLOWED_USER_PREF_FIELDS = ['label', 'hidden', 'rank', 'parent_id', 'level', 'l2_align'];

function userNavPrefSlug(userId, workspaceSlug = null) {
  const ws = workspaceSlug ? String(workspaceSlug).trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-') : 'global';
  const uid = String(userId || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '');
  return `user-nav-${uid}-${ws}`;
}

async function fetchUserNavPrefs(cfg, userId, workspaceSlug = null, appSlug = APP_SLUG) {
  if (!userId || !cfg?.spokeUrl || !cfg?.spokeKey) return null;
  const slug = userNavPrefSlug(userId, workspaceSlug);
  const res = await fetch(
    `${cfg.spokeUrl}/rest/v1/entities?select=id,slug,data&app_slug=eq.${encodeURIComponent(
      appSlug
    )}&entity_type=eq.${encodeURIComponent(USER_NAV_PREF_TYPE)}&slug=eq.${encodeURIComponent(slug)}&limit=1`,
    { headers: spokeHeaders(cfg.spokeKey, false) }
  ).catch(() => null);
  if (!res?.ok) return null;
  const rows = await res.json().catch(() => []);
  return rows?.[0] || null;
}

function sanitizeUserNavOverrides(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean = {};
  for (const [key, val] of Object.entries(raw)) {
    const cleanKey = String(key || '').trim();
    if (!cleanKey || !val || typeof val !== 'object' || Array.isArray(val)) continue;
    const entry = {};
    for (const field of ALLOWED_USER_PREF_FIELDS) {
      if (!(field in val)) continue;
      if (field === 'label' && typeof val.label === 'string' && val.label.trim()) {
        entry.label = val.label.trim().slice(0, 80);
      } else if (field === 'hidden' && typeof val.hidden === 'boolean') {
        entry.hidden = val.hidden;
      } else if (field === 'rank' && Number.isFinite(Number(val.rank))) {
        entry.rank = Math.max(0, Math.min(9999, Number(val.rank)));
      } else if (field === 'parent_id' && (val.parent_id === null || typeof val.parent_id === 'string')) {
        entry.parent_id = val.parent_id ? String(val.parent_id).trim() : null;
      } else if (field === 'level' && [1, 2, 3, 4].includes(Number(val.level))) {
        entry.level = Number(val.level);
      } else if (field === 'l2_align') {
        const alignVal = String(val.l2_align || '').trim().toLowerCase();
        if (alignVal === 'left' || alignVal === 'right') {
          entry.l2_align = alignVal;
        }
      }
    }
    if (Object.keys(entry).length > 0) clean[cleanKey] = entry;
  }
  return clean;
}

function applyUserNavPrefs(items, prefRow) {
  const overrides = prefRow?.data?.overrides;
  if (!overrides || typeof overrides !== 'object') return items;
  const merged = items.map((row) => {
    const d = row.data || {};
    const key = String(d.nav_key || row.slug || '').trim();
    const ov = overrides[key] || overrides[row.slug];
    if (!ov) return row;
    const nextLevel = ov.level != null ? Number(ov.level) : Number(d.level ?? 1);
    const levelChanged = nextLevel !== Number(d.level ?? 1);
    const nextKind = levelChanged
      ? nextLevel === 1
        ? 'hub_item'
        : nextLevel === 2
          ? 'app_nav_item'
          : nextLevel === 3
            ? 'left_nav_item'
            : 'filter_nav_item'
      : d.kind;
    return {
      ...row,
      ...(ov.label ? { name: ov.label } : {}),
      data: {
        ...d,
        ...(ov.label ? { label: ov.label } : {}),
        ...(typeof ov.hidden === 'boolean' ? { user_hidden: ov.hidden } : {}),
        ...(ov.rank != null ? { rank: Number(ov.rank), sort_order: Number(ov.rank) } : {}),
        ...('parent_id' in ov ? { parent_id: ov.parent_id } : {}),
        ...(ov.l2_align ? { l2_align: ov.l2_align } : {}),
        ...(levelChanged ? { level: nextLevel, kind: nextKind } : {}),
        has_user_override: true,
      },
    };
  });
  return sortNavRows(merged);
}

async function saveUserNavPrefs(cfg, caller, workspaceSlug, rawOverrides, appSlug = APP_SLUG) {
  const slug = userNavPrefSlug(caller.userId, workspaceSlug);
  const overrides = sanitizeUserNavOverrides(rawOverrides);
  const existing = await fetchUserNavPrefs(cfg, caller.userId, workspaceSlug, appSlug);
  const nextData = {
    kind: USER_NAV_PREF_TYPE,
    user_id: caller.userId,
    user_email: caller.email || null,
    workspace_slug: workspaceSlug || null,
    overrides,
    updated_at: new Date().toISOString(),
  };

  if (existing?.id) {
    const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(existing.id)}`, {
      method: 'PATCH',
      headers: spokeHeaders(cfg.spokeKey, true),
      body: JSON.stringify({ data: nextData, is_active: true }),
    });
    if (!res.ok) throw new Error(`Failed to update user nav prefs (${res.status}): ${await res.text()}`);
    await appendSpokeNavEvent(cfg, 'user_nav_preference.updated', caller.email, existing.id, slug, {
      workspace_slug: workspaceSlug || null,
      override_count: Object.keys(overrides).length,
    }, appSlug);
    return { id: existing.id, slug, overrides };
  }

  const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities`, {
    method: 'POST',
    headers: spokeHeaders(cfg.spokeKey, true),
    body: JSON.stringify({
      app_slug: appSlug,
      entity_type: USER_NAV_PREF_TYPE,
      slug,
      name: `Nav Prefs (${caller.email || caller.userId})`,
      status: 'ACTIVE',
      is_active: true,
      data: nextData,
    }),
  });
  if (!res.ok) throw new Error(`Failed to save user nav prefs (${res.status}): ${await res.text()}`);
  const inserted = await res.json().catch(() => []);
  const entityId = inserted?.[0]?.id || null;
  await appendSpokeNavEvent(cfg, 'user_nav_preference.updated', caller.email, entityId, slug, {
    workspace_slug: workspaceSlug || null,
    override_count: Object.keys(overrides).length,
  }, appSlug);
  return { id: entityId, slug, overrides };
}

function sanitizeNavItemForNonAdmin(row) {
  if (!row || typeof row !== 'object') return row;
  const d = row.data && typeof row.data === 'object' ? { ...row.data } : {};
  delete d.visible_in_workspaces;
  delete d.hidden_in_workspaces;
  delete d.workspace_labels;
  delete d.workspace_slugs;
  delete d.workspace_parents;
  delete d.workspace_levels;
  delete d.role_labels;
  delete d.role_slugs;
  return { ...row, data: d };
}

function filterRowsByRoleAndAncestors(
  sortedRows,
  callerRoles,
  { l1Allowlist = null, workspaceSlug = null, workspaceMemberMode = false, workspaceName = null, financeDomainOnly = false, callerEmail = '' } = {}
) {
  const normalizedCallerEmail = String(callerEmail || '').trim().toLowerCase();
  const isStrictPrimitivesCaller =
    expandRoleAliases(callerRoles).has('app_admin') && normalizedCallerEmail === 'jish.nath@cloudbaud.com';
  const roleSet = expandRoleAliases(callerRoles);
  const byNavKey = new Map();
  const byId = new Map();
  for (const r of sortedRows) {
    const key = String(r.data?.nav_key || r.slug);
    byNavKey.set(key, r);
    byId.set(r.id, r);
  }

  const visibleIds = new Set();
  const resolvedById = new Map();
  const visible = [];
  const eligible = sortedRows.filter((r) => {
    const d = r.data || {};
    const level = Number(d.level ?? 1);
    const navKey = String(d.nav_key || r.slug || '').toLowerCase();
    const slug = String(d.slug || r.slug || '').toLowerCase();

    // Optional workspace-scoped nav item: only visible when matching active workspace
    const itemWs = d.workspace_slug ? String(d.workspace_slug).trim().toLowerCase() : null;
    if (itemWs && workspaceSlug && itemWs !== workspaceSlug) return false;

    // Optional workspace-scoped visibility allowlist (e.g. show the 4 bootcamps only inside SC workspaces)
    if (Array.isArray(d.visible_in_workspaces) && d.visible_in_workspaces.length > 0) {
      const allowedWs = d.visible_in_workspaces.map((x) => String(x || '').trim().toLowerCase());
      if (!workspaceSlug || !allowedWs.includes(workspaceSlug)) return false;
    }

    // Optional workspace-scoped exclusions (e.g. hide CloudBaud internal Taxes/Ledger inside SC workspaces)
    if (workspaceSlug && Array.isArray(d.hidden_in_workspaces)) {
      if (d.hidden_in_workspaces.map((x) => String(x || '').trim().toLowerCase()).includes(workspaceSlug)) {
        return false;
      }
    }

    // Optional Home-only nav item: only visible on CloudBaud Home (hidden inside any client/recruiter workspace)
    if (d.home_only === true && workspaceSlug) return false;

    // Strictly lock Primitives (Core) to app_admin + jish.nath@cloudbaud.com
    if ((navKey === 'settings_blade_primitives' || slug === 'primitives') && !isStrictPrimitivesCaller) {
      return false;
    }

    // Strict allowlist / denylist for non-admin workspace members
    if (workspaceMemberMode) {
      if (level === 1 && !WORKSPACE_MEMBER_ALLOWED_L1_KEYS.has(navKey) && !WORKSPACE_MEMBER_ALLOWED_L1_KEYS.has(slug)) {
        return false;
      }
      if (isDeniedForWorkspaceMember(navKey, slug)) return false;
    }

    // Direct Finance-only L1 access: strictly expose hub_finance at Level 1 (hide Home, Settings, Engineering, Sales, Ops)
    if (financeDomainOnly && level === 1) {
      if (navKey !== 'hub_finance' && slug !== 'finance') return false;
    }

    // Optional Hub role_l1_template::<role> policy gate for Level 1 items
    if (level === 1 && l1Allowlist && navKey !== 'hub_home' && navKey !== 'hub_settings') {
      if (!l1Allowlist.has(navKey) && !l1Allowlist.has(slug)) return false;
    }

    const roles = Array.isArray(d.roles) ? d.roles : [];
    const roleMatch = roles.length === 0 || roles.some((role) => roleSet.has(String(role).toLowerCase()));
    if (!roleMatch) return false;

    return true;
  });

  // Fixed-point loop so workspace_parents reparenting works even when the target parent
  // has a higher rank or level than the reparented child (e.g. hub_engineering -> hub_operations).
  let progressed = true;
  for (let pass = 0; pass < 6 && progressed; pass += 1) {
    progressed = false;
    for (const r of eligible) {
      if (visibleIds.has(r.id)) continue;
      const d = r.data || {};
      const level = Number(d.level ?? 1);
      const navKey = String(d.nav_key || r.slug || '').toLowerCase();
      const slug = String(d.slug || r.slug || '').toLowerCase();

      const wsParents = d.workspace_parents && typeof d.workspace_parents === 'object' ? d.workspace_parents : null;
      const effectiveParentRef =
        workspaceSlug && wsParents && typeof wsParents[workspaceSlug] === 'string' && wsParents[workspaceSlug].trim()
          ? wsParents[workspaceSlug].trim()
          : (d.parent_id || r.parent_id || null);

      let effectiveParentRow = null;
      if (effectiveParentRef) {
        effectiveParentRow = byNavKey.get(effectiveParentRef) || byId.get(effectiveParentRef);
        if (!effectiveParentRow || !visibleIds.has(effectiveParentRow.id)) continue;
      }

      const wsLevels = d.workspace_levels && typeof d.workspace_levels === 'object' ? d.workspace_levels : null;
      const explicitWsLevel =
        workspaceSlug && wsLevels && wsLevels[workspaceSlug] !== undefined && Number.isFinite(Number(wsLevels[workspaceSlug]))
          ? Number(wsLevels[workspaceSlug])
          : null;
      const parentResolved = effectiveParentRow ? resolvedById.get(effectiveParentRow.id) : null;
      const parentResolvedLevel = parentResolved ? Number(parentResolved.data?.level ?? parentResolved.level ?? 1) : null;
      const reparented = effectiveParentRef && effectiveParentRef !== (d.parent_id || r.parent_id || null);
      const parentShifted =
        parentResolved && parentResolvedLevel !== Number(effectiveParentRow.data?.level ?? effectiveParentRow.level ?? 1);
      const effectiveLevel =
        explicitWsLevel != null
          ? explicitWsLevel
          : reparented || parentShifted
            ? Math.min(4, Math.max(1, (parentResolvedLevel ?? 0) + 1))
            : level;

      visibleIds.add(r.id);
      progressed = true;
      // Apply optional data-driven workspace_labels / role_labels & workspace_slugs / role_slugs overrides
      const wsLabels = d.workspace_labels && typeof d.workspace_labels === 'object' ? d.workspace_labels : null;
      const roleLabels = d.role_labels && typeof d.role_labels === 'object' ? d.role_labels : null;
      const wsSlugs = d.workspace_slugs && typeof d.workspace_slugs === 'object' ? d.workspace_slugs : null;
      const roleSlugs = d.role_slugs && typeof d.role_slugs === 'object' ? d.role_slugs : null;

      let displayLabel = null;
      if (workspaceSlug && wsLabels && typeof wsLabels[workspaceSlug] === 'string' && wsLabels[workspaceSlug].trim()) {
        displayLabel = wsLabels[workspaceSlug].trim();
      } else if (roleLabels) {
        for (const role of callerRoles || []) {
          const key = String(role || '').trim().toLowerCase();
          if (key && typeof roleLabels[key] === 'string' && roleLabels[key].trim()) {
            displayLabel = roleLabels[key].trim();
            break;
          }
        }
      }
      if (workspaceMemberMode && (navKey === 'app_home_portal' || slug === 'app_home_portal')) {
        displayLabel = workspaceName || 'Workspace Home';
      }

      let displaySlug = null;
      if (workspaceSlug && wsSlugs && typeof wsSlugs[workspaceSlug] === 'string' && wsSlugs[workspaceSlug].trim()) {
        displaySlug = wsSlugs[workspaceSlug].trim();
      } else if (roleSlugs) {
        for (const role of callerRoles || []) {
          const key = String(role || '').trim().toLowerCase();
          if (key && typeof roleSlugs[key] === 'string' && roleSlugs[key].trim()) {
            displaySlug = roleSlugs[key].trim();
            break;
          }
        }
      }

      const levelChanged = effectiveLevel !== level;
      let resolvedRow = r;
      if (displayLabel || displaySlug || reparented || levelChanged) {
        const nextKind = levelChanged
          ? effectiveLevel === 1
            ? 'hub_item'
            : effectiveLevel === 2
              ? 'app_nav_item'
              : effectiveLevel === 3
                ? 'left_nav_item'
                : 'filter_nav_item'
          : d.kind;
        const nextData = {
          ...d,
          ...(displayLabel ? { label: displayLabel } : {}),
          ...(displaySlug ? { slug: displaySlug } : {}),
          ...(reparented ? { parent_id: effectiveParentRef } : {}),
          ...(levelChanged ? { level: effectiveLevel, kind: nextKind } : {}),
        };
        // If landing_page starts with the old segment (e.g. /engineering/...), rewrite it to the friendly slug
        if (displaySlug && typeof d.landing_page === 'string' && d.slug) {
          const oldSeg = String(d.slug).replace(/^\/+|\/+$/g, '');
          if (oldSeg) {
            nextData.landing_page = d.landing_page.replace(new RegExp(`^/${oldSeg}(?=/|$)`), `/${displaySlug}`);
          }
        }
        resolvedRow = {
          ...r,
          ...(displayLabel ? { name: displayLabel } : {}),
          ...(displaySlug ? { slug: displaySlug } : {}),
          data: nextData,
        };
      }
      resolvedById.set(r.id, resolvedRow);
      visible.push(resolvedRow);
    }
  }

  if (workspaceMemberMode) {
    // Prune empty container L2/L1 rows (e.g. hub_operations if ops_logistics has no visible SC children)
    const hasChild = new Set();
    const visibleById = new Map(visible.map((r) => [r.id, r]));
    const visibleByKey = new Map(visible.map((r) => [String(r.data?.nav_key || r.slug), r]));
    for (const r of visible) {
      const pRef = r.data?.parent_id || r.parent_id || null;
      if (!pRef) continue;
      const pRow = visibleByKey.get(pRef) || visibleById.get(pRef);
      if (pRow) hasChild.add(pRow.id);
    }
    return visible.filter((r) => {
      const lvl = Number(r.data?.level ?? 1);
      if (lvl === 1) {
        const k = String(r.data?.nav_key || r.slug || '').toLowerCase();
        if (k === 'hub_home' || k === 'hub_settings') return hasChild.has(r.id);
        return hasChild.has(r.id);
      }
      return true;
    });
  }

  return visible;
}

async function resolveParentEntity(cfg, parentRef, appSlug = APP_SLUG) {
  if (!parentRef) return null;
  const targetApp = String(appSlug || APP_SLUG).trim().toLowerCase();
  const qs = UUID_RE.test(String(parentRef))
    ? `id=eq.${encodeURIComponent(parentRef)}&app_slug=eq.${encodeURIComponent(targetApp)}&entity_type=eq.${ENTITY_TYPE}`
    : `app_slug=eq.${encodeURIComponent(targetApp)}&entity_type=eq.${ENTITY_TYPE}&or=(slug.eq.${encodeURIComponent(parentRef)},data->>nav_key.eq.${encodeURIComponent(parentRef)})`;
  const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${qs}&select=id,slug,data&limit=1`, {
    headers: spokeHeaders(cfg.spokeKey, false),
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return rows?.[0] || null;
}

async function appendSpokeNavEvent(cfg, eventType, actor, entityId, entitySlug, payload, appSlug = APP_SLUG) {
  const targetApp = String(appSlug || APP_SLUG).trim().toLowerCase();
  await fetch(`${cfg.spokeUrl}/rest/v1/events`, {
    method: 'POST',
    headers: spokeHeaders(cfg.spokeKey, true),
    body: JSON.stringify({
      app_slug: targetApp,
      entity_id: entityId || null,
      entity_type: ENTITY_TYPE,
      entity_slug: entitySlug || null,
      event_type: eventType,
      actor,
      payload: {
        kind: 'nav_audit',
        app_domain: APP_DOMAIN,
        ...payload,
        timestamp: new Date().toISOString(),
      },
    }),
  }).catch(() => {});
}

export async function handleNavRequest({ method, url, headers, body, env = process.env }) {
  const cfg = resolveEnv(env);
  if (!cfg.hubUrl || !cfg.hubKey || !cfg.spokeUrl || !cfg.spokeKey) {
    return {
      status: 500,
      body: { ok: false, error: 'CloudBaud Hub or Spoke credentials are not configured on the server.' },
    };
  }

  const caller = await verifyHubCaller(headers, cfg);
  if (!caller.ok) {
    return { status: caller.status, body: { ok: false, error: caller.error } };
  }

  const upperMethod = String(method || 'GET').toUpperCase();

  if (upperMethod === 'GET') {
    const parsedUrl = new URL(url || '/api/nav', 'http://localhost');
    const includeAllParam = parsedUrl.searchParams.get('includeAll');
    const callerRoleSet = expandRoleAliases(caller.roles);
    const isAdmin = callerRoleSet.has('app_admin') || callerRoleSet.has('sys_admin');
    const includeAll = (includeAllParam === '1' || includeAllParam === 'true') && isAdmin;

    const rawHeaderWs = String(getHeader(headers, 'x-synolic-workspace') || '').trim().toLowerCase();
    const rawViewAsWs = String(getHeader(headers, 'x-synolic-view-as-workspace') || '').trim().toLowerCase();
    const candidateWs = includeAll
      ? null
      : (rawHeaderWs && SLUG_RE.test(rawHeaderWs) ? rawHeaderWs : null) ||
        (rawViewAsWs && SLUG_RE.test(rawViewAsWs) ? rawViewAsWs : null);

    const initialWsConfig =
      !includeAll && candidateWs ? await fetchWorkspaceConfig(cfg, candidateWs) : null;

    let viewAs = null;
    let activeWorkspace = candidateWs;
    let workspaceConfig = initialWsConfig;
    let isolatedRoles = null;

    if (!includeAll && initialWsConfig?.navMode === 'isolated') {
      const targetAppSlug = initialWsConfig.targetAppSlug || activeWorkspace;
      const token = extractBearerToken(headers);
      const [targetAppRoles, wsMembership] = await Promise.all([
        fetchTargetAppRoles(cfg, token, targetAppSlug),
        fetchWorkspaceMembership(cfg, caller, activeWorkspace, targetAppSlug),
      ]);
      isolatedRoles = [...new Set([...targetAppRoles, ...(wsMembership?.roles || [])])];
      if (isolatedRoles.length === 0) {
        const assignedList = isAdmin ? [] : await resolveMemberWorkspaceSlugs(cfg, caller);
        return {
          status: 403,
          body: {
            ok: false,
            code: 'workspace_access_denied',
            error: isAdmin
              ? `Access denied: no role granted for workspace "${activeWorkspace}" (${targetAppSlug}).`
              : 'Access denied.',
            ...(isAdmin ? { source: 'saas.entities', app_slug: APP_SLUG, navMode: 'isolated', navAppSlug: targetAppSlug, activeWorkspace } : {}),
            ...(assignedList[0] ? { assignedWorkspace: assignedList[0] } : {}),
            user: { email: caller.email, roles: [], realRoles: [] },
            items: [],
          },
        };
      }
      const isolatedRoleSet = expandRoleAliases(isolatedRoles);
      const isTargetAdmin = isolatedRoleSet.has('app_admin') || isolatedRoleSet.has('sys_admin');
      viewAs = await resolveViewAs(headers, cfg, caller, {
        isolatedContext: {
          activeWorkspace,
          isolatedRoles,
          isTargetAdmin,
          memberAccess: wsMembership?.access || null,
        },
      });
    } else if (!includeAll) {
      viewAs = await resolveViewAs(headers, cfg, caller);
      const resolvedWs = viewAs?.workspace || (rawHeaderWs && SLUG_RE.test(rawHeaderWs) ? rawHeaderWs : null);
      if (resolvedWs !== activeWorkspace) {
        activeWorkspace = resolvedWs;
        workspaceConfig = activeWorkspace ? await fetchWorkspaceConfig(cfg, activeWorkspace) : null;
        if (workspaceConfig?.navMode === 'isolated') {
          const targetAppSlug = workspaceConfig.targetAppSlug || activeWorkspace;
          const token = extractBearerToken(headers);
          const [targetAppRoles, wsMembership] = await Promise.all([
            fetchTargetAppRoles(cfg, token, targetAppSlug),
            fetchWorkspaceMembership(cfg, caller, activeWorkspace),
          ]);
          isolatedRoles = [...new Set([...targetAppRoles, ...(wsMembership?.roles || [])])];
          if (isolatedRoles.length === 0) {
            const assignedList = isAdmin ? [] : await resolveMemberWorkspaceSlugs(cfg, caller);
            return {
              status: 403,
              body: {
                ok: false,
                code: 'workspace_access_denied',
                error: isAdmin
                  ? `Access denied: no role granted for workspace "${activeWorkspace}" (${targetAppSlug}).`
                  : 'Access denied.',
                ...(isAdmin ? { source: 'saas.entities', app_slug: APP_SLUG, navMode: 'isolated', navAppSlug: targetAppSlug, activeWorkspace } : {}),
                ...(assignedList[0] ? { assignedWorkspace: assignedList[0] } : {}),
                user: { email: caller.email, roles: [], realRoles: [] },
                items: [],
              },
            };
          }
          const isolatedRoleSet = expandRoleAliases(isolatedRoles);
          const isTargetAdmin = isolatedRoleSet.has('app_admin') || isolatedRoleSet.has('sys_admin');
          viewAs = await resolveViewAs(headers, cfg, caller, {
            isolatedContext: {
              activeWorkspace,
              isolatedRoles,
              isTargetAdmin,
              memberAccess: wsMembership?.access || null,
            },
          });
        }
      }
    }

    const workspaceTargetRole = workspaceConfig?.targetRole || null;
    const navMode = workspaceConfig?.navMode || 'inherit';
    const navAppSlug =
      !includeAll && navMode === 'isolated'
        ? (workspaceConfig?.targetAppSlug || activeWorkspace)
        : APP_SLUG;

    const callerHasFinanceDomainRole = [...callerRoleSet].some((r) => FINANCE_DOMAIN_ROLES.has(r));

    // Fail closed: non-admins may NEVER request unscoped CloudBaud Home navigation (except direct Finance-domain L1 roles).
    if (!includeAll && !isAdmin && !activeWorkspace && !callerHasFinanceDomainRole) {
      const assignedList = await resolveMemberWorkspaceSlugs(cfg, caller);
      return {
        status: 403,
        body: {
          ok: false,
          code: 'workspace_scope_required',
          error: 'Workspace scope required.',
          assignedWorkspace: assignedList[0] || null,
          user: { email: caller.email, roles: [], realRoles: caller.roles },
          items: [],
        },
      };
    }

    const financeDomainOnly = Boolean(
      !includeAll &&
        !activeWorkspace &&
        (viewAs?.role
          ? FINANCE_DOMAIN_ROLES.has(viewAs.role)
          : !isAdmin && callerHasFinanceDomainRole)
    );

    let workspaceMemberMode = false;
    let workspaceMemberRole = 'member';
    let memberEffectiveRoles = [];
    const viewAsRole = viewAs?.role ? String(viewAs.role).trim().toLowerCase() : null;
    const isViewAsWorkspaceMember = Boolean(
      !includeAll &&
        activeWorkspace &&
        navMode !== 'isolated' &&
        !workspaceConfig?.isJobApplication &&
        viewAsRole &&
        !APP_ADMIN_ROLE_SET.has(viewAsRole) &&
        viewAsRole !== 'recruiter' &&
        !FINANCE_DOMAIN_ROLES.has(viewAsRole)
    );
    if (!includeAll && activeWorkspace && navMode !== 'isolated' && !isAdmin) {
      const wsMembership = await fetchWorkspaceMembership(cfg, caller, activeWorkspace);
      if (workspaceConfig?.isJobApplication) {
        const allowedJobCaller =
          callerRoleSet.has('recruiter') ||
          viewAs?.role === 'recruiter' ||
          wsMembership.isMember;
        if (!allowedJobCaller) {
          const assignedList = await resolveMemberWorkspaceSlugs(cfg, caller);
          return {
            status: 403,
            body: {
              ok: false,
              code: 'workspace_access_denied',
              error: 'Access denied.',
              assignedWorkspace: assignedList[0] || null,
              user: { email: caller.email, roles: [], realRoles: caller.roles },
              items: [],
            },
          };
        }
      } else if (!workspaceConfig || !wsMembership.isMember) {
        const assignedList = await resolveMemberWorkspaceSlugs(cfg, caller);
        return {
          status: 403,
          body: {
            ok: false,
            code: 'workspace_access_denied',
            error: 'Access denied.',
            assignedWorkspace: assignedList[0] || null,
            user: { email: caller.email, roles: [], realRoles: caller.roles },
            items: [],
          },
        };
      } else {
        workspaceMemberMode = true;
        workspaceMemberRole = wsMembership.roles?.[0] || wsMembership.access || 'member';
        memberEffectiveRoles = [
          ...new Set(['client_admin', 'architect', 'member', 'editor', 'viewer', ...(wsMembership.roles || [])]),
        ];
      }
    }
    if (!workspaceMemberMode && isViewAsWorkspaceMember) {
      workspaceMemberMode = true;
      memberEffectiveRoles = [
        ...new Set(['client_admin', 'architect', 'member', 'editor', 'viewer', viewAsRole]),
      ];
    }

    const targetDomain =
      !includeAll && navMode === 'isolated'
        ? (workspaceConfig?.targetDomain || null)
        : null;

    const navItemsPromise = fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(navAppSlug)}&entity_type=eq.${ENTITY_TYPE}&is_active=eq.true&select=id,slug,name,parent_id,status,is_active,data`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    const appSlugFilter =
      navAppSlug && navAppSlug !== APP_SLUG
        ? `${encodeURIComponent(navAppSlug)},${encodeURIComponent(APP_SLUG)}`
        : encodeURIComponent(APP_SLUG);
    const screenPromise = fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=in.(${appSlugFilter})&entity_type=eq.screen&slug=like.component-*&is_active=eq.true&select=app_slug,slug,data`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    const baseRealRoles =
      navMode === 'isolated' && Array.isArray(isolatedRoles)
        ? isolatedRoles
        : workspaceMemberMode
          ? memberEffectiveRoles
          : caller.roles;
    // Even when logged in as app_owner / app_admin, viewing a workspace with a target role
    // (e.g. a recruiter workspace) must show ONLY the nav tree for that target role.
    const effectiveRoles = isViewAsWorkspaceMember
      ? memberEffectiveRoles
      : viewAs?.role
        ? [viewAs.role]
        : workspaceTargetRole
          ? [workspaceTargetRole]
          : baseRealRoles;
    const primaryRole = effectiveRoles[0] || null;
    const effectiveRoleSet = expandRoleAliases(effectiveRoles);
    const skipL1Template =
      APP_ADMIN_ROLE_SET.has(primaryRole || '') ||
      effectiveRoleSet.has('app_admin') ||
      effectiveRoleSet.has('sys_admin') ||
      effectiveRoleSet.has('client_admin');

    const [res, screenRes, l1Allowlist] = await Promise.all([
      navItemsPromise,
      screenPromise,
      !includeAll && !skipL1Template && primaryRole
        ? fetchRoleL1Template(cfg, primaryRole)
        : Promise.resolve(null),
    ]);
    if (!res.ok) {
      const txt = await res.text();
      return { status: res.status, body: { ok: false, error: `Spoke nav read failed: ${txt.slice(0, 200)}` } };
    }
    const rows = await res.json();
    const screenRows = screenRes.ok ? await screenRes.json().catch(() => []) : [];
    const screenList = Array.isArray(screenRows) ? screenRows : [];
    const screens = {};
    for (const row of screenList) {
      if (!row?.slug || !row?.data) continue;
      const rowApp = String(row.app_slug || '').trim().toLowerCase();
      if (!screens[row.slug] || rowApp === String(navAppSlug || '').trim().toLowerCase()) {
        screens[row.slug] = row.data;
      }
    }
    const topbarScreen = screens['component-topbar-brand'] || null;
    const mobileShellScreen = screens['component-mobile-shell'] || null;
    const tier2L2Screen = screens['component-tier2-l2-bar'] || null;
    const sorted = sortNavRows(Array.isArray(rows) ? rows : []);
    const rawItems = includeAll
      ? sorted
      : filterRowsByRoleAndAncestors(sorted, effectiveRoles, {
          l1Allowlist: workspaceMemberMode ? null : l1Allowlist,
          workspaceSlug: activeWorkspace,
          workspaceMemberMode,
          workspaceName: workspaceConfig?.name || null,
          financeDomainOnly,
          callerEmail: isViewAsWorkspaceMember ? '' : caller.email,
        });
    const sanitizedBase = isAdmin && !isViewAsWorkspaceMember ? rawItems : rawItems.map(sanitizeNavItemForNonAdmin);
    const shouldApplyUserPrefs = !includeAll && !isViewAsWorkspaceMember && Boolean(caller.userId);
    const userPrefRow = shouldApplyUserPrefs
      ? await fetchUserNavPrefs(cfg, caller.userId, activeWorkspace || null, navAppSlug || APP_SLUG)
      : null;
    const includeHidden =
      parsedUrl.searchParams.get('includeUserHidden') === '1' ||
      parsedUrl.searchParams.get('includeUserHidden') === 'true';
    const mergedItems = userPrefRow ? applyUserNavPrefs(sanitizedBase, userPrefRow) : sanitizedBase;
    const items = includeHidden ? mergedItems : mergedItems.filter((r) => !r?.data?.user_hidden);

    return {
      status: 200,
      body: {
        ok: true,
        source: 'saas.entities',
        app_slug: isAdmin ? APP_SLUG : undefined,
        navMode,
        navAppSlug: isAdmin ? navAppSlug : undefined,
        targetDomain,
        user: {
          email: caller.email,
          roles: isViewAsWorkspaceMember
            ? [viewAsRole]
            : workspaceMemberMode
              ? (caller.roles?.length ? caller.roles : [workspaceMemberRole])
              : effectiveRoles,
          realRoles: workspaceMemberMode ? (caller.roles || []) : baseRealRoles,
        },
        viewAs,
        activeWorkspace,
        workspaceTargetRole,
        includeAll,
        count: items.length,
        items,
        userNavPrefs: {
          scope: activeWorkspace || 'global',
          overrides: userPrefRow?.data?.overrides || {},
          hasOverrides: Boolean(
            userPrefRow?.data?.overrides && Object.keys(userPrefRow.data.overrides).length > 0
          ),
        },
        topbarScreen,
        mobileShellScreen,
        tier2L2Screen,
        screens,
      },
    };
  }

  // Per-user Navigation Builder preferences (Policy: nav.user_navigation_builder).
  // Every authenticated user may customize/reset ONLY their own navigation overrides.
  const bodyAction = String(body?.action || '').trim().toLowerCase();
  if (
    (upperMethod === 'POST' || upperMethod === 'PATCH' || upperMethod === 'PUT') &&
    (bodyAction === 'save_user_prefs' || bodyAction === 'reset_user_prefs')
  ) {
    const realRoleSet = expandRoleAliases(caller.roles);
    if (realRoleSet.has('sys_admin') && !realRoleSet.has('app_admin')) {
      return {
        status: 403,
        body: {
          ok: false,
          code: 'break_glass_boundary',
          error: 'sys_admin break-glass identity cannot modify personal navigation preferences.',
        },
      };
    }
    const viewAsHeaderRole = String(getHeader(headers, 'x-synolic-view-as-role') || '').trim().toLowerCase();
    if (viewAsHeaderRole && viewAsHeaderRole !== 'app_admin' && viewAsHeaderRole !== 'app_owner') {
      return {
        status: 403,
        body: {
          ok: false,
          code: 'read_only_view_as',
          error: 'Navigation preferences are read-only during View As preview.',
        },
      };
    }
    const prefWs = body?.workspace_slug ? String(body.workspace_slug).trim().toLowerCase() : null;
    if (prefWs && !SLUG_RE.test(prefWs)) {
      return { status: 400, body: { ok: false, error: 'Invalid workspace_slug.' } };
    }
    const nextOverrides = bodyAction === 'reset_user_prefs' ? {} : (body?.overrides || {});
    const saved = await saveUserNavPrefs(cfg, caller, prefWs, nextOverrides, APP_SLUG);
    return {
      status: 200,
      body: {
        ok: true,
        action: bodyAction,
        scope: prefWs || 'global',
        overrides: saved.overrides,
      },
    };
  }

  // Write operations (POST / PATCH): app_admin/app_owner only; sys_admin is blocked from Spoke business data mutations.
  const isReorderRequest =
    upperMethod === 'PUT' ||
    (upperMethod === 'PATCH' && String(body?.action || '').trim().toLowerCase() === 'reorder');

  if (isReorderRequest) {
    let targetAppSlug = APP_SLUG;
    let effectiveWriteRoles = caller.roles;

    const rawHeaderWs = String(getHeader(headers, 'x-synolic-workspace') || '').trim().toLowerCase();
    const rawBodyApp = String(body?.app_slug || '').trim().toLowerCase();
    if (rawHeaderWs && SLUG_RE.test(rawHeaderWs)) {
      const wsCfg = await fetchWorkspaceConfig(cfg, rawHeaderWs);
      if (wsCfg?.navMode === 'isolated') {
        const isolatedTargetApp = wsCfg.targetAppSlug || rawHeaderWs;
        if (isolatedTargetApp && isolatedTargetApp !== APP_SLUG) {
          const token = extractBearerToken(headers);
          const [targetAppRoles, wsMembership] = await Promise.all([
            fetchTargetAppRoles(cfg, token, isolatedTargetApp),
            fetchWorkspaceMembership(cfg, caller, rawHeaderWs, isolatedTargetApp),
          ]);
          effectiveWriteRoles = [...new Set([...targetAppRoles, ...(wsMembership?.roles || [])])];
          targetAppSlug = isolatedTargetApp;
        }
      }
    } else if (rawBodyApp && SLUG_RE.test(rawBodyApp) && rawBodyApp !== APP_SLUG) {
      const token = extractBearerToken(headers);
      effectiveWriteRoles = await fetchTargetAppRoles(cfg, token, rawBodyApp);
      targetAppSlug = rawBodyApp;
    }

    const writeRoleSet = expandRoleAliases(effectiveWriteRoles);
    if (writeRoleSet.has('sys_admin') && !writeRoleSet.has('app_admin')) {
      return {
        status: 403,
        body: {
          ok: false,
          code: 'break_glass_boundary',
          error: 'sys_admin break-glass identity cannot modify Spoke business data. Sign in as admin@cloudbaud.com.',
        },
      };
    }
    if (!writeRoleSet.has('app_admin')) {
      return {
        status: 403,
        body: {
          ok: false,
          code: 'app_admin_required',
          error: `Only app_admin can modify ${targetAppSlug} navigation.`,
        },
      };
    }

    const rawItems = Array.isArray(body?.items) ? body.items : null;
    if (!rawItems || rawItems.length === 0 || rawItems.length > 200) {
      return {
        status: 400,
        body: { ok: false, error: 'items must be a non-empty array of 1 to 200 nav items.' },
      };
    }

    const validatedEntries = [];
    for (const raw of rawItems) {
      const id = String(raw?.id || '').trim();
      const rawRank = raw?.rank ?? raw?.sort_order;
      const rank = Number(rawRank);
      if (!id || !Number.isFinite(rank)) {
        return {
          status: 400,
          body: { ok: false, error: 'Each reorder item requires a string id and a finite numeric rank.' },
        };
      }
      const hasAlign = Object.prototype.hasOwnProperty.call(raw, 'l2_align');
      const normalizedAlign = hasAlign
        ? String(raw.l2_align || '').trim().toLowerCase() === 'right'
          ? 'right'
          : null
        : undefined;
      validatedEntries.push({
        id,
        rank,
        hasAlign,
        l2_align: normalizedAlign,
        nav_key: raw?.nav_key ? String(raw.nav_key).trim() : null,
        label: raw?.label ? String(raw.label).trim() : null,
        slug: raw?.slug ? String(raw.slug).trim() : null,
        level: raw?.level !== undefined ? Math.max(1, Math.min(4, Number(raw.level))) : null,
        parent_id: raw?.parent_id ? String(raw.parent_id).trim() : null,
        landing_page: raw?.landing_page ? String(raw.landing_page).trim() : null,
        roles: Array.isArray(raw?.roles) ? raw.roles.map((r) => String(r).trim().toLowerCase()).filter(Boolean) : null,
        data: raw?.data && typeof raw.data === 'object' ? raw.data : null,
      });
    }

    const encodedTargetApp = encodeURIComponent(targetAppSlug);
    const uuidIds = [...new Set(validatedEntries.filter((e) => UUID_RE.test(e.id)).map((e) => e.id))];
    const pinnedEntries = validatedEntries.filter((e) => e.id.startsWith('pinned:'));
    const invalidIds = validatedEntries
      .filter((e) => !UUID_RE.test(e.id) && !e.id.startsWith('pinned:'))
      .map((e) => e.id);
    if (invalidIds.length > 0) {
      return {
        status: 400,
        body: { ok: false, error: `Invalid nav_item id(s) for reorder: ${invalidIds.join(', ')}` },
      };
    }

    const existingById = new Map();
    if (uuidIds.length > 0) {
      const fetchRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodedTargetApp}&entity_type=eq.${ENTITY_TYPE}&id=in.(${uuidIds
          .map((id) => encodeURIComponent(id))
          .join(',')})&select=id,slug,name,parent_id,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      if (!fetchRes.ok) {
        const txt = await fetchRes.text();
        return {
          status: fetchRes.status,
          body: { ok: false, error: `Failed to fetch nav items for reorder: ${txt.slice(0, 200)}` },
        };
      }
      const fetched = (await fetchRes.json()) || [];
      for (const row of fetched) {
        existingById.set(String(row.id), row);
      }
      for (const id of uuidIds) {
        if (!existingById.has(id)) {
          return {
            status: 404,
            body: { ok: false, error: `nav_item "${id}" not found in saas.entities (${targetAppSlug}).` },
          };
        }
      }
    }

    const existingPinnedBySlug = new Map();
    if (pinnedEntries.length > 0) {
      const pinnedKeys = [
        ...new Set(
          pinnedEntries.map((e) => e.nav_key || e.id.slice('pinned:'.length)).filter(Boolean)
        ),
      ];
      if (pinnedKeys.length > 0) {
        const pinnedRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodedTargetApp}&entity_type=eq.${ENTITY_TYPE}&slug=in.(${pinnedKeys
            .map((k) => encodeURIComponent(k))
            .join(',')})&select=id,slug,name,parent_id,data`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        );
        if (pinnedRes.ok) {
          const rows = (await pinnedRes.json()) || [];
          for (const row of rows) {
            const key = String(row.data?.nav_key || row.slug || '').trim();
            if (key) existingPinnedBySlug.set(key, row);
            if (row.slug) existingPinnedBySlug.set(String(row.slug).trim(), row);
          }
        }
      }
    }

    const parentEntityCache = new Map();
    const resolveCachedParent = async (parentRef) => {
      if (!parentRef) return null;
      if (parentEntityCache.has(parentRef)) return parentEntityCache.get(parentRef);
      const ent = await resolveParentEntity(cfg, parentRef, targetAppSlug);
      parentEntityCache.set(parentRef, ent);
      return ent;
    };

    const buildReorderedData = (existingData, entry) => {
      const nextData = {
        ...(existingData || {}),
        rank: entry.rank,
        sort_order: entry.rank,
      };
      if (entry.hasAlign) {
        if (entry.l2_align === 'right') {
          nextData.l2_align = 'right';
          delete nextData.align;
        } else {
          delete nextData.l2_align;
          delete nextData.align;
        }
      }
      return nextData;
    };

    const isNoOpEntry = (existing, entry) => {
      const curRank = Number(existing.data?.rank);
      const curSort = Number(existing.data?.sort_order);
      if (curRank !== entry.rank || curSort !== entry.rank) return false;
      if (!entry.hasAlign) return true;
      const curAlign =
        String(existing.data?.l2_align || existing.data?.align || '').trim().toLowerCase() === 'right'
          ? 'right'
          : null;
      return curAlign === entry.l2_align;
    };

    const ops = [];
    for (const entry of validatedEntries) {
      if (UUID_RE.test(entry.id)) {
        const existing = existingById.get(entry.id);
        if (isNoOpEntry(existing, entry)) continue;
        ops.push(async () => {
          const updRes = await fetch(
            `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(existing.id)}&app_slug=eq.${encodedTargetApp}&entity_type=eq.${ENTITY_TYPE}`,
            {
              method: 'PATCH',
              headers: spokeHeaders(cfg.spokeKey, true),
              body: JSON.stringify({
                data: buildReorderedData(existing.data, entry),
              }),
            }
          );
          if (!updRes.ok) {
            const txt = await updRes.text();
            throw Object.assign(new Error(`Nav reorder failed: ${txt.slice(0, 200)}`), { status: updRes.status });
          }
          const rows = await updRes.json();
          return rows?.[0] || existing;
        });
      } else {
        const navKey = entry.nav_key || entry.id.slice('pinned:'.length);
        const existing = existingPinnedBySlug.get(navKey);
        if (existing) {
          if (isNoOpEntry(existing, entry)) continue;
          ops.push(async () => {
            const updRes = await fetch(
              `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(existing.id)}&app_slug=eq.${encodedTargetApp}&entity_type=eq.${ENTITY_TYPE}`,
              {
                method: 'PATCH',
                headers: spokeHeaders(cfg.spokeKey, true),
                body: JSON.stringify({
                  data: buildReorderedData(existing.data, entry),
                }),
              }
            );
            if (!updRes.ok) {
              const txt = await updRes.text();
              throw Object.assign(new Error(`Nav reorder failed: ${txt.slice(0, 200)}`), { status: updRes.status });
            }
            const rows = await updRes.json();
            return rows?.[0] || existing;
          });
        } else if (entry.label && entry.landing_page && /^(\/|https?:\/\/)/i.test(entry.landing_page)) {
          ops.push(async () => {
            const level = entry.level ?? Number(entry.data?.level ?? 4);
            const parentRef = entry.parent_id || entry.data?.parent_id || null;
            const parentEntity = await resolveCachedParent(parentRef);
            const parentNavKey = parentEntity ? String(parentEntity.data?.nav_key || parentEntity.slug) : parentRef;
            const parentUuid = parentEntity ? parentEntity.id : null;
            const routeSlug = entry.slug || String(entry.data?.slug || navKey);
            const entityData = {
              ...(entry.data || {}),
              kind: kindForNavLevel(level),
              nav_key: navKey,
              slug: routeSlug,
              label: entry.label,
              level,
              rank: entry.rank,
              sort_order: entry.rank,
              parent_id: parentNavKey,
              landing_page: entry.landing_page,
              roles: entry.roles && entry.roles.length > 0
                ? entry.roles
                : Array.isArray(entry.data?.roles) && entry.data.roles.length > 0
                  ? entry.data.roles
                  : ['app_admin', 'sys_admin'],
            };
            if (entry.hasAlign) {
              if (entry.l2_align === 'right') {
                entityData.l2_align = 'right';
                delete entityData.align;
              } else {
                delete entityData.l2_align;
                delete entityData.align;
              }
            }
            const createRes = await fetch(
              `${cfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`,
              {
                method: 'POST',
                headers: {
                  ...spokeHeaders(cfg.spokeKey, true),
                  Prefer: 'resolution=merge-duplicates,return=representation',
                },
                body: JSON.stringify({
                  app_slug: targetAppSlug,
                  entity_type: ENTITY_TYPE,
                  slug: navKey,
                  name: entry.label,
                  parent_id: parentUuid,
                  status: 'ACTIVE',
                  is_active: true,
                  data: entityData,
                }),
              }
            );
            if (!createRes.ok) {
              const txt = await createRes.text();
              throw Object.assign(new Error(`Nav pinned materialize failed: ${txt.slice(0, 200)}`), {
                status: createRes.status,
              });
            }
            const rows = await createRes.json();
            const savedRow = rows?.[0] || null;
            if (parentUuid && savedRow?.id) {
              await fetch(
                `${cfg.spokeUrl}/rest/v1/relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type`,
                {
                  method: 'POST',
                  headers: {
                    ...spokeHeaders(cfg.spokeKey, true),
                    Prefer: 'resolution=merge-duplicates,return=minimal',
                  },
                  body: JSON.stringify({
                    app_slug: targetAppSlug,
                    from_entity_id: parentUuid,
                    to_entity_id: savedRow.id,
                    relationship_type: 'nav_contains',
                    is_active: true,
                    metadata: {
                      kind: 'nav_contains',
                      parent_nav_key: parentNavKey,
                      child_nav_key: navKey,
                      level,
                      app_domain: APP_DOMAIN,
                    },
                  }),
                }
              ).catch(() => {});
            }
            return savedRow;
          });
        }
      }
    }

    let updatedRows = [];
    try {
      updatedRows = (await Promise.all(ops.map((fn) => fn()))).filter(Boolean);
    } catch (err) {
      return {
        status: err?.status || 500,
        body: { ok: false, error: err?.message || 'Failed to persist reordered nav items.' },
      };
    }

    if (updatedRows.length > 0) {
      const summary = updatedRows.map((r) => ({
        id: r.id,
        nav_key: r.data?.nav_key || r.slug,
        rank: r.data?.rank ?? null,
        l2_align: r.data?.l2_align ?? null,
      }));
      await appendSpokeNavEvent(
        cfg,
        'nav_item.reordered',
        caller.email,
        updatedRows[0]?.id || null,
        null,
        {
          level: body?.level ?? null,
          parent_id: body?.parent_id ?? null,
          app_slug: targetAppSlug,
          count: updatedRows.length,
          order: summary,
        },
        targetAppSlug
      );
    }

    return {
      status: 200,
      body: { ok: true, updated: updatedRows.length, items: updatedRows },
    };
  }

  const writeRoleSet = expandRoleAliases(caller.roles);
  if (writeRoleSet.has('sys_admin') && !writeRoleSet.has('app_admin')) {
    return {
      status: 403,
      body: {
        ok: false,
        code: 'break_glass_boundary',
        error: 'sys_admin break-glass identity cannot modify Spoke business data. Sign in as admin@cloudbaud.com.',
      },
    };
  }
  if (!writeRoleSet.has('app_admin')) {
    return {
      status: 403,
      body: { ok: false, code: 'app_admin_required', error: 'Only app_admin can modify CloudBaud navigation.' },
    };
  }

  if (upperMethod === 'POST') {
    const input = body || {};
    const label = String(input.label || '').trim();
    if (!label) {
      return { status: 400, body: { ok: false, error: 'label is required.' } };
    }

    const level = Math.max(1, Math.min(4, Number(input.level || 1)));
    const rank = Number.isFinite(Number(input.rank ?? input.sort_order))
      ? Number(input.rank ?? input.sort_order)
      : 100;
    const rawSlug = String(input.slug || label)
      .trim()
      .toLowerCase();
    const routeSlug =
      rawSlug === '/'
        ? '/'
        : rawSlug.replace(/[^a-z0-9-_]+/g, '-').replace(/^-+|-+$/g, '') || `nav-${Date.now()}`;
    const navKey = String(input.nav_key || (input.id ? '' : `nav_${routeSlug.replace(/[^a-z0-9]+/g, '_')}_${Date.now()}`)).trim();
    const landingPage = input.landing_page ? String(input.landing_page).trim() : input.href ? String(input.href).trim() : '';
    if (!landingPage || !/^(\/|https?:\/\/)/i.test(landingPage)) {
      return {
        status: 400,
        body: {
          ok: false,
          code: 'landing_page_required',
          policy: 'nav.every_item_requires_landing_page',
          error:
            'landing_page is required for every menu item (must start with "/" or "http(s)://"). Landing pages may be shared/repeated across items, but never left blank.',
        },
      };
    }
    const roles =
      Array.isArray(input.roles) && input.roles.length > 0
        ? input.roles.map((r) => String(r).trim().toLowerCase()).filter(Boolean)
        : ['app_admin', 'sys_admin'];

    const parentEntity = await resolveParentEntity(cfg, input.parent_id || null);
    const parentNavKey = parentEntity ? String(parentEntity.data?.nav_key || parentEntity.slug) : null;
    const parentUuid = parentEntity ? parentEntity.id : null;

    let savedRow = null;
    if (!input.id) {
      const entityData = {
        kind: kindForNavLevel(level),
        nav_key: navKey,
        slug: routeSlug,
        label,
        level,
        rank,
        roles,
        parent_id: parentNavKey,
        landing_page: landingPage,
      };
      const createRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`, {
        method: 'POST',
        headers: {
          ...spokeHeaders(cfg.spokeKey, true),
          Prefer: 'resolution=merge-duplicates,return=representation',
        },
        body: JSON.stringify({
          app_slug: APP_SLUG,
          entity_type: ENTITY_TYPE,
          slug: navKey,
          name: label,
          parent_id: parentUuid,
          status: 'ACTIVE',
          is_active: true,
          data: entityData,
        }),
      });
      if (!createRes.ok) {
        const txt = await createRes.text();
        return { status: createRes.status, body: { ok: false, error: `Nav create failed: ${txt.slice(0, 200)}` } };
      }
      const rows = await createRes.json();
      savedRow = rows?.[0] || null;
    } else {
      const existingRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(input.id)}&app_slug=eq.${APP_SLUG}&entity_type=eq.${ENTITY_TYPE}&select=id,slug,parent_id,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      const existingRows = existingRes.ok ? await existingRes.json() : [];
      const existing = existingRows?.[0];
      if (!existing) {
        return { status: 404, body: { ok: false, error: 'nav_item not found in saas.entities.' } };
      }
      const existingKey = String(existing.data?.nav_key || existing.slug);
      const mergedData = {
        ...(existing.data || {}),
        kind: kindForNavLevel(level),
        nav_key: existingKey,
        slug: routeSlug,
        label,
        level,
        rank,
        roles,
        parent_id: parentNavKey,
        landing_page: landingPage,
      };
      const updRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(existing.id)}`, {
        method: 'PATCH',
        headers: spokeHeaders(cfg.spokeKey, true),
        body: JSON.stringify({
          name: label,
          parent_id: parentUuid,
          data: mergedData,
        }),
      });
      if (!updRes.ok) {
        const txt = await updRes.text();
        return { status: updRes.status, body: { ok: false, error: `Nav update failed: ${txt.slice(0, 200)}` } };
      }
      const rows = await updRes.json();
      savedRow = rows?.[0] || null;

      if (existing.parent_id && existing.parent_id !== parentUuid) {
        await fetch(
          `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${APP_SLUG}&from_entity_id=eq.${encodeURIComponent(
            existing.parent_id
          )}&to_entity_id=eq.${encodeURIComponent(existing.id)}&relationship_type=eq.nav_contains`,
          {
            method: 'PATCH',
            headers: spokeHeaders(cfg.spokeKey, true),
            body: JSON.stringify({ is_active: false }),
          }
        ).catch(() => {});
      }
    }

    if (parentUuid && savedRow?.id) {
      await fetch(`${cfg.spokeUrl}/rest/v1/relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type`, {
        method: 'POST',
        headers: {
          ...spokeHeaders(cfg.spokeKey, true),
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify({
          app_slug: APP_SLUG,
          from_entity_id: parentUuid,
          to_entity_id: savedRow.id,
          relationship_type: 'nav_contains',
          is_active: true,
          metadata: {
            kind: 'nav_contains',
            parent_nav_key: parentNavKey,
            child_nav_key: savedRow.data?.nav_key || savedRow.slug,
            level,
            app_domain: APP_DOMAIN,
          },
        }),
      }).catch(() => {});
    }

    await appendSpokeNavEvent(
      cfg,
      input.id ? 'nav_item.updated' : 'nav_item.created',
      caller.email,
      savedRow?.id,
      savedRow?.slug,
      { level, rank, parent_id: parentNavKey, roles, landing_page: landingPage }
    );

    return { status: 200, body: { ok: true, item: savedRow } };
  }

  if (upperMethod === 'PATCH') {
    const id = String(body?.id || '').trim();
    if (!id) {
      return { status: 400, body: { ok: false, error: 'id is required to archive a nav_item.' } };
    }
    const res = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(id)}&app_slug=eq.${APP_SLUG}&entity_type=eq.${ENTITY_TYPE}`,
      {
        method: 'PATCH',
        headers: spokeHeaders(cfg.spokeKey, true),
        body: JSON.stringify({ is_active: false, status: 'ARCHIVED' }),
      }
    );
    if (!res.ok) {
      const txt = await res.text();
      return { status: res.status, body: { ok: false, error: `Nav archive failed: ${txt.slice(0, 200)}` } };
    }
    const rows = await res.json();
    const archived = rows?.[0] || null;

    await fetch(
      `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${APP_SLUG}&to_entity_id=eq.${encodeURIComponent(
        id
      )}&relationship_type=eq.nav_contains&is_active=eq.true`,
      {
        method: 'PATCH',
        headers: spokeHeaders(cfg.spokeKey, true),
        body: JSON.stringify({ is_active: false }),
      }
    ).catch(() => {});

    await appendSpokeNavEvent(cfg, 'nav_item.archived', caller.email, id, archived?.slug || null, { archived: true });
    return { status: 200, body: { ok: true, item: archived } };
  }

  return { status: 405, body: { ok: false, error: `Method ${upperMethod} not allowed.` } };
}

export default async (req) => {
  let body = null;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    try {
      body = await req.json();
    } catch {
      body = null;
    }
  }
  const result = await handleNavRequest({
    method: req.method,
    url: req.url,
    headers: req.headers,
    body,
    env: process.env,
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};
