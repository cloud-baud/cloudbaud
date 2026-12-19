#!/usr/bin/env node
// Applies 044_cbdc_finance_spouse_cofiler_access.sql to live CBDC-HUB and CBDC-SPOKE
// using the Supabase Management API. Pass --verify for read-only verification.
// Never prints secrets; only project refs (public identifiers) and summary metrics.
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');

function loadEnv() {
  const envPath = path.resolve(process.cwd(), '.env');
  const out = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    if (!/^[A-Z0-9_]+=/.test(line)) continue;
    const i = line.indexOf('=');
    out[line.slice(0, i)] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const env = loadEnv();
const PAT = (env.CLOUDBAUD_SUPABASE_PAT || '').trim();
const refOf = (url) => {
  try {
    return new URL(url).hostname.split('.')[0];
  } catch {
    return '';
  }
};
const hubRef = refOf(env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || '');
const spokeRef = refOf(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '');

if (!PAT || !hubRef || !spokeRef) {
  console.error('Missing required env vars (CLOUDBAUD_SUPABASE_PAT, HUB URL, SPOKE URL).');
  process.exit(2);
}

async function query(ref, sql, { readOnly = false } = {}) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${PAT}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query: sql, read_only: readOnly }),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Query failed on ${ref} (HTTP ${res.status}): ${text.slice(0, 400)}`);
  }
  return text ? JSON.parse(text) : [];
}

function splitMigrationSections() {
  const sqlPath = path.resolve(process.cwd(), 'supabase/synolic/044_cbdc_finance_spouse_cofiler_access.sql');
  const full = fs.readFileSync(sqlPath, 'utf8');
  const marker = '-- SECTION 2: CBDC-SPOKE';
  const idx = full.indexOf(marker);
  if (idx === -1) {
    throw new Error('Could not find SECTION 2 marker in 044_cbdc_finance_spouse_cofiler_access.sql');
  }
  const hubSql = full.slice(0, idx).trim();
  const spokeSql = full.slice(idx).trim();
  return { hubSql, spokeSql };
}

async function verify() {
  console.log(`Verifying CBDC-HUB (${hubRef}) and CBDC-SPOKE (${spokeRef})...`);

  const hubRole = await query(
    hubRef,
    `select slug, name, status, is_active, data
     from udm.entities
     where app_slug = 'cloudbaud' and entity_type = 'role' and slug = 'spouse_cofiler'`,
    { readOnly: true }
  );
  const hubPolicy = await query(
    hubRef,
    `select policy_type, scope, is_active, rule
     from udm.policies
     where app_slug = 'cloudbaud' and policy_type = 'role_l1_template::spouse_cofiler'`,
    { readOnly: true }
  );

  const spokeFin = await query(
    spokeRef,
    `with recursive fin_tree as (
       select id, slug, (data->>'level')::int as lvl, data->'roles' as roles
       from saas.entities
       where app_slug = 'cloudbaud' and entity_type = 'nav_item' and is_active = true and slug = 'hub_finance'
       union
       select c.id, c.slug, (c.data->>'level')::int as lvl, c.data->'roles' as roles
       from saas.entities c
       join fin_tree p on c.parent_id = p.id or c.data->>'parent_id' = p.slug
       where c.app_slug = 'cloudbaud' and c.entity_type = 'nav_item' and c.is_active = true
     )
     select
       count(*)::int as total_finance_nodes,
       count(*) filter (where coalesce(roles, '[]'::jsonb) ? 'spouse_cofiler')::int as with_spouse_cofiler,
       count(*) filter (where not (coalesce(roles, '[]'::jsonb) ? 'spouse_cofiler'))::int as missing_spouse_cofiler,
       array_agg(slug order by slug) filter (where not (coalesce(roles, '[]'::jsonb) ? 'spouse_cofiler')) as missing_slugs
     from fin_tree`,
    { readOnly: true }
  );

  const spokeNonFinL1 = await query(
    spokeRef,
    `select slug, data->'roles' as roles
     from saas.entities
     where app_slug = 'cloudbaud'
       and entity_type = 'nav_item'
       and is_active = true
       and (data->>'level')::int = 1
       and slug <> 'hub_finance'
       and coalesce(data->'roles', '[]'::jsonb) ? 'spouse_cofiler'
     order by slug`,
    { readOnly: true }
  );

  const spokeFinWs = await query(
    spokeRef,
    `select slug, name, status
     from saas.entities
     where app_slug = 'cloudbaud' and entity_type = 'workspace' and slug = 'finance'`,
    { readOnly: true }
  );

  const report = {
    hub_role_present: hubRole.length === 1 && hubRole[0].is_active === true,
    hub_role_data: hubRole[0]?.data || null,
    hub_policy_present: hubPolicy.length === 1 && hubPolicy[0].is_active === true,
    hub_policy_rule: hubPolicy[0]?.rule || null,
    spoke_finance_tree: spokeFin[0] || null,
    spoke_non_finance_l1_with_spouse_cofiler: spokeNonFinL1,
    spoke_finance_workspace_entities: spokeFinWs,
  };

  console.log(JSON.stringify(report, null, 2));

  const ok =
    report.hub_role_present &&
    report.hub_policy_present &&
    report.spoke_finance_tree?.missing_spouse_cofiler === 0 &&
    report.spoke_finance_tree?.total_finance_nodes > 0 &&
    report.spoke_non_finance_l1_with_spouse_cofiler.length === 0 &&
    report.spoke_finance_workspace_entities.length === 0;

  if (!ok) {
    console.error('VERIFICATION FAILED');
    process.exit(1);
  }
  console.log('VERIFICATION PASSED');
}

async function main() {
  if (!VERIFY_ONLY) {
    const { hubSql, spokeSql } = splitMigrationSections();
    console.log(`Applying Section 1 to CBDC-HUB (${hubRef})...`);
    await query(hubRef, hubSql, { readOnly: false });
    console.log('CBDC-HUB applied.');

    console.log(`Applying Section 2 to CBDC-SPOKE (${spokeRef})...`);
    await query(spokeRef, spokeSql, { readOnly: false });
    console.log('CBDC-SPOKE applied.');
  }
  await verify();
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
