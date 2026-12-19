#!/usr/bin/env node
// Applies data.owner_scoped_profile_persistence and updates
// security.strict_entity_and_job_workspace_isolation on live CBDC-HUB (udm.policies)
// and CBDC-SPOKE (saas.policies) via PostgREST.
// Pass --verify to run read-only verification only. Never prints secret values.
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const APP_SLUG = 'cloudbaud';
const HUB_APP_SLUG = 'synolic-hub';
const PROFILE_POLICY_TYPE = 'data.owner_scoped_profile_persistence';
const ISOLATION_POLICY_TYPE = 'security.strict_entity_and_job_workspace_isolation';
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

const BASE_PROFILE_RULE = {
  policy_version: '1.0',
  description:
    'Owner-scoped user profile entities (including Spoke-stored inline avatars) must persist both owner_id and user_id (plus created_by), backfill existing rows whenever an entity type is promoted to owner-scoped, match owner_id OR user_id on profile reads and patches, stay scoped to caller.userId during View As (never overridden by workspace_slug), and use user-ID-scoped localStorage cache keys cleared on sign-out.',
  require_owner_id_and_user_id_on_profile_writes: true,
  require_created_by_on_owner_scoped_writes: true,
  require_owner_id_backfill_when_promoting_to_owner_scoped: true,
  require_owner_id_or_user_id_fallback_on_profile_reads_and_patches: true,
  exempt_profile_from_view_as_workspace_slug_filter: true,
  scope_profile_reads_to_caller_during_view_as: true,
  require_user_id_scoped_browser_profile_cache_keys: true,
  forbid_unscoped_global_avatar_cache_keys: true,
  clear_cached_profile_storage_on_sign_out: true,
  forbid_inline_data_url_avatars_in_hub_jwt_metadata: true,
  spoke_avatar_storage_tag: 'spoke_entity',
  profile_slug_pattern: 'profile-<hub_user_id>',
  profile_standard_fields: ['full_name', 'nickname', 'pronouns', 'avatar_url', 'owner_id', 'user_id'],
  enforced_in: [
    'netlify/functions/entities.js',
    'src/workspace/settings/CloudBaudSettingsPage.jsx',
    'src/components/layout/SynolicWorkspaceShell.jsx',
    'src/shared/contexts/AuthContext.jsx',
  ],
  applies_to_all_apps: true,
  source: 'synolic.core',
};

const ISOLATION_PROFILE_PATCH = {
  profile_standard_fields: ['full_name', 'nickname', 'pronouns', 'avatar_url', 'owner_id', 'user_id'],
  require_owner_id_backfill_on_owner_scoped_promotion: true,
  require_profile_owner_id_or_user_id_read_patch_fallback: true,
  exempt_profile_from_view_as_workspace_slug_override: true,
  require_user_scoped_profile_local_storage_cache: true,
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

async function mergeAndUpsertIsolationPolicy(label, baseUrl, key, schema) {
  const existingRows = await rest(
    baseUrl,
    key,
    schema,
    `policies?app_slug=eq.${APP_SLUG}&policy_type=eq.${encodeURIComponent(ISOLATION_POLICY_TYPE)}&select=scope,rule&limit=1`
  );
  const existing = Array.isArray(existingRows) ? existingRows[0] : null;
  if (!existing || !existing.rule || typeof existing.rule !== 'object') {
    throw new Error(`[${label}] Existing policy ${ISOLATION_POLICY_TYPE} not found in ${schema}.policies`);
  }
  const mergedRule = {
    ...existing.rule,
    ...ISOLATION_PROFILE_PATCH,
  };
  await rest(baseUrl, key, schema, 'policies?on_conflict=app_slug,policy_type', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: [
      {
        app_slug: APP_SLUG,
        policy_type: ISOLATION_POLICY_TYPE,
        scope: existing.scope || SCOPE,
        rule: mergedRule,
        is_active: true,
      },
    ],
  });
  console.log(`[${label}] Updated ${schema}.policies (${APP_SLUG} / ${ISOLATION_POLICY_TYPE})`);
}

async function applyTarget(label, baseUrl, key, schema, opKey, { includeSynolicHub = false } = {}) {
  const profileRows = [];
  if (includeSynolicHub) {
    profileRows.push({
      app_slug: HUB_APP_SLUG,
      policy_type: PROFILE_POLICY_TYPE,
      scope: SCOPE,
      rule: BASE_PROFILE_RULE,
      is_active: true,
    });
  }
  profileRows.push({
    app_slug: APP_SLUG,
    policy_type: PROFILE_POLICY_TYPE,
    scope: SCOPE,
    rule: {
      ...BASE_PROFILE_RULE,
      app_domain: 'cloudbaud.com',
    },
    is_active: true,
  });

  await rest(baseUrl, key, schema, 'policies?on_conflict=app_slug,policy_type', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: profileRows,
  });
  console.log(
    `[${label}] Upserted ${schema}.policies (${profileRows.map((r) => `${r.app_slug}/${r.policy_type}`).join(', ')})`
  );

  await mergeAndUpsertIsolationPolicy(label, baseUrl, key, schema);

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
        event_type: 'policy.owner_scoped_profile_integrity_enabled',
        actor: 'admin@cloudbaud.com',
        payload: {
          kind: 'policy_update',
          app_domain: 'cloudbaud.com',
          app_slug: APP_SLUG,
          policy_type: PROFILE_POLICY_TYPE,
          also_updated_policy: ISOLATION_POLICY_TYPE,
          source: '046_cbdc_owner_scoped_profile_integrity_policy',
          operation_key: opKey,
        },
      },
    });
  }
  console.log(`[${label}] Audit event ensured (${opKey})`);
}

async function verifyPolicyRow(label, baseUrl, key, schema, appSlug, policyType, requiredKeys = []) {
  const rows = await rest(
    baseUrl,
    key,
    schema,
    `policies?app_slug=eq.${encodeURIComponent(appSlug)}&policy_type=eq.${encodeURIComponent(policyType)}&select=app_slug,policy_type,scope,is_active,rule`
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row || row.is_active !== true) {
    throw new Error(`[${label}] Verification failed: active ${appSlug}/${policyType} not found in ${schema}.policies`);
  }
  for (const k of requiredKeys) {
    if (!(k in (row.rule || {}))) {
      throw new Error(`[${label}] Verification failed: ${appSlug}/${policyType} missing rule key '${k}'`);
    }
  }
  console.log(`[${label}] VERIFIED ${schema}.policies: ${appSlug} / ${policyType} | scope=${row.scope} | is_active=${row.is_active}`);
}

async function verifyTarget(label, baseUrl, key, schema, opKey, { includeSynolicHub = false } = {}) {
  const profileRequiredKeys = [
    'require_owner_id_and_user_id_on_profile_writes',
    'require_created_by_on_owner_scoped_writes',
    'require_owner_id_backfill_when_promoting_to_owner_scoped',
    'require_owner_id_or_user_id_fallback_on_profile_reads_and_patches',
    'exempt_profile_from_view_as_workspace_slug_filter',
    'scope_profile_reads_to_caller_during_view_as',
    'require_user_id_scoped_browser_profile_cache_keys',
    'forbid_unscoped_global_avatar_cache_keys',
    'clear_cached_profile_storage_on_sign_out',
    'forbid_inline_data_url_avatars_in_hub_jwt_metadata',
  ];
  const isolationRequiredKeys = Object.keys(ISOLATION_PROFILE_PATCH);

  if (includeSynolicHub) {
    await verifyPolicyRow(label, baseUrl, key, schema, HUB_APP_SLUG, PROFILE_POLICY_TYPE, profileRequiredKeys);
  }
  await verifyPolicyRow(label, baseUrl, key, schema, APP_SLUG, PROFILE_POLICY_TYPE, profileRequiredKeys);
  await verifyPolicyRow(label, baseUrl, key, schema, APP_SLUG, ISOLATION_POLICY_TYPE, isolationRequiredKeys);

  const events = await rest(
    baseUrl,
    key,
    schema,
    `events?app_slug=eq.${APP_SLUG}&payload->>operation_key=eq.${encodeURIComponent(opKey)}&select=id,event_type,created_at&limit=1`
  );
  if (!Array.isArray(events) || events.length === 0) {
    throw new Error(`[${label}] Verification failed: audit event ${opKey} not found in ${schema}.events`);
  }
  console.log(`[${label}] VERIFIED ${schema}.events: ${events[0].event_type} | id=${events[0].id}`);
}

async function main() {
  const hubOpKey = 'cbdc-hub:policy:data.owner_scoped_profile_persistence:v1';
  const spokeOpKey = 'cbdc-spoke:policy:data.owner_scoped_profile_persistence:v1';

  if (!VERIFY_ONLY) {
    await applyTarget('CBDC-HUB', HUB_URL, HUB_KEY, 'udm', hubOpKey, { includeSynolicHub: true });
    await applyTarget('CBDC-SPOKE', SPOKE_URL, SPOKE_KEY, 'saas', spokeOpKey, { includeSynolicHub: false });
  }
  await verifyTarget('CBDC-HUB', HUB_URL, HUB_KEY, 'udm', hubOpKey, { includeSynolicHub: true });
  await verifyTarget('CBDC-SPOKE', SPOKE_URL, SPOKE_KEY, 'saas', spokeOpKey, { includeSynolicHub: false });
}

main().catch((err) => {
  console.error('apply-owner-scoped-profile-policy-live failed:', err?.message || err);
  process.exit(1);
});
