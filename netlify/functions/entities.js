// Server-side /api/entities endpoint for CloudBaud (Netlify Functions v2 + Vite dev middleware)
// Policies: only_four_primitives, canonical_plural_primitives, db.no_public_schema,
// security.api_routes_hub_auth_required, preserve_existing_content, events.immutable_append_only,
// idempotency_must_be_synolic_level, workspace.strict_boundary_isolation,
// workspace.cross_app_transparency, data.no_noop_writes_and_create_update_semantics.

import crypto from 'crypto';
import {
  TASK_ENTITY_TYPES,
  TASK_ENTITY_TYPE_LIST,
  bubbleTaskToSdp,
  normalizeAggregatedTaskRow,
  stampTaskProvenance,
} from './backlog-federation.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIELD_RE = /^[a-z_][a-z0-9_]{0,63}$/;

// ── Entity type access registry ──────────────────────────────────────────────
// public_read : anonymous portal visitors may list/get (catalog content; writes are admin-only).
// owner       : rows scoped to data.owner_id === caller (admins may target ?owner_id=).
// admin       : app_admin / sys_admin only (legacy row mirrors, schema metadata).
// (anything else): shared workspace data for any authenticated Hub user (existing behaviour).
const PUBLIC_READ_ENTITY_TYPES = new Set([
  'booking_availability',
  'calendar_busy_slot',
  'industry',
  'portal_nav_item',
  'assessment_template',
  'competency',
  'competency_demo',
  'geo_country',
  'geo_region',
  'jurisdiction',
  'naics_code',
  'job_application',
  'candidate_profile',
]);
const PUBLIC_READ_SCREEN_SLUGS = new Set([
  'component-topbar-brand',
  'component-mobile-shell',
]);
const PUBLIC_WRITE_ENTITY_TYPES = new Set(['calendar_event']);
const PUBLIC_EVENT_TYPES = new Set([
  'portal.demo_interaction',
  'portal.assessment_submitted',
  'portal.discovery_submitted',
]);
const OWNER_SCOPED_ENTITY_TYPES = new Set([
  'coa_account',
  'business_entity',
  'tax_input_category',
  'tax_input_value',
  'tax_entry',
  'tax_line',
  'tax_carryforward',
  'tax_state',
  'tax_document',
  'tax_review_thread',
  'tax_year_lifecycle',
  'tax_assumptions',
  'consulting_project',
  'consulting_close_doc',
  'org_membership',
  'assessment',
  'job_prospect',
]);
const ADMIN_ONLY_ENTITY_TYPES = new Set(['row', 'table', 'column', 'workflow_checkpoint']);
const WORKSPACE_SCOPED_ENTITY_TYPES = new Set([
  'alignment_comment',
  'recruiter_note',
  'workspace_document',
  'workspace_message',
  'invite',
  'workspace_invite',
  'member_invite',
  'sprint',
  'backlog_item',
  'compliance_item',
  'marketing_item',
  'report',
  'weekly_status_report',
]);
const APP_ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'sys_admin', 'sysadmin']);
const ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'client_admin', 'sys_admin', 'sysadmin']);
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

const isAppAdmin = (caller) => Boolean(caller?.roles?.some((r) => APP_ADMIN_ROLES.has(r)));
const isAdmin = isAppAdmin;

const TARGET_CACHE_TTL_MS = 45_000;
const TARGET_CACHE_MAX = 200;
const targetAppRoleCache = new Map();
const workspaceEntityCache = new Map();

function getCacheVal(map, key) {
  const entry = map.get(key);
  if (!entry) return undefined;
  if (Date.now() >= entry.expiresAt) {
    map.delete(key);
    return undefined;
  }
  return entry.value;
}

function setCacheVal(map, key, value, ttlMs = TARGET_CACHE_TTL_MS) {
  const now = Date.now();
  if (map.size >= TARGET_CACHE_MAX) {
    for (const [k, v] of map.entries()) {
      if (now >= v.expiresAt) map.delete(k);
    }
    while (map.size >= TARGET_CACHE_MAX) {
      const oldestKey = map.keys().next().value;
      if (oldestKey === undefined) break;
      map.delete(oldestKey);
    }
  }
  map.set(key, { value, expiresAt: now + ttlMs });
}

function extractBearerToken(headers) {
  const auth = getHeader(headers, 'authorization');
  return auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
}

function isIsolatedWorkspace(ws) {
  const mode = String(ws?.data?.nav_mode || '').trim().toLowerCase();
  return mode === 'isolated' || mode === 'app_owned';
}

async function fetchTargetAppRoles(cfg, token, targetAppSlug) {
  const cleanApp = String(targetAppSlug || '').trim().toLowerCase();
  if (!token || !cleanApp || !SLUG_RE.test(cleanApp)) return [];
  const cacheKey = crypto.createHash('sha256').update(`${token}|${cleanApp}`).digest('hex');
  const cached = getCacheVal(targetAppRoleCache, cacheKey);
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
    setCacheVal(targetAppRoleCache, cacheKey, roles);
    return roles;
  } catch {
    return [];
  }
}

async function fetchWorkspaceBySlug(cfg, appSlug, wsSlug) {
  const cleanSlug = String(wsSlug || '').trim().toLowerCase();
  if (!cleanSlug || !SLUG_RE.test(cleanSlug)) return null;
  const cacheKey = `${appSlug}|${cleanSlug}`;
  const cached = getCacheVal(workspaceEntityCache, cacheKey);
  if (cached !== undefined) return cached;
  try {
    const res = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&slug=eq.${encodeURIComponent(cleanSlug)}&is_active=eq.true&select=id,slug,name,data&limit=1`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) || [];
    const ws = rows[0] || null;
    setCacheVal(workspaceEntityCache, cacheKey, ws);
    return ws;
  } catch {
    return null;
  }
}

async function resolveIsolatedWorkspaceAccess(cfg, headers, caller, membership, ws) {
  const wsSlug = String(ws?.slug || '').trim().toLowerCase();
  const targetAppSlug = String(ws?.data?.target_app_slug || wsSlug).trim().toLowerCase();
  const targetAppRoles = await fetchTargetAppRoles(cfg, extractBearerToken(headers), targetAppSlug);
  const memberRoles = membership?.rolesBySlug?.get(wsSlug) || [];
  const isolatedRoles = [...new Set([...targetAppRoles, ...memberRoles])];
  const isTargetAppAdmin = isolatedRoles.some((r) => APP_ADMIN_ROLES.has(r));
  const isTargetClientAdmin = !isTargetAppAdmin && isolatedRoles.includes('client_admin');
  return {
    hasAccess: isolatedRoles.length > 0,
    isolatedRoles,
    isTargetAdmin: isTargetAppAdmin,
    isTargetAppAdmin,
    isTargetClientAdmin,
    targetAppSlug,
    memberAccess: membership?.accessBySlug?.get(wsSlug) || null,
  };
}

/**
 * Resolves cross-app workspace memberships from Synolic Hub (udm.relationships member_of -> synolic-hub workspace).
 */
async function fetchHubMemberWorkspaces(cfg, appSlug, caller) {
  const empty = { all: [], owned: [], accessBySlug: new Map(), rolesBySlug: new Map() };
  if (!cfg.hubUrl || !cfg.hubServiceKey || !caller?.email) return empty;
  try {
    const h = hubServiceHeaders(cfg.hubServiceKey, false);
    const acctRes = await fetch(
      `${cfg.hubUrl}/rest/v1/entities?entity_type=eq.account&is_active=eq.true&select=id,slug,data`,
      { headers: h }
    );
    if (!acctRes.ok) return empty;
    const accounts = (await acctRes.json()) || [];
    const acct = accounts.find(
      (a) =>
        String(a?.data?.email || '').trim().toLowerCase() === caller.email ||
        (caller.userId && String(a?.data?.user_id || '') === String(caller.userId))
    );
    if (!acct?.id) return empty;

    const [relRes, wsRes] = await Promise.all([
      fetch(
        `${cfg.hubUrl}/rest/v1/relationships?app_slug=eq.synolic-hub&from_entity_id=eq.${encodeURIComponent(acct.id)}&relationship_type=eq.member_of&is_active=eq.true&select=to_entity_id,metadata`,
        { headers: h }
      ),
      fetch(
        `${cfg.hubUrl}/rest/v1/entities?app_slug=eq.synolic-hub&entity_type=eq.workspace&is_active=eq.true&select=id,slug,data`,
        { headers: h }
      ),
    ]);
    if (!relRes.ok || !wsRes.ok) return empty;
    const rels = (await relRes.json()) || [];
    const workspaces = (await wsRes.json()) || [];
    const wsById = new Map(workspaces.map((w) => [w.id, w]));

    const all = [];
    const owned = [];
    const accessBySlug = new Map();
    const rolesBySlug = new Map();
    const cleanApp = String(appSlug || '').trim().toLowerCase();

    for (const r of rels) {
      const ws = wsById.get(r?.to_entity_id);
      const slug = String(ws?.slug || '').trim().toLowerCase();
      if (!slug) continue;

      const meta = r?.metadata && typeof r.metadata === 'object' ? r.metadata : {};
      const allowedApps = Array.isArray(meta.allowed_apps)
        ? meta.allowed_apps.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)
        : [];
      const mountedApps = Array.isArray(ws?.data?.mounted_apps)
        ? ws.data.mounted_apps.map((m) => String(m?.app_slug || m || '').trim().toLowerCase()).filter(Boolean)
        : [];
      const targetApp = String(ws?.data?.target_app_slug || '').trim().toLowerCase();

      const appMatches =
        allowedApps.length > 0
          ? allowedApps.includes(cleanApp) || (targetApp && allowedApps.includes(targetApp))
          : mountedApps.length === 0 || mountedApps.includes(cleanApp);
      if (!appMatches) continue;

      if (!all.includes(slug)) all.push(slug);
      const access = String(meta.access || 'member').trim().toLowerCase();
      if (accessBySlug.get(slug) !== 'owner') {
        accessBySlug.set(slug, access);
      }
      if (access === 'owner' && !owned.includes(slug)) owned.push(slug);

      const list = rolesBySlug.get(slug) || [];
      if (typeof meta.role === 'string') {
        const clean = meta.role.trim().toLowerCase();
        if (clean && SLUG_RE.test(clean) && !list.includes(clean)) list.push(clean);
      }
      if (Array.isArray(meta.roles)) {
        for (const item of meta.roles) {
          const clean = String(item || '').trim().toLowerCase();
          if (clean && SLUG_RE.test(clean) && !list.includes(clean)) list.push(clean);
        }
      }
      rolesBySlug.set(slug, list);
    }

    return { all, owned, accessBySlug, rolesBySlug };
  } catch {
    return empty;
  }
}

/**
 * Resolves workspace memberships for a caller via Spoke saas.relationships + Hub udm.relationships (member_of -> workspace).
 * Returns { all: string[], owned: string[], accessBySlug: Map<string, string>, rolesBySlug: Map<string, string[]> }.
 */
async function resolveSpokeMemberWorkspaces(cfg, appSlug, caller) {
  const empty = { all: [], owned: [], accessBySlug: new Map(), rolesBySlug: new Map() };
  if (!caller?.email && !caller?.userId) return empty;
  try {
    const acctRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.account&is_active=eq.true&select=id,slug,data`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!acctRes.ok) return empty;
    const accounts = (await acctRes.json()) || [];
    const acct = accounts.find(
      (a) =>
        String(a?.data?.email || '').trim().toLowerCase() === caller.email ||
        (caller.userId && String(a?.data?.user_id || '') === String(caller.userId))
    );
    if (!acct?.id) return empty;

    const relRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&from_entity_id=eq.${encodeURIComponent(acct.id)}&relationship_type=eq.member_of&is_active=eq.true&select=to_entity_id,metadata`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!relRes.ok) return empty;
    const rels = (await relRes.json()) || [];
    const accessById = new Map();
    const rolesById = new Map();
    for (const r of rels) {
      if (!r?.to_entity_id) continue;
      const meta = r?.metadata && typeof r.metadata === 'object' ? r.metadata : {};
      const access = String(meta.access || 'member').trim().toLowerCase();
      if (accessById.get(r.to_entity_id) !== 'owner') {
        accessById.set(r.to_entity_id, access);
      }
      const list = rolesById.get(r.to_entity_id) || [];
      if (typeof meta.role === 'string') {
        const clean = meta.role.trim().toLowerCase();
        if (clean && SLUG_RE.test(clean) && !list.includes(clean)) list.push(clean);
      }
      if (Array.isArray(meta.roles)) {
        for (const item of meta.roles) {
          const clean = String(item || '').trim().toLowerCase();
          if (clean && SLUG_RE.test(clean) && !list.includes(clean)) list.push(clean);
        }
      }
      rolesById.set(r.to_entity_id, list);
    }
    const wsIds = [...accessById.keys()];
    if (!wsIds.length) return empty;

    const wsRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&is_active=eq.true&id=in.(${wsIds.join(',')})&select=id,slug`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!wsRes.ok) return empty;
    const workspaces = (await wsRes.json()) || [];
    const all = [];
    const owned = [];
    const accessBySlug = new Map();
    const rolesBySlug = new Map();
    for (const w of workspaces) {
      const slug = String(w.slug || '').trim().toLowerCase();
      if (!slug) continue;
      const access = accessById.get(w.id) || 'member';
      all.push(slug);
      accessBySlug.set(slug, access);
      rolesBySlug.set(slug, rolesById.get(w.id) || []);
      if (access === 'owner') owned.push(slug);
    }
    return { all, owned, accessBySlug, rolesBySlug };
  } catch {
    return empty;
  }
}

async function resolveMemberWorkspaces(cfg, appSlug, caller) {
  const [spokeMem, hubMem] = await Promise.all([
    resolveSpokeMemberWorkspaces(cfg, appSlug, caller),
    fetchHubMemberWorkspaces(cfg, appSlug, caller),
  ]);
  const all = [...new Set([...(spokeMem.all || []), ...(hubMem.all || [])])];
  const owned = [...new Set([...(spokeMem.owned || []), ...(hubMem.owned || [])])];
  const accessBySlug = new Map(spokeMem.accessBySlug);
  for (const [slug, acc] of hubMem.accessBySlug.entries()) {
    if (accessBySlug.get(slug) !== 'owner') accessBySlug.set(slug, acc);
  }
  const rolesBySlug = new Map(spokeMem.rolesBySlug);
  for (const [slug, rList] of hubMem.rolesBySlug.entries()) {
    rolesBySlug.set(slug, [...new Set([...(rolesBySlug.get(slug) || []), ...(rList || [])])]);
  }
  return { all, owned, accessBySlug, rolesBySlug };
}

function resolveViewAs(headers, caller, membership, { isolatedAccess = null } = {}) {
  const role = String(getHeader(headers, 'x-synolic-view-as-role') || '').trim().toLowerCase();
  const rawWs = String(getHeader(headers, 'x-synolic-view-as-workspace') || '').trim().toLowerCase();
  if (!role || !SLUG_RE.test(role)) return null;
  const workspace = rawWs && SLUG_RE.test(rawWs) ? rawWs : null;

  if (isolatedAccess) {
    const { wsSlug, isTargetAdmin, memberAccess } = isolatedAccess;
    if (isTargetAdmin && (!workspace || workspace === wsSlug)) {
      return { active: true, role, workspace: workspace || wsSlug, scope: 'admin' };
    }
    if (memberAccess === 'owner' && !ADMIN_ROLES.has(role) && (!workspace || workspace === wsSlug)) {
      return { active: true, role, workspace: workspace || wsSlug, scope: 'workspace_owner' };
    }
    return null;
  }

  if (isAdmin(caller)) {
    return { active: true, role, workspace, scope: 'admin' };
  }
  // Workspace owners may View As non-admin roles strictly within a workspace they own.
  if (!workspace || ADMIN_ROLES.has(role)) return null;
  if (!membership?.owned?.includes(workspace)) return null;
  return { active: true, role, workspace, scope: 'workspace_owner' };
}

/**
 * Enforces strict single-workspace boundary isolation (workspace.strict_boundary_isolation).
 * Verifies workspace slug, X-Synolic-Workspace header consistency, Hub authentication,
 * workspace membership, and View As workspace lock.
 */
async function authorizeWorkspaceAccess(
  cfg,
  appSlug,
  appDomain,
  headers,
  rawWsSlug,
  { allowPublicJobWorkspace = false } = {}
) {
  const wsSlug = String(rawWsSlug || '').trim().toLowerCase();
  if (!wsSlug || !SLUG_RE.test(wsSlug)) {
    return { ok: false, status: 400, error: 'Valid workspace query parameter is required.' };
  }

  const headerWs = String(getHeader(headers, 'x-synolic-workspace') || '').trim().toLowerCase();
  if (headerWs && (!SLUG_RE.test(headerWs) || headerWs !== wsSlug)) {
    return {
      ok: false,
      status: 403,
      error: 'Workspace boundary violation: request header workspace does not match target workspace.',
    };
  }

  const [wsRes, jobAppRes] = await Promise.all([
    fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&limit=1&select=id,slug,name,created_at,updated_at,data`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    ),
    allowPublicJobWorkspace
      ? fetch(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.job_application&slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&limit=1&select=id,slug,name,created_at,updated_at,data`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        )
      : Promise.resolve(null),
  ]);

  if (!wsRes.ok) {
    return { ok: false, status: wsRes.status, error: 'Workspace lookup failed.' };
  }
  const ws = ((await wsRes.json()) || [])[0] || null;
  const jobApp = jobAppRes && jobAppRes.ok ? ((await jobAppRes.json()) || [])[0] || null : null;
  const isPublicJobWs = Boolean(
    allowPublicJobWorkspace &&
      (String(ws?.data?.workspace_kind || '').toLowerCase() === 'job_application' || jobApp)
  );

  const hasAuthHeader = Boolean(getHeader(headers, 'authorization'));
  const isolated = isIsolatedWorkspace(ws);
  let caller = null;
  let membership = null;
  let viewAs = null;
  let effectiveIsAdmin = false;
  let isolatedRoles = null;

  if (hasAuthHeader || !isPublicJobWs) {
    const authRes = await verifyHubCaller(headers, cfg, appSlug, appDomain);
    if (!authRes.ok) {
      if (!isPublicJobWs) {
        return { ok: false, status: authRes.status, error: authRes.error };
      }
    } else {
      caller = authRes;
      const needsMembership =
        isolated || !isAdmin(caller) || Boolean(getHeader(headers, 'x-synolic-view-as-role'));
      membership = needsMembership ? await resolveMemberWorkspaces(cfg, appSlug, caller) : null;
      if (isolated) {
        const iso = await resolveIsolatedWorkspaceAccess(cfg, headers, caller, membership, ws);
        if (!iso.hasAccess) {
          return {
            ok: false,
            status: 403,
            error: `Access denied: no role granted for isolated workspace "${wsSlug}" (${iso.targetAppSlug}).`,
          };
        }
        isolatedRoles = iso.isolatedRoles;
        viewAs = resolveViewAs(headers, caller, membership, {
          isolatedAccess: {
            wsSlug,
            isTargetAdmin: iso.isTargetAdmin,
            memberAccess: iso.memberAccess,
          },
        });
        effectiveIsAdmin = viewAs ? APP_ADMIN_ROLES.has(viewAs.role) : iso.isTargetAdmin;
      } else {
        viewAs = resolveViewAs(headers, caller, membership);
        effectiveIsAdmin = viewAs ? APP_ADMIN_ROLES.has(viewAs.role) : isAdmin(caller);
      }
    }
  }

  if (viewAs?.workspace && viewAs.workspace !== wsSlug) {
    return {
      ok: false,
      status: 403,
      error: 'Workspace boundary violation: active View As session is locked to a different workspace.',
    };
  }

  if (!isolated && !isPublicJobWs && !effectiveIsAdmin && !membership?.all?.includes(wsSlug)) {
    return {
      ok: false,
      status: 403,
      error: `Access denied for workspace "${wsSlug}".`,
    };
  }

  const isWorkspaceMember = Boolean(
    caller && (isolated ? Boolean(isolatedRoles?.length) : (isAdmin(caller) || membership?.all?.includes(wsSlug)))
  );
  const includePrivate = Boolean(caller && isWorkspaceMember && (!viewAs || ADMIN_ROLES.has(viewAs.role)));

  return {
    ok: true,
    wsSlug,
    ws,
    jobApp,
    isPublicJobWs,
    caller,
    membership,
    viewAs,
    effectiveIsAdmin,
    includePrivate,
    isolatedRoles,
  };
}

/**
 * Ensures the authenticated creator of a workspace has an account entity in saas.entities
 * and an active `member_of` (access: owner) edge in saas.relationships.
 */
async function ensureWorkspaceOwnerMembership(cfg, appSlug, caller, workspaceRow) {
  if (!caller?.email || !workspaceRow?.id) return;
  try {
    const acctSlug = `acct-${String(caller.email).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;
    const acctRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`,
      {
        method: 'POST',
        headers: spokeHeaders(cfg.spokeKey, true, 'resolution=merge-duplicates,return=representation'),
        body: JSON.stringify({
          app_slug: appSlug,
          entity_type: 'account',
          slug: acctSlug,
          name: caller.email,
          is_active: true,
          data: { email: caller.email, user_id: caller.userId || null },
        }),
      }
    );
    if (!acctRes.ok) return;
    const acctRows = await acctRes.json();
    const acctId = acctRows?.[0]?.id;
    if (!acctId) return;

    await fetch(`${cfg.spokeUrl}/rest/v1/relationships`, {
      method: 'POST',
      headers: spokeHeaders(cfg.spokeKey, true, 'resolution=ignore-duplicates,return=minimal'),
      body: JSON.stringify({
        app_slug: appSlug,
        from_entity_id: acctId,
        to_entity_id: workspaceRow.id,
        relationship_type: 'member_of',
        is_active: true,
        metadata: { access: 'owner', created_by: caller.email },
      }),
    });
  } catch {
    // Non-blocking membership link
  }
}

// Whose rows an owner-scoped request targets. Non-admins can only ever target themselves.
function resolveOwnerId(caller, requested) {
  const req = String(requested || '').trim();
  if (req && UUID_RE.test(req) && isAdmin(caller)) return req;
  return caller?.userId || null;
}

function accessDenied(message = 'Not allowed for this entity type.') {
  return { status: 403, body: { ok: false, error: message } };
}

function resolveAppIdentity(env = process.env) {
  return {
    appSlug: String(env.APP_SLUG || env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase(),
    appDomain: String(env.APP_DOMAIN || env.VITE_APP_DOMAIN || 'cloudbaud.com').trim().toLowerCase(),
  };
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

function hubServiceHeaders(hubServiceKey, write = false, prefer = 'return=representation') {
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
    headers.Prefer = prefer;
  }
  return headers;
}

function spokeHeaders(spokeKey, write = false, prefer = 'return=representation') {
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
    headers.Prefer = prefer;
  }
  return headers;
}

function sha256Prefix32(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex').slice(0, 32);
}

function stableStringify(value) {
  if (value === undefined) return 'undefined';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v === undefined ? null : v)).join(',')}]`;
  }
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

function computeChangedFields(prevObj, nextObj, { ignoreKeys = new Set() } = {}) {
  const a = prevObj && typeof prevObj === 'object' ? prevObj : {};
  const b = nextObj && typeof nextObj === 'object' ? nextObj : {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const changed = [];
  for (const k of [...keys].sort()) {
    if (ignoreKeys.has(k)) continue;
    if (stableStringify(a[k]) !== stableStringify(b[k])) {
      changed.push(k);
    }
  }
  return changed;
}

const HUB_CALLER_CACHE_TTL_MS = 45_000;
const HUB_CALLER_CACHE_MAX = 200;
const hubCallerCache = new Map();

async function verifyHubCaller(headers, cfg, appSlug, appDomain) {
  const auth = getHeader(headers, 'authorization');
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    return { ok: false, status: 401, error: 'Hub JWT Bearer token required.' };
  }

  const cacheKey = crypto.createHash('sha256').update(`${token}|${appSlug}|${appDomain}`).digest('hex');
  const now = Date.now();
  const cached = hubCallerCache.get(cacheKey);
  if (cached && now < cached.expiresAt) {
    return cached.value;
  }
  if (cached) hubCallerCache.delete(cacheKey);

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
      body: JSON.stringify({ p_app_slug: appSlug }),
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
      // Fallback below only if RPC returned nothing
    }
  }

  if (roles.length === 0) {
    if (email === `admin@${appDomain}` || (appSlug === 'cloudbaud' && email === 'jish.nath@cloudbaud.com')) {
      roles = ['app_admin'];
    } else if (email === 'admin@synolic.tech') {
      roles = ['sys_admin'];
    }
  }

  const caller = { ok: true, email, userId: user.id || null, roles };
  if (hubCallerCache.size >= HUB_CALLER_CACHE_MAX) {
    for (const [k, v] of hubCallerCache.entries()) {
      if (now >= v.expiresAt) hubCallerCache.delete(k);
    }
    while (hubCallerCache.size >= HUB_CALLER_CACHE_MAX) {
      const oldestKey = hubCallerCache.keys().next().value;
      if (oldestKey === undefined) break;
      hubCallerCache.delete(oldestKey);
    }
  }
  hubCallerCache.set(cacheKey, { value: caller, expiresAt: now + HUB_CALLER_CACHE_TTL_MS });
  return caller;
}

async function appendSpokeEvent(cfg, appSlug, appDomain, { entityId, entityType, entitySlug, eventType, actor, payload }) {
  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  const operationKey = sha256Prefix32(`synolic|operation|v1|${appDomain}|${entityType}|${eventType}|${entitySlug || entityId || 'list'}`);
  const attemptKey = sha256Prefix32(`synolic|attempt|v1|${runId}|${operationKey}|1`);
  const eventKey = sha256Prefix32(`synolic|event|v1|${runId}|${operationKey}|${eventType}|1`);

  await fetch(`${cfg.spokeUrl}/rest/v1/events`, {
    method: 'POST',
    headers: spokeHeaders(cfg.spokeKey, true, 'return=minimal'),
    body: JSON.stringify({
      app_slug: appSlug,
      entity_id: entityId || null,
      entity_type: entityType || 'entity',
      entity_slug: entitySlug || null,
      event_type: eventType,
      actor: actor || 'system',
      payload: {
        kind: payload?.kind || 'entity_audit',
        app_domain: appDomain,
        operation_key: operationKey,
        attempt_key: attemptKey,
        event_key: eventKey,
        ...payload,
        timestamp: new Date().toISOString(),
      },
    }),
  }).catch(() => {});
}

function buildSlug(entityType, rawSlug, rawName) {
  const candidate = String(rawSlug || rawName || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (candidate) return candidate.slice(0, 120);
  return `${entityType}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

export function normalizeOrganizationTaxIds(data) {
  const out = data && typeof data === 'object' ? { ...data } : {};
  for (const key of ['ssn', 'dob', 'personal_tin']) {
    if (key in out && out[key] !== undefined && out[key] !== null && String(out[key]).trim() !== '') {
      return {
        ok: false,
        error: 'Personal SSN/DOB fields are prohibited on organization records; use business UBI and/or EIN.',
      };
    }
  }

  if ('ubi' in out) {
    if (out.ubi === null || out.ubi === undefined || String(out.ubi).trim() === '') {
      out.ubi = null;
    } else {
      const digits = String(out.ubi).replace(/[\s-]+/g, '');
      if (!/^\d{9}$/.test(digits)) {
        return {
          ok: false,
          error: 'WA UBI must be exactly 9 digits (e.g. 604077179 or 604-077-179).',
        };
      }
      out.ubi = digits;
    }
  }

  if ('ein' in out) {
    if (out.ein === null || out.ein === undefined || String(out.ein).trim() === '') {
      out.ein = null;
    } else {
      const digits = String(out.ein).replace(/[\s-]+/g, '');
      if (!/^\d{9}$/.test(digits)) {
        return {
          ok: false,
          error: 'Federal EIN must be 9 digits (XX-XXXXXXX).',
        };
      }
      out.ein = `${digits.slice(0, 2)}-${digits.slice(2)}`;
    }
  }

  if ('state_of_formation' in out) {
    if (out.state_of_formation === null || out.state_of_formation === undefined || String(out.state_of_formation).trim() === '') {
      out.state_of_formation = null;
    } else {
      out.state_of_formation = String(out.state_of_formation).trim().toUpperCase();
    }
  }

  if ('w9_on_file' in out) {
    out.w9_on_file = Boolean(out.w9_on_file);
  }

  const hasUbi = Boolean(out.ubi);
  const hasEin = Boolean(out.ein);
  const isWa = String(out.state_of_formation || '').toUpperCase() === 'WA';
  if (!hasUbi && !hasEin) {
    out.tax_id_status = 'MISSING';
  } else if (hasEin && (!isWa || hasUbi)) {
    out.tax_id_status = 'COMPLETE';
  } else {
    out.tax_id_status = 'PARTIAL';
  }

  return { ok: true, data: out };
}

export async function handleEntitiesRequest({ method, url, headers, body, env = process.env }) {
  const cfg = resolveEnv(env);
  const { appSlug, appDomain } = resolveAppIdentity(env);
  if (!cfg.hubUrl || !cfg.hubKey || !cfg.spokeUrl || !cfg.spokeKey) {
    return { status: 500, body: { ok: false, error: 'Hub or Spoke credentials are not configured on the server.' } };
  }

  const parsedUrl = new URL(url || '/api/entities', 'http://localhost');
  const upperMethod = String(method || 'GET').toUpperCase();

  if (upperMethod === 'GET') {
    const kind = String(parsedUrl.searchParams.get('kind') || 'entities').trim().toLowerCase();

    if (kind === 'events') {
      const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };

      const eventType = String(parsedUrl.searchParams.get('event_type') || '').trim();
      const limit = Math.min(Math.max(Number(parsedUrl.searchParams.get('limit') || 100), 1), 500);
      let qs = `select=id,app_slug,entity_id,entity_type,entity_slug,event_type,actor,payload,created_at&app_slug=eq.${encodeURIComponent(appSlug)}&order=created_at.desc&limit=${limit}`;
      if (eventType) qs += `&event_type=eq.${encodeURIComponent(eventType)}`;

      const res = await fetch(`${cfg.spokeUrl}/rest/v1/events?${qs}`, {
        headers: spokeHeaders(cfg.spokeKey, false),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return { status: res.status, body: { ok: false, error: `Events read failed: ${txt.slice(0, 200)}` } };
      }
      const items = (await res.json()) || [];
      return { status: 200, body: { ok: true, items } };
    }

    if (kind === 'workspace_members') {
      const authz = await authorizeWorkspaceAccess(
        cfg,
        appSlug,
        appDomain,
        headers,
        parsedUrl.searchParams.get('workspace'),
        { allowPublicJobWorkspace: true }
      );
      if (!authz.ok) {
        return { status: authz.status, body: { ok: false, error: authz.error } };
      }
      const { wsSlug, ws, includePrivate: includeEmail } = authz;
      if (!ws?.id) {
        return { status: 200, body: { ok: true, workspace: wsSlug, items: [] } };
      }

      const relRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&to_entity_id=eq.${encodeURIComponent(ws.id)}&relationship_type=in.(member_of,invited_to)&is_active=eq.true&select=from_entity_id,relationship_type,metadata,created_at`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      const rels = relRes.ok ? ((await relRes.json()) || []) : [];
      const memberIds = [...new Set(rels.map((r) => r.from_entity_id).filter(Boolean))];

      const entityById = new Map();
      if (memberIds.length > 0) {
        const entRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&id=in.(${memberIds.join(',')})&is_active=eq.true&select=id,entity_type,slug,name,status,data`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        );
        if (entRes.ok) {
          for (const e of (await entRes.json()) || []) entityById.set(e.id, e);
        }
      }

      const items = [];
      const seenKey = new Set();
      const itemByKey = new Map();
      for (const rel of rels) {
        const ent = entityById.get(rel.from_entity_id);
        const email = String(ent?.data?.email || rel.metadata?.email || '').trim().toLowerCase();
        const rawName = String(ent?.data?.full_name || ent?.data?.display_name || ent?.name || email || '').trim();
        const displayName =
          !includeEmail && rawName.includes('@')
            ? rawName.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
            : rawName || 'Workspace Member';
        const dedupeKey = email || ent?.id || rel.from_entity_id;
        if (!dedupeKey || seenKey.has(dedupeKey)) continue;
        seenKey.add(dedupeKey);
        const access = String(rel.metadata?.access || (rel.relationship_type === 'invited_to' ? 'invited' : 'member')).toLowerCase();
        const allowedApps = Array.isArray(rel.metadata?.allowed_apps) ? rel.metadata.allowed_apps : undefined;
        const invitedFromApp = rel.metadata?.invited_from_app || undefined;
        const memberItem = {
          id: ent?.id || rel.from_entity_id,
          name: displayName,
          email: includeEmail ? email : undefined,
          access,
          role: String(rel.metadata?.role || ent?.data?.role || access),
          status: rel.relationship_type === 'invited_to' ? 'INVITED' : String(ent?.status || 'ACTIVE'),
          ...(allowedApps ? { allowed_apps: allowedApps } : {}),
          ...(invitedFromApp ? { invited_from_app: invitedFromApp } : {}),
        };
        items.push(memberItem);
        itemByKey.set(dedupeKey, memberItem);
      }

      // Merge canonical Hub workspace collaborators (synolic-hub workspace member_of / invited_to)
      if (cfg.hubUrl && cfg.hubServiceKey) {
        try {
          const h = hubServiceHeaders(cfg.hubServiceKey, false);
          const hubWsRes = await fetch(
            `${cfg.hubUrl}/rest/v1/entities?app_slug=eq.synolic-hub&entity_type=eq.workspace&slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&select=id&limit=1`,
            { headers: h }
          );
          const hubWs = hubWsRes.ok ? ((await hubWsRes.json()) || [])[0] : null;
          if (hubWs?.id) {
            const hubRelRes = await fetch(
              `${cfg.hubUrl}/rest/v1/relationships?app_slug=eq.synolic-hub&to_entity_id=eq.${encodeURIComponent(hubWs.id)}&relationship_type=in.(member_of,invited_to)&is_active=eq.true&select=from_entity_id,relationship_type,metadata`,
              { headers: h }
            );
            const hubRels = hubRelRes.ok ? ((await hubRelRes.json()) || []) : [];
            const hubMemberIds = [...new Set(hubRels.map((r) => r.from_entity_id).filter(Boolean))];
            const hubEntById = new Map();
            if (hubMemberIds.length > 0) {
              const hubEntRes = await fetch(
                `${cfg.hubUrl}/rest/v1/entities?id=in.(${hubMemberIds.join(',')})&is_active=eq.true&select=id,entity_type,slug,name,status,data`,
                { headers: h }
              );
              if (hubEntRes.ok) {
                for (const e of (await hubEntRes.json()) || []) hubEntById.set(e.id, e);
              }
            }
            for (const rel of hubRels) {
              const ent = hubEntById.get(rel.from_entity_id);
              const email = String(ent?.data?.email || rel.metadata?.email || '').trim().toLowerCase();
              const dedupeKey = email || ent?.id || rel.from_entity_id;
              if (!dedupeKey) continue;
              const allowedApps = Array.isArray(rel.metadata?.allowed_apps) ? rel.metadata.allowed_apps : undefined;
              const invitedFromApp = rel.metadata?.invited_from_app || undefined;
              const existingItem = itemByKey.get(dedupeKey);
              if (existingItem) {
                if (allowedApps && !existingItem.allowed_apps) existingItem.allowed_apps = allowedApps;
                if (invitedFromApp && !existingItem.invited_from_app) existingItem.invited_from_app = invitedFromApp;
                continue;
              }
              seenKey.add(dedupeKey);
              const rawName = String(ent?.data?.full_name || ent?.data?.display_name || ent?.name || email || '').trim();
              const displayName =
                !includeEmail && rawName.includes('@')
                  ? rawName.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
                  : rawName || 'Workspace Member';
              const access = String(rel.metadata?.access || (rel.relationship_type === 'invited_to' ? 'invited' : 'member')).toLowerCase();
              const memberItem = {
                id: ent?.id || rel.from_entity_id,
                name: displayName,
                email: includeEmail ? email : undefined,
                access,
                role: String(rel.metadata?.workspace_role || rel.metadata?.role || ent?.data?.role || access),
                status: rel.relationship_type === 'invited_to' ? 'INVITED' : String(ent?.status || 'ACTIVE'),
                ...(allowedApps ? { allowed_apps: allowedApps } : {}),
                ...(invitedFromApp ? { invited_from_app: invitedFromApp } : {}),
              };
              items.push(memberItem);
              itemByKey.set(dedupeKey, memberItem);
            }
          }
        } catch {
          // Non-blocking Hub collaborator merge
        }
      }

      // Also include pending invite entities strictly scoped to this workspace slug
      const invRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(invite,workspace_invite,member_invite)&data->>workspace_slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&select=id,slug,name,status,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      if (invRes.ok) {
        for (const inv of (await invRes.json()) || []) {
          const invWs = String(inv.data?.workspace_slug || inv.data?.workspace || '').trim().toLowerCase();
          if (invWs !== wsSlug) continue;
          const email = String(inv.data?.email || inv.data?.invitee_email || '').trim().toLowerCase();
          const dedupeKey = email || inv.id;
          if (seenKey.has(dedupeKey)) continue;
          seenKey.add(dedupeKey);
          const rawName = String(inv.data?.name || inv.name || email || 'Invited Collaborator').trim();
          items.push({
            id: inv.id,
            name: !includeEmail && rawName.includes('@') ? rawName.split('@')[0] : rawName,
            email: includeEmail ? email : undefined,
            access: 'invited',
            role: String(inv.data?.role || 'collaborator'),
            status: String(inv.status || 'INVITED'),
          });
        }
      }

      return { status: 200, body: { ok: true, workspace: wsSlug, items } };
    }

    if (kind === 'workspace_availability') {
      const wsSlug = String(parsedUrl.searchParams.get('workspace') || '').trim().toLowerCase();
      if (!wsSlug || !SLUG_RE.test(wsSlug)) {
        return { status: 400, body: { ok: false, error: 'Valid workspace query parameter is required.' } };
      }

      const DEFAULT_OWNER_EMAIL = 'jish.nath@cloudbaud.com';
      const DEFAULT_OWNER_NAME = 'Jishnu Nath';
      const DEFAULT_RULES = {
        timezone: 'America/Los_Angeles',
        working_days: [1, 2, 3, 4, 5],
        start_hour: 9,
        end_hour: 17,
        slot_increment_minutes: 30,
        buffer_minutes: 0,
        min_notice_hours: 2,
        window_days: 21,
        durations_minutes: [15, 30, 45],
      };

      let ownerEmail = DEFAULT_OWNER_EMAIL;
      let ownerName = DEFAULT_OWNER_NAME;
      let ownerAccountId = null;

      // 1. Resolve workspace and its owner via saas.relationships (member_of, access = 'owner')
      const wsRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&limit=1&select=id,slug,name,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      const wsRows = wsRes.ok ? ((await wsRes.json()) || []) : [];
      const ws = wsRows[0] || null;
      if (ws?.data?.owner_email) {
        ownerEmail = String(ws.data.owner_email).trim().toLowerCase();
      }
      if (ws?.data?.owner_name) {
        ownerName = String(ws.data.owner_name).trim();
      }

      if (ws?.id) {
        const relRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&to_entity_id=eq.${encodeURIComponent(ws.id)}&relationship_type=eq.member_of&is_active=eq.true&select=from_entity_id,metadata`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        );
        const rels = relRes.ok ? ((await relRes.json()) || []) : [];
        const ownerRel =
          rels.find((r) => String(r.metadata?.access || '').toLowerCase() === 'owner') ||
          rels.find((r) => String(r.metadata?.role || '').toLowerCase() === 'owner') ||
          null;
        if (ownerRel?.from_entity_id) {
          ownerAccountId = ownerRel.from_entity_id;
          const acctRes = await fetch(
            `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&id=eq.${encodeURIComponent(ownerAccountId)}&is_active=eq.true&limit=1&select=id,slug,name,data`,
            { headers: spokeHeaders(cfg.spokeKey, false) }
          );
          const acct = acctRes.ok ? ((await acctRes.json()) || [])[0] : null;
          const resolvedEmail = String(acct?.data?.email || ownerRel.metadata?.email || '').trim().toLowerCase();
          if (resolvedEmail) ownerEmail = resolvedEmail;
          const resolvedName = String(acct?.data?.full_name || acct?.data?.display_name || acct?.name || '').trim();
          if (resolvedName && !resolvedName.includes('@')) ownerName = resolvedName;
        }
      }

      // 2. Load owner's booking_availability rules from saas.entities
      const availRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.booking_availability&is_active=eq.true&limit=100&select=id,slug,name,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      const availRows = availRes.ok ? ((await availRes.json()) || []) : [];
      const matchedAvail =
        availRows.find((row) => String(row.data?.owner_email || '').trim().toLowerCase() === ownerEmail) ||
        availRows.find((row) => ownerAccountId && String(row.data?.owner_id || '') === String(ownerAccountId)) ||
        availRows[0] ||
        null;

      const rules = {
        ...DEFAULT_RULES,
        ...(matchedAvail?.data || {}),
      };
      if (matchedAvail?.data?.owner_name && ownerName === DEFAULT_OWNER_NAME) {
        ownerName = String(matchedAvail.data.owner_name).trim();
      }

      // 3. Load sanitized busy slots (only start_time & end_time, never private titles/notes)
      const nowMs = Date.now() - 24 * 60 * 60 * 1000;
      const busyRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(calendar_busy_slot,calendar_event)&is_active=eq.true&limit=500&select=entity_type,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      const busyRows = busyRes.ok ? ((await busyRes.json()) || []) : [];
      const busySlots = [];
      for (const row of busyRows) {
        const d = row.data || {};
        if (!d.start_time || !d.end_time) continue;
        const endMs = new Date(d.end_time).getTime();
        if (!Number.isFinite(endMs) || endMs < nowMs) continue;
        const rowOwner = String(d.owner_email || d.host_email || '').trim().toLowerCase();
        const rowUser = String(d.user_email || '').trim().toLowerCase();
        const rowWs = String(d.workspace_slug || '').trim().toLowerCase();
        const matchesOwner =
          !rowOwner ||
          rowOwner === ownerEmail ||
          rowUser === ownerEmail ||
          (rowWs && rowWs === wsSlug);
        if (!matchesOwner) continue;
        busySlots.push({
          start_time: d.start_time,
          end_time: d.end_time,
        });
      }

      return {
        status: 200,
        body: {
          ok: true,
          workspace: wsSlug,
          owner: {
            name: ownerName,
            email: ownerEmail,
          },
          availability: {
            id: matchedAvail?.id || null,
            timezone: String(rules.timezone || 'America/Los_Angeles'),
            working_days: Array.isArray(rules.working_days) ? rules.working_days : DEFAULT_RULES.working_days,
            start_hour: Number.isFinite(Number(rules.start_hour)) ? Number(rules.start_hour) : 9,
            end_hour: Number.isFinite(Number(rules.end_hour)) ? Number(rules.end_hour) : 17,
            slot_increment_minutes: Number.isFinite(Number(rules.slot_increment_minutes))
              ? Number(rules.slot_increment_minutes)
              : 30,
            buffer_minutes: Number.isFinite(Number(rules.buffer_minutes)) ? Number(rules.buffer_minutes) : 0,
            min_notice_hours: Number.isFinite(Number(rules.min_notice_hours)) ? Number(rules.min_notice_hours) : 2,
            window_days: Number.isFinite(Number(rules.window_days)) ? Number(rules.window_days) : 21,
            durations_minutes: Array.isArray(rules.durations_minutes)
              ? rules.durations_minutes
              : DEFAULT_RULES.durations_minutes,
          },
          busySlots,
        },
      };
    }

    if (kind === 'alignment_comments') {
      const authz = await authorizeWorkspaceAccess(
        cfg,
        appSlug,
        appDomain,
        headers,
        parsedUrl.searchParams.get('workspace'),
        { allowPublicJobWorkspace: true }
      );
      if (!authz.ok) {
        return { status: authz.status, body: { ok: false, error: authz.error } };
      }
      const { wsSlug, includePrivate } = authz;

      const cRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.alignment_comment&data->>workspace_slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&order=created_at.asc&limit=300&select=id,slug,name,created_at,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      const rows = cRes.ok ? ((await cRes.json()) || []) : [];
      const items = rows.map((r) => ({
        id: r.id,
        requirementId: String(r.data?.requirement_id || ''),
        requirementTitle: String(r.data?.requirement_title || ''),
        authorName: String(r.data?.author_name || 'Reviewer'),
        authorEmail: includePrivate && r.data?.author_email ? String(r.data.author_email) : undefined,
        comment: String(r.data?.comment || ''),
        createdAt: r.created_at,
      }));
      return { status: 200, body: { ok: true, workspace: wsSlug, items } };
    }

    if (kind === 'workspace_timeline') {
      const authz = await authorizeWorkspaceAccess(
        cfg,
        appSlug,
        appDomain,
        headers,
        parsedUrl.searchParams.get('workspace'),
        { allowPublicJobWorkspace: true }
      );
      if (!authz.ok) {
        return { status: authz.status, body: { ok: false, error: authz.error } };
      }
      const { wsSlug, ws, jobApp: authzJobApp, includePrivate } = authz;

      const safeJson = async (url) => {
        const res = await fetch(url, { headers: spokeHeaders(cfg.spokeKey, false) });
        if (!res.ok) return [];
        const data = await res.json().catch(() => []);
        return Array.isArray(data) ? data : [];
      };

      const [rels, invites, contactRows, eventRows, bookingRows, noteRows] = await Promise.all([
        ws?.id
          ? safeJson(
              `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&to_entity_id=eq.${encodeURIComponent(ws.id)}&relationship_type=in.(member_of,invited_to)&is_active=eq.true&select=from_entity_id,relationship_type,metadata,created_at`
            )
          : Promise.resolve([]),
        safeJson(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(invite,workspace_invite,member_invite)&data->>workspace_slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&select=id,slug,name,status,created_at,data`
        ),
        safeJson(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.contact&data->>workspace_slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&limit=100&select=id,slug,name,status,created_at,data`
        ),
        safeJson(
          `${cfg.spokeUrl}/rest/v1/events?app_slug=eq.${encodeURIComponent(appSlug)}&entity_slug=eq.${encodeURIComponent(wsSlug)}&order=created_at.desc&limit=50&select=id,entity_type,entity_slug,event_type,actor,payload,created_at`
        ),
        safeJson(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.calendar_event&data->>workspace_slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&order=created_at.desc&limit=30&select=id,slug,name,status,created_at,data`
        ),
        safeJson(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.recruiter_note&data->>workspace_slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&order=created_at.desc&limit=30&select=id,slug,name,status,created_at,data`
        ),
      ]);

      const jobApp = authzJobApp || null;
      const memberIds = [...new Set(rels.map((r) => r.from_entity_id).filter(Boolean))];
      const entityById = new Map();
      if (memberIds.length > 0) {
        const entRows = await safeJson(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&id=in.(${memberIds.join(',')})&is_active=eq.true&select=id,entity_type,slug,name,status,created_at,data`
        );
        for (const e of entRows) entityById.set(e.id, e);
      }

      const maskDisplayName = (raw, fallback) => {
        const s = String(raw || '').trim();
        if (!s) return fallback;
        if (!includePrivate && s.includes('@')) {
          return s.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
        }
        return s;
      };

      const contacts = [];
      const seenContacts = new Set();
      const pushContact = ({ id, name, email, roleLabel, status, joinedAt }) => {
        const key = email ? email.toLowerCase() : String(id || name || '').toLowerCase();
        if (!key || seenContacts.has(key)) return;
        seenContacts.add(key);
        contacts.push({
          id,
          name: maskDisplayName(name, 'Stakeholder'),
          roleLabel,
          status,
          email: includePrivate && email ? email : undefined,
          joinedAt: joinedAt || null,
        });
      };

      for (const rel of rels) {
        const ent = entityById.get(rel.from_entity_id);
        const email = String(ent?.data?.email || rel.metadata?.email || '').trim().toLowerCase();
        const rawName = String(ent?.data?.full_name || ent?.data?.display_name || ent?.name || email || '').trim();
        const access = String(rel.metadata?.access || (rel.relationship_type === 'invited_to' ? 'invited' : 'member')).toLowerCase();
        const roleLabel =
          access === 'owner'
            ? 'Candidate / Owner'
            : rel.relationship_type === 'invited_to' || access === 'invited'
            ? 'Invited Collaborator'
            : 'Workspace Collaborator';
        pushContact({
          id: ent?.id || rel.from_entity_id,
          name: rawName,
          email,
          roleLabel,
          status: rel.relationship_type === 'invited_to' ? 'Invited' : 'Active',
          joinedAt: rel.created_at || ent?.created_at,
        });
      }

      for (const inv of invites) {
        const invWs = String(inv.data?.workspace_slug || inv.data?.workspace || '').trim().toLowerCase();
        if (invWs !== wsSlug) continue;
        const email = String(inv.data?.email || inv.data?.invitee_email || '').trim().toLowerCase();
        const rawName = String(inv.data?.name || inv.name || email || 'Invited Collaborator').trim();
        pushContact({
          id: inv.id,
          name: rawName,
          email,
          roleLabel: 'Invited Collaborator',
          status: String(inv.status || 'INVITED').toUpperCase() === 'ACTIVE' ? 'Active' : 'Invited',
          joinedAt: inv.created_at,
        });
      }

      for (const c of contactRows) {
        const cWs = String(c.data?.workspace_slug || c.data?.workspace || '').trim().toLowerCase();
        if (cWs !== wsSlug) continue;
        const email = String(c.data?.email || '').trim().toLowerCase();
        const roleLabel = String(c.data?.title || c.data?.role || 'Hiring Partner').trim();
        pushContact({
          id: c.id,
          name: c.name || c.data?.full_name || email,
          email,
          roleLabel,
          status: 'Active',
          joinedAt: c.created_at,
        });
      }

      const EVENT_LABELS = {
        'job_application.jd_uploaded': { title: 'Client job description uploaded', category: 'Materials' },
        'job_application.alignment_matrix_updated': { title: 'Requirement alignment matrix updated', category: 'Alignment' },
        'job_application.faq_updated': { title: 'Role FAQ updated', category: 'Q&A' },
        'job_application.cover_letter_updated': { title: 'Cover letter prepared', category: 'Cover Letter' },
        'job_application.created': { title: 'Application materials published', category: 'Workspace' },
        'job_application.updated': { title: 'Application materials updated', category: 'Workspace' },
        'workspace.created': { title: 'Application workspace initialized', category: 'Workspace' },
        'workspace.updated': { title: 'Workspace configuration updated', category: 'Workspace' },
        'recruiter.contact_created': { title: 'Contact added to CRM', category: 'Stakeholders' },
        'recruiter.contact_updated': { title: 'Contact updated in CRM', category: 'Stakeholders' },
        'recruiter.contact_recorded': { title: 'Contact recorded in CRM', category: 'Stakeholders' },
        'recruiter.invite_sent': { title: 'Cover letter & resume email sent', category: 'Communication' },
        'invite.sent': { title: 'Stakeholder invited to workspace', category: 'Stakeholders' },
        'recruiter.note_submitted': { title: 'Question or note shared', category: 'Communication' },
        'calendar.booking_created': { title: 'Interview session scheduled', category: 'Schedule' },
        'alignment.comment_added': { title: 'Comment added on alignment requirement', category: 'Alignment' },
        'resume.downloaded': { title: 'Resume PDF downloaded', category: 'Materials' },
      };

      const activities = [];
      const seenActivities = new Set();
      const pushActivity = ({ id, title, detail, category, timestamp }) => {
        if (!timestamp) return;
        const key = String(id || `${title}:${timestamp}`);
        if (seenActivities.has(key)) return;
        seenActivities.add(key);
        activities.push({ id: key, title, detail: detail || '', category: category || 'Activity', timestamp });
      };

      const TIMELINE_ENTITY_TYPES = new Set([
        'job_application',
        'workspace',
        'alignment_comment',
        'calendar_event',
        'recruiter_note',
        'invite',
        'workspace_invite',
        'member_invite',
        'contact',
      ]);

      const seenLegacyContactRecorded = new Set();
      for (const ev of eventRows) {
        if (ev.entity_type && !TIMELINE_ENTITY_TYPES.has(String(ev.entity_type).toLowerCase())) continue;
        if (ev.payload?.workspace_slug && String(ev.payload.workspace_slug).trim().toLowerCase() !== wsSlug) continue;
        if (String(ev.entity_slug || '').trim().toLowerCase() !== wsSlug) continue;
        const mapped = EVENT_LABELS[ev.event_type];
        if (!mapped) continue;
        let detail = '';
        if (ev.event_type === 'job_application.jd_uploaded' && ev.payload?.filename) {
          detail = String(ev.payload.filename);
        } else if (ev.event_type === 'job_application.alignment_matrix_updated' && Number.isFinite(Number(ev.payload?.total))) {
          detail = `${Number(ev.payload.total).toLocaleString()} qualifications mapped`;
        } else if (ev.event_type === 'recruiter.contact_updated') {
          const cName = ev.payload?.contact_name ? String(ev.payload.contact_name) : '';
          const changedList = Array.isArray(ev.payload?.changed_fields)
            ? ev.payload.changed_fields.map(String).filter(Boolean)
            : [];
          if (cName && changedList.length > 0) {
            detail = `${cName} (${changedList.join(', ')})`;
          } else {
            detail = cName || changedList.join(', ');
          }
        } else if (ev.payload?.contact_name) {
          detail = String(ev.payload.contact_name);
        } else if (ev.payload?.recipient_name) {
          detail = String(ev.payload.recipient_name);
        } else if (ev.payload?.requirement_title) {
          detail = String(ev.payload.requirement_title).slice(0, 90);
        } else if (ev.payload?.topic) {
          detail = String(ev.payload.topic);
        } else if (ev.payload?.detail) {
          detail = String(ev.payload.detail).slice(0, 120);
        }
        if (ev.event_type === 'recruiter.contact_recorded') {
          const legacyKey = String(ev.payload?.contact_name || detail || ev.id).trim().toLowerCase();
          if (seenLegacyContactRecorded.has(legacyKey)) continue;
          seenLegacyContactRecorded.add(legacyKey);
        }
        pushActivity({
          id: `evt-${ev.id}`,
          title: mapped.title,
          detail,
          category: mapped.category,
          timestamp: ev.created_at,
        });
      }

      for (const b of bookingRows) {
        const startTime = b.data?.start_time || b.created_at;
        pushActivity({
          id: `book-${b.id}`,
          title: 'Interview session scheduled',
          detail: b.data?.duration_minutes ? `${b.data.duration_minutes} min session` : '',
          category: 'Schedule',
          timestamp: startTime,
        });
      }

      for (const n of noteRows) {
        pushActivity({
          id: `note-${n.id}`,
          title: 'Note or question submitted',
          detail: n.data?.topic ? `Topic: ${String(n.data.topic)}` : '',
          category: 'Communication',
          timestamp: n.created_at,
        });
      }

      if (jobApp?.created_at && !activities.some((a) => a.title.includes('published') || a.title.includes('initialized'))) {
        pushActivity({
          id: `init-${jobApp.id}`,
          title: 'Application workspace initialized',
          detail: jobApp.name || '',
          category: 'Workspace',
          timestamp: jobApp.created_at,
        });
      }

      activities.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      const hasJdOrMatrix = Boolean(
        jobApp?.data?.jobDescription ||
          (Array.isArray(jobApp?.data?.alignmentMatrix) && jobApp.data.alignmentMatrix.length > 0)
      );
      const jdTs =
        jobApp?.data?.jobDescriptionUploadedAt ||
        activities.find((a) => a.category === 'Materials' || a.category === 'Alignment')?.timestamp ||
        jobApp?.updated_at ||
        null;

      const hasOutreach = contacts.length > 1 || noteRows.length > 0 || invites.some((i) => String(i.data?.workspace_slug || '').toLowerCase() === wsSlug);
      const outreachTs =
        activities.find((a) => a.category === 'Stakeholders' || a.category === 'Communication')?.timestamp ||
        contacts.find((c) => c.roleLabel !== 'Candidate / Owner')?.joinedAt ||
        null;

      const latestBooking = bookingRows[0] || null;
      const bookingStartMs = latestBooking?.data?.start_time ? new Date(latestBooking.data.start_time).getTime() : 0;
      const bookingStatus = latestBooking
        ? bookingStartMs > Date.now()
          ? 'Scheduled'
          : 'Completed'
        : 'Upcoming';

      const milestones = jobApp
        ? [
            {
              id: 'workspace_ready',
              title: 'Workspace & Resume Published',
              status: 'Completed',
              timestamp: jobApp?.created_at || ws?.created_at || null,
              detail: jobApp?.data?.resumeFilename
                ? `Published ${jobApp.data.resumeFilename}`
                : 'Workspace shell and executive resume published.',
            },
            {
              id: 'alignment_complete',
              title: 'Role Description & Alignment Mapped',
              status: hasJdOrMatrix ? 'Completed' : 'In Progress',
              timestamp: hasJdOrMatrix ? jdTs : null,
              detail:
                Array.isArray(jobApp?.data?.alignmentMatrix) && jobApp.data.alignmentMatrix.length > 0
                  ? `${jobApp.data.alignmentMatrix.length.toLocaleString()} JD qualifications mapped to verified experience.`
                  : 'Client job description parsed and aligned.',
            },
            {
              id: 'stakeholder_outreach',
              title: 'Stakeholder Outreach & Q&A',
              status: hasOutreach ? 'Completed' : 'In Progress',
              timestamp: outreachTs,
              detail: `${contacts.length.toLocaleString()} workspace ${contacts.length === 1 ? 'contact' : 'contacts'} connected; FAQ & Q&A active.`,
            },
            {
              id: 'initial_screen',
              title: 'Introductory Call & Technical Discovery',
              status: bookingStatus,
              timestamp: latestBooking?.data?.start_time || latestBooking?.created_at || null,
              detail: latestBooking
                ? 'Discovery call confirmed on calendar.'
                : 'Open calendar availability ready to coordinate in Schedule Interview.',
            },
            {
              id: 'architecture_review',
              title: 'Architecture Deep-Dive & Panel',
              status: 'Upcoming',
              timestamp: null,
              detail: 'Hands-on architecture walkthrough, code/governance examples, and stakeholder Q&A.',
            },
          ]
        : [
            {
              id: 'workspace_ready',
              title: 'Workspace Initialized',
              status: ws ? 'Completed' : 'In Progress',
              timestamp: ws?.created_at || null,
              detail: ws?.name ? `Workspace "${ws.name}" active.` : 'Workspace boundary active.',
            },
            {
              id: 'stakeholder_outreach',
              title: 'Collaborators Connected',
              status: hasOutreach ? 'Completed' : 'In Progress',
              timestamp: outreachTs,
              detail: `${contacts.length.toLocaleString()} workspace ${contacts.length === 1 ? 'member' : 'members'} connected.`,
            },
            {
              id: 'initial_screen',
              title: 'Scheduled Sessions',
              status: bookingStatus,
              timestamp: latestBooking?.data?.start_time || latestBooking?.created_at || null,
              detail: latestBooking
                ? 'Session confirmed on workspace calendar.'
                : 'No upcoming sessions scheduled in this workspace.',
            },
          ];

      return {
        status: 200,
        body: {
          ok: true,
          workspace: wsSlug,
          contacts,
          milestones,
          activities,
        },
      };
    }

    if (kind === 'aggregated_backlog') {
      const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };

      const headerWsRaw = String(getHeader(headers, 'x-synolic-workspace') || '').trim().toLowerCase();
      const queryWsRaw = String(
        parsedUrl.searchParams.get('workspace') || parsedUrl.searchParams.get('filter.workspace_slug') || ''
      )
        .trim()
        .toLowerCase();
      if (headerWsRaw && queryWsRaw && SLUG_RE.test(headerWsRaw) && SLUG_RE.test(queryWsRaw) && headerWsRaw !== queryWsRaw) {
        return accessDenied('Workspace boundary mismatch between request header and query parameter.');
      }
      const requestedWs =
        queryWsRaw && SLUG_RE.test(queryWsRaw)
          ? queryWsRaw
          : headerWsRaw && SLUG_RE.test(headerWsRaw)
            ? headerWsRaw
            : null;

      const membership = await resolveMemberWorkspaces(cfg, appSlug, caller);
      let viewAs = resolveViewAs(headers, caller, membership);
      let effectiveIsAdmin = viewAs ? APP_ADMIN_ROLES.has(viewAs.role) : isAdmin(caller);

      if (viewAs?.workspace && requestedWs && viewAs.workspace !== requestedWs) {
        return accessDenied('Workspace boundary violation: active View As session is locked to a different workspace.');
      }

      const effectiveWorkspaceScope = requestedWs || viewAs?.workspace || null;
      let allowedWorkspaces = effectiveIsAdmin
        ? null
        : viewAs
          ? (viewAs.workspace ? [viewAs.workspace] : [])
          : (membership?.all || []);

      if (effectiveWorkspaceScope) {
        const scopedWs = await fetchWorkspaceBySlug(cfg, appSlug, effectiveWorkspaceScope);
        if (isIsolatedWorkspace(scopedWs)) {
          const iso = await resolveIsolatedWorkspaceAccess(cfg, headers, caller, membership, scopedWs);
          if (!iso.hasAccess) {
            return accessDenied(
              `Access denied: no role granted for isolated workspace "${effectiveWorkspaceScope}" (${iso.targetAppSlug}).`
            );
          }
          viewAs = resolveViewAs(headers, caller, membership, {
            isolatedAccess: {
              wsSlug: effectiveWorkspaceScope,
              isTargetAdmin: iso.isTargetAdmin,
              memberAccess: iso.memberAccess,
            },
          });
          effectiveIsAdmin = viewAs ? APP_ADMIN_ROLES.has(viewAs.role) : iso.isTargetAdmin;
          allowedWorkspaces = effectiveIsAdmin ? null : [effectiveWorkspaceScope];
        } else if (!effectiveIsAdmin && !allowedWorkspaces.includes(effectiveWorkspaceScope)) {
          return accessDenied(`Access denied for workspace "${effectiveWorkspaceScope}".`);
        }
      }

      const limit = Math.min(Math.max(Number(parsedUrl.searchParams.get('limit') || 1000), 1), 2000);
      const typesFilter = `(${TASK_ENTITY_TYPE_LIST.join(',')})`;
      const [taskRes, wsListRes] = await Promise.all([
        fetch(
          `${cfg.spokeUrl}/rest/v1/entities?select=id,app_slug,entity_type,slug,name,parent_id,status,is_active,data,created_at,updated_at&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.${encodeURIComponent(typesFilter)}&is_active=eq.true&order=created_at.desc&limit=${limit}`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        ),
        fetch(
          `${cfg.spokeUrl}/rest/v1/entities?select=id,slug,name,data&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&is_active=eq.true&order=name.asc&limit=200`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        ),
      ]);

      if (!taskRes.ok) {
        const txt = await taskRes.text().catch(() => '');
        return { status: taskRes.status, body: { ok: false, error: `Aggregated backlog read failed: ${txt.slice(0, 200)}` } };
      }

      const rawTasks = (await taskRes.json()) || [];
      const rawWorkspaces = wsListRes.ok ? ((await wsListRes.json()) || []) : [];

      const deniedIsolatedSlugs = new Set();
      if (!effectiveWorkspaceScope) {
        await Promise.all(
          rawWorkspaces
            .filter((w) => isIsolatedWorkspace(w))
            .map(async (w) => {
              const wSlug = String(w.slug || '').trim().toLowerCase();
              const iso = await resolveIsolatedWorkspaceAccess(cfg, headers, caller, membership, w);
              if (!iso.hasAccess && wSlug) deniedIsolatedSlugs.add(wSlug);
            })
        );
      }

      const workspaceNameBySlug = new Map();
      const wsAllowedSet = allowedWorkspaces ? new Set(allowedWorkspaces) : null;
      const workspaceList = [];
      for (const wsRow of rawWorkspaces) {
        const wsSlug = String(wsRow.slug || '').trim().toLowerCase();
        if (!wsSlug || deniedIsolatedSlugs.has(wsSlug)) continue;
        workspaceNameBySlug.set(wsSlug, wsRow.name || wsSlug);
        if (!wsAllowedSet || wsAllowedSet.has(wsSlug)) {
          workspaceList.push({
            id: wsRow.id,
            slug: wsSlug,
            name: wsRow.name || wsSlug,
            workspace_kind: wsRow.data?.workspace_kind || null,
          });
        }
      }

      const normalized = rawTasks
        .map((row) => normalizeAggregatedTaskRow(row, { appSlug, appDomain, workspaceNameBySlug }))
        .filter((row) => {
          const rowWs = row.data?.source_workspace_slug || null;
          const origin = row.data?.origin_layer;
          if (rowWs && deniedIsolatedSlugs.has(rowWs)) return false;
          if (effectiveWorkspaceScope) {
            return origin !== 'sdp_disclosed' && rowWs === effectiveWorkspaceScope;
          }
          if (!effectiveIsAdmin && wsAllowedSet) {
            if (origin === 'sdp_disclosed') return false;
            return !rowWs || wsAllowedSet.has(rowWs);
          }
          return true;
        });

      const appCounts = {};
      const wsCounts = {};
      const summary = {
        total: normalized.length,
        local: 0,
        workspace: 0,
        sdpDisclosed: 0,
        syncedSdp: 0,
        pendingSdpSync: 0,
        failedSdpSync: 0,
      };

      for (const item of normalized) {
        const d = item.data || {};
        if (d.origin_layer === 'sdp_disclosed') summary.sdpDisclosed += 1;
        else if (d.origin_layer === 'workspace') summary.workspace += 1;
        else summary.local += 1;

        const syncSt = d.federation?.sdp_sync_status;
        if (syncSt === 'synced') summary.syncedSdp += 1;
        else if (syncSt === 'failed') summary.failedSdpSync += 1;
        else if (d.origin_layer !== 'sdp_disclosed') summary.pendingSdpSync += 1;

        const appKey = d.source_app_slug || appSlug;
        appCounts[appKey] = (appCounts[appKey] || 0) + 1;
        if (d.source_workspace_slug) {
          wsCounts[d.source_workspace_slug] = (wsCounts[d.source_workspace_slug] || 0) + 1;
        }
      }

      return {
        status: 200,
        body: {
          ok: true,
          scope: effectiveWorkspaceScope ? 'workspace' : 'parent_aggregated',
          workspace: effectiveWorkspaceScope,
          items: normalized,
          workspaces: workspaceList,
          summary: {
            ...summary,
            apps: appCounts,
            workspaces: wsCounts,
          },
          caller: caller.email,
        },
      };
    }

    const entityType = String(parsedUrl.searchParams.get('entity_type') || '').trim();
    if (!entityType) {
      return { status: 400, body: { ok: false, error: 'entity_type query parameter is required.' } };
    }

    const headerWsRaw = String(getHeader(headers, 'x-synolic-workspace') || '').trim().toLowerCase();
    const queryWsRaw = String(
      parsedUrl.searchParams.get('workspace') || parsedUrl.searchParams.get('filter.workspace_slug') || ''
    )
      .trim()
      .toLowerCase();
    if (headerWsRaw && queryWsRaw && SLUG_RE.test(headerWsRaw) && SLUG_RE.test(queryWsRaw) && headerWsRaw !== queryWsRaw) {
      return accessDenied('Workspace boundary mismatch between request header and query parameter.');
    }
    const requestedWs =
      queryWsRaw && SLUG_RE.test(queryWsRaw)
        ? queryWsRaw
        : headerWsRaw && SLUG_RE.test(headerWsRaw)
          ? headerWsRaw
          : null;

    const requestedSlug = String(parsedUrl.searchParams.get('slug') || '').trim();
    const isPublicRead =
      PUBLIC_READ_ENTITY_TYPES.has(entityType) ||
      (entityType === 'screen' && PUBLIC_READ_SCREEN_SLUGS.has(requestedSlug));
    let caller = null;
    let viewAs = null;
    let effectiveIsAdmin = false;
    let allowedWorkspaces = null;
    let membership = null;
    if (!isPublicRead) {
      caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
      const needsMembership = entityType === 'workspace' || !isAdmin(caller) || Boolean(requestedWs);
      membership = needsMembership ? await resolveMemberWorkspaces(cfg, appSlug, caller) : null;
      viewAs = resolveViewAs(headers, caller, membership);
      effectiveIsAdmin = viewAs ? APP_ADMIN_ROLES.has(viewAs.role) : isAdmin(caller);

      if (entityType !== 'workspace' && requestedWs) {
        const ws = await fetchWorkspaceBySlug(cfg, appSlug, requestedWs);
        if (isIsolatedWorkspace(ws)) {
          const iso = await resolveIsolatedWorkspaceAccess(cfg, headers, caller, membership, ws);
          if (!iso.hasAccess) {
            return accessDenied(
              `Access denied: no role granted for isolated workspace "${requestedWs}" (${iso.targetAppSlug}).`
            );
          }
          viewAs = resolveViewAs(headers, caller, membership, {
            isolatedAccess: {
              wsSlug: requestedWs,
              isTargetAdmin: iso.isTargetAdmin,
              memberAccess: iso.memberAccess,
            },
          });
          effectiveIsAdmin = viewAs ? APP_ADMIN_ROLES.has(viewAs.role) : iso.isTargetAdmin;
          allowedWorkspaces = effectiveIsAdmin ? null : [requestedWs];
        }
      }

      if (ADMIN_ONLY_ENTITY_TYPES.has(entityType) && !effectiveIsAdmin) return accessDenied();
      if (viewAs?.workspace && requestedWs && viewAs.workspace !== requestedWs) {
        return accessDenied('Workspace boundary violation: active View As session is locked to a different workspace.');
      }
      if (!effectiveIsAdmin && allowedWorkspaces === null) {
        allowedWorkspaces = viewAs
          ? (viewAs.workspace ? [viewAs.workspace] : [])
          : (membership?.all || []);
        if (requestedWs && !allowedWorkspaces.includes(requestedWs)) {
          return accessDenied(`Access denied for workspace "${requestedWs}".`);
        }
      }
    }

    const queryType = entityType === 'calendar_busy_slot' ? 'calendar_event' : entityType;
    const id = String(parsedUrl.searchParams.get('id') || '').trim();
    const slug = String(parsedUrl.searchParams.get('slug') || '').trim();
    const limit = Math.min(Math.max(Number(parsedUrl.searchParams.get('limit') || 200), 1), 5000);

    let qs = `select=id,app_slug,entity_type,slug,name,parent_id,status,is_active,data,created_at,updated_at&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.${encodeURIComponent(queryType)}&is_active=eq.true&order=created_at.desc&limit=${limit}`;
    if (id && UUID_RE.test(id)) qs += `&id=eq.${encodeURIComponent(id)}`;
    if (slug) qs += `&slug=eq.${encodeURIComponent(slug)}`;
    const parentFilter = String(parsedUrl.searchParams.get('parent_id') || '').trim();
    if (parentFilter && UUID_RE.test(parentFilter)) qs += `&parent_id=eq.${encodeURIComponent(parentFilter)}`;

    // Data field filters: ?filter.<field>=<value>  ->  data->>field = value
    let hasWorkspaceSlugFilter = false;
    for (const [key, value] of parsedUrl.searchParams.entries()) {
      if (!key.startsWith('filter.')) continue;
      const field = key.slice(7);
      if (!FIELD_RE.test(field) || field === 'owner_id') continue;
      if (field === 'workspace_slug') hasWorkspaceSlugFilter = true;
      qs += `&data->>${field}=eq.${encodeURIComponent(value)}`;
    }
    if (requestedWs && WORKSPACE_SCOPED_ENTITY_TYPES.has(entityType) && !hasWorkspaceSlugFilter) {
      qs += `&data->>workspace_slug=eq.${encodeURIComponent(requestedWs)}`;
    }

    if (OWNER_SCOPED_ENTITY_TYPES.has(entityType)) {
      if (viewAs && !effectiveIsAdmin) {
        // When previewing a non-admin role/workspace, never leak the admin's private owner-scoped rows;
        // only return rows explicitly tagged to the previewed workspace.
        if (!allowedWorkspaces || allowedWorkspaces.length === 0) {
          return { status: 200, body: { ok: true, items: [], caller: caller?.email || null, viewAs } };
        }
        qs += `&data->>workspace_slug=eq.${encodeURIComponent(allowedWorkspaces[0])}`;
      } else {
        const ownerId = resolveOwnerId(caller, parsedUrl.searchParams.get('owner_id'));
        if (!ownerId) return accessDenied('Owner-scoped entity type requires a Hub user id.');
        qs += `&data->>owner_id=eq.${encodeURIComponent(ownerId)}`;
      }
    }

    const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${qs}`, {
      headers: spokeHeaders(cfg.spokeKey, false),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { status: res.status, body: { ok: false, error: `Entities read failed: ${txt.slice(0, 200)}` } };
    }

    let items = (await res.json()) || [];
    if (entityType === 'workspace' && !isPublicRead) {
      let hubWsBySlug = new Map();
      if (cfg.hubUrl && cfg.hubServiceKey) {
        try {
          const hubWsRes = await fetch(
            `${cfg.hubUrl}/rest/v1/entities?app_slug=eq.synolic-hub&entity_type=eq.workspace&is_active=eq.true&select=slug,data&limit=200`,
            { headers: hubServiceHeaders(cfg.hubServiceKey, false) }
          );
          if (hubWsRes.ok) {
            for (const hw of (await hubWsRes.json()) || []) {
              const s = String(hw?.slug || '').trim().toLowerCase();
              if (s) hubWsBySlug.set(s, hw);
            }
          }
        } catch {
          // Non-blocking Hub workspace manifest enrichment
        }
      }
      const wsSet = !effectiveIsAdmin && Array.isArray(allowedWorkspaces) ? new Set(allowedWorkspaces) : null;
      const evaluated = await Promise.all(
        items.map(async (row) => {
          const wsSlug = String(row.slug || '').trim().toLowerCase();
          const hubManifest = hubWsBySlug.get(wsSlug)?.data || {};
          const mergedData = {
            ...(row.data || {}),
            ...(!row.data?.workspace_uid && hubManifest.workspace_uid ? { workspace_uid: hubManifest.workspace_uid } : {}),
            ...(!row.data?.mounted_apps && hubManifest.mounted_apps ? { mounted_apps: hubManifest.mounted_apps } : {}),
            ...(!row.data?.subject_asset_refs && hubManifest.subject_asset_refs ? { subject_asset_refs: hubManifest.subject_asset_refs } : {}),
            ...(!row.data?.custodian_app_slug && hubManifest.custodian_app_slug ? { custodian_app_slug: hubManifest.custodian_app_slug } : {}),
          };
          if (isIsolatedWorkspace(row)) {
            const iso = await resolveIsolatedWorkspaceAccess(cfg, headers, caller, membership, row);
            if (!iso.hasAccess) return null;
            return {
              ...row,
              data: {
                ...mergedData,
                caller_access: iso.memberAccess || (iso.isTargetAppAdmin ? 'owner' : iso.isTargetClientAdmin ? 'tenant_admin' : 'member'),
                caller_roles: iso.isolatedRoles,
              },
            };
          }
          if (wsSet && !wsSet.has(wsSlug)) return null;
          const callerAccess = isAdmin(caller)
            ? 'owner'
            : (membership?.accessBySlug?.get(wsSlug) || 'member');
          return { ...row, data: { ...mergedData, caller_access: callerAccess } };
        })
      );
      items = evaluated.filter(Boolean);
    } else if (!isPublicRead && !effectiveIsAdmin && Array.isArray(allowedWorkspaces)) {
      const wsSet = new Set(allowedWorkspaces);
      if (WORKSPACE_SCOPED_ENTITY_TYPES.has(entityType)) {
        items = items.filter((row) => {
          const rowWs = row?.data?.workspace_slug ? String(row.data.workspace_slug).trim().toLowerCase() : null;
          return Boolean(rowWs) && (requestedWs ? rowWs === requestedWs : wsSet.has(rowWs));
        });
      } else {
        items = items.filter((row) => {
          const rowWs = row?.data?.workspace_slug ? String(row.data.workspace_slug).trim().toLowerCase() : null;
          return !rowWs || wsSet.has(rowWs);
        });
      }
    }
    if (entityType === 'calendar_busy_slot') {
      items = items.map((row) => ({
        id: row.id,
        entity_type: 'calendar_busy_slot',
        data: {
          start_time: row?.data?.start_time || null,
          end_time: row?.data?.end_time || null,
        },
      }));
    }

    return { status: 200, body: { ok: true, items, caller: caller?.email || null } };
  }

  if (upperMethod === 'POST') {
    const input = body && typeof body === 'object' ? body : {};

    if (input.kind === 'event') {
      const eventType = String(input.event_type || '').trim();
      if (!eventType) {
        return { status: 400, body: { ok: false, error: 'event_type is required.' } };
      }
      // Anonymous portal telemetry / submissions: append-only events on an allow-list.
      let actor = 'public';
      const isPublicEvent = PUBLIC_EVENT_TYPES.has(eventType);
      if (getHeader(headers, 'authorization') || !isPublicEvent) {
        const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
        if (caller.ok) actor = caller.email;
        else if (!isPublicEvent) return { status: caller.status, body: { ok: false, error: caller.error } };
      }

      const entityType = String(input.entity_type || 'event').trim();
      const entitySlug = input.entity_slug ? String(input.entity_slug).trim() : null;
      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: UUID_RE.test(String(input.entity_id || '')) ? input.entity_id : null,
        entityType,
        entitySlug,
        eventType,
        actor,
        payload: input.payload && typeof input.payload === 'object' ? input.payload : {},
      });
      return { status: 200, body: { ok: true } };
    }

    const upsertRecruiterCrmContact = async ({ workspaceSlug, wsRow, fullName, email, company, source, actor }) => {
      const cleanName = String(fullName || '').trim().replace(/\s+/g, ' ').slice(0, 120);
      const cleanEmail = String(email || '').trim().toLowerCase().slice(0, 160);
      if (!cleanName && !cleanEmail) {
        return { contact: null, action: 'skipped', changed: false, changedFields: [] };
      }
      if (cleanEmail === 'jish.nath@cloudbaud.com') {
        return { contact: null, action: 'skipped', changed: false, changedFields: [] };
      }

      const splitNameParts = (nameStr) => {
        const tokens = String(nameStr || '').split(' ').filter(Boolean);
        const honorifics = new Set(['dr', 'mr', 'ms', 'mrs', 'mx', 'prof']);
        const parts =
          tokens.length > 1 && honorifics.has(tokens[0].replace(/\./g, '').toLowerCase())
            ? tokens.slice(1)
            : tokens;
        return {
          firstName: parts[0] || '',
          lastName: parts.length > 1 ? parts.slice(1).join(' ') : '',
        };
      };

      const derivedDisplayName =
        cleanName ||
        cleanEmail
          .split('@')[0]
          .replace(/[._-]+/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase());

      const slugSeed = cleanEmail
        ? `${workspaceSlug}-${cleanEmail.replace(/@/g, '-').replace(/[^a-z0-9-]+/g, '-')}`
        : `${workspaceSlug}-${derivedDisplayName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      const contactSlug = `contact-${slugSeed}`.replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 120);
      const nowIso = new Date().toISOString();

      const existingRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.contact&data->>workspace_slug=eq.${encodeURIComponent(workspaceSlug)}&is_active=eq.true&select=id,slug,name,data&limit=200`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      const existingRows = existingRes.ok ? ((await existingRes.json()) || []) : [];
      const existing = existingRows.find(
        (r) =>
          (cleanEmail && String(r.data?.email || '').trim().toLowerCase() === cleanEmail) ||
          r.slug === contactSlug
      );

      if (existing?.id) {
        const existingData = existing.data && typeof existing.data === 'object' ? existing.data : {};
        const nextDisplayName =
          cleanName ||
          String(existing.name || existingData.full_name || derivedDisplayName).trim() ||
          derivedDisplayName;
        const parsed = splitNameParts(nextDisplayName);
        const nextFirstName = parsed.firstName || existingData.first_name || '';
        const nextLastName = parsed.lastName || existingData.last_name || '';
        const nextCompany = company
          ? String(company).trim().slice(0, 120)
          : String(existingData.company || '').trim().slice(0, 120);

        const candidateData = {
          ...existingData,
          full_name: nextDisplayName,
          ...(nextFirstName ? { first_name: nextFirstName } : {}),
          ...(nextLastName ? { last_name: nextLastName } : {}),
          ...(cleanEmail ? { email: cleanEmail } : {}),
          ...(nextCompany ? { company: nextCompany } : {}),
          workspace_slug: workspaceSlug,
          role: existingData.role || 'Recruiter',
          source: existingData.source || source || 'Recruiter Workspace',
        };

        const changedFields = computeChangedFields(existingData, candidateData, {
          ignoreKeys: new Set(['last_seen_at']),
        });
        if (nextDisplayName !== String(existing.name || '') && !changedFields.includes('name')) {
          changedFields.push('name');
        }
        changedFields.sort();

        if (changedFields.length === 0) {
          return {
            contact: existing,
            action: 'unchanged',
            changed: false,
            changedFields: [],
          };
        }

        let savedContact = existing;
        const patchRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(existing.id)}`,
          {
            method: 'PATCH',
            headers: spokeHeaders(cfg.spokeKey, true),
            body: JSON.stringify({
              name: nextDisplayName,
              data: { ...candidateData, last_seen_at: nowIso },
              updated_at: nowIso,
            }),
          }
        );
        if (patchRes.ok) {
          savedContact = ((await patchRes.json()) || [])[0] || existing;
        }

        await appendSpokeEvent(cfg, appSlug, appDomain, {
          entityId: savedContact?.id || existing.id,
          entityType: 'job_application',
          entitySlug: workspaceSlug,
          eventType: 'recruiter.contact_updated',
          actor: actor || cleanEmail || 'workspace',
          payload: {
            workspace_slug: workspaceSlug,
            action: 'updated',
            contact_name: nextDisplayName,
            first_name: nextFirstName,
            changed_fields: changedFields,
            source: candidateData.source,
          },
        });

        return {
          contact: savedContact,
          action: 'updated',
          changed: true,
          changedFields,
        };
      }

      const { firstName, lastName } = splitNameParts(derivedDisplayName);
      const cleanCompany = company ? String(company).trim().slice(0, 120) : '';
      const createdData = {
        full_name: derivedDisplayName,
        ...(firstName ? { first_name: firstName } : {}),
        ...(lastName ? { last_name: lastName } : {}),
        ...(cleanEmail ? { email: cleanEmail } : {}),
        ...(cleanCompany ? { company: cleanCompany } : {}),
        workspace_slug: workspaceSlug,
        role: 'Recruiter',
        source: source || 'Recruiter Workspace',
        last_seen_at: nowIso,
      };

      let savedContact = null;
      const insRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities`, {
        method: 'POST',
        headers: spokeHeaders(cfg.spokeKey, true),
        body: JSON.stringify({
          app_slug: appSlug,
          entity_type: 'contact',
          slug: contactSlug,
          name: derivedDisplayName,
          status: 'ACTIVE',
          is_active: true,
          data: createdData,
        }),
      });
      if (insRes.ok) {
        savedContact = ((await insRes.json()) || [])[0] || null;
      }

      if (savedContact?.id && wsRow?.id) {
        await fetch(
          `${cfg.spokeUrl}/rest/v1/relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type`,
          {
            method: 'POST',
            headers: {
              ...spokeHeaders(cfg.spokeKey, false),
              'Content-Type': 'application/json',
              Prefer: 'resolution=merge-duplicates,return=minimal',
            },
            body: JSON.stringify([
              {
                app_slug: appSlug,
                from_entity_id: savedContact.id,
                to_entity_id: wsRow.id,
                relationship_type: 'member_of',
                is_active: true,
                metadata: {
                  access: 'collaborator',
                  role: 'Recruiter',
                  ...(cleanEmail ? { email: cleanEmail } : {}),
                },
              },
            ]),
          }
        ).catch(() => {});
      }

      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: savedContact?.id || null,
        entityType: 'job_application',
        entitySlug: workspaceSlug,
        eventType: 'recruiter.contact_created',
        actor: actor || cleanEmail || 'workspace',
        payload: {
          workspace_slug: workspaceSlug,
          action: 'created',
          contact_name: derivedDisplayName,
          first_name: firstName,
          source: createdData.source,
          operation_key: `recruiter-contact:${workspaceSlug}:${contactSlug}`,
        },
      });

      return {
        contact: savedContact,
        action: 'created',
        changed: true,
        changedFields: Object.keys(createdData).sort(),
      };
    };

    if (input.kind === 'upsert_recruiter_contact') {
      const authz = await authorizeWorkspaceAccess(
        cfg,
        appSlug,
        appDomain,
        headers,
        input.workspace_slug,
        { allowPublicJobWorkspace: true }
      );
      if (!authz.ok) {
        return { status: authz.status, body: { ok: false, error: authz.error } };
      }
      const { wsSlug: workspaceSlug, ws: wsRow, caller } = authz;
      const actor = caller?.email || 'recruiter_workspace';

      const result = await upsertRecruiterCrmContact({
        workspaceSlug,
        wsRow,
        fullName: input.full_name || input.name,
        email: input.email,
        company: input.company,
        source: input.source,
        actor,
      });
      return {
        status: 200,
        body: {
          ok: true,
          contact: result.contact,
          action: result.action,
          changed: result.changed,
          changedFields: result.changedFields,
        },
      };
    }

    if (input.kind === 'record_workspace_activity') {
      const eventType = String(input.event_type || '').trim();
      const ALLOWED_TIMELINE_EVENTS = new Set([
        'recruiter.invite_sent',
        'recruiter.note_submitted',
        'calendar.booking_created',
        'job_application.cover_letter_updated',
        'resume.downloaded',
      ]);
      if (!ALLOWED_TIMELINE_EVENTS.has(eventType)) {
        return { status: 400, body: { ok: false, error: 'Valid allowlisted event_type is required.' } };
      }
      const authz = await authorizeWorkspaceAccess(
        cfg,
        appSlug,
        appDomain,
        headers,
        input.workspace_slug,
        { allowPublicJobWorkspace: true }
      );
      if (!authz.ok) {
        return { status: authz.status, body: { ok: false, error: authz.error } };
      }
      const { wsSlug: workspaceSlug, ws: wsRow, caller } = authz;
      const actor = caller?.email || 'public';

      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: wsRow?.id || null,
        entityType: 'job_application',
        entitySlug: workspaceSlug,
        eventType,
        actor,
        payload: {
          ...(input.payload && typeof input.payload === 'object' ? input.payload : {}),
          workspace_slug: workspaceSlug,
        },
      });
      return { status: 200, body: { ok: true } };
    }

    if (input.kind === 'alignment_comment') {
      const requirementId = String(input.requirement_id || '').trim().slice(0, 120);
      const requirementTitle = String(input.requirement_title || '').trim().slice(0, 240);
      const comment = String(input.comment || '').trim().slice(0, 2000);
      const authorName = String(input.author_name || '').trim().slice(0, 120);
      const authorEmail = String(input.author_email || '').trim().toLowerCase().slice(0, 160);
      const company = String(input.company || '').trim().slice(0, 120);
      if (!requirementId || !comment) {
        return { status: 400, body: { ok: false, error: 'workspace_slug, requirement_id, and comment are required.' } };
      }

      const authz = await authorizeWorkspaceAccess(
        cfg,
        appSlug,
        appDomain,
        headers,
        input.workspace_slug,
        { allowPublicJobWorkspace: true }
      );
      if (!authz.ok) {
        return { status: authz.status, body: { ok: false, error: authz.error } };
      }
      const { wsSlug: workspaceSlug, ws: wsRow, caller } = authz;

      const displayAuthor = authorName || caller?.email || 'Reviewer';
      const slug = `ac-${workspaceSlug}-${requirementId}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`
        .replace(/[^a-z0-9-]+/gi, '-')
        .toLowerCase()
        .slice(0, 96);

      const insRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities`, {
        method: 'POST',
        headers: spokeHeaders(cfg.spokeKey, true),
        body: JSON.stringify({
          app_slug: appSlug,
          entity_type: 'alignment_comment',
          slug,
          name: `${displayAuthor} on ${requirementTitle || requirementId}`.slice(0, 120),
          status: 'ACTIVE',
          is_active: true,
          data: {
            workspace_slug: workspaceSlug,
            requirement_id: requirementId,
            requirement_title: requirementTitle,
            author_name: displayAuthor,
            ...(authorEmail ? { author_email: authorEmail } : {}),
            comment,
          },
        }),
      });
      if (!insRes.ok) {
        const txt = await insRes.text().catch(() => '');
        return { status: insRes.status, body: { ok: false, error: `Failed to save comment: ${txt.slice(0, 180)}` } };
      }
      const created = ((await insRes.json()) || [])[0];

      if (authorName || authorEmail) {
        await upsertRecruiterCrmContact({
          workspaceSlug,
          wsRow,
          fullName: authorName,
          email: authorEmail,
          company,
          source: 'Alignment Snapshot Comment',
          actor: caller?.email || authorEmail || displayAuthor,
        });
      }

      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: created?.id || null,
        entityType: 'job_application',
        entitySlug: workspaceSlug,
        eventType: 'alignment.comment_added',
        actor: caller?.email || authorEmail || displayAuthor,
        payload: {
          workspace_slug: workspaceSlug,
          requirement_id: requirementId,
          requirement_title: requirementTitle,
          contact_name: displayAuthor,
        },
      });

      return {
        status: 200,
        body: {
          ok: true,
          item: {
            id: created.id,
            requirementId,
            requirementTitle,
            authorName: displayAuthor,
            comment,
            createdAt: created.created_at,
          },
        },
      };
    }

    if (input.kind === 'upload_jd') {
      const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
      if (!isAdmin(caller)) return accessDenied('Admin access required to upload job descriptions.');

      const entityId = String(input.entity_id || '').trim();
      const roleSlug = String(input.role_slug || '').trim().toLowerCase();
      if (!UUID_RE.test(entityId)) {
        return { status: 400, body: { ok: false, error: 'Valid entity_id UUID is required.' } };
      }
      if (!SLUG_RE.test(roleSlug)) {
        return { status: 400, body: { ok: false, error: 'Valid role_slug is required.' } };
      }

      const rawFilename = String(input.filename || 'job-description.pdf').trim();
      const cleanedFilename = rawFilename.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 120);
      const safeFilename = cleanedFilename || 'job-description.pdf';

      const ALLOWED_JD_MIME_TYPES = new Set([
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/msword',
        'text/plain',
        'text/markdown',
        'text/html',
        'application/rtf',
        'text/rtf',
        'image/png',
        'image/jpeg',
        'image/webp',
        'application/octet-stream',
      ]);
      const rawContentType = String(input.content_type || 'application/octet-stream').split(';')[0].trim().toLowerCase();
      const contentType = ALLOWED_JD_MIME_TYPES.has(rawContentType) ? rawContentType : '';
      if (!contentType) {
        return { status: 400, body: { ok: false, error: `Unsupported file type: ${rawContentType || 'unknown'}` } };
      }

      const base64Payload = String(input.content_base64 || '').replace(/^data:[^;]+;base64,/, '').trim();
      if (!base64Payload) {
        return { status: 400, body: { ok: false, error: 'File payload is required.' } };
      }
      const fileBuffer = Buffer.from(base64Payload, 'base64');
      const MAX_JD_BYTES = Math.floor(4.5 * 1024 * 1024);
      if (!fileBuffer.length) {
        return { status: 400, body: { ok: false, error: 'Uploaded file is empty.' } };
      }
      if (fileBuffer.length > MAX_JD_BYTES) {
        return { status: 413, body: { ok: false, error: 'Job description file exceeds 4.5 MB limit.' } };
      }

      const extractedText = typeof input.extracted_text === 'string' ? input.extracted_text.trim() : '';
      const extractedHtml = typeof input.extracted_html === 'string' ? input.extracted_html.trim() : '';
      const sourceFormat = typeof input.source_format === 'string' ? input.source_format.trim().toLowerCase() : '';
      const fontFamily =
        typeof input.font_family === 'string'
          ? input.font_family.replace(/[^a-zA-Z0-9 -]/g, '').trim().slice(0, 60)
          : '';
      const jobDescriptionUrl = typeof input.job_description_url === 'string' ? input.job_description_url.trim() : undefined;

      const filterQs = `id=eq.${encodeURIComponent(entityId)}&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.job_application`;
      const existingRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?select=id,entity_type,slug,name,data&${filterQs}`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      if (!existingRes.ok) {
        const txt = await existingRes.text().catch(() => '');
        return { status: existingRes.status, body: { ok: false, error: `Failed to load job_application: ${txt.slice(0, 200)}` } };
      }
      const existing = ((await existingRes.json()) || [])[0] || null;
      if (!existing) {
        return { status: 404, body: { ok: false, error: 'Job application entity not found.' } };
      }

      // Idempotently ensure the Spoke Storage bucket exists
      const bucketRes = await fetch(`${cfg.spokeUrl}/storage/v1/bucket`, {
        method: 'POST',
        headers: {
          apikey: cfg.spokeKey,
          Authorization: `Bearer ${cfg.spokeKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id: 'job-descriptions', name: 'job-descriptions', public: true }),
      });
      if (!bucketRes.ok && bucketRes.status !== 409) {
        const bucketTxt = await bucketRes.text().catch(() => '');
        if (!/already\s*exists|duplicate/i.test(bucketTxt)) {
          return {
            status: bucketRes.status,
            body: { ok: false, error: `Storage bucket setup failed: ${bucketTxt.slice(0, 200)}` },
          };
        }
      }

      const storagePath = `${appSlug}/${roleSlug}/${Date.now()}-${safeFilename}`;
      const uploadRes = await fetch(`${cfg.spokeUrl}/storage/v1/object/job-descriptions/${storagePath}`, {
        method: 'POST',
        headers: {
          apikey: cfg.spokeKey,
          Authorization: `Bearer ${cfg.spokeKey}`,
          'Content-Type': contentType,
          'x-upsert': 'true',
        },
        body: fileBuffer,
      });
      if (!uploadRes.ok) {
        const uploadTxt = await uploadRes.text().catch(() => '');
        return {
          status: uploadRes.status,
          body: { ok: false, error: `Storage upload failed: ${uploadTxt.slice(0, 200)}` },
        };
      }

      const fileUrl = `${cfg.spokeUrl}/storage/v1/object/public/job-descriptions/${storagePath}`;
      const uploadedAtIso = new Date().toISOString();
      const mergedData = {
        ...(existing.data || {}),
        jobDescriptionFileUrl: fileUrl,
        jobDescriptionFilename: safeFilename,
        jobDescriptionMimeType: contentType,
        jobDescriptionStoragePath: storagePath,
        jobDescriptionUploadedAt: uploadedAtIso,
        ...(extractedText ? { jobDescription: extractedText } : {}),
        ...(extractedHtml ? { jobDescriptionHtml: extractedHtml } : {}),
        ...(sourceFormat ? { jobDescriptionFormat: sourceFormat } : {}),
        ...(fontFamily ? { jobDescriptionFontFamily: fontFamily } : {}),
        ...(jobDescriptionUrl !== undefined ? { jobDescriptionUrl } : {}),
      };

      const patchRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${filterQs}`, {
        method: 'PATCH',
        headers: spokeHeaders(cfg.spokeKey, true),
        body: JSON.stringify({
          data: mergedData,
          updated_at: uploadedAtIso,
        }),
      });
      if (!patchRes.ok) {
        const patchTxt = await patchRes.text().catch(() => '');
        return { status: patchRes.status, body: { ok: false, error: `Entity update failed: ${patchTxt.slice(0, 200)}` } };
      }
      const updated = ((await patchRes.json()) || [])[0] || null;

      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId,
        entityType: 'job_application',
        entitySlug: existing.slug,
        eventType: 'job_application.jd_uploaded',
        actor: caller.email,
        payload: {
          filename: safeFilename,
          content_type: contentType,
          size_bytes: fileBuffer.length,
          storage_path: storagePath,
          extracted_chars: extractedText.length,
        },
      });

      return {
        status: 200,
        body: { ok: true, item: updated, fileUrl, filename: safeFilename },
      };
    }

    const entityType = String(input.entity_type || '').trim();
    if (!entityType) {
      return { status: 400, body: { ok: false, error: 'entity_type is required.' } };
    }

    const isPublicWrite = Boolean(input.publicSubmission) && PUBLIC_WRITE_ENTITY_TYPES.has(entityType);
    let actor = String(input?.data?.email || input?.data?.user_email || 'public').trim().toLowerCase();
    let userId = null;
    let caller = null;
    if (!isPublicWrite) {
      caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
      if (ADMIN_ONLY_ENTITY_TYPES.has(entityType) && !isAdmin(caller)) return accessDenied();
      if (PUBLIC_READ_ENTITY_TYPES.has(entityType) && !isAdmin(caller)) return accessDenied('Catalog content is admin-managed.');
      actor = caller.email;
      userId = caller.userId;
    }

    const dataObj = input.data && typeof input.data === 'object' ? { ...input.data } : {};
    if (userId && !dataObj.user_id) dataObj.user_id = userId;

    let ownerId = null;
    if (OWNER_SCOPED_ENTITY_TYPES.has(entityType)) {
      ownerId = resolveOwnerId(caller, input.owner_id || dataObj.owner_id);
      if (!ownerId) return accessDenied('Owner-scoped entity type requires a Hub user id.');
      dataObj.owner_id = ownerId;
    }

    // Owner-scoped slugs are namespaced per owner so users can never collide with or overwrite each other.
    const baseSlug = buildSlug(entityType, input.slug, input.name || dataObj.name || dataObj.title || dataObj.email);
    const slug = ownerId && !baseSlug.startsWith(`u-${ownerId}-`) ? `u-${ownerId}-${baseSlug}`.slice(0, 160) : baseSlug;

    const exRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?select=id,slug,name,parent_id,status,is_active,data&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.${encodeURIComponent(entityType)}&slug=eq.${encodeURIComponent(slug)}&limit=1`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    const existing = exRes.ok ? (await exRes.json())?.[0] || null : null;
    if (ownerId && existing?.data?.owner_id && existing.data.owner_id !== ownerId) {
      return accessDenied('Slug belongs to another owner.');
    }

    const mergedData = existing ? { ...(existing.data || {}), ...dataObj } : dataObj;
    const name = String(input.name || mergedData.name || mergedData.title || existing?.name || slug).trim();
    const parentId = UUID_RE.test(String(input.parent_id || '')) ? input.parent_id : null;

    let finalData = {
      kind: entityType,
      ...mergedData,
    };
    if (TASK_ENTITY_TYPES.has(entityType)) {
      finalData = stampTaskProvenance({ entityType, slug, data: finalData, appSlug, appDomain });
    }
    if (entityType === 'organization') {
      const norm = normalizeOrganizationTaxIds(finalData);
      if (!norm.ok) {
        return { status: 400, body: { ok: false, error: norm.error } };
      }
      finalData = norm.data;
    }

    if (existing?.id) {
      const nextParentId = parentId ?? existing.parent_id ?? null;
      const changedFields = computeChangedFields(existing.data || {}, finalData);
      if (name !== String(existing.name || '') && !changedFields.includes('name')) {
        changedFields.push('name');
      }
      if ((nextParentId || null) !== (existing.parent_id || null) && !changedFields.includes('parent_id')) {
        changedFields.push('parent_id');
      }
      if (existing.is_active !== true && !changedFields.includes('is_active')) {
        changedFields.push('is_active');
      }
      changedFields.sort();

      if (changedFields.length === 0) {
        return {
          status: 200,
          body: { ok: true, item: existing, action: 'unchanged', changed: false, changedFields: [] },
        };
      }

      const patchPayload = {
        name,
        is_active: true,
        data: finalData,
        updated_at: new Date().toISOString(),
        ...(parentId ? { parent_id: parentId } : {}),
      };
      const patchRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(existing.id)}&app_slug=eq.${encodeURIComponent(appSlug)}`,
        {
          method: 'PATCH',
          headers: spokeHeaders(cfg.spokeKey, true),
          body: JSON.stringify(patchPayload),
        }
      );
      if (!patchRes.ok) {
        const txt = await patchRes.text().catch(() => '');
        return { status: patchRes.status, body: { ok: false, error: `Entity update failed: ${txt.slice(0, 200)}` } };
      }
      const rows = await patchRes.json();
      const saved = rows?.[0] || null;

      if (entityType === 'workspace' && caller && saved?.id) {
        await ensureWorkspaceOwnerMembership(cfg, appSlug, caller, saved);
      }

      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: saved?.id || existing.id,
        entityType,
        entitySlug: saved?.slug || slug,
        eventType: `${entityType}.updated`,
        actor,
        payload: {
          slug: saved?.slug || slug,
          action: 'updated',
          updatedKeys: changedFields,
          publicSubmission: isPublicWrite,
        },
      });

      let sdpSync = null;
      if (TASK_ENTITY_TYPES.has(entityType) && saved?.id) {
        sdpSync = await bubbleTaskToSdp({ cfg, env, appSlug, appDomain, taskRow: saved, actor });
      }

      return {
        status: 200,
        body: { ok: true, item: saved, action: 'updated', changed: true, changedFields, ...(sdpSync ? { sdpSync } : {}) },
      };
    }

    const payloadRow = {
      app_slug: appSlug,
      entity_type: entityType,
      slug,
      name,
      ...(parentId ? { parent_id: parentId } : {}),
      ...(ownerId ? { created_by: ownerId } : {}),
      is_active: true,
      data: finalData,
    };

    const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities`, {
      method: 'POST',
      headers: spokeHeaders(cfg.spokeKey, true),
      body: JSON.stringify(payloadRow),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { status: res.status, body: { ok: false, error: `Entity create failed: ${txt.slice(0, 200)}` } };
    }
    const rows = await res.json();
    const saved = rows?.[0] || null;

    if (entityType === 'workspace' && caller && saved?.id) {
      await ensureWorkspaceOwnerMembership(cfg, appSlug, caller, saved);
    }

    await appendSpokeEvent(cfg, appSlug, appDomain, {
      entityId: saved?.id || null,
      entityType,
      entitySlug: saved?.slug || slug,
      eventType: `${entityType}.created`,
      actor,
      payload: { slug: saved?.slug || slug, action: 'created', publicSubmission: isPublicWrite },
    });

    let sdpSync = null;
    if (TASK_ENTITY_TYPES.has(entityType) && saved?.id) {
      sdpSync = await bubbleTaskToSdp({ cfg, env, appSlug, appDomain, taskRow: saved, actor });
    }

    return {
      status: 200,
      body: { ok: true, item: saved, action: 'created', changed: true, ...(sdpSync ? { sdpSync } : {}) },
    };
  }

  if (upperMethod === 'PATCH') {
    const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
    if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };

    const input = body && typeof body === 'object' ? body : {};
    const id = String(input.id || '').trim();
    const entityType = String(input.entity_type || '').trim();
    if (!UUID_RE.test(id)) {
      return { status: 400, body: { ok: false, error: 'Valid entity id UUID is required.' } };
    }

    const action = String(input.action || 'update').trim().toLowerCase();
    let filterQs = `id=eq.${encodeURIComponent(id)}&app_slug=eq.${encodeURIComponent(appSlug)}`;
    if (entityType) filterQs += `&entity_type=eq.${encodeURIComponent(entityType)}`;

    // Access check against the stored row (the entity_type in the body is not trusted).
    const guardRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities?select=id,entity_type,slug,name,status,is_active,data&${filterQs}`, {
      headers: spokeHeaders(cfg.spokeKey, false),
    });
    if (!guardRes.ok) {
      return { status: guardRes.status, body: { ok: false, error: 'Failed to load existing entity before update.' } };
    }
    const guardRow = (await guardRes.json())?.[0] || null;
    if (!guardRow) return { status: 404, body: { ok: false, error: 'Entity not found.' } };
    if ((ADMIN_ONLY_ENTITY_TYPES.has(guardRow.entity_type) || PUBLIC_READ_ENTITY_TYPES.has(guardRow.entity_type)) && !isAdmin(caller)) {
      return accessDenied();
    }
    if (OWNER_SCOPED_ENTITY_TYPES.has(guardRow.entity_type) && !isAdmin(caller) && guardRow.data?.owner_id !== caller.userId) {
      return { status: 404, body: { ok: false, error: 'Entity not found.' } };
    }

    if (action === 'archive') {
      if (guardRow.is_active === false && String(guardRow.status || '').toUpperCase() === 'ARCHIVED') {
        return {
          status: 200,
          body: { ok: true, item: guardRow, action: 'unchanged', changed: false, changedFields: [] },
        };
      }
      const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${filterQs}`, {
        method: 'PATCH',
        headers: spokeHeaders(cfg.spokeKey, true),
        body: JSON.stringify({ is_active: false, status: 'ARCHIVED', updated_at: new Date().toISOString() }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return { status: res.status, body: { ok: false, error: `Entity archive failed: ${txt.slice(0, 200)}` } };
      }
      const rows = await res.json();
      const archived = rows?.[0] || null;
      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: id,
        entityType: archived?.entity_type || guardRow.entity_type || entityType || 'entity',
        entitySlug: archived?.slug || guardRow.slug || null,
        eventType: `${archived?.entity_type || guardRow.entity_type || entityType || 'entity'}.archived`,
        actor: caller.email,
        payload: { archived: true },
      });
      return { status: 200, body: { ok: true, item: archived, action: 'archived', changed: true } };
    }

    const existing = guardRow;
    const updates = input.data && typeof input.data === 'object' ? { ...input.data } : {};
    delete updates.owner_id; // ownership is immutable through the API
    let mergedData = { ...(existing.data || {}), ...updates };
    if (TASK_ENTITY_TYPES.has(existing.entity_type)) {
      mergedData = stampTaskProvenance({
        entityType: existing.entity_type,
        slug: existing.slug,
        data: mergedData,
        appSlug,
        appDomain,
      });
    }
    if (existing.entity_type === 'organization') {
      const norm = normalizeOrganizationTaxIds(mergedData);
      if (!norm.ok) {
        return { status: 400, body: { ok: false, error: norm.error } };
      }
      mergedData = norm.data;
    }
    const nextName = String(input.name || updates.name || updates.title || existing.name || existing.slug).trim();

    const changedFields = computeChangedFields(existing.data || {}, mergedData);
    if (nextName !== String(existing.name || '') && !changedFields.includes('name')) {
      changedFields.push('name');
    }
    changedFields.sort();

    if (changedFields.length === 0) {
      return {
        status: 200,
        body: { ok: true, item: existing, action: 'unchanged', changed: false, changedFields: [] },
      };
    }

    const patchRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${filterQs}`, {
      method: 'PATCH',
      headers: spokeHeaders(cfg.spokeKey, true),
      body: JSON.stringify({
        name: nextName,
        ...(input.status ? { status: String(input.status).trim() } : {}),
        data: mergedData,
        updated_at: new Date().toISOString(),
      }),
    });
    if (!patchRes.ok) {
      const txt = await patchRes.text().catch(() => '');
      return { status: patchRes.status, body: { ok: false, error: `Entity update failed: ${txt.slice(0, 200)}` } };
    }
    const updatedRows = await patchRes.json();
    const updated = updatedRows?.[0] || null;

    await appendSpokeEvent(cfg, appSlug, appDomain, {
      entityId: id,
      entityType: existing.entity_type,
      entitySlug: existing.slug,
      eventType: `${existing.entity_type}.updated`,
      actor: caller.email,
      payload: { action: 'updated', updatedKeys: changedFields },
    });

    let sdpSync = null;
    if (TASK_ENTITY_TYPES.has(existing.entity_type) && updated?.id) {
      sdpSync = await bubbleTaskToSdp({ cfg, env, appSlug, appDomain, taskRow: updated, actor: caller.email });
    }

    return {
      status: 200,
      body: { ok: true, item: updated, action: 'updated', changed: true, changedFields, ...(sdpSync ? { sdpSync } : {}) },
    };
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
  const result = await handleEntitiesRequest({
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
