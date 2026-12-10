#!/usr/bin/env node
// Applies 016 (Hub client_admin + household/CPA roles) and 017 (Spoke client_admin menu parity)
// additively and idempotently over PostgREST to live CBDC-HUB and CBDC-SPOKE.
// Pass --verify to run read-only verification only. Never prints secret values.
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const APP_SLUG = 'cloudbaud';

function loadEnv() {
  const envPath = path.resolve(process.cwd(), '.env');
  const out = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    if (!/^[A-Z0-9_]+=/.test(line)) continue;
    const idx = line.indexOf('=');
    out[line.slice(0, idx)] = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

function restHeaders(key, schema, { write = false, prefer = 'return=representation' } = {}) {
  const h = {
    apikey: key,
    'Accept-Profile': schema,
  };
  if (!key.startsWith('sb_secret_')) {
    h.Authorization = `Bearer ${key}`;
  }
  if (write) {
    h['Content-Profile'] = schema;
    h['Content-Type'] = 'application/json';
    h.Prefer = prefer;
  }
  return h;
}

async function restFetch(baseUrl, key, schema, relPath, opts = {}) {
  const url = `${baseUrl.replace(/\/$/, '')}/rest/v1/${relPath}`;
  const res = await fetch(url, {
    method: opts.method || 'GET',
    headers: restHeaders(key, schema, { write: Boolean(opts.body || opts.method === 'PATCH' || opts.method === 'POST'), prefer: opts.prefer }),
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${opts.method || 'GET'} ${schema}.${relPath.split('?')[0]} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

function expandRoleAliases(roles) {
  const set = new Set((roles || []).map((r) => String(r || '').trim().toLowerCase()).filter(Boolean));
  if (set.has('app_owner')) set.add('app_admin');
  if (set.has('app_admin')) set.add('app_owner');
  if (set.has('sysadmin')) set.add('sys_admin');
  if (set.has('sys_admin')) set.add('sysadmin');
  return set;
}

function filterNavForRoles(rows, callerRoles) {
  const sorted = [...rows].sort((a, b) => {
    const da = a.data || {}, db = b.data || {};
    return Number(da.level ?? 1) - Number(db.level ?? 1)
      || Number(da.rank ?? da.sort_order ?? 100) - Number(db.rank ?? db.sort_order ?? 100)
      || String(da.label || a.name || a.slug).localeCompare(String(db.label || b.name || b.slug));
  });
  const roleSet = expandRoleAliases(callerRoles);
  const byNavKey = new Map(), byId = new Map();
  for (const r of sorted) {
    byNavKey.set(String(r.data?.nav_key || r.slug), r);
    byId.set(r.id, r);
  }
  const visibleIds = new Set();
  const visible = [];
  for (const r of sorted) {
    const d = r.data || {};
    const roles = Array.isArray(d.roles) ? d.roles : [];
    if (roles.length > 0 && !roles.some((role) => roleSet.has(String(role).toLowerCase()))) continue;
    const parentRef = d.parent_id || r.parent_id || null;
    if (parentRef) {
      const p = byNavKey.get(parentRef) || byId.get(parentRef);
      if (!p || !visibleIds.has(p.id)) continue;
    }
    visibleIds.add(r.id);
    visible.push(r);
  }
  return visible;
}

const env = loadEnv();
const HUB_URL = env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || '';
const HUB_KEY = env.CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY || env.CLOUDBAUD_SUPABASE_HUB_SECRET_KEY || '';
const SPOKE_URL = env.CLOUDBAUD_SUPABASE_SPOKE_URL || '';
const SPOKE_KEY = env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '';

console.log('Env keys check:', {
  VITE_CLOUDBAUD_SUPABASE_HUB_URL: HUB_URL ? 'PRESENT' : 'MISSING',
  CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY: HUB_KEY ? 'PRESENT' : 'MISSING',
  CLOUDBAUD_SUPABASE_SPOKE_URL: SPOKE_URL ? 'PRESENT' : 'MISSING',
  CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY: SPOKE_KEY ? 'PRESENT' : 'MISSING',
});
if (!HUB_URL || !HUB_KEY || !SPOKE_URL || !SPOKE_KEY) {
  process.exit(2);
}

// ------------------------------------------------------------------------------
// Step A: Apply 016 to live CBDC-HUB (udm)
// ------------------------------------------------------------------------------
if (!VERIFY_ONLY) {
  const apps = await restFetch(
    HUB_URL, HUB_KEY, 'udm',
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.app&slug=eq.${APP_SLUG}&select=id,slug&limit=1`
  );
  const appId = apps?.[0]?.id;
  if (!appId) throw new Error('cloudbaud app entity not found in udm.entities');

  await restFetch(
    HUB_URL, HUB_KEY, 'udm',
    'entities?on_conflict=app_slug,entity_type,slug',
    {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates,return=representation',
      body: [
        {
          app_slug: APP_SLUG, entity_type: 'role', slug: 'client_admin', name: 'Client Admin', parent_id: appId,
          status: 'ACTIVE', is_active: true,
          data: { scope: 'tenant', is_staple: true, business_data: 'allow', can_manage_tenant_access: true, inherits_menu_from: 'app_owner', assignable_by: 'app_owner' },
        },
        {
          app_slug: APP_SLUG, entity_type: 'role', slug: 'spouse_cofiler', name: 'Spouse / Co-Filer', parent_id: appId,
          status: 'ACTIVE', is_active: true,
          data: { scope: 'app', business_data: 'allow', domain: 'finance', access: 'granted_per_return', can_edit: true, assignable_by: 'app_owner' },
        },
        {
          app_slug: APP_SLUG, entity_type: 'role', slug: 'cpa_external', name: 'CPA (External)', parent_id: appId,
          status: 'ACTIVE', is_active: true,
          data: { scope: 'app', business_data: 'allow', domain: 'finance', access: 'granted_per_return', can_edit: false, can_comment: true, editable_fields: ['amount_cpa'], assignable_by: 'app_owner' },
        },
        {
          app_slug: APP_SLUG, entity_type: 'account', slug: 'jishnu-nath', name: 'Jishnu Nath', parent_id: appId,
          status: 'ACTIVE', is_active: true,
          data: { email: 'jish.nath@cloudbaud.com', is_break_glass: false },
        },
        {
          app_slug: APP_SLUG, entity_type: 'account', slug: 'deepika-nath', name: 'Deepika Nath', parent_id: appId,
          status: 'ACTIVE', is_active: true,
          data: { email: 'deepika_nath@ymail.com', email_confirmed_by_owner: true },
        },
        {
          app_slug: APP_SLUG, entity_type: 'account', slug: 'david-rumsey', name: 'David Rumsey CPA', parent_id: appId,
          status: 'ACTIVE', is_active: true,
          data: { email: 'taxprep@davidrumseycpa.com', alt_emails: ['davidr8415@gmail.com'] },
        },
        {
          app_slug: APP_SLUG, entity_type: 'account', slug: 'david-rumsey-google', name: 'David Rumsey CPA (Google)', parent_id: appId,
          status: 'ACTIVE', is_active: true,
          data: { email: 'davidr8415@gmail.com', primary_account_slug: 'david-rumsey' },
        },
      ],
    }
  );

  const hubEnts = await restFetch(
    HUB_URL, HUB_KEY, 'udm',
    `entities?app_slug=eq.${APP_SLUG}&entity_type=in.(role,account)&select=id,entity_type,slug,data`
  );
  const roleBySlug = new Map(hubEnts.filter((e) => e.entity_type === 'role').map((e) => [e.slug, e]));
  const acctBySlug = new Map(hubEnts.filter((e) => e.entity_type === 'account').map((e) => [e.slug, e]));

  const relPayload = [];
  for (const slug of ['client_admin', 'spouse_cofiler', 'cpa_external']) {
    const r = roleBySlug.get(slug);
    if (r) {
      relPayload.push({
        app_slug: APP_SLUG,
        from_entity_id: appId,
        to_entity_id: r.id,
        relationship_type: 'defines_role',
        is_active: true,
        metadata: { role: r.slug, scope: r.data?.scope || 'app' },
      });
    }
  }
  for (const [acctSlug, roleSlug] of [
    ['jishnu-nath', 'client_admin'],
    ['deepika-nath', 'spouse_cofiler'],
    ['david-rumsey', 'cpa_external'],
    ['david-rumsey-google', 'cpa_external'],
  ]) {
    const a = acctBySlug.get(acctSlug);
    const r = roleBySlug.get(roleSlug);
    if (a && r) {
      relPayload.push({
        app_slug: APP_SLUG,
        from_entity_id: a.id,
        to_entity_id: r.id,
        relationship_type: 'has_role',
        is_active: true,
        metadata: { role: r.slug },
      });
    }
  }

  await restFetch(
    HUB_URL, HUB_KEY, 'udm',
    'relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type',
    {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates,return=minimal',
      body: relPayload,
    }
  );

  const hubOpKey = crypto.createHash('md5').update('cloudbaud|hub|016_cbdc_hub_client_admin_and_roles|v1').digest('hex');
  const existingHubEv = await restFetch(
    HUB_URL, HUB_KEY, 'udm',
    `events?app_slug=eq.${APP_SLUG}&payload->>operation_key=eq.${hubOpKey}&select=id&limit=1`
  );
  if (!existingHubEv?.length) {
    await restFetch(HUB_URL, HUB_KEY, 'udm', 'events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: APP_SLUG,
        entity_id: appId,
        entity_type: 'app',
        entity_slug: APP_SLUG,
        event_type: 'roles.client_admin.seeded',
        actor: 'admin@cloudbaud.com',
        payload: {
          operation_key: hubOpKey,
          client_admin_email: 'jish.nath@cloudbaud.com',
          roles_seeded: ['client_admin', 'spouse_cofiler', 'cpa_external'],
        },
      },
    });
  }
  console.log('Applied 016 to CBDC-HUB.');

  // ----------------------------------------------------------------------------
  // Step B: Apply 017 to live CBDC-SPOKE (saas)
  // ----------------------------------------------------------------------------
  const spokeNav = await restFetch(
    SPOKE_URL, SPOKE_KEY, 'saas',
    `entities?app_slug=eq.${APP_SLUG}&entity_type=in.(nav_item,slot_item)&is_active=eq.true&select=id,slug,entity_type,data`
  );
  let patchedCount = 0;
  for (const row of spokeNav || []) {
    const roles = row.data?.roles;
    if (!Array.isArray(roles)) continue;
    const lower = roles.map((r) => String(r).toLowerCase());
    if ((lower.includes('app_admin') || lower.includes('app_owner')) && !lower.includes('client_admin')) {
      const nextData = { ...row.data, roles: [...roles, 'client_admin'] };
      await restFetch(
        SPOKE_URL, SPOKE_KEY, 'saas',
        `entities?id=eq.${encodeURIComponent(row.id)}`,
        { method: 'PATCH', prefer: 'return=minimal', body: { data: nextData } }
      );
      patchedCount++;
    }
  }
  const spokeOpKey = crypto.createHash('md5').update('cloudbaud|spoke|017_cbdc_spoke_client_admin_menu_parity|v1').digest('hex');
  const existingSpokeEv = await restFetch(
    SPOKE_URL, SPOKE_KEY, 'saas',
    `events?app_slug=eq.${APP_SLUG}&payload->>operation_key=eq.${spokeOpKey}&select=id&limit=1`
  );
  if (!existingSpokeEv?.length) {
    await restFetch(SPOKE_URL, SPOKE_KEY, 'saas', 'events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: APP_SLUG,
        entity_type: 'nav_item',
        entity_slug: 'client_admin_menu_parity',
        event_type: 'nav.client_admin_parity.applied',
        actor: 'admin@cloudbaud.com',
        payload: {
          operation_key: spokeOpKey,
          updated_nav_items: patchedCount,
          mirrored_from: ['app_owner', 'app_admin'],
          target_role: 'client_admin',
        },
      },
    });
  }
  console.log(`Applied 017 to CBDC-SPOKE (patched ${patchedCount} nav items).`);
}

// ------------------------------------------------------------------------------
// Step C: Live verification (read-only)
// ------------------------------------------------------------------------------
const [hubEntsVerify, hubRelsVerify, spokeNavVerify] = await Promise.all([
  restFetch(HUB_URL, HUB_KEY, 'udm', `entities?app_slug=in.(${APP_SLUG},synolic-hub)&entity_type=in.(role,account)&is_active=eq.true&select=id,app_slug,entity_type,slug,data`),
  restFetch(HUB_URL, HUB_KEY, 'udm', `relationships?app_slug=eq.${APP_SLUG}&relationship_type=eq.has_role&is_active=eq.true&select=from_entity_id,to_entity_id,metadata`),
  restFetch(SPOKE_URL, SPOKE_KEY, 'saas', `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&is_active=eq.true&select=id,slug,name,parent_id,data`),
]);

const byId = new Map(hubEntsVerify.map((e) => [e.id, e]));
const roleAssignments = hubRelsVerify.map((r) => ({
  account: byId.get(r.from_entity_id)?.slug,
  email: byId.get(r.from_entity_id)?.data?.email,
  role: byId.get(r.to_entity_id)?.slug,
})).sort((a, b) => String(a.email).localeCompare(String(b.email)));

const l1Items = spokeNavVerify
  .filter((n) => Number(n.data?.level) === 1)
  .sort((a, b) => Number(a.data?.rank ?? 100) - Number(b.data?.rank ?? 100))
  .map((n) => ({ slug: n.slug, label: n.data?.label || n.name, roles: n.data?.roles || [] }));

const ownerItems = spokeNavVerify.filter((n) => Array.isArray(n.data?.roles) && (n.data.roles.includes('app_admin') || n.data.roles.includes('app_owner')));
const clientAdminItems = spokeNavVerify.filter((n) => Array.isArray(n.data?.roles) && n.data.roles.includes('client_admin'));
const missingForClientAdmin = ownerItems.filter((n) => !n.data.roles.includes('client_admin')).map((n) => n.slug);

const visibleForClientAdmin = filterNavForRoles(spokeNavVerify, ['client_admin']);
const visibleL1 = visibleForClientAdmin.filter((n) => Number(n.data?.level) === 1).map((n) => n.data?.label || n.name);

console.log('=== LIVE HUB has_role ===');
console.table(roleAssignments);
console.log('=== LIVE SPOKE L1 nav_item ===');
console.table(l1Items);
console.log('=== PARITY & /api/nav SIMULATION ===', {
  total_active_nav: spokeNavVerify.length,
  owner_or_admin_items: ownerItems.length,
  client_admin_items: clientAdminItems.length,
  missing_for_client_admin: missingForClientAdmin,
  nav_api_visible_total_for_client_admin: visibleForClientAdmin.length,
  nav_api_visible_l1_for_client_admin: visibleL1,
});
