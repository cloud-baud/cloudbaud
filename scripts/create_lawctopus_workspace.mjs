#!/usr/bin/env node
/**
 * Lawctopus is one workspace shared by Mergers360 and CloudBaud (policy workspace.cross_app_transparency):
 *   - Mergers360 Spoke holds the master record and is the data spoke
 *   - Synolic Hub holds the shared identity, the two app mounts and the owner's membership
 *   - CloudBaud Spoke holds a pointer row, so the workspace opens there too
 * Safe to run twice; rows that already match are skipped.
 *   node scripts/create_lawctopus_workspace.mjs           (dry run: reads only)
 *   node scripts/create_lawctopus_workspace.mjs --apply
 */
import crypto from 'node:crypto';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
const readEnv = (file) => dotenv.config({ path: path.resolve(here, file), quiet: true, processEnv: {} }).parsed ?? {};
const cbdc = readEnv('../.env');
const m360 = readEnv('../../mergers360.in/.env');

const APPLY = process.argv.includes('--apply');
const SLUG = 'lawctopus';
const NAME = 'Lawctopus';
const UID = `ws:${SLUG}`;
const ACTOR = 'scripts/create_lawctopus_workspace.mjs';

function client(label, url, key, schema) {
  const base = String(url || '').trim().replace(/\/$/, '');
  const token = String(key || '').trim();
  if (!base || !token) throw new Error(`Missing ${label} URL or service role key in .env`);
  return async (pathAndQuery, method = 'GET', body) => {
    const res = await fetch(`${base}/rest/v1/${pathAndQuery}`, {
      method,
      headers: {
        apikey: token,
        ...(token.startsWith('sb_secret_') ? {} : { Authorization: `Bearer ${token}` }),
        'Accept-Profile': schema,
        'Content-Profile': schema,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) throw new Error(`${label}: ${method} failed (${res.status}): ${await res.text()}`);
    return res.json();
  };
}

const hub = client('Hub', cbdc.VITE_CLOUDBAUD_SUPABASE_HUB_URL, cbdc.CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY, 'udm');
const cbdcSpoke = client('CloudBaud Spoke', cbdc.CLOUDBAUD_SUPABASE_SPOKE_URL, cbdc.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY, 'saas');
const m360Spoke = client('Mergers360 Spoke', m360.MERGERS360_SUPABASE_SPOKE_URL, m360.MERGERS360_SUPABASE_SPOKE_SERVICE_ROLE_KEY, 'saas');

const MOUNTS = [
  { app_slug: 'mergers360', domain: 'mergers360.in', mount_role: 'execution_app', lens: 'deal_drafting' },
  { app_slug: 'cloudbaud', domain: 'cloudbaud.com', mount_role: 'client_owner', lens: 'client_overview' },
];

const shared = {
  kind: 'workspace',
  name: NAME,
  slug: SLUG,
  status: 'active',
  workspace_uid: UID,
  workspace_kind: 'cross_app',
  data_spoke: 'mergers360-spoke',
  owner_app_slug: 'mergers360',
  custodian_app_slug: 'mergers360',
  target_app_slug: 'mergers360',
  target_domain: 'mergers360.in',
  nav_mode: 'isolated',
  mounted_apps: MOUNTS,
  bot_name: 'Advisor',
  l3_label: 'Lawctopus',
  description: 'Lawctopus Law School Mergers and Acquisitions course: assignments, sessions and drafting practice.',
};

const hash = (raw) => crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32);
const report = (action, what) => console.log(`${action.padEnd(7)} ${what}`);

async function upsertEntity(db, where, appSlug, data) {
  const [row] = await db(`entities?select=id,name,is_active,data&app_slug=eq.${appSlug}&entity_type=eq.workspace&slug=eq.${SLUG}&limit=1`);
  if (row && !row.is_active) throw new Error(`${where} has an archived Lawctopus workspace; restore it instead`);
  const next = { ...(row?.data ?? {}), ...data };
  if (row && isDeepStrictEqual(row.data, next)) {
    report('ok', where);
    return row.id;
  }
  report(row ? 'update' : 'create', where);
  if (!APPLY) return row?.id ?? null;
  const [saved] = row
    ? await db(`entities?id=eq.${row.id}`, 'PATCH', { data: next })
    : await db('entities', 'POST', { app_slug: appSlug, entity_type: 'workspace', slug: SLUG, name: NAME, status: 'ACTIVE', is_active: true, data: next });
  const eventType = row ? 'workspace.updated' : 'workspace.created';
  const run = new Date().toISOString();
  const operation = hash(`synolic|operation|v1|${appSlug}|workspace|${eventType}|${SLUG}`);
  await db('events', 'POST', {
    app_slug: appSlug,
    entity_id: saved.id,
    entity_type: 'workspace',
    entity_slug: SLUG,
    event_type: eventType,
    actor: ACTOR,
    payload: {
      kind: 'entity_audit',
      slug: SLUG,
      workspace_uid: UID,
      operation_key: operation,
      attempt_key: hash(`synolic|attempt|v1|${run}|${operation}|1`),
      event_key: hash(`synolic|event|v1|${run}|${operation}|${eventType}|1`),
      timestamp: run,
    },
  });
  return saved.id;
}

async function ensureHubEdge(what, from, to, type, metadata) {
  const [edge] = from && to
    ? await hub(`relationships?select=id&app_slug=eq.synolic-hub&from_entity_id=eq.${from}&to_entity_id=eq.${to}&relationship_type=eq.${type}&is_active=eq.true&limit=1`)
    : [];
  report(edge ? 'ok' : 'create', what);
  if (!edge && APPLY) {
    await hub('relationships', 'POST', { app_slug: 'synolic-hub', from_entity_id: from, to_entity_id: to, relationship_type: type, is_active: true, metadata });
  }
}

const apps = await hub('entities?select=id,app_slug,slug&entity_type=eq.app&is_active=eq.true&slug=in.(mergers360,cloudbaud)');
const [owner] = await hub('entities?select=id&app_slug=eq.cloudbaud&entity_type=eq.account&slug=eq.jishnu-nath&is_active=eq.true&limit=1');
const [pointer] = await cbdcSpoke(`entities?select=data&app_slug=eq.cloudbaud&entity_type=eq.workspace&slug=eq.${SLUG}&limit=1`);
if (!owner || !pointer?.data?.user_id || MOUNTS.some((m) => !apps.some((a) => a.slug === m.app_slug && a.app_slug === m.app_slug))) {
  throw new Error('The owner account, the two Hub apps or the CloudBaud workspace is missing');
}

// Mergers360 shows a workspace with neither roles nor members to every signed-in user, so roles is required here.
await upsertEntity(m360Spoke, 'Mergers360 master record', 'mergers360', {
  ...shared,
  title: NAME,
  subtitle: 'Mergers and Acquisitions course',
  roleLabel: 'Owner',
  user_id: pointer.data.user_id,
  roles: ['app_admin'],
  targetHref: '/collaboration',
});
const hubId = await upsertEntity(hub, 'Hub shared identity', 'synolic-hub', shared);
for (const m of MOUNTS) {
  const app = apps.find((a) => a.slug === m.app_slug && a.app_slug === m.app_slug);
  await ensureHubEdge(`Hub mount in ${m.domain}`, hubId, app.id, 'mounted_in', {
    mount_role: m.mount_role, lens: m.lens, workspace_uid: UID, target_app_slug: m.app_slug,
  });
}
await ensureHubEdge('Hub owner membership', owner.id, hubId, 'member_of', {
  access: 'owner', role: 'app_admin', workspace_role: 'owner', allowed_apps: MOUNTS.map((m) => m.app_slug), invited_from_app: 'mergers360', workspace_uid: UID,
});
await upsertEntity(cbdcSpoke, 'CloudBaud pointer', 'cloudbaud', shared);
console.log(APPLY ? 'Applied.' : 'Dry run. Add --apply to write it.');
