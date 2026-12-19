#!/usr/bin/env node
// Applies 048_cbdc_spoke_settings_login_activity_nav.sql to live CBDC-SPOKE
// using the Supabase Management API. Pass --verify for read-only verification.
// Never prints secrets; only project ref (public identifier) and summary metrics.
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
const spokeRef = refOf(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '');

if (!PAT || !spokeRef) {
  console.error('Missing required env vars (CLOUDBAUD_SUPABASE_PAT, CLOUDBAUD_SUPABASE_SPOKE_URL).');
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

async function verify() {
  console.log(`Verifying CBDC-SPOKE (${spokeRef})...`);

  const navRows = await query(
    spokeRef,
    `select id, slug, name, parent_id, status, is_active, data
     from saas.entities
     where app_slug = 'cloudbaud'
       and entity_type = 'nav_item'
       and slug = 'l4_set_prof_login_activity'`,
    { readOnly: true }
  );

  const relRows = await query(
    spokeRef,
    `select r.relationship_type, r.is_active, f.slug as from_slug, t.slug as to_slug
     from saas.relationships r
     join saas.entities f on f.id = r.from_entity_id
     join saas.entities t on t.id = r.to_entity_id
     where r.app_slug = 'cloudbaud'
       and r.relationship_type = 'nav_contains'
       and f.slug = 'settings_blade_profile'
       and t.slug = 'l4_set_prof_login_activity'`,
    { readOnly: true }
  );

  const eventRows = await query(
    spokeRef,
    `select event_type, entity_slug
     from saas.events
     where app_slug = 'cloudbaud'
       and payload->>'operation_key' = 'cbdc-spoke:nav:l4_set_prof_login_activity:v1'`,
    { readOnly: true }
  );

  const item = navRows[0] || null;
  const roles = Array.isArray(item?.data?.roles) ? [...item.data.roles].sort() : [];
  const report = {
    nav_item_present: Boolean(item && item.is_active === true && item.status === 'ACTIVE'),
    parent_key: item?.data?.parent_id || null,
    landing_page: item?.data?.landing_page || null,
    roles,
    parent_uuid_linked: Boolean(item?.parent_id),
    nav_contains_edge_present: Boolean(relRows.length === 1 && relRows[0].is_active === true),
    audit_event_present: eventRows.length === 1,
  };

  console.log(JSON.stringify(report, null, 2));

  const ok =
    report.nav_item_present &&
    report.parent_key === 'settings_blade_profile' &&
    report.landing_page === '/settings/profile/login-activity' &&
    roles.length === 2 &&
    roles[0] === 'app_admin' &&
    roles[1] === 'app_owner' &&
    report.parent_uuid_linked &&
    report.nav_contains_edge_present &&
    report.audit_event_present;

  if (!ok) {
    console.error('VERIFICATION FAILED');
    process.exit(1);
  }
  console.log('VERIFICATION PASSED');
}

async function main() {
  if (!VERIFY_ONLY) {
    const sqlPath = path.resolve(process.cwd(), 'supabase/synolic/048_cbdc_spoke_settings_login_activity_nav.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    console.log(`Applying 048_cbdc_spoke_settings_login_activity_nav.sql to CBDC-SPOKE (${spokeRef})...`);
    await query(spokeRef, sql, { readOnly: false });
    console.log('CBDC-SPOKE applied.');
  }
  await verify();
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
