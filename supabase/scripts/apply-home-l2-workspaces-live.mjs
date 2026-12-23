#!/usr/bin/env node
/**
 * Applies 031 (Home-only L2 nav_items under hub_home: RealWize Workspace,
 * Mergers360, LegalBench, NRIEssentials, Seattle-Tech, Rudraja; plus Seattle-Tech
 * under hub_engineering) to live CBDC-SPOKE via PostgREST.
 *
 * Pass --verify to run read-only verification only. Never prints secret values.
 * Usage: node supabase/scripts/apply-home-l2-workspaces-live.mjs [--verify]
 */
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const APP_SLUG = 'cloudbaud';
const HOME_PARENT_SLUG = 'hub_home';
const ENG_PARENT_SLUG = 'hub_engineering';
const PARENT_SLUGS = [HOME_PARENT_SLUG, ENG_PARENT_SLUG];
const OP_KEY = crypto
  .createHash('md5')
  .update('cloudbaud|spoke|031_cbdc_spoke_home_l2_workspaces|v3')
  .digest('hex');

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
  process.exit(2);
}

async function rest(relPath, { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: SPOKE_KEY,
    'Accept-Profile': 'saas',
  };
  if (!SPOKE_KEY.startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${SPOKE_KEY}`;
  }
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
  if (!res.ok) {
    throw new Error(`${method} ${relPath.split('?')[0]} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

function stableStringify(val) {
  if (Array.isArray(val)) return `[${val.map(stableStringify).join(',')}]`;
  if (val && typeof val === 'object') {
    return `{${Object.keys(val)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(val[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(val);
}

const HIDDEN_WORKSPACES = ['sc-cont-education', 'sc-bootcamp', 'wtw-ai-architect'];
const ALLOWED_ROLES = ['app_admin', 'sys_admin', 'client_admin', 'architect'];

const HOME_L2_NODES = [
  {
    slug: 'app_home_realwize',
    name: 'RealWize Workspace',
    data: {
      kind: 'app_nav_item',
      nav_key: 'app_home_realwize',
      slug: 'realwize',
      label: 'RealWize Workspace',
      level: 2,
      rank: 20,
      l2_align: 'right',
      roles: ALLOWED_ROLES,
      parent_id: HOME_PARENT_SLUG,
      landing_page: '/home/realwize',
      home_only: true,
      hidden_in_workspaces: HIDDEN_WORKSPACES,
    },
  },
  {
    slug: 'app_home_mergers360',
    name: 'Mergers360',
    data: {
      kind: 'app_nav_item',
      nav_key: 'app_home_mergers360',
      slug: 'mergers360',
      label: 'Mergers360',
      level: 2,
      rank: 30,
      l2_align: 'right',
      roles: ALLOWED_ROLES,
      parent_id: HOME_PARENT_SLUG,
      landing_page: '/home/mergers360',
      home_only: true,
      hidden_in_workspaces: HIDDEN_WORKSPACES,
    },
  },
  {
    slug: 'app_home_legalbench',
    name: 'LegalBench',
    data: {
      kind: 'app_nav_item',
      nav_key: 'app_home_legalbench',
      slug: 'legalbench',
      label: 'LegalBench',
      level: 2,
      rank: 40,
      l2_align: 'right',
      roles: ALLOWED_ROLES,
      parent_id: HOME_PARENT_SLUG,
      landing_page: '/home/legalbench',
      home_only: true,
      hidden_in_workspaces: HIDDEN_WORKSPACES,
    },
  },
  {
    slug: 'app_home_nriessentials',
    name: 'NRIEssentials',
    data: {
      kind: 'app_nav_item',
      nav_key: 'app_home_nriessentials',
      slug: 'nriessentials',
      label: 'NRIEssentials',
      level: 2,
      rank: 50,
      l2_align: 'right',
      roles: ALLOWED_ROLES,
      parent_id: HOME_PARENT_SLUG,
      landing_page: '/home/nriessentials',
      home_only: true,
      hidden_in_workspaces: HIDDEN_WORKSPACES,
    },
  },
  {
    slug: 'app_home_seattle_tech',
    name: 'Seattle-Tech',
    data: {
      kind: 'app_nav_item',
      nav_key: 'app_home_seattle_tech',
      slug: 'seattle-tech',
      label: 'Seattle-Tech',
      level: 2,
      rank: 55,
      l2_align: 'right',
      roles: ALLOWED_ROLES,
      parent_id: HOME_PARENT_SLUG,
      landing_page: '/home/seattle-tech',
      home_only: true,
      app_group: 'business',
      hidden_in_workspaces: HIDDEN_WORKSPACES,
    },
  },
  {
    slug: 'app_home_rb',
    name: 'Rudraja',
    data: {
      kind: 'app_nav_item',
      nav_key: 'app_home_rb',
      slug: 'rb',
      label: 'Rudraja',
      level: 2,
      rank: 90,
      l2_align: 'right',
      app_group: 'individual',
      roles: ALLOWED_ROLES,
      parent_id: HOME_PARENT_SLUG,
      landing_page: '/home/rb',
      home_only: true,
      hidden_in_workspaces: HIDDEN_WORKSPACES,
    },
  },
  {
    slug: 'app_eng_seattle_tech',
    name: 'Seattle-Tech',
    data: {
      kind: 'app_nav_item',
      nav_key: 'app_eng_seattle_tech',
      slug: 'seattle-tech',
      label: 'Seattle-Tech',
      level: 2,
      rank: 40,
      roles: ALLOWED_ROLES,
      parent_id: ENG_PARENT_SLUG,
      landing_page: '/engineering/seattle-tech',
      home_only: true,
      app_group: 'business',
      hidden_in_workspaces: HIDDEN_WORKSPACES,
    },
  },
];

async function verify() {
  const itemSlugs = HOME_L2_NODES.map((n) => n.slug);
  const navRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=in.(${[...PARENT_SLUGS, ...itemSlugs].join(',')})&select=id,slug,name,status,is_active,parent_id,data`
  );
  const parentBySlug = new Map(
    PARENT_SLUGS.map((s) => [s, (navRows || []).find((r) => r.slug === s)])
  );

  let rels = [];
  const parentIds = PARENT_SLUGS.map((s) => parentBySlug.get(s)?.id).filter(Boolean);
  const itemRows = (navRows || []).filter((r) => itemSlugs.includes(r.slug));
  if (parentIds.length > 0 && itemRows.length > 0) {
    rels = await rest(
      `relationships?app_slug=eq.${APP_SLUG}&from_entity_id=in.(${parentIds.join(',')})&relationship_type=eq.nav_contains&to_entity_id=in.(${itemRows.map((i) => i.id).join(',')})&select=id,from_entity_id,to_entity_id,relationship_type,is_active,metadata`
    );
  }

  console.log('Verification Summary:');
  for (const pSlug of PARENT_SLUGS) {
    const parent = parentBySlug.get(pSlug);
    console.log(
      `- Parent ${pSlug}:`,
      parent ? { id: parent.id, slug: parent.slug, is_active: parent.is_active } : 'MISSING'
    );
    const expectedForParent = HOME_L2_NODES.filter((n) => n.data.parent_id === pSlug);
    const items = itemRows
      .filter((r) => r.data?.parent_id === pSlug)
      .sort((a, b) => Number(a.data?.rank ?? 100) - Number(b.data?.rank ?? 100));
    console.log(`- ${pSlug} L2 nav_items (${items.length}/${expectedForParent.length}):`);
    for (const item of items) {
      console.log(
        '  *',
        item.slug,
        '| label:',
        item.data?.label,
        '| level:',
        item.data?.level,
        '| rank:',
        item.data?.rank,
        '| l2_align:',
        item.data?.l2_align || null,
        '| app_group:',
        item.data?.app_group || null,
        '| landing_page:',
        item.data?.landing_page,
        '| home_only:',
        item.data?.home_only,
        '| parent_id_uuid_match:',
        item.parent_id === parent?.id,
        '| active:',
        item.is_active
      );
    }
  }
  console.log(`- nav_contains relationships (${(rels || []).length}/${itemSlugs.length}):`);
  for (const r of rels || []) {
    console.log('  *', r.metadata?.parent_nav_key, '->', r.metadata?.child_nav_key, '| active:', r.is_active);
  }
}

async function apply() {
  const itemSlugs = HOME_L2_NODES.map((n) => n.slug);
  const existingRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=in.(${[...PARENT_SLUGS, ...itemSlugs].join(',')})&select=id,slug,name,status,is_active,parent_id,data`
  );
  const bySlug = new Map((existingRows || []).map((r) => [r.slug, r]));
  const parentBySlug = new Map();
  for (const pSlug of PARENT_SLUGS) {
    const parent = bySlug.get(pSlug);
    if (!parent) {
      throw new Error(`Parent nav_item "${pSlug}" not found in saas.entities`);
    }
    parentBySlug.set(pSlug, parent);
  }

  // Conflict check: fail cleanly if an unrelated existing row already occupies any target slug
  for (const node of HOME_L2_NODES) {
    const existing = bySlug.get(node.slug);
    const expectedParentSlug = node.data.parent_id;
    if (existing && existing.data?.parent_id && existing.data.parent_id !== expectedParentSlug) {
      throw new Error(
        `Conflicting existing nav_item "${node.slug}" has parent_id="${existing.data.parent_id}" instead of "${expectedParentSlug}"`
      );
    }
  }

  // Respect data.no_noop_writes_and_create_update_semantics: only write rows that are new or changed
  const rowsToUpsert = [];
  for (const node of HOME_L2_NODES) {
    const existing = bySlug.get(node.slug);
    const parent = parentBySlug.get(node.data.parent_id);
    const needsUpsert =
      !existing ||
      existing.name !== node.name ||
      existing.status !== 'ACTIVE' ||
      existing.is_active !== true ||
      existing.parent_id !== parent.id ||
      stableStringify(existing.data || {}) !== stableStringify(node.data);

    if (needsUpsert) {
      rowsToUpsert.push({
        app_slug: APP_SLUG,
        entity_type: 'nav_item',
        slug: node.slug,
        name: node.name,
        status: 'ACTIVE',
        is_active: true,
        parent_id: parent.id,
        data: node.data,
      });
    }
  }

  if (rowsToUpsert.length > 0) {
    await rest('entities?on_conflict=app_slug,entity_type,slug', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: rowsToUpsert,
    });
  }

  const postRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&is_active=eq.true&slug=in.(${itemSlugs.join(',')})&select=id,slug,parent_id`
  );
  const childBySlug = new Map((postRows || []).map((r) => [r.slug, r]));

  for (const node of HOME_L2_NODES) {
    const child = childBySlug.get(node.slug);
    const parent = parentBySlug.get(node.data.parent_id);
    if (!child || !parent) continue;
    if (child.parent_id !== parent.id) {
      await rest(`entities?id=eq.${encodeURIComponent(child.id)}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { parent_id: parent.id },
      });
    }
  }

  const parentIds = PARENT_SLUGS.map((s) => parentBySlug.get(s).id);
  const childIds = itemSlugs.map((s) => childBySlug.get(s)?.id).filter(Boolean);
  const existingRels =
    childIds.length > 0
      ? await rest(
          `relationships?app_slug=eq.${APP_SLUG}&from_entity_id=in.(${parentIds.join(',')})&relationship_type=eq.nav_contains&to_entity_id=in.(${childIds.join(',')})&select=id,from_entity_id,to_entity_id,is_active,metadata`
        )
      : [];
  const relByPair = new Map((existingRels || []).map((r) => [`${r.from_entity_id}|${r.to_entity_id}`, r]));

  const relRowsToUpsert = [];
  for (const node of HOME_L2_NODES) {
    const child = childBySlug.get(node.slug);
    const parent = parentBySlug.get(node.data.parent_id);
    if (!child || !parent) continue;
    const expectedMeta = {
      kind: 'nav_contains',
      parent_nav_key: node.data.parent_id,
      child_nav_key: node.slug,
      level: 2,
      app_domain: 'cloudbaud.com',
    };
    const existingRel = relByPair.get(`${parent.id}|${child.id}`);
    const needsRelUpsert =
      !existingRel ||
      existingRel.is_active !== true ||
      stableStringify(existingRel.metadata || {}) !== stableStringify(expectedMeta);

    if (needsRelUpsert) {
      relRowsToUpsert.push({
        app_slug: APP_SLUG,
        from_entity_id: parent.id,
        to_entity_id: child.id,
        relationship_type: 'nav_contains',
        is_active: true,
        metadata: expectedMeta,
      });
    }
  }

  if (relRowsToUpsert.length > 0) {
    await rest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: relRowsToUpsert,
    });
  }

  const homeParent = parentBySlug.get(HOME_PARENT_SLUG);
  const existingEvents = await rest(
    `events?app_slug=eq.${APP_SLUG}&payload->>operation_key=eq.${OP_KEY}&select=id&limit=1`
  );
  if (!existingEvents || existingEvents.length === 0) {
    await rest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: APP_SLUG,
        entity_id: homeParent.id,
        entity_type: 'nav_item',
        entity_slug: HOME_PARENT_SLUG,
        event_type: 'nav_seed.home_l2_workspaces_applied',
        actor: 'jish.nath@cloudbaud.com',
        payload: {
          operation_key: OP_KEY,
          parent_nav_keys: PARENT_SLUGS,
          items: itemSlugs,
          timestamp: new Date().toISOString(),
        },
      },
    });
  }

  console.log(
    `Applied 031 L2 workspaces (upserted entities: ${rowsToUpsert.length}, relationships: ${relRowsToUpsert.length}).`
  );
}

if (VERIFY_ONLY) {
  await verify();
} else {
  await apply();
  await verify();
}
