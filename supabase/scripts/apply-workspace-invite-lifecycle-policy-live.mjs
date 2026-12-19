#!/usr/bin/env node
// Applies workspace.invite_acceptance_and_lifecycle policy to live CBDC-HUB (udm.policies)
// and CBDC-SPOKE (saas.policies) via PostgREST.
// Pass --verify to run read-only verification only. Never prints secret values.
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const APP_SLUG = 'cloudbaud';
const POLICY_TYPE = 'workspace.invite_acceptance_and_lifecycle';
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
    'End-to-end workspace invitation lifecycle governance ensuring return paths survive cross-tab/cross-device magic links without query strings in RedirectTo, matching invitees auto-accept cleanly, and Spoke invite entities, relationships, Hub memberships, and audit events are promoted atomically with zero manual database overrides.',
  app_domain: 'cloudbaud.com',
  preserve_invite_return_path_across_tabs_and_devices: true,
  forbid_query_string_in_magic_link_redirect_to: true,
  magic_link_invite_redirect_pattern: '/auth/confirm/workspace-invite/:token',
  auth_redirector_must_not_intercept_auth_confirm_or_drop_next: true,
  auto_accept_matching_invite_on_authenticated_return: true,
  require_atomic_promotion_across_spoke_invite_relationship_hub_and_event: true,
  forbid_partial_relationship_only_auto_claim: true,
  auto_claim_pending_invites_on_authenticated_shell_entry: true,
  forbid_manual_db_override_for_pending_invites: true,
  enforced_in: [
    'src/shared/lib/postLoginRedirect.js',
    'src/App.jsx',
    'src/portal/pages/auth/LoginPage.jsx',
    'src/portal/pages/auth/AuthConfirmPage.jsx',
    'src/components/auth/AuthRedirector.jsx',
    'src/pages/WorkspaceInviteAcceptPage.jsx',
    'src/components/layout/SynolicWorkspaceShell.jsx',
    'netlify/functions/entities.js',
  ],
};

async function rest(baseUrl, key, schema, relPath, { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: key,
    'Accept-Profile': schema,
  };
  if (!String(key).startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${key}`;
  }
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
        event_type: 'policy.workspace_invite_lifecycle_enabled',
        actor: 'admin@cloudbaud.com',
        payload: {
          kind: 'policy_update',
          app_domain: 'cloudbaud.com',
          app_slug: APP_SLUG,
          policy_type: POLICY_TYPE,
          source: 'apply-workspace-invite-lifecycle-policy-live.mjs',
          operation_key: opKey,
        },
      },
    });
  }
  console.log(`[${label}] Upserted ${schema}.policies (${POLICY_TYPE})`);
}

async function verifyTarget(label, baseUrl, key, schema, opKey) {
  const rows = await rest(
    baseUrl,
    key,
    schema,
    `policies?app_slug=eq.${APP_SLUG}&policy_type=eq.${encodeURIComponent(POLICY_TYPE)}&select=policy_type,scope,is_active,rule`
  );
  const events = await rest(
    baseUrl,
    key,
    schema,
    `events?app_slug=eq.${APP_SLUG}&payload->>operation_key=eq.${encodeURIComponent(opKey)}&select=id,event_type,created_at&limit=1`
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row || row.is_active !== true) {
    throw new Error(`[${label}] Verification failed: active policy ${POLICY_TYPE} not found in ${schema}.policies`);
  }
  console.log(
    `[${label}] VERIFIED ${schema}.policies: ${row.policy_type} | scope=${row.scope} | is_active=${row.is_active} | event_logged=${Array.isArray(events) && events.length > 0}`
  );
}

async function main() {
  const hubOpKey = 'cbdc-hub:policy:workspace.invite_acceptance_and_lifecycle:v1';
  const spokeOpKey = 'cbdc-spoke:policy:workspace.invite_acceptance_and_lifecycle:v1';

  if (!VERIFY_ONLY) {
    await applyTarget('CBDC-HUB', HUB_URL, HUB_KEY, 'udm', hubOpKey);
    await applyTarget('CBDC-SPOKE', SPOKE_URL, SPOKE_KEY, 'saas', spokeOpKey);
  }
  await verifyTarget('CBDC-HUB', HUB_URL, HUB_KEY, 'udm', hubOpKey);
  await verifyTarget('CBDC-SPOKE', SPOKE_URL, SPOKE_KEY, 'saas', spokeOpKey);
}

main().catch((err) => {
  console.error('apply-workspace-invite-lifecycle-policy-live failed:', err?.message || err);
  process.exit(1);
});
