#!/usr/bin/env node
// Applies 021 (Settings -> Company Profile nav blade) to live CBDC-SPOKE via PostgREST.
// Pass --verify to run read-only verification only. Never prints secret values.
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const APP_SLUG = 'cloudbaud';

function loadEnv() {
  const out = {};
  for (const line of fs.readFileSync(path.resolve(process.cwd(), '.env'), 'utf8').split(/\r?\n/)) {
    if (!/^[A-Z0-9_]+=/.test(line)) continue;
    const i = line.indexOf('=');
    out[line.slice(0, i)] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const env = loadEnv();
const SPOKE_URL = (env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').replace(/\/$/, '');
const SPOKE_KEY = env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '';
if (!SPOKE_URL || !SPOKE_KEY) {
  console.error('Missing SPOKE env vars');
  process.exit(2);
}

async function rest(relPath, { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: SPOKE_KEY,
    Authorization: `Bearer ${SPOKE_KEY}`,
    'Accept-Profile': 'saas',
  };
  if (body !== undefined || method === 'PATCH' || method === 'POST') {
    headers['Content-Profile'] = 'saas';
    headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;
  }
  const res = await fetch(`${SPOKE_URL}/rest/v1/${relPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${relPath.split('?')[0]} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const ROLES = ['app_admin', 'sys_admin', 'client_admin', 'architect'];

const NAV_NODES = [
  {
    entity_type: 'nav_item',
    slug: 'settings_blade_company',
    name: 'Company Profile',
    status: 'ACTIVE',
    is_active: true,
    data: {
      kind: 'left_nav_item',
      nav_key: 'settings_blade_company',
      slug: 'company',
      label: 'Company Profile',
      level: 3,
      rank: 15,
      roles: ROLES,
      parent_id: 'settings_cat_general',
      landing_page: '/settings/company',
    },
  },
  {
    entity_type: 'nav_item',
    slug: 'l4_set_comp_profile',
    name: 'Legal Entity',
    status: 'ACTIVE',
    is_active: true,
    data: {
      kind: 'filter_nav_item',
      nav_key: 'l4_set_comp_profile',
      slug: 'legal-entity',
      label: 'Legal Entity',
      level: 4,
      rank: 10,
      roles: ROLES,
      parent_id: 'settings_blade_company',
      landing_page: null,
    },
  },
  {
    entity_type: 'nav_item',
    slug: 'l4_set_comp_tax',
    name: 'Tax IDs (UBI & EIN)',
    status: 'ACTIVE',
    is_active: true,
    data: {
      kind: 'filter_nav_item',
      nav_key: 'l4_set_comp_tax',
      slug: 'tax-ids',
      label: 'Tax IDs (UBI & EIN)',
      level: 4,
      rank: 20,
      roles: ROLES,
      parent_id: 'settings_blade_company',
      landing_page: null,
    },
  },
  {
    entity_type: 'nav_item',
    slug: 'l4_set_comp_officers',
    name: 'Officers & Signatories',
    status: 'ACTIVE',
    is_active: true,
    data: {
      kind: 'filter_nav_item',
      nav_key: 'l4_set_comp_officers',
      slug: 'officers',
      label: 'Officers & Signatories',
      level: 4,
      rank: 30,
      roles: ROLES,
      parent_id: 'settings_blade_company',
      landing_page: null,
    },
  },
  {
    entity_type: 'nav_item',
    slug: 'l4_set_comp_entities',
    name: 'All Owned Entities',
    status: 'ACTIVE',
    is_active: true,
    data: {
      kind: 'filter_nav_item',
      nav_key: 'l4_set_comp_entities',
      slug: 'owned-entities',
      label: 'All Owned Entities',
      level: 4,
      rank: 40,
      roles: ROLES,
      parent_id: 'settings_blade_company',
      landing_page: null,
    },
  },
];

const NAV_SLUGS = NAV_NODES.map((n) => n.slug);

if (!VERIFY_ONLY) {
  const parentRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=eq.settings_cat_general&is_active=eq.true&select=id,slug`
  );
  const catGeneralId = parentRows?.[0]?.id;
  if (!catGeneralId) {
    throw new Error('Missing settings_cat_general nav_item in live CBDC-SPOKE saas.entities');
  }

  await rest('entities?on_conflict=app_slug,entity_type,slug', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: NAV_NODES.map((n) => ({
      app_slug: APP_SLUG,
      ...n,
      ...(n.data.parent_id === 'settings_cat_general' ? { parent_id: catGeneralId } : {}),
    })),
  });

  const seededRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=in.(${NAV_SLUGS.map((s) => encodeURIComponent(s)).join(',')})&select=id,slug,parent_id`
  );
  const idBySlug = new Map(seededRows.map((r) => [r.slug, r.id]));
  const bladeId = idBySlug.get('settings_blade_company');
  if (!bladeId) throw new Error('Failed to resolve settings_blade_company UUID');

  for (const childSlug of ['l4_set_comp_profile', 'l4_set_comp_tax', 'l4_set_comp_officers', 'l4_set_comp_entities']) {
    const childRow = seededRows.find((r) => r.slug === childSlug);
    if (childRow && childRow.parent_id !== bladeId) {
      await rest(`entities?id=eq.${encodeURIComponent(childRow.id)}&app_slug=eq.${APP_SLUG}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { parent_id: bladeId },
      });
    }
  }

  const relPayload = [
    [catGeneralId, bladeId, 'settings_cat_general', 'settings_blade_company', 3],
    [bladeId, idBySlug.get('l4_set_comp_profile'), 'settings_blade_company', 'l4_set_comp_profile', 4],
    [bladeId, idBySlug.get('l4_set_comp_tax'), 'settings_blade_company', 'l4_set_comp_tax', 4],
    [bladeId, idBySlug.get('l4_set_comp_officers'), 'settings_blade_company', 'l4_set_comp_officers', 4],
    [bladeId, idBySlug.get('l4_set_comp_entities'), 'settings_blade_company', 'l4_set_comp_entities', 4],
  ].map(([fromId, toId, parentKey, childKey, lvl]) => ({
    app_slug: APP_SLUG,
    from_entity_id: fromId,
    to_entity_id: toId,
    relationship_type: 'nav_contains',
    is_active: true,
    metadata: {
      kind: 'nav_contains',
      parent_nav_key: parentKey,
      child_nav_key: childKey,
      level: lvl,
      app_domain: 'cloudbaud.com',
    },
  }));

  await rest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: relPayload,
  });

  const opKey = crypto
    .createHash('md5')
    .update('cloudbaud|spoke|021_cbdc_spoke_company_profile_settings_nav|v1')
    .digest('hex');
  const existingEv = await rest(`events?app_slug=eq.${APP_SLUG}&payload->>operation_key=eq.${opKey}&select=id&limit=1`);
  if (!existingEv?.length) {
    await rest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: APP_SLUG,
        entity_id: bladeId,
        entity_type: 'nav_item',
        entity_slug: 'settings_blade_company',
        event_type: 'nav_seed.company_profile_blade_applied',
        actor: 'jish.nath@cloudbaud.com',
        payload: {
          operation_key: opKey,
          node_count: 5,
          parent_key: 'settings_cat_general',
          blade_slug: 'company',
        },
      },
    });
  }
  console.log('Seeded Settings -> Company Profile blade (5 nav nodes + 5 nav_contains rels) into live CBDC-SPOKE.');
}

// Verification
const [navRows, evRows] = await Promise.all([
  rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=in.(${NAV_SLUGS.map((s) => encodeURIComponent(s)).join(',')})&is_active=eq.true&select=id,slug,name,parent_id,data`
  ),
  rest(
    `events?app_slug=eq.${APP_SLUG}&entity_slug=eq.settings_blade_company&event_type=eq.nav_seed.company_profile_blade_applied&select=event_type,actor,payload,created_at`
  ),
]);

const nodeIds = navRows.map((r) => r.id);
const relRows = nodeIds.length
  ? await rest(
      `relationships?app_slug=eq.${APP_SLUG}&is_active=eq.true&relationship_type=eq.nav_contains&to_entity_id=in.(${nodeIds.join(',')})&select=from_entity_id,to_entity_id,metadata`
    )
  : [];

console.log('=== COMPANY PROFILE SETTINGS NAV ===');
console.table(
  navRows
    .map((r) => ({
      slug: r.slug,
      level: r.data?.level,
      rank: r.data?.rank,
      parent_key: r.data?.parent_id,
      has_parent_uuid: Boolean(r.parent_id),
      label: r.name,
    }))
    .sort((a, b) => a.level - b.level || a.rank - b.rank)
);
console.log('=== LIVE VERIFICATION SUMMARY ===', {
  nav_node_count: navRows.length,
  all_have_parent_uuid: navRows.every((r) => Boolean(r.parent_id)),
  nav_contains_rel_count: relRows.length,
  audit_event_count: evRows.length,
});
