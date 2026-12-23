#!/usr/bin/env node
/**
 * Idempotent policy seeder for `nav.user_navigation_builder`.
 * Enables every authenticated user to manage their own personal navigation overrides
 * (`saas.entities` with `entity_type = 'user_nav_preference'`), strictly scoped to
 * `user_id = caller.userId` and bounded to already-authorized `nav_item` rows.
 *
 * Seeds both:
 *   - CBDC Hub:   `udm.policies`
 *   - CBDC Spoke: `saas.policies`
 *
 * Usage:
 *   node scripts/seed_user_nav_builder_policy.mjs --dry-run
 *   node scripts/seed_user_nav_builder_policy.mjs --apply
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const applyMode = process.argv.includes('--apply');
const APP_SLUG = String(process.env.APP_SLUG || process.env.VITE_APP_SLUG || 'cloudbaud')
  .trim()
  .toLowerCase();
const HUB_URL = String(process.env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || '').trim().replace(/\/$/, '');
const HUB_KEY = String(process.env.CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY || '').trim();
const SPOKE_URL = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, '');
const SPOKE_KEY = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();

const POLICY_TYPE = 'nav.user_navigation_builder';
const POLICY_RULE = {
  description:
    'Every authenticated user may manage their own Navigation Builder preferences (rename, reorder, show/hide, reparent within authorized items). Personal preferences are stored in saas.entities (entity_type = user_nav_preference, scoped strictly to user_id + optional workspace_slug) and merged after role/workspace access control so users can never escalate access or mutate global nav for other users.',
  entity_type: 'user_nav_preference',
  allowed_roles: ['authenticated'],
  allowed_override_fields: ['label', 'hidden', 'rank', 'parent_id', 'level'],
  forbid_privilege_escalation: true,
  forbid_global_mutation_for_non_admin: true,
  audit_event_type: 'user_nav_preference.updated',
  scope_isolation: 'strict_user_and_workspace',
  allow_reset_to_default: true,
  read_only_during_view_as: true,
};

function makeHeaders(key, schema) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Accept-Profile': schema,
    'Content-Profile': schema,
    'Content-Type': 'application/json',
  };
}

async function upsertPolicy({ label, baseUrl, key, schema, payload }) {
  if (!baseUrl || !key) {
    console.log(`[skip] ${label}: missing URL or key`);
    return;
  }
  const headers = makeHeaders(key, schema);
  const findRes = await fetch(
    `${baseUrl}/rest/v1/policies?select=id,policy_type&app_slug=eq.${encodeURIComponent(
      payload.app_slug
    )}&policy_type=eq.${encodeURIComponent(POLICY_TYPE)}&limit=1`,
    { headers }
  );
  if (!findRes.ok) {
    throw new Error(`${label} lookup failed (${findRes.status}): ${await findRes.text()}`);
  }
  const existing = await findRes.json();
  if (!applyMode) {
    console.log(
      `[dry-run] ${existing[0] ? 'PATCH' : 'INSERT'} ${label} ${schema}.policies (${POLICY_TYPE})`
    );
    return;
  }
  if (existing[0]?.id) {
    const patchRes = await fetch(
      `${baseUrl}/rest/v1/policies?id=eq.${encodeURIComponent(existing[0].id)}`,
      {
        method: 'PATCH',
        headers: { ...headers, Prefer: 'return=minimal' },
        body: JSON.stringify({ is_active: true, scope: payload.scope, rule: POLICY_RULE }),
      }
    );
    if (!patchRes.ok) {
      throw new Error(`${label} patch failed (${patchRes.status}): ${await patchRes.text()}`);
    }
    console.log(`[applied] PATCH ${label} ${schema}.policies (${POLICY_TYPE})`);
    return;
  }
  const insRes = await fetch(`${baseUrl}/rest/v1/policies`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify(payload),
  });
  if (!insRes.ok) {
    throw new Error(`${label} insert failed (${insRes.status}): ${await insRes.text()}`);
  }
  console.log(`[applied] INSERT ${label} ${schema}.policies (${POLICY_TYPE})`);
}

async function main() {
  console.log(`Mode: ${applyMode ? 'APPLY' : 'DRY-RUN'} | Policy: ${POLICY_TYPE}`);
  await upsertPolicy({
    label: 'CBDC-HUB',
    baseUrl: HUB_URL,
    key: HUB_KEY,
    schema: 'udm',
    payload: {
      app_slug: APP_SLUG,
      policy_type: POLICY_TYPE,
      scope: 'navigation',
      rule: POLICY_RULE,
      is_active: true,
    },
  });
  await upsertPolicy({
    label: 'CBDC-SPOKE',
    baseUrl: SPOKE_URL,
    key: SPOKE_KEY,
    schema: 'saas',
    payload: {
      app_slug: APP_SLUG,
      policy_type: POLICY_TYPE,
      scope: 'navigation',
      rule: POLICY_RULE,
      is_active: true,
    },
  });
  console.log('Done.');
}

main().catch((err) => {
  console.error('[ERROR]', err?.message || err);
  process.exit(1);
});
