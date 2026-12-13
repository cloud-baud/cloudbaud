#!/usr/bin/env node
// Applies data.no_noop_writes_and_create_update_semantics policy to live CBDC-HUB (udm.policies)
// and CBDC-SPOKE (saas.policies) via PostgREST.
// Pass --verify to run read-only verification only. Never prints secret values.
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const APP_SLUG = 'cloudbaud';
const POLICY_TYPE = 'data.no_noop_writes_and_create_update_semantics';
const SCOPE = 'data_integrity_governance';

function loadEnv() {
  const out = {};
  const envPath = path.resolve(process.cwd(), '.env');
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    if (!/^[A-Z0-9_]+=/.test(line)) continue;
    const i = line.indexOf('=');
    out[line.slice(0, i)] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const env = loadEnv();
const HUB_URL = (env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || env.VITE_SUPABASE_HUB_URL || '').replace(/\/$/, '');
const HUB_KEY = env.CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY || '';
const SPOKE_URL = (env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').replace(/\/$/, '');
const SPOKE_KEY = env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '';

if (!HUB_URL || !HUB_KEY || !SPOKE_URL || !SPOKE_KEY) {
  console.error('Missing Hub or Spoke service role configuration in .env');
  process.exit(2);
}

const POLICY_RULE = {
  description:
    'Never overwrite stored entity data, bump updated_at, or emit duplicate audit/CRM events when no substantive field changes exist. Explicitly differentiate create vs update vs unchanged across API responses, events, and timeline labels.',
  app_domain: 'cloudbaud.com',
  forbid_noop_overwrites: true,
  forbid_duplicate_events_on_unchanged: true,
  forbid_blank_clobber_of_existing_fields: true,
  ignore_volatile_heartbeat_fields_for_diff: ['last_seen_at'],
  require_explicit_action_field: ['created', 'updated', 'unchanged', 'archived'],
  require_distinct_create_vs_update_events: {
    crm_contact: ['recruiter.contact_created', 'recruiter.contact_updated'],
    generic_entity: ['<entity_type>.created', '<entity_type>.updated'],
  },
  require_changed_fields_on_update: true,
  require_frontend_dedupe_before_sync: true,
  enforced_in: ['netlify/functions/entities.js', 'src/portal/pages/RecruiterWorkspacePage.jsx'],
};

async function rest(baseUrl, key, schema, relPath, { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Accept-Profile': schema,
  };
  if (body !== undefined || method === 'PATCH' || method === 'POST') {
    headers['Content-Profile'] = schema;
    headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;
  }
  const res = await fetch(`${baseUrl}/rest/v1/${relPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${schema} ${method} ${relPath.split('?')[0]} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

async function applyTarget(label, baseUrl, key, schema, opKey) {
  await rest(baseUrl, key, schema, 'policies?on_conflict=app_slug,policy_type', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: [
      {
        app_slug: APP_SLUG,
        policy_type: POLICY_TYPE,
        scope: SCOPE,
        rule: POLICY_RULE,
        is_active: true,
      },
    ],
  });

  const existingEvent = await rest(
    baseUrl,
    key,
    schema,
    `events?app_slug=eq.${APP_SLUG}&payload->>operation_key=eq.${encodeURIComponent(opKey)}&select=id&limit=1`
  );
  if (!Array.isArray(existingEvent) || existingEvent.length === 0) {
    await rest(baseUrl, key, schema, 'events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: APP_SLUG,
        entity_type: 'app',
        entity_slug: APP_SLUG,
        event_type: 'policy.no_noop_writes_policy_enabled',
        actor: 'admin@cloudbaud.com',
        payload: {
          kind: 'policy_update',
          app_domain: 'cloudbaud.com',
          app_slug: APP_SLUG,
          policy_type: POLICY_TYPE,
          source: 'apply-no-noop-writes-policy-live.mjs',
          operation_key: opKey,
        },
      },
    });
  }
  console.log(`[${label}] Upserted ${schema}.policies (${POLICY_TYPE})`);
}

async function verifyTarget(label, baseUrl, key, schema) {
  const rows = await rest(
    baseUrl,
    key,
    schema,
    `policies?app_slug=eq.${APP_SLUG}&policy_type=eq.${encodeURIComponent(POLICY_TYPE)}&select=id,app_slug,policy_type,scope,is_active,rule,updated_at`
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row || !row.is_active) {
    throw new Error(`[${label}] Verification failed: ${POLICY_TYPE} not active in ${schema}.policies`);
  }
  const r = row.rule || {};
  if (
    r.forbid_noop_overwrites !== true ||
    r.forbid_duplicate_events_on_unchanged !== true ||
    r.require_changed_fields_on_update !== true
  ) {
    throw new Error(`[${label}] Verification failed: ${POLICY_TYPE} rule flags mismatch`);
  }
  console.log(`[${label}] Verified ${schema}.policies (${POLICY_TYPE}) is_active=${row.is_active} id=${row.id}`);
}

if (!VERIFY_ONLY) {
  await applyTarget(
    'CBDC-HUB',
    HUB_URL,
    HUB_KEY,
    'udm',
    'cbdc-hub:policy:data.no_noop_writes_and_create_update_semantics:v1'
  );
  await applyTarget(
    'CBDC-SPOKE',
    SPOKE_URL,
    SPOKE_KEY,
    'saas',
    'cbdc-spoke:policy:data.no_noop_writes_and_create_update_semantics:v1'
  );
}

await verifyTarget('CBDC-HUB', HUB_URL, HUB_KEY, 'udm');
await verifyTarget('CBDC-SPOKE', SPOKE_URL, SPOKE_KEY, 'saas');
