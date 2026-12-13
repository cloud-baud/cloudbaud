#!/usr/bin/env node
// Applies backlog.aggregation_and_sdp_federation policy to live CBDC-HUB (udm.policies)
// and CBDC-SPOKE (saas.policies) via PostgREST.
// Pass --verify to run read-only verification only. Never prints secret values.
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const APP_SLUG = 'cloudbaud';
const POLICY_TYPE = 'backlog.aggregation_and_sdp_federation';
const SCOPE = 'backlog_federation_governance';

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
    'Aggregate tasks from everywhere on cloudbaud.com (root + all workspaces/sites), automatically bubble up created/updated tasks to SDP central backlog, and disclose child-app tasks back into CloudBaud parent backlog when app_owner is cbdc.',
  app_domain: 'cloudbaud.com',
  parent_company_app_slug: 'cloudbaud',
  aggregate_all_site_workspaces_and_sites: true,
  aggregated_entity_types: [
    'work_item',
    'backlog_item',
    'task',
    'c6951_sprint_item',
    'c6951_compliance_item',
    'c6951_logistics_item',
    'compliance_item',
    'marketing_item',
  ],
  bubble_up_to_sdp_central_backlog: true,
  disclose_to_parent_on_app_owner: ['cbdc', 'cloudbaud', 'cloudbaud.com', 'cloudbaud-llc'],
  preserve_workspace_strict_boundary_isolation: true,
  enforce_no_noop_and_loop_prevention: true,
  enforced_in: [
    'netlify/functions/backlog-federation.js',
    'netlify/functions/entities.js',
    'src/workspace/engineering/BacklogWorkspace.jsx',
  ],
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
        event_type: 'policy.backlog_federation_policy_enabled',
        actor: 'admin@cloudbaud.com',
        payload: {
          kind: 'policy_update',
          app_domain: 'cloudbaud.com',
          app_slug: APP_SLUG,
          policy_type: POLICY_TYPE,
          source: 'apply-backlog-federation-policy-live.mjs',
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
    r.aggregate_all_site_workspaces_and_sites !== true ||
    r.bubble_up_to_sdp_central_backlog !== true ||
    r.preserve_workspace_strict_boundary_isolation !== true ||
    !Array.isArray(r.disclose_to_parent_on_app_owner) ||
    !r.disclose_to_parent_on_app_owner.includes('cbdc')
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
    'cbdc-hub:policy:backlog.aggregation_and_sdp_federation:v1'
  );
  await applyTarget(
    'CBDC-SPOKE',
    SPOKE_URL,
    SPOKE_KEY,
    'saas',
    'cbdc-spoke:policy:backlog.aggregation_and_sdp_federation:v1'
  );
}

await verifyTarget('CBDC-HUB', HUB_URL, HUB_KEY, 'udm');
await verifyTarget('CBDC-SPOKE', SPOKE_URL, SPOKE_KEY, 'saas');
