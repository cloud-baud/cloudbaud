// Sanitized server-side /api/settings endpoint for CloudBaud (Netlify Functions v2 + Vite dev middleware)
// Policies: settings.shell_housing, settings.blades_order, security.server_side_pat_only,
// security.never_read_env_secrets_in_ide, security.api_routes_hub_auth_required,
// security.sysadmin_no_business_data, infra.credential_status_enum.

import { resolveDefaultBotName } from 'synolic.core/ai';

const APP_SLUG = String(process.env.APP_SLUG || process.env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase();
const APP_DOMAIN = String(process.env.APP_DOMAIN || process.env.VITE_APP_DOMAIN || 'cloudbaud.com').trim().toLowerCase();

function getHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return headers.get(name) || headers.get(name.toLowerCase()) || '';
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return Array.isArray(v) ? v[0] || '' : String(v || '');
  }
  return '';
}

function extractRef(url) {
  const m = String(url || '').match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co/i);
  return m ? m[1] : '';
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

function serviceHeaders(key, profile = null) {
  const headers = { apikey: key };
  if (!String(key || '').startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${key}`;
  }
  if (profile) headers['Accept-Profile'] = profile;
  return headers;
}

async function fetchLoginActivity(cfg) {
  const authHeaders = {
    apikey: cfg.hubServiceKey,
    Authorization: `Bearer ${cfg.hubServiceKey}`,
  };
  const hubUdmHeaders = serviceHeaders(cfg.hubServiceKey, 'udm');
  const spokeSaasHeaders = cfg.spokeUrl && cfg.spokeKey ? serviceHeaders(cfg.spokeKey, 'saas') : null;

  const [usersRes, auditPages, hubEntitiesRes, hubRelsRes, spokeAcctsRes, spokeWsRes, spokeRelsRes] = await Promise.all([
    fetch(`${cfg.hubUrl}/auth/v1/admin/users?page=1&per_page=200`, { headers: authHeaders }),
    Promise.all(
      [1, 2, 3, 4].map((page) =>
        fetch(`${cfg.hubUrl}/auth/v1/admin/audit?page=${page}&per_page=100`, { headers: authHeaders })
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => [])
      )
    ),
    fetch(`${cfg.hubUrl}/rest/v1/entities?entity_type=in.(account,role)&is_active=eq.true&select=id,app_slug,entity_type,slug,data&limit=500`, { headers: hubUdmHeaders }).catch(() => null),
    fetch(`${cfg.hubUrl}/rest/v1/relationships?relationship_type=eq.has_role&is_active=eq.true&select=from_entity_id,to_entity_id,app_slug,metadata&limit=1000`, { headers: hubUdmHeaders }).catch(() => null),
    spokeSaasHeaders
      ? fetch(`${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(APP_SLUG)}&entity_type=eq.account&is_active=eq.true&select=id,slug,data&limit=500`, { headers: spokeSaasHeaders }).catch(() => null)
      : Promise.resolve(null),
    spokeSaasHeaders
      ? fetch(`${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(APP_SLUG)}&entity_type=eq.workspace&is_active=eq.true&select=id,slug,name&limit=200`, { headers: spokeSaasHeaders }).catch(() => null)
      : Promise.resolve(null),
    spokeSaasHeaders
      ? fetch(`${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(APP_SLUG)}&relationship_type=eq.member_of&is_active=eq.true&select=from_entity_id,to_entity_id,metadata&limit=1000`, { headers: spokeSaasHeaders }).catch(() => null)
      : Promise.resolve(null),
  ]);

  if (!usersRes.ok) {
    const txt = await usersRes.text().catch(() => '');
    throw Object.assign(new Error(`Hub auth admin users read failed (HTTP ${usersRes.status}): ${txt.slice(0, 160)}`), { status: usersRes.status });
  }

  const usersJson = await usersRes.json().catch(() => ({}));
  const rawUsers = Array.isArray(usersJson?.users) ? usersJson.users : [];

  // Dedupe audit entries across pages and sort descending by created_at
  const seenAuditIds = new Set();
  const rawAudit = [];
  for (const pageRows of auditPages) {
    if (!Array.isArray(pageRows)) continue;
    for (const row of pageRows) {
      const id = String(row?.id || '');
      if (id && seenAuditIds.has(id)) continue;
      if (id) seenAuditIds.add(id);
      rawAudit.push(row);
    }
  }
  rawAudit.sort((a, b) => String(b?.created_at || '').localeCompare(String(a?.created_at || '')));

  // Map Hub roles per email
  const rolesByEmail = new Map();
  if (hubEntitiesRes?.ok && hubRelsRes?.ok) {
    const hubEnts = (await hubEntitiesRes.json().catch(() => [])) || [];
    const hubRels = (await hubRelsRes.json().catch(() => [])) || [];
    const acctEmailById = new Map();
    const roleSlugById = new Map();
    for (const e of hubEnts) {
      if (e.entity_type === 'account') {
        const em = String(e?.data?.email || '').trim().toLowerCase();
        if (em) acctEmailById.set(e.id, em);
      } else if (e.entity_type === 'role' && e.slug) {
        roleSlugById.set(e.id, String(e.slug).trim().toLowerCase());
      }
    }
    for (const r of hubRels) {
      const em = acctEmailById.get(r.from_entity_id);
      const role = roleSlugById.get(r.to_entity_id) || String(r?.metadata?.role || '').trim().toLowerCase();
      if (!em || !role) continue;
      if (r.app_slug && r.app_slug !== APP_SLUG && r.app_slug !== 'synolic-hub') continue;
      const list = rolesByEmail.get(em) || new Set();
      list.add(role);
      rolesByEmail.set(em, list);
    }
  }

  // Map Spoke workspace memberships per email
  const wsByEmail = new Map();
  if (spokeAcctsRes?.ok && spokeWsRes?.ok && spokeRelsRes?.ok) {
    const spokeAccts = (await spokeAcctsRes.json().catch(() => [])) || [];
    const spokeWs = (await spokeWsRes.json().catch(() => [])) || [];
    const spokeRels = (await spokeRelsRes.json().catch(() => [])) || [];
    const acctEmailById = new Map();
    for (const a of spokeAccts) {
      const em = String(a?.data?.email || '').trim().toLowerCase();
      if (em) acctEmailById.set(a.id, em);
    }
    const wsById = new Map(spokeWs.map((w) => [w.id, { slug: w.slug, name: w.name || w.slug }]));
    for (const r of spokeRels) {
      const em = acctEmailById.get(r.from_entity_id);
      const ws = wsById.get(r.to_entity_id);
      if (!em || !ws) continue;
      const list = wsByEmail.get(em) || [];
      const memberRole = String(r?.metadata?.role || r?.metadata?.access || 'member').trim().toLowerCase();
      if (!list.some((x) => x.slug === ws.slug)) {
        list.push({ slug: ws.slug, name: ws.name, role: memberRole });
      }
      wsByEmail.set(em, list);
    }
  }

  const userById = new Map();
  const loginCountByEmail = new Map();
  const refreshCountByEmail = new Map();
  const events = rawAudit.map((row) => {
    const p = row?.payload && typeof row.payload === 'object' ? row.payload : {};
    const action = String(p.action || 'unknown').trim().toLowerCase();
    const email = String(p.actor_username || p.email || '').trim().toLowerCase();
    if (email) {
      if (action === 'login') loginCountByEmail.set(email, (loginCountByEmail.get(email) || 0) + 1);
      if (action === 'token_refreshed') refreshCountByEmail.set(email, (refreshCountByEmail.get(email) || 0) + 1);
    }
    return {
      id: String(row?.id || ''),
      createdAt: row?.created_at || null,
      action,
      logType: String(p.log_type || 'auth').trim().toLowerCase(),
      email: email || null,
      actorName: String(p.actor_name || '').trim() || null,
      actorId: p.actor_id || null,
      provider: p?.traits?.provider ? String(p.traits.provider).trim().toLowerCase() : null,
      ipAddress: String(row?.ip_address || '').trim() || null,
    };
  });

  const nowMs = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  let active24h = 0;
  let active7d = 0;

  const users = rawUsers
    .map((u) => {
      const email = String(u?.email || '').trim().toLowerCase();
      const lastSignInAt = u?.last_sign_in_at || null;
      const lastMs = lastSignInAt ? Date.parse(lastSignInAt) : NaN;
      if (Number.isFinite(lastMs)) {
        if (nowMs - lastMs <= dayMs) active24h += 1;
        if (nowMs - lastMs <= 7 * dayMs) active7d += 1;
      }
      const identityProviders = Array.isArray(u?.identities)
        ? u.identities.map((i) => String(i?.provider || '').trim().toLowerCase()).filter(Boolean)
        : [];
      const metaProviders = Array.isArray(u?.app_metadata?.providers)
        ? u.app_metadata.providers.map((p) => String(p || '').trim().toLowerCase()).filter(Boolean)
        : u?.app_metadata?.provider
          ? [String(u.app_metadata.provider).trim().toLowerCase()]
          : [];
      const providers = [...new Set([...identityProviders, ...metaProviders])];
      const fullName =
        String(u?.user_metadata?.full_name || u?.user_metadata?.name || '').trim() || null;
      const normalized = {
        id: u.id,
        email,
        fullName,
        roles: [...(rolesByEmail.get(email) || [])].sort(),
        workspaces: wsByEmail.get(email) || [],
        providers,
        createdAt: u?.created_at || null,
        confirmedAt: u?.confirmed_at || u?.email_confirmed_at || null,
        lastSignInAt,
        loginCount: loginCountByEmail.get(email) || 0,
        refreshCount: refreshCountByEmail.get(email) || 0,
      };
      if (u?.id) userById.set(u.id, normalized);
      return normalized;
    })
    .sort((a, b) => {
      const ta = a.lastSignInAt ? Date.parse(a.lastSignInAt) : -1;
      const tb = b.lastSignInAt ? Date.parse(b.lastSignInAt) : -1;
      if (tb !== ta) return tb - ta;
      return String(a.email || '').localeCompare(String(b.email || ''));
    });

  // Backfill provider on login events when missing in audit traits
  for (const ev of events) {
    if (!ev.provider && ev.actorId && userById.has(ev.actorId)) {
      ev.provider = userById.get(ev.actorId).providers[0] || null;
    }
  }

  return {
    summary: {
      totalUsers: users.length,
      active24h,
      active7d,
      recentLoginCount: events.filter((e) => e.action === 'login').length,
      auditEntriesCount: events.length,
    },
    users,
    events,
  };
}

async function verifyHubCaller(headers, cfg) {
  const auth = getHeader(headers, 'authorization');
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    return { ok: false, status: 401, error: 'Hub JWT Bearer token required.' };
  }

  const userRes = await fetch(`${cfg.hubUrl}/auth/v1/user`, {
    headers: { apikey: cfg.hubKey, Authorization: `Bearer ${token}` },
  });
  if (!userRes.ok) {
    return { ok: false, status: 401, error: `Invalid or expired Hub session (HTTP ${userRes.status}).` };
  }
  const user = await userRes.json();
  const email = String(user?.email || '').trim().toLowerCase();
  if (!email) {
    return { ok: false, status: 401, error: 'Hub session user has no email.' };
  }

  let roles = [];
  try {
    const rpcRes = await fetch(`${cfg.hubUrl}/rest/v1/rpc/current_roles`, {
      method: 'POST',
      headers: {
        apikey: cfg.hubKey,
        Authorization: `Bearer ${token}`,
        'Content-Profile': 'udm',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_app_slug: APP_SLUG }),
    });
    if (rpcRes.ok) {
      const parsed = await rpcRes.json();
      if (Array.isArray(parsed)) {
        roles = parsed.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean);
      }
    }
  } catch {}

  if (roles.length === 0) {
    if (email === `admin@${APP_DOMAIN}`) roles = ['app_admin'];
    else if (email === 'admin@synolic.tech') roles = ['sys_admin'];
  }

  return { ok: true, email, userId: user.id || null, roles, token, userMeta: user.user_metadata || {} };
}

async function queryPrimitiveTable(baseUrl, apiKey, authToken, schema, table, { select, order = 'created_at.desc', limit = 15, extraQuery = '' }) {
  try {
    const qs = `select=${encodeURIComponent(select)}&order=${encodeURIComponent(order)}&limit=${limit}${extraQuery}`;
    const res = await fetch(`${baseUrl}/rest/v1/${table}?${qs}`, {
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${authToken}`,
        'Accept-Profile': schema,
        Prefer: 'count=exact',
      },
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, count: 0, rows: [], error: `HTTP ${res.status}: ${txt.slice(0, 120)}` };
    }
    const cr = res.headers.get('content-range') || '';
    const m = cr.match(/\/(\d+|\*)$/);
    const rows = (await res.json()) || [];
    const count = m && m[1] !== '*' ? Number(m[1]) : Array.isArray(rows) ? rows.length : 0;
    return { ok: true, count, rows: Array.isArray(rows) ? rows : [] };
  } catch (err) {
    return { ok: false, count: 0, rows: [], error: err?.message || 'Query error' };
  }
}

const CANONICAL_ENV_KEYS = [
  { key: 'VITE_CLOUDBAUD_SUPABASE_HUB_URL', group: 'Hub Keys', publicSafe: true },
  { key: 'VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY', group: 'Hub Keys', publicSafe: true },
  { key: 'CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY', group: 'Hub Keys', publicSafe: false },
  { key: 'CLOUDBAUD_SUPABASE_HUB_DB_PASSWORD', group: 'Hub Keys', publicSafe: false },
  { key: 'CLOUDBAUD_SUPABASE_SPOKE_URL', group: 'Spoke Proxy', publicSafe: false },
  { key: 'CLOUDBAUD_SUPABASE_SPOKE_PUBLISHABLE_KEY', group: 'Spoke Proxy', publicSafe: false },
  { key: 'CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY', group: 'Spoke Proxy', publicSafe: false },
  { key: 'CLOUDBAUD_SUPABASE_SPOKE_DB_PASSWORD', group: 'Spoke Proxy', publicSafe: false },
  { key: 'CLOUDBAUD_SUPABASE_PAT', group: 'Application Identity', publicSafe: false },
  { key: 'RESEND_API_KEY', group: 'Application Identity', publicSafe: false },
  { key: 'HOSTINGER_API_TOKEN', group: 'Application Identity', publicSafe: false },
  { key: 'HOSTINGER_EMAIL_PASSWORD', group: 'Application Identity', publicSafe: false },
  { key: 'GITHUB_TOKEN', group: 'Application Identity', publicSafe: false },
  { key: 'NETLIFY_AUTH_TOKEN', group: 'Application Identity', publicSafe: false },
];

export async function handleSettingsRequest({ method, url = '/api/settings', headers, env = process.env, userCountry = null }) {
  const cfg = resolveEnv(env);
  if (!cfg.hubUrl || !cfg.hubKey) {
    return { status: 500, body: { ok: false, error: 'CloudBaud Hub credentials are not configured on the server.' } };
  }

  if (String(method || 'GET').toUpperCase() !== 'GET') {
    return { status: 405, body: { ok: false, error: 'GET only.' } };
  }

  const caller = await verifyHubCaller(headers, cfg);
  if (!caller.ok) {
    return { status: caller.status, body: { ok: false, error: caller.error } };
  }

  const viewAsRole = String(getHeader(headers, 'x-synolic-view-as-role') || '').trim().toLowerCase();
  const viewAsWorkspace = String(getHeader(headers, 'x-synolic-view-as-workspace') || '').trim().toLowerCase();
  const viewAsEmail = String(getHeader(headers, 'x-synolic-view-as-email') || '').trim();
  const viewAsName = String(getHeader(headers, 'x-synolic-view-as-name') || '').trim();
  const realIsAppOwnerOrAdmin = caller.roles.includes('app_admin') || caller.roles.includes('app_owner');
  const realCanViewAs =
    realIsAppOwnerOrAdmin || caller.roles.includes('sys_admin') || caller.roles.includes('sysadmin');
  const isViewAsActive = Boolean(realCanViewAs && viewAsRole);
  const isStrictAppAdminOrOwner =
    realIsAppOwnerOrAdmin && (!viewAsRole || viewAsRole === 'app_admin' || viewAsRole === 'app_owner');

  const parsedUrl = new URL(url || '/api/settings', 'http://localhost');
  if (parsedUrl.searchParams.get('section') === 'login_activity') {
    if (!isStrictAppAdminOrOwner) {
      return {
        status: 403,
        body: { ok: false, error: 'Login Activity is restricted to app_admin or app_owner.' },
      };
    }
    if (!cfg.hubServiceKey) {
      return {
        status: 500,
        body: { ok: false, error: 'CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY is not configured on the server.' },
      };
    }
    try {
      const activity = await fetchLoginActivity(cfg);
      return {
        status: 200,
        body: {
          ok: true,
          checkedAt: new Date().toISOString(),
          ...activity,
        },
      };
    } catch (err) {
      return {
        status: err?.status || 500,
        body: { ok: false, error: err?.message || 'Failed to load login activity.' },
      };
    }
  }

  const effectiveRoles = isViewAsActive ? [viewAsRole] : caller.roles;
  const isSysAdmin = effectiveRoles.includes('sys_admin') || effectiveRoles.includes('sysadmin');
  const isAppAdmin = effectiveRoles.includes('app_admin') || effectiveRoles.includes('app_owner') || effectiveRoles.includes('client_admin');
  const isAdmin = isSysAdmin || isAppAdmin;
  const breakGlassBlockedFromSpoke = isSysAdmin && !isAppAdmin;

  const [rolesRes, hubPoliciesRes] = await Promise.all([
    queryPrimitiveTable(cfg.hubUrl, cfg.hubKey, caller.token, 'udm', 'entities', {
      select: 'id,app_slug,slug,name,status,is_active,data',
      order: 'slug.asc',
      limit: 50,
      extraQuery: `&entity_type=eq.role&is_active=eq.true&app_slug=in.(synolic-hub,${APP_SLUG})`,
    }),
    queryPrimitiveTable(cfg.hubUrl, cfg.hubKey, caller.token, 'udm', 'policies', {
      select: 'id,policy_type,scope,rule,updated_at',
      order: 'policy_type.asc',
      limit: 50,
      extraQuery: `&app_slug=eq.${APP_SLUG}&is_active=eq.true`,
    }),
  ]);

  let primitives = null;
  if (isAdmin) {
    const [udmEntities, udmRelationships, udmPolicies, udmEvents] = await Promise.all([
      queryPrimitiveTable(cfg.hubUrl, cfg.hubKey, caller.token, 'udm', 'entities', {
        select: 'id,app_slug,entity_type,slug,name,is_active,created_at',
        limit: 12,
      }),
      queryPrimitiveTable(cfg.hubUrl, cfg.hubKey, caller.token, 'udm', 'relationships', {
        select: 'id,app_slug,from_entity_id,to_entity_id,relationship_type,is_active,created_at',
        limit: 12,
      }),
      queryPrimitiveTable(cfg.hubUrl, cfg.hubKey, caller.token, 'udm', 'policies', {
        select: 'id,app_slug,policy_type,scope,is_active,updated_at',
        order: 'updated_at.desc',
        limit: 12,
      }),
      queryPrimitiveTable(cfg.hubUrl, cfg.hubKey, caller.token, 'udm', 'events', {
        select: 'id,app_slug,entity_type,entity_slug,event_type,actor,created_at',
        limit: 12,
      }),
    ]);

    let spoke = null;
    if (breakGlassBlockedFromSpoke) {
      spoke = { blocked: true, reason: 'break_glass_boundary blocks sys_admin from reading Spoke business data.' };
    } else if (cfg.spokeUrl && cfg.spokeKey) {
      const [saasEntities, saasRelationships, saasPolicies, saasEvents] = await Promise.all([
        queryPrimitiveTable(cfg.spokeUrl, cfg.spokeKey, cfg.spokeKey, 'saas', 'entities', {
          select: 'id,app_slug,entity_type,slug,name,is_active,created_at',
          limit: 12,
        }),
        queryPrimitiveTable(cfg.spokeUrl, cfg.spokeKey, cfg.spokeKey, 'saas', 'relationships', {
          select: 'id,app_slug,from_entity_id,to_entity_id,relationship_type,is_active,created_at',
          limit: 12,
        }),
        queryPrimitiveTable(cfg.spokeUrl, cfg.spokeKey, cfg.spokeKey, 'saas', 'policies', {
          select: 'id,app_slug,policy_type,scope,is_active,updated_at',
          order: 'updated_at.desc',
          limit: 12,
        }),
        queryPrimitiveTable(cfg.spokeUrl, cfg.spokeKey, cfg.spokeKey, 'saas', 'events', {
          select: 'id,app_slug,entity_type,entity_slug,event_type,actor,created_at',
          limit: 12,
        }),
      ]);
      spoke = {
        blocked: false,
        entities: saasEntities,
        relationships: saasRelationships,
        policies: saasPolicies,
        events: saasEvents,
      };
    }

    primitives = {
      hub: {
        entities: udmEntities,
        relationships: udmRelationships,
        policies: udmPolicies,
        events: udmEvents,
      },
      spoke,
    };
  }

  // Sanitized presence check ONLY (NEVER read, return, or log secret values)
  const envStatus = isAdmin
    ? CANONICAL_ENV_KEYS.map((item) => ({
        key: item.key,
        group: item.group,
        publicSafe: item.publicSafe,
        status: env[item.key] && String(env[item.key]).trim() ? 'PASSED' : 'MISSING',
      }))
    : [];

  const hubRef = extractRef(cfg.hubUrl);
  const spokeRef = extractRef(cfg.spokeUrl);

  const userPayload = {
    email: (isViewAsActive && viewAsEmail) ? viewAsEmail : caller.email,
    userId: isViewAsActive ? null : caller.userId,
    fullName: (isViewAsActive && viewAsName) ? viewAsName : (isViewAsActive ? null : (caller.userMeta?.full_name || null)),
    nickname: isViewAsActive ? null : (caller.userMeta?.nickname || null),
    pronouns: isViewAsActive ? null : (caller.userMeta?.pronouns || null),
    roles: effectiveRoles,
    isAdmin,
    isAppAdmin,
    isAppOwnerOrAdmin: isStrictAppAdminOrOwner,
    isSysAdmin,
    isViewAs: isViewAsActive,
    viewAsWorkspace: isViewAsActive ? (viewAsWorkspace || null) : null,
  };

  // Fail closed for non-admin callers: never expose Hub/Spoke refs, policies, rolesCatalog,
  // storage topology, LLM internals, or primitive counts.
  if (!isAdmin) {
    return {
      status: 200,
      body: {
        ok: true,
        checkedAt: new Date().toISOString(),
        user: userPayload,
      },
    };
  }

  return {
    status: 200,
    body: {
      ok: true,
      checkedAt: new Date().toISOString(),
      user: userPayload,
      app: {
        slug: APP_SLUG,
        domain: APP_DOMAIN,
        hubRef,
        spokeRef,
      },
      rolesCatalog: (() => {
        const bySlug = new Map();
        for (const row of rolesRes.rows || []) {
          const slug = String(row?.slug || '').trim().toLowerCase();
          if (!slug) continue;
          const existing = bySlug.get(slug);
          // Prefer canonical synolic-hub staple role over legacy app-scoped duplicates
          if (!existing || (row.app_slug === 'synolic-hub' && existing.app_slug !== 'synolic-hub')) {
            bySlug.set(slug, row);
          }
        }
        return Array.from(bySlug.values()).sort((a, b) => String(a.slug || '').localeCompare(String(b.slug || '')));
      })(),
      policies: hubPoliciesRes.rows,
      primitives,
      envStatus,
      storage: {
        buckets: (() => {
          const policyBuckets = new Set();
          for (const p of hubPoliciesRes.rows || []) {
            const scope = String(p.scope || '').toLowerCase();
            const pType = String(p.policy_type || '').toLowerCase();
            if ((scope.includes('storage') || pType.includes('bucket') || pType.includes('storage')) && Array.isArray(p.rule?.buckets)) {
              for (const b of p.rule.buckets) {
                const s = String(b || '').trim();
                if (s) policyBuckets.add(s);
              }
            }
          }
          if (policyBuckets.size > 0) return Array.from(policyBuckets);
          return String(env.STORAGE_BUCKETS || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        })(),
        schemas: [
          { name: 'udm', plane: 'Hub (IdP & Control)', isolated: true, pgvector: '0.8.0' },
          { name: 'saas', plane: 'Spoke (App Primitives)', isolated: true, pgvector: '0.8.0' },
          { name: 'finance', plane: 'Business Schema', isolated: true, pgvector: 'N/A' },
          { name: 'archived', plane: 'Locked Holding Schema', isolated: true, pgvector: 'Locked' },
        ],
        replication: 'Single-primary Supabase Hub + Spoke with server-side service-role proxy',
        backups: 'Supabase PITR + .synolic-snapshots local pre-apply snapshot',
      },
      llm: {
        defaultProvider: `${resolveDefaultBotName(APP_SLUG, { domain: APP_DOMAIN, headers, userCountry })} AI (Local Ollama / Workspace Copilot)`,
        defaultTemperature: 0.2,
        maxTokens: 4096,
        toolsEnabled: ['nav_context', 'workspace_chat', 'finance_tax_docs'],
        aiPolicies: (hubPoliciesRes.rows || []).filter(
          (p) => String(p.scope || '').includes('ai') || String(p.policy_type || '').includes('ai') || String(p.policy_type || '').includes('pgvector')
        ),
      },
      cli: isAdmin
        ? {
            patKey: 'CLOUDBAUD_SUPABASE_PAT',
            patStatus: env.CLOUDBAUD_SUPABASE_PAT && String(env.CLOUDBAUD_SUPABASE_PAT).trim() ? 'PASSED' : 'MISSING',
            commands: [
              { label: 'Enforce SDP + Synolic.Core', command: 'npm run enforce' },
              { label: 'Audit CloudBaud against Synolic rules', command: 'node ../Synolic.Core/05-factory/governance/synolic_governance/scripts/synolic-enforcer.cjs --app .' },
              { label: 'Verify Hub / Spoke link', command: `npx supabase projects list` },
            ],
          }
        : null,
    },
  };
}

export default async (req, context) => {
  const result = await handleSettingsRequest({
    method: req.method,
    url: req.url,
    headers: req.headers,
    env: process.env,
    userCountry: context?.geo?.country?.code || null,
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};
