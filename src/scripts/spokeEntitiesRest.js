/* global process */
// Server-side (Node) helper for one-off CloudBaud scripts.
// Writes ONLY Synolic primitives on the CloudBaud Spoke: saas.entities (upsert on app_slug,entity_type,slug)
// plus an append-only saas.events row per write. Soft-archive only (is_active=false) — never hard delete.
// Env: CLOUDBAUD_SUPABASE_SPOKE_URL + CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY (server-side only, never printed).
import crypto from 'crypto';

export function resolveSpokeConfig(env = process.env) {
  const spokeUrl = String(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, '');
  const spokeKey = String(env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();
  const appSlug = String(env.APP_SLUG || env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase();
  const appDomain = String(env.APP_DOMAIN || env.VITE_APP_DOMAIN || 'cloudbaud.com').trim().toLowerCase();
  return { spokeUrl, spokeKey, appSlug, appDomain, ok: Boolean(spokeUrl && spokeKey) };
}

export function requireSpokeConfig(env = process.env) {
  const cfg = resolveSpokeConfig(env);
  if (!cfg.ok) {
    console.error(
      'Missing CLOUDBAUD_SUPABASE_SPOKE_URL and/or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env (values are never printed).'
    );
    process.exit(1);
  }
  return cfg;
}

function headers(cfg, write = false, prefer = 'return=representation') {
  return {
    apikey: cfg.spokeKey,
    Authorization: `Bearer ${cfg.spokeKey}`,
    'Accept-Profile': 'saas',
    ...(write ? { 'Content-Profile': 'saas', 'Content-Type': 'application/json', Prefer: prefer } : {}),
  };
}

const sha32 = (raw) => crypto.createHash('sha256').update(String(raw)).digest('hex').slice(0, 32);

export function toSlug(raw, fallbackPrefix = 'item') {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (s || `${fallbackPrefix}-${sha32(Date.now() + Math.random()).slice(0, 8)}`).slice(0, 120);
}

export function hashSlug(prefix, ...parts) {
  return `${prefix}-${sha32(parts.map((p) => String(p ?? '')).join('|')).slice(0, 16)}`;
}

export async function appendSpokeEvent(cfg, { entityId = null, entityType, entitySlug = null, eventType, actor = 'script', payload = {} }) {
  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  const operationKey = sha32(`synolic|operation|v1|${cfg.appDomain}|${entityType}|${eventType}|${entitySlug || entityId || 'list'}`);
  const attemptKey = sha32(`synolic|attempt|v1|${runId}|${operationKey}|1`);
  const eventKey = sha32(`synolic|event|v1|${runId}|${operationKey}|${eventType}|1`);
  const res = await fetch(`${cfg.spokeUrl}/rest/v1/events`, {
    method: 'POST',
    headers: headers(cfg, true, 'return=minimal'),
    body: JSON.stringify({
      app_slug: cfg.appSlug,
      entity_id: entityId,
      entity_type: entityType || 'entity',
      entity_slug: entitySlug,
      event_type: eventType,
      actor,
      payload: {
        kind: 'entity_audit',
        app_domain: cfg.appDomain,
        operation_key: operationKey,
        attempt_key: attemptKey,
        event_key: eventKey,
        ...payload,
        timestamp: new Date().toISOString(),
      },
    }),
  });
  if (!res.ok) console.warn(`  ! event append failed (${eventType}): HTTP ${res.status}`);
  return res.ok;
}

export async function listSpokeEntities(cfg, entityType, { slug, includeArchived = false, limit = 1000 } = {}) {
  let qs =
    `select=id,entity_type,slug,name,parent_id,status,is_active,data,created_at,updated_at` +
    `&app_slug=eq.${encodeURIComponent(cfg.appSlug)}&entity_type=eq.${encodeURIComponent(entityType)}` +
    `&order=created_at.asc&limit=${limit}`;
  if (!includeArchived) qs += '&is_active=eq.true';
  if (slug) qs += `&slug=eq.${encodeURIComponent(slug)}`;
  const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${qs}`, { headers: headers(cfg) });
  if (!res.ok) throw new Error(`List ${entityType} failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

export async function upsertSpokeEntity(cfg, entityType, { slug, name, data, isActive = true, actor = 'script' }) {
  const row = {
    app_slug: cfg.appSlug,
    entity_type: entityType,
    slug,
    name: String(name || slug),
    is_active: isActive,
    data: { kind: entityType, ...(data || {}) },
  };
  const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`, {
    method: 'POST',
    headers: headers(cfg, true, 'resolution=merge-duplicates,return=representation'),
    body: JSON.stringify(row),
  });
  if (!res.ok) throw new Error(`Upsert ${entityType}/${slug} failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const saved = (await res.json())?.[0] || null;
  await appendSpokeEvent(cfg, {
    entityId: saved?.id || null,
    entityType,
    entitySlug: slug,
    eventType: `${entityType}.saved`,
    actor,
    payload: { slug, source: 'src/scripts' },
  });
  return saved;
}

export async function archiveSpokeEntity(cfg, entityType, id, { actor = 'script', reason = '' } = {}) {
  const res = await fetch(
    `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(id)}&app_slug=eq.${encodeURIComponent(cfg.appSlug)}&entity_type=eq.${encodeURIComponent(entityType)}`,
    {
      method: 'PATCH',
      headers: headers(cfg, true),
      body: JSON.stringify({ is_active: false, status: 'ARCHIVED', updated_at: new Date().toISOString() }),
    }
  );
  if (!res.ok) throw new Error(`Archive ${entityType}/${id} failed: HTTP ${res.status}`);
  const archived = (await res.json())?.[0] || null;
  await appendSpokeEvent(cfg, {
    entityId: id,
    entityType,
    entitySlug: archived?.slug || null,
    eventType: `${entityType}.archived`,
    actor,
    payload: { archived: true, reason, source: 'src/scripts' },
  });
  return archived;
}
