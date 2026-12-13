#!/usr/bin/env node
// Applies workspace.strict_boundary_isolation policy to live CBDC-HUB (udm.policies)
// and CBDC-SPOKE (saas.policies) via PostgREST.
// Pass --verify to run read-only verification only. Never prints secret values.
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const APP_SLUG = 'cloudbaud';
const POLICY_TYPE = 'workspace.strict_boundary_isolation';
const SCOPE = 'security_governance';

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
    'Every workspace is a strict security boundary. Even when a user (including app_admin or client_admin) has access to multiple workspaces, data from Workspace A must never blend into or render inside Workspace B.',
  app_domain: 'cloudbaud.com',
  allow_cross_workspace_blending: false,
  applies_to_all_roles_including_admins: true,
  forbid_fuzzy_company_matching: true,
  forbid_unscoped_fallback_rows: true,
  forbid_hardcoded_default_workspace_slug: true,
  require_spa_state_reset_and_keying_on_workspace_switch: true,
  require_explicit_workspace_membership_or_public_job_ws: true,
  enforce_view_as_single_workspace_lock: true,
  spoke_rls_enforcement_note:
    'Spoke saas.* tables are accessed via service_role through Netlify proxy; proxy and UI shell must strictly enforce single-workspace boundary isolation.',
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
        event_type: 'policy.workspace_boundary_isolation_enabled',
        actor: 'admin@cloudbaud.com',
        payload: {
          kind: 'policy_update',
          app_domain: 'cloudbaud.com',
          app_slug: APP_SLUG,
          policy_type: POLICY_TYPE,
          source: 'apply-workspace-boundary-policy-live.mjs',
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
    r.allow_cross_workspace_blending !== false ||
    r.forbid_fuzzy_company_matching !== true ||
    r.applies_to_all_roles_including_admins !== true
  ) {
    throw new Error(`[${label}] Verification failed: ${POLICY_TYPE} rule flags mismatch`);
  }
  console.log(`[${label}] Verified ${schema}.policies (${POLICY_TYPE}) is_active=${row.is_active} id=${row.id}`);
}

if (!VERIFY_ONLY) {
  await applyTarget('CBDC-HUB', HUB_URL, HUB_KEY, 'udm', 'cbdc-hub:policy:workspace.strict_boundary_isolation:v1');
  await applyTarget('CBDC-SPOKE', SPOKE_URL, SPOKE_KEY, 'saas', 'cbdc-spoke:policy:workspace.strict_boundary_isolation:v1');
}

await verifyTarget('CBDC-HUB', HUB_URL, HUB_KEY, 'udm');
await verifyTarget('CBDC-SPOKE', SPOKE_URL, SPOKE_KEY, 'saas');
