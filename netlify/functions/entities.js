// Server-side /api/entities endpoint for CloudBaud (Netlify Functions v2 + Vite dev middleware)
// Policies: only_four_primitives, canonical_plural_primitives, db.no_public_schema,
// security.api_routes_hub_auth_required, preserve_existing_content, events.immutable_append_only,
// idempotency_must_be_synolic_level.

import crypto from 'crypto';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PUBLIC_READ_ENTITY_TYPES = new Set([
  'booking_availability',
  'calendar_busy_slot',
]);
const PUBLIC_WRITE_ENTITY_TYPES = new Set(['calendar_event']);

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
    spokeUrl: String(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '')
      .trim()
      .replace(/\/$/, ''),
    spokeKey: String(env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim(),
  };
}

function spokeHeaders(spokeKey, write = false, prefer = 'return=representation') {
  return {
    apikey: spokeKey,
    Authorization: `Bearer ${spokeKey}`,
    'Accept-Profile': 'saas',
    ...(write
      ? {
          'Content-Profile': 'saas',
          'Content-Type': 'application/json',
          Prefer: prefer,
        }
      : {}),
  };
}

function sha256Prefix32(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex').slice(0, 32);
}

async function verifyHubCaller(headers, cfg, appSlug, appDomain) {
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
      body: JSON.stringify({ p_app_slug: appSlug }),
    });
    if (rpcRes.ok) {
      const parsed = await rpcRes.json();
      if (Array.isArray(parsed)) {
        roles = parsed.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean);
      }
    }
  } catch {
    // Fallback below only if RPC returned nothing
  }

  if (roles.length === 0) {
    if (email === `admin@${appDomain}`) roles = ['app_admin'];
    else if (email === 'admin@synolic.tech') roles = ['sys_admin'];
  }

  return { ok: true, email, userId: user.id || null, roles };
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

    const entityType = String(parsedUrl.searchParams.get('entity_type') || '').trim();
    if (!entityType) {
      return { status: 400, body: { ok: false, error: 'entity_type query parameter is required.' } };
    }

    const isPublicRead = PUBLIC_READ_ENTITY_TYPES.has(entityType);
    let caller = null;
    if (!isPublicRead) {
      caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
    }

    const queryType = entityType === 'calendar_busy_slot' ? 'calendar_event' : entityType;
    const id = String(parsedUrl.searchParams.get('id') || '').trim();
    const slug = String(parsedUrl.searchParams.get('slug') || '').trim();
    const limit = Math.min(Math.max(Number(parsedUrl.searchParams.get('limit') || 200), 1), 1000);

    let qs = `select=id,app_slug,entity_type,slug,name,parent_id,status,is_active,data,created_at,updated_at&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.${encodeURIComponent(queryType)}&is_active=eq.true&order=created_at.desc&limit=${limit}`;
    if (id && UUID_RE.test(id)) qs += `&id=eq.${encodeURIComponent(id)}`;
    if (slug) qs += `&slug=eq.${encodeURIComponent(slug)}`;

    const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${qs}`, {
      headers: spokeHeaders(cfg.spokeKey, false),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { status: res.status, body: { ok: false, error: `Entities read failed: ${txt.slice(0, 200)}` } };
    }

    let items = (await res.json()) || [];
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
      const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
      const actor = caller.email;
      if (!eventType) {
        return { status: 400, body: { ok: false, error: 'event_type is required.' } };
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

    const entityType = String(input.entity_type || '').trim();
    if (!entityType) {
      return { status: 400, body: { ok: false, error: 'entity_type is required.' } };
    }

    const isPublicWrite = Boolean(input.publicSubmission) && PUBLIC_WRITE_ENTITY_TYPES.has(entityType);
    let actor = String(input?.data?.email || input?.data?.user_email || 'public').trim().toLowerCase();
    let userId = null;
    if (!isPublicWrite) {
      const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
      actor = caller.email;
      userId = caller.userId;
    }

    const dataObj = input.data && typeof input.data === 'object' ? { ...input.data } : {};
    if (userId && !dataObj.user_id) dataObj.user_id = userId;
    const slug = buildSlug(entityType, input.slug, input.name || dataObj.name || dataObj.title || dataObj.email);
    const name = String(input.name || dataObj.name || dataObj.title || slug).trim();
    const parentId = UUID_RE.test(String(input.parent_id || '')) ? input.parent_id : null;

    let finalData = {
      kind: entityType,
      ...dataObj,
    };
    if (entityType === 'organization') {
      const norm = normalizeOrganizationTaxIds(finalData);
      if (!norm.ok) {
        return { status: 400, body: { ok: false, error: norm.error } };
      }
      finalData = norm.data;
    }

    const payloadRow = {
      app_slug: appSlug,
      entity_type: entityType,
      slug,
      name,
      ...(parentId ? { parent_id: parentId } : {}),
      is_active: true,
      data: finalData,
    };

    const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`, {
      method: 'POST',
      headers: spokeHeaders(cfg.spokeKey, true, 'resolution=merge-duplicates,return=representation'),
      body: JSON.stringify(payloadRow),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { status: res.status, body: { ok: false, error: `Entity upsert failed: ${txt.slice(0, 200)}` } };
    }
    const rows = await res.json();
    const saved = rows?.[0] || null;

    await appendSpokeEvent(cfg, appSlug, appDomain, {
      entityId: saved?.id || null,
      entityType,
      entitySlug: saved?.slug || slug,
      eventType: `${entityType}.saved`,
      actor,
      payload: { slug: saved?.slug || slug, publicSubmission: isPublicWrite },
    });

    return { status: 200, body: { ok: true, item: saved } };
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

    if (action === 'archive') {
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
        entityType: archived?.entity_type || entityType || 'entity',
        entitySlug: archived?.slug || null,
        eventType: `${archived?.entity_type || entityType || 'entity'}.archived`,
        actor: caller.email,
        payload: { archived: true },
      });
      return { status: 200, body: { ok: true, item: archived } };
    }

    const curRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities?select=id,entity_type,slug,name,data&${filterQs}`, {
      headers: spokeHeaders(cfg.spokeKey, false),
    });
    if (!curRes.ok) {
      return { status: curRes.status, body: { ok: false, error: 'Failed to load existing entity before update.' } };
    }
    const existingRows = (await curRes.json()) || [];
    const existing = existingRows[0];
    if (!existing) {
      return { status: 404, body: { ok: false, error: 'Entity not found.' } };
    }

    const updates = input.data && typeof input.data === 'object' ? input.data : {};
    let mergedData = { ...(existing.data || {}), ...updates };
    if (existing.entity_type === 'organization') {
      const norm = normalizeOrganizationTaxIds(mergedData);
      if (!norm.ok) {
        return { status: 400, body: { ok: false, error: norm.error } };
      }
      mergedData = norm.data;
    }
    const nextName = String(input.name || updates.name || updates.title || existing.name || existing.slug).trim();

    const patchRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${filterQs}`, {
      method: 'PATCH',
      headers: spokeHeaders(cfg.spokeKey, true),
      body: JSON.stringify({
        name: nextName,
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
      payload: { updatedKeys: Object.keys(updates) },
    });

    return { status: 200, body: { ok: true, item: updated } };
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
