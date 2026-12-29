/* global process */
// Idempotently provisions the native CloudBaud India workspace (slug: cloudbaud-india)
// in CloudBaud Spoke saas.entities with append-only audit logging in saas.events.
// Policies: only_four_primitives, canonical_plural_primitives, db.no_public_schema,
// preserve_existing_content, events.immutable_append_only, idempotency_must_be_synolic_level,
// data.strict_entity_type_schema_validation, security.never_read_env_secrets_in_ide.
//
// Usage:
//   node --env-file=.env scripts/seed_cloudbaud_india_workspace.mjs

import crypto from 'node:crypto';
import dns from 'node:dns';
import { isDeepStrictEqual } from 'node:util';
import { validateEntityWrite } from 'synolic.core/schemas';

try {
  dns.setDefaultResultOrder('ipv4first');
} catch {
  // Ignore on runtimes where setDefaultResultOrder is unavailable.
}

const APP_SLUG = 'cloudbaud';
const APP_DOMAIN = 'cloudbaud.com';
const WORKSPACE_SLUG = 'cloudbaud-india';
const WORKSPACE_NAME = 'CloudBaud India';
const ACTOR = 'scripts/seed_cloudbaud_india_workspace.mjs';

const WORKSPACE_DATA = {
  kind: 'workspace',
  name: WORKSPACE_NAME,
  slug: WORKSPACE_SLUG,
  status: 'active',
  nav_mode: 'inherit',
  jurisdiction: 'IN',
  currency: 'INR',
  l3_label: 'CloudBaud India',
  bot_name: 'Vidur',
  description:
    'CloudBaud India workspace for India operations, BharatBooks / Synolic.in finance, and collaboration.',
};

function isThreePartJwt(key) {
  const k = String(key || '').trim();
  return k.startsWith('eyJ') && k.split('.').length === 3;
}

function buildPostgrestHeaders(key, { write = false, prefer = 'return=representation' } = {}) {
  const cleanKey = String(key || '').trim();
  const headers = {
    apikey: cleanKey,
    'Accept-Profile': 'saas',
  };
  if (isThreePartJwt(cleanKey)) {
    headers.Authorization = `Bearer ${cleanKey}`;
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

async function main() {
  const spokeUrl = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, '');
  const spokeKey = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();
  if (!spokeUrl || !spokeKey) {
    throw new Error('Missing CLOUDBAUD_SUPABASE_SPOKE_URL or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY in environment.');
  }

  const lookupRes = await fetch(
    `${spokeUrl}/rest/v1/entities?select=id,slug,name,status,is_active,data&app_slug=eq.${encodeURIComponent(APP_SLUG)}&entity_type=eq.workspace&slug=eq.${encodeURIComponent(WORKSPACE_SLUG)}&limit=1`,
    { headers: buildPostgrestHeaders(spokeKey) }
  );
  if (!lookupRes.ok) {
    const txt = await lookupRes.text().catch(() => '');
    throw new Error(`Workspace lookup failed (HTTP ${lookupRes.status}): ${txt.slice(0, 200)}`);
  }
  const existing = ((await lookupRes.json()) || [])[0] || null;

  if (existing && existing.is_active === false) {
    throw new Error(
      `Archived workspace "${WORKSPACE_SLUG}" already exists (id=${existing.id}). Restore it instead of overwriting.`
    );
  }

  const mergedData = existing ? { ...(existing.data || {}), ...WORKSPACE_DATA } : { ...WORKSPACE_DATA };
  const operation = existing ? 'update' : 'create';
  const validation = validateEntityWrite('workspace', mergedData, { operation });
  if (!validation.ok) {
    throw new Error(`Workspace schema validation failed: ${validation.error}`);
  }

  if (existing && existing.name === WORKSPACE_NAME && isDeepStrictEqual(existing.data || {}, mergedData)) {
    console.log(
      `action=unchanged id=${existing.id} slug=${WORKSPACE_SLUG} name="${WORKSPACE_NAME}" route=/collaboration/${WORKSPACE_SLUG} finance_route=/collaboration/${WORKSPACE_SLUG}/finance`
    );
    return;
  }

  const nowIso = new Date().toISOString();
  let saved;

  if (existing) {
    const patchRes = await fetch(
      `${spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(existing.id)}&app_slug=eq.${encodeURIComponent(APP_SLUG)}`,
      {
        method: 'PATCH',
        headers: buildPostgrestHeaders(spokeKey, { write: true }),
        body: JSON.stringify({
          name: WORKSPACE_NAME,
          status: 'ACTIVE',
          is_active: true,
          data: mergedData,
          updated_at: nowIso,
        }),
      }
    );
    if (!patchRes.ok) {
      const txt = await patchRes.text().catch(() => '');
      throw new Error(`Workspace update failed (HTTP ${patchRes.status}): ${txt.slice(0, 200)}`);
    }
    saved = ((await patchRes.json()) || [])[0] || existing;
  } else {
    const postRes = await fetch(`${spokeUrl}/rest/v1/entities`, {
      method: 'POST',
      headers: buildPostgrestHeaders(spokeKey, { write: true }),
      body: JSON.stringify({
        app_slug: APP_SLUG,
        entity_type: 'workspace',
        slug: WORKSPACE_SLUG,
        name: WORKSPACE_NAME,
        status: 'ACTIVE',
        is_active: true,
        data: mergedData,
      }),
    });
    if (!postRes.ok) {
      const txt = await postRes.text().catch(() => '');
      throw new Error(`Workspace insert failed (HTTP ${postRes.status}): ${txt.slice(0, 200)}`);
    }
    saved = ((await postRes.json()) || [])[0] || null;
  }

  const eventType = existing ? 'workspace.updated' : 'workspace.created';
  const runId = nowIso.replace(/[:.]/g, '-');
  const operationKey = sha256Prefix32(
    `synolic|operation|v1|${APP_DOMAIN}|workspace|${eventType}|${WORKSPACE_SLUG}`
  );
  const attemptKey = sha256Prefix32(`synolic|attempt|v1|${runId}|${operationKey}|1`);
  const eventKey = sha256Prefix32(`synolic|event|v1|${runId}|${operationKey}|${eventType}|1`);

  const evRes = await fetch(`${spokeUrl}/rest/v1/events`, {
    method: 'POST',
    headers: buildPostgrestHeaders(spokeKey, { write: true, prefer: 'return=minimal' }),
    body: JSON.stringify({
      app_slug: APP_SLUG,
      entity_id: saved?.id || null,
      entity_type: 'workspace',
      entity_slug: WORKSPACE_SLUG,
      event_type: eventType,
      actor: ACTOR,
      payload: {
        kind: 'workspace_provision',
        app_domain: APP_DOMAIN,
        slug: WORKSPACE_SLUG,
        name: WORKSPACE_NAME,
        nav_mode: WORKSPACE_DATA.nav_mode,
        jurisdiction: WORKSPACE_DATA.jurisdiction,
        currency: WORKSPACE_DATA.currency,
        operation_key: operationKey,
        attempt_key: attemptKey,
        event_key: eventKey,
        timestamp: nowIso,
      },
    }),
  });
  if (!evRes.ok) {
    const txt = await evRes.text().catch(() => '');
    throw new Error(`Audit event insert failed (HTTP ${evRes.status}): ${txt.slice(0, 200)}`);
  }

  console.log(
    `action=${existing ? 'updated' : 'created'} id=${saved?.id || 'unknown'} slug=${WORKSPACE_SLUG} name="${WORKSPACE_NAME}" route=/collaboration/${WORKSPACE_SLUG} finance_route=/collaboration/${WORKSPACE_SLUG}/finance`
  );
}

main().catch((err) => {
  console.error(`ERROR: ${err?.message || err}`);
  process.exitCode = 1;
});
