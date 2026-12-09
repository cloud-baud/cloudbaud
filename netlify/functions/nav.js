// Server-side /api/nav endpoint for CloudBaud (Netlify Functions v2 + Vite dev middleware)
// Policies: nav.source_is_primitives, security.api_routes_hub_auth_required,
// security.sysadmin_no_business_data, preserve_existing_content, events.immutable_append_only.

const APP_SLUG = String(process.env.APP_SLUG || process.env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase();
const APP_DOMAIN = String(process.env.APP_DOMAIN || process.env.VITE_APP_DOMAIN || 'cloudbaud.com').trim().toLowerCase();
const ENTITY_TYPE = 'nav_item';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    spokeUrl: String(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '')
      .trim()
      .replace(/\/$/, ''),
    spokeKey: String(env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim(),
  };
}

function spokeHeaders(spokeKey, write = false) {
  return {
    apikey: spokeKey,
    Authorization: `Bearer ${spokeKey}`,
    'Accept-Profile': 'saas',
    ...(write
      ? {
          'Content-Profile': 'saas',
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        }
      : {}),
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
  } catch {
    // Fall back below only if RPC returned nothing.
  }

  if (roles.length === 0) {
    if (email === `admin@${APP_DOMAIN}`) roles = ['app_admin'];
    else if (email === 'admin@synolic.tech') roles = ['sys_admin'];
  }

  return { ok: true, email, userId: user.id || null, roles };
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

function filterRowsByRoleAndAncestors(sortedRows, callerRoles) {
  const roleSet = expandRoleAliases(callerRoles);
  const byNavKey = new Map();
  const byId = new Map();
  for (const r of sortedRows) {
    const key = String(r.data?.nav_key || r.slug);
    byNavKey.set(key, r);
    byId.set(r.id, r);
  }

  const visibleIds = new Set();
  const visible = [];
  for (const r of sortedRows) {
    const d = r.data || {};
    const roles = Array.isArray(d.roles) ? d.roles : [];
    const roleMatch = roles.length === 0 || roles.some((role) => roleSet.has(String(role).toLowerCase()));
    if (!roleMatch) continue;

    const parentRef = d.parent_id || r.parent_id || null;
    if (parentRef) {
      const parentRow = byNavKey.get(parentRef) || byId.get(parentRef);
      if (!parentRow || !visibleIds.has(parentRow.id)) continue;
    }

    visibleIds.add(r.id);
    visible.push(r);
  }
  return visible;
}

async function resolveParentEntity(cfg, parentRef) {
  if (!parentRef) return null;
  const qs = UUID_RE.test(String(parentRef))
    ? `id=eq.${encodeURIComponent(parentRef)}&app_slug=eq.${APP_SLUG}&entity_type=eq.${ENTITY_TYPE}`
    : `app_slug=eq.${APP_SLUG}&entity_type=eq.${ENTITY_TYPE}&or=(slug.eq.${encodeURIComponent(parentRef)},data->>nav_key.eq.${encodeURIComponent(parentRef)})`;
  const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${qs}&select=id,slug,data&limit=1`, {
    headers: spokeHeaders(cfg.spokeKey, false),
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return rows?.[0] || null;
}

async function appendSpokeNavEvent(cfg, eventType, actor, entityId, entitySlug, payload) {
  await fetch(`${cfg.spokeUrl}/rest/v1/events`, {
    method: 'POST',
    headers: spokeHeaders(cfg.spokeKey, true),
    body: JSON.stringify({
      app_slug: APP_SLUG,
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

    const [res, screenRes] = await Promise.all([
      fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${APP_SLUG}&entity_type=eq.${ENTITY_TYPE}&is_active=eq.true&select=id,slug,name,parent_id,status,is_active,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      ),
      fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${APP_SLUG}&entity_type=eq.screen&slug=eq.component-topbar-brand&is_active=eq.true&select=data&limit=1`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      ),
    ]);
    if (!res.ok) {
      const txt = await res.text();
      return { status: res.status, body: { ok: false, error: `Spoke nav read failed: ${txt.slice(0, 200)}` } };
    }
    const rows = await res.json();
    const screenRows = screenRes.ok ? await screenRes.json().catch(() => []) : [];
    const topbarScreen = Array.isArray(screenRows) ? screenRows[0]?.data || null : null;
    const sorted = sortNavRows(Array.isArray(rows) ? rows : []);
    const items = includeAll ? sorted : filterRowsByRoleAndAncestors(sorted, caller.roles);

    return {
      status: 200,
      body: {
        ok: true,
        source: 'saas.entities',
        app_slug: APP_SLUG,
        user: { email: caller.email, roles: caller.roles },
        includeAll,
        count: items.length,
        items,
        topbarScreen,
      },
    };
  }

  // Write operations (POST / PATCH): app_admin/app_owner only; sys_admin is blocked from Spoke business data mutations.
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
    const landingPage = input.landing_page ? String(input.landing_page).trim() : input.href ? String(input.href).trim() : null;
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
