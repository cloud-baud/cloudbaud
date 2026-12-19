#!/usr/bin/env node
// Applies 047_cbdc_spoke_sc_ce_finance_milestones.sql to live CBDC-SPOKE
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

  const byWorkspace = await query(
    spokeRef,
    `select
       coalesce(data->>'workspace_slug', '<none>') as workspace_slug,
       count(*)::int as cnt,
       array_agg(slug order by (data->>'order')::int nulls last, slug) as slugs
     from saas.entities
     where app_slug = 'cloudbaud'
       and entity_type = 'c6951_milestone'
       and is_active = true
     group by coalesce(data->>'workspace_slug', '<none>')
     order by workspace_slug`,
    { readOnly: true }
  );

  const eventRow = await query(
    spokeRef,
    `select event_type, entity_slug
     from saas.events
     where app_slug = 'cloudbaud'
       and payload->>'operation_key' = 'cbdc-spoke:sc-cont-education:c6951_milestones:v1'`,
    { readOnly: true }
  );

  const scCe = byWorkspace.find((r) => r.workspace_slug === 'sc-cont-education');
  const scBootcamp = byWorkspace.find((r) => r.workspace_slug === 'sc-bootcamp');

  const report = {
    sc_cont_education_count: scCe?.cnt || 0,
    sc_cont_education_slugs: scCe?.slugs || [],
    sc_bootcamp_count: scBootcamp?.cnt || 0,
    sc_bootcamp_slugs: scBootcamp?.slugs || [],
    audit_event_present: eventRow.length === 1,
  };

  console.log(JSON.stringify(report, null, 2));

  const ok =
    report.sc_cont_education_count === 5 &&
    report.sc_bootcamp_count === 5 &&
    report.audit_event_present;

  if (!ok) {
    console.error('VERIFICATION FAILED');
    process.exit(1);
  }
  console.log('VERIFICATION PASSED');
}

async function main() {
  if (!VERIFY_ONLY) {
    const sqlPath = path.resolve(process.cwd(), 'supabase/synolic/047_cbdc_spoke_sc_ce_finance_milestones.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    console.log(`Applying 047_cbdc_spoke_sc_ce_finance_milestones.sql to CBDC-SPOKE (${spokeRef})...`);
    await query(spokeRef, sql, { readOnly: false });
    console.log('CBDC-SPOKE applied.');
  }
  await verify();
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
