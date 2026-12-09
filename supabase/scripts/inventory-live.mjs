#!/usr/bin/env node
// Read-only live inventory of cbdc-hub and cbdc-spoke (Synolic APPLY step: preserve_and_discover).
// Uses the Supabase Management API with the org PAT. Sends catalog SELECTs only.
// Never prints secret values; only project refs (public identifiers) and schema metadata.
import fs from 'node:fs';
import path from 'node:path';

const envPath = path.resolve(process.cwd(), '.env');
const env = Object.fromEntries(
  fs.readFileSync(envPath, 'utf8').split(/\r?\n/)
    .filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')]; })
);

const PAT = env.CLOUDBAUD_SUPABASE_PAT;
const refOf = (url) => { try { return new URL(url).hostname.split('.')[0]; } catch { return null; } };
const targets = {
  hub: refOf(env.VITE_CLOUDBAUD_SUPABASE_HUB_URL),
  spoke: refOf(env.CLOUDBAUD_SUPABASE_SPOKE_URL),
};

const status = (k) => (env[k] ? 'PRESENT' : 'MISSING');
console.log('Credential keys:', {
  CLOUDBAUD_SUPABASE_PAT: status('CLOUDBAUD_SUPABASE_PAT'),
  VITE_CLOUDBAUD_SUPABASE_HUB_URL: status('VITE_CLOUDBAUD_SUPABASE_HUB_URL'),
  CLOUDBAUD_SUPABASE_SPOKE_URL: status('CLOUDBAUD_SUPABASE_SPOKE_URL'),
});
if (!PAT) { console.error('PAT MISSING'); process.exit(2); }

const SYSTEM = `('pg_catalog','information_schema','pg_toast','auth','storage','realtime','vault','extensions',
  'graphql','graphql_public','pgbouncer','supabase_functions','supabase_migrations','net','cron','pgsodium','pgsodium_masks','_realtime','_analytics','pg_temp_1','pg_toast_temp_1')`;

const QUERIES = {
  project_meta: `select current_database() db, version() pg_version`,
  schemas: `select nspname schema from pg_namespace where nspname not in ${SYSTEM} and nspname not like 'pg_%' order by 1`,
  tables: `select n.nspname schema, c.relname "table", c.relkind kind, c.reltuples::bigint est_rows,
             c.relrowsecurity rls, (select count(*) from pg_policies p where p.schemaname=n.nspname and p.tablename=c.relname) policies
           from pg_class c join pg_namespace n on n.oid=c.relnamespace
           where c.relkind in ('r','v','m','p') and n.nspname not in ${SYSTEM} and n.nspname not like 'pg_%'
           order by 1,2`,
  primitive_columns: `select table_schema schema, table_name "table", string_agg(column_name, ',' order by ordinal_position) columns
           from information_schema.columns
           where table_name in ('entities','relationships','policies','events')
             and table_schema not in ${SYSTEM}
           group by 1,2 order by 1,2`,
  open_policies: `select schemaname schema, tablename "table", policyname, roles::text, cmd, qual
           from pg_policies where schemaname not in ${SYSTEM}
             and (qual = 'true' or qual is null) and roles::text ~ '(anon|public|authenticated)'
           order by 1,2`,
  anon_grants: `select table_schema schema, table_name "table", string_agg(privilege_type, ',') privs
           from information_schema.role_table_grants
           where grantee='anon' and table_schema not in ${SYSTEM}
           group by 1,2 order by 1,2`,
  extensions: `select extname, extversion from pg_extension order by 1`,
  buckets: `select id, public from storage.buckets order by 1`,
  auth_users: `select count(*) users from auth.users`,
};

async function q(ref, sql) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${PAT}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql, read_only: true }),
  });
  const text = await r.text();
  if (!r.ok) return { error: `${r.status} ${text.slice(0, 300)}` };
  try { return JSON.parse(text); } catch { return { error: text.slice(0, 300) }; }
}

// Supabase dashboard labels (policy infra.supabase_project_status_labels). Raw API code kept alongside.
const STATUS_LABELS = {
  ACTIVE_HEALTHY: 'HEALTHY', ACTIVE_UNHEALTHY: 'UNHEALTHY', INACTIVE: 'PAUSED', PAUSING: 'PAUSING',
  PAUSE_FAILED: 'PAUSE FAILED', RESTORING: 'RESTORING', RESTORE_FAILED: 'RESTORE FAILED', COMING_UP: 'STARTING',
  GOING_DOWN: 'SHUTTING DOWN', UPGRADING: 'UPGRADING', RESIZING: 'RESIZING', INIT_FAILED: 'SETUP FAILED',
  REMOVED: 'DELETED', UNKNOWN: 'UNKNOWN',
};

async function projectInfo(ref) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}`, { headers: { Authorization: `Bearer ${PAT}` } });
  if (!r.ok) return { error: `${r.status}` };
  const j = await r.json();
  const raw = String(j.status || '').toUpperCase();
  return {
    name: j.name, ref: j.id || j.ref, region: j.region,
    status: STATUS_LABELS[raw] || raw, status_api: raw,
    organization_id: j.organization_id,
  };
}

const out = {};
for (const [role, ref] of Object.entries(targets)) {
  out[role] = { ref, info: ref ? await projectInfo(ref) : 'MISSING' };
  if (!ref) continue;
  if (out[role].info?.status_api && out[role].info.status_api !== 'ACTIVE_HEALTHY') {
    console.log(`${role}: ${out[role].info.name} is ${out[role].info.status} — skipping database queries.`);
    continue;
  }
  for (const [k, sql] of Object.entries(QUERIES)) out[role][k] = await q(ref, sql);
}
const outFile = process.argv[2];
const json = JSON.stringify(out, null, 2);
if (outFile) { fs.writeFileSync(outFile, json); console.log('Wrote', outFile); } else console.log(json);
