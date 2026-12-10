/**
 * Applies Partner Network L3 + L4 under Operations -> HR & People (ops_hr)
 * to live CBDC-SPOKE via PostgREST (saas schema, additive-only).
 *
 * Usage: node supabase/scripts/apply-hr-partner-network-live.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

function loadEnv(envPath) {
  const out = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq === -1) continue;
    out[t.slice(0, eq).trim()] = t.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const env = loadEnv(path.resolve(process.cwd(), '.env'));
const SPOKE_URL = (env.CLOUDBAUD_SUPABASE_SPOKE_URL || env.VITE_CLOUDBAUD_SUPABASE_SPOKE_URL || '').replace(/\/$/, '');
const SPOKE_KEY = env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '';
if (!SPOKE_URL || !SPOKE_KEY) {
  console.error('Missing CBDC Spoke URL or service role key in .env');
  process.exit(1);
}

const APP_SLUG = 'cloudbaud';
const ROLES = ['app_admin', 'sys_admin', 'client_admin'];

async function rest(pathname, { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: SPOKE_KEY,
    Authorization: `Bearer ${SPOKE_KEY}`,
    'Accept-Profile': 'saas',
    'Content-Profile': 'saas',
    'Content-Type': 'application/json',
  };
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${SPOKE_URL}/rest/v1/${pathname}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${pathname} -> ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

const node = (slug, label, routeSlug, level, rank, parent_id, landing_page) => ({
  slug,
  name: label,
  data: {
    kind: level === 3 ? 'left_nav_item' : 'filter_nav_item',
    nav_key: slug,
    slug: routeSlug,
    label,
    level,
    rank,
    roles: ROLES,
    parent_id,
    landing_page,
  },
});

const NODES = [
  node('l3_ops_hr_partner_network', 'Partner Network',       'partner-network', 3, 45, 'ops_hr',                    '/operations/hr/partner-network'),
  node('l4_ops_hr_pn_all',          'All Partners',          'all',             4, 10, 'l3_ops_hr_partner_network', '/operations/hr/partner-network'),
  node('l4_ops_hr_pn_orgs',         'Partner Organizations', 'organizations',   4, 20, 'l3_ops_hr_partner_network', '/operations/hr/partner-network/organizations'),
  node('l4_ops_hr_pn_contacts',     'Partner Contacts',      'contacts',        4, 30, 'l3_ops_hr_partner_network', '/operations/hr/partner-network/contacts'),
];

await rest('entities?on_conflict=app_slug,entity_type,slug', {
  method: 'POST',
  prefer: 'resolution=merge-duplicates,return=minimal',
  body: NODES.map((n) => ({
    app_slug: APP_SLUG,
    entity_type: 'nav_item',
    slug: n.slug,
    name: n.name,
    status: 'ACTIVE',
    is_active: true,
    data: n.data,
  })),
});

const allNav = await rest(`entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&is_active=eq.true&select=id,slug,name,parent_id,data`);
const bySlug = new Map(allNav.map((r) => [r.slug, r]));

for (const n of NODES) {
  const child = bySlug.get(n.slug);
  const parent = bySlug.get(n.data.parent_id);
  if (child && parent && child.parent_id !== parent.id) {
    await rest(`entities?id=eq.${encodeURIComponent(child.id)}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: { parent_id: parent.id },
    });
  }
}

const relRows = [];
for (const n of NODES) {
  const child = bySlug.get(n.slug);
  const parent = bySlug.get(n.data.parent_id);
  if (child && parent) {
    relRows.push({
      app_slug: APP_SLUG,
      from_entity_id: parent.id,
      to_entity_id: child.id,
      relationship_type: 'nav_contains',
      is_active: true,
      metadata: { kind: 'nav_contains', parent_nav_key: parent.slug, child_nav_key: child.slug, level: n.data.level },
    });
  }
}
await rest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
  method: 'POST',
  prefer: 'resolution=merge-duplicates,return=minimal',
  body: relRows,
});

const verified = await rest(`entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&is_active=eq.true&select=slug,name,data`);
const hrL3 = verified
  .filter((r) => r.data?.level === 3 && r.data?.parent_id === 'ops_hr')
  .sort((a, b) => (a.data?.rank || 0) - (b.data?.rank || 0));

console.log('=== L3 under ops_hr (HR & People) ===');
for (const l3 of hrL3) {
  const l4s = verified
    .filter((r) => r.data?.level === 4 && r.data?.parent_id === l3.slug)
    .sort((a, b) => (a.data?.rank || 0) - (b.data?.rank || 0));
  console.log(`  L3 [${l3.data?.rank}] ${l3.name} (${l3.slug}) -> L4: ${JSON.stringify(l4s.map((x) => x.name))}`);
}
