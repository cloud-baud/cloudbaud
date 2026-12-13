#!/usr/bin/env node
/**
 * Applies 029 (SC Cont Education L3-only 'Collaboration Workspace' label and
 * 3 L2 orchestration portal nav_items under hub_home) to live CBDC-SPOKE via PostgREST.
 *
 * Pass --verify to run read-only verification only. Never prints secret values.
 * Usage: node supabase/scripts/apply-sc-l2-portals-live.mjs [--verify]
 */
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const APP_SLUG = 'cloudbaud';
const WORKSPACE_SLUG = 'sc-cont-education';
const PARENT_SLUG = 'hub_home';
const OP_KEY = crypto
  .createHash('md5')
  .update('cloudbaud|spoke|029_cbdc_spoke_sc_l2_portals_and_l3_label|v1')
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
  if (!res.ok) {
    throw new Error(`${method} ${relPath.split('?')[0]} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

const PORTAL_NAV_NODES = [
  {
    slug: 'l2_sc_portal_seattle_technical',
    name: 'seattle-technical.com',
    data: {
      kind: 'app_nav_item',
      nav_key: 'l2_sc_portal_seattle_technical',
      slug: 'portal-seattle-technical',
      label: 'seattle-technical.com',
      level: 2,
      rank: 20,
      roles: ['app_admin', 'sys_admin', 'client_admin', 'architect'],
      parent_id: PARENT_SLUG,
      landing_page: 'https://seattle-technical.com',
      external_url: 'https://seattle-technical.com',
      open_in_new_tab: true,
      pin_in_l2_all_domains: true,
      portal_role: 'SeaTec LMS & Student Labs',
      visible_in_workspaces: ['sc-cont-education', 'sc-bootcamp'],
    },
  },
  {
    slug: 'l2_sc_portal_usjobs',
    name: 'usjobs.site',
    data: {
      kind: 'app_nav_item',
      nav_key: 'l2_sc_portal_usjobs',
      slug: 'portal-usjobs',
      label: 'usjobs.site',
      level: 2,
      rank: 30,
      roles: ['app_admin', 'sys_admin', 'client_admin', 'architect'],
      parent_id: PARENT_SLUG,
      landing_page: 'https://usjobs.site',
      external_url: 'https://usjobs.site',
      open_in_new_tab: true,
      pin_in_l2_all_domains: true,
      portal_role: 'Student Portfolios & Application Tracking',
      visible_in_workspaces: ['sc-cont-education', 'sc-bootcamp'],
    },
  },
  {
    slug: 'l2_sc_portal_scc_ce',
    name: 'Seattle Central Continuing Ed',
    data: {
      kind: 'app_nav_item',
      nav_key: 'l2_sc_portal_scc_ce',
      slug: 'portal-scc-ce',
      label: 'Seattle Central Continuing Ed',
      level: 2,
      rank: 40,
      roles: ['app_admin', 'sys_admin', 'client_admin', 'architect'],
      parent_id: PARENT_SLUG,
      landing_page: 'https://ce.seattlecentral.edu/',
      external_url: 'https://ce.seattlecentral.edu/',
      open_in_new_tab: true,
      pin_in_l2_all_domains: true,
      portal_role: 'Seattle Central College Continuing Education',
      visible_in_workspaces: ['sc-cont-education', 'sc-bootcamp'],
    },
  },
];

async function verify() {
  const wsRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.workspace&slug=eq.${WORKSPACE_SLUG}&select=id,slug,name,status,is_active,data`
  );
  const ws = wsRows?.[0] || null;
  const portalSlugs = PORTAL_NAV_NODES.map((n) => n.slug);
  const navRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=in.(${[PARENT_SLUG, ...portalSlugs].join(',')})&select=id,slug,name,status,is_active,parent_id,data`
  );
  const parent = (navRows || []).find((r) => r.slug === PARENT_SLUG);
  const portals = (navRows || []).filter((r) => portalSlugs.includes(r.slug));
  let rels = [];
  if (parent && portals.length > 0) {
    rels = await rest(
      `relationships?app_slug=eq.${APP_SLUG}&from_entity_id=eq.${encodeURIComponent(parent.id)}&relationship_type=eq.nav_contains&to_entity_id=in.(${portals.map((p) => p.id).join(',')})&select=id,from_entity_id,to_entity_id,relationship_type,is_active,metadata`
    );
  }

  console.log('Verification Summary:');
  console.log('- Workspace:', ws ? {
    slug: ws.slug,
    name: ws.name,
    is_active: ws.is_active,
    l3_label: ws.data?.l3_label,
    preserved_keys: Object.keys(ws.data || {}),
  } : 'MISSING');
  console.log('- Parent hub_home:', parent ? { id: parent.id, slug: parent.slug, is_active: parent.is_active } : 'MISSING');
  console.log('- L2 Portal nav_items (' + portals.length + '/' + portalSlugs.length + '):');
  for (const p of portals) {
    console.log('  *', p.slug, '| label:', p.data?.label, '| href:', p.data?.landing_page, '| parent_id_uuid_match:', p.parent_id === parent?.id, '| active:', p.is_active, '| ws:', p.data?.visible_in_workspaces);
  }
  console.log('- nav_contains relationships (' + (rels || []).length + '/' + portalSlugs.length + '):');
  for (const r of rels || []) {
    console.log('  *', r.metadata?.child_nav_key, '| active:', r.is_active);
  }
}

async function apply() {
  const wsRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.workspace&slug=eq.${WORKSPACE_SLUG}&select=id,slug,name,data&limit=1`
  );
  const ws = wsRows?.[0];
  if (!ws) {
    throw new Error(`Workspace "${WORKSPACE_SLUG}" not found in saas.entities`);
  }

  const mergedWsData = {
    ...(ws.data && typeof ws.data === 'object' ? ws.data : {}),
    l3_label: 'Collaboration Workspace',
  };
  await rest(`entities?id=eq.${encodeURIComponent(ws.id)}`, {
    method: 'PATCH',
    prefer: 'return=minimal',
    body: { data: mergedWsData },
  });

  await rest('entities?on_conflict=app_slug,entity_type,slug', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: PORTAL_NAV_NODES.map((node) => ({
      app_slug: APP_SLUG,
      entity_type: 'nav_item',
      slug: node.slug,
      name: node.name,
      status: 'ACTIVE',
      is_active: true,
      data: node.data,
    })),
  });

  const portalSlugs = PORTAL_NAV_NODES.map((n) => n.slug);
  const navRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&is_active=eq.true&slug=in.(${[PARENT_SLUG, ...portalSlugs].join(',')})&select=id,slug,parent_id`
  );
  const bySlug = new Map((navRows || []).map((r) => [r.slug, r]));
  const parent = bySlug.get(PARENT_SLUG);
  if (!parent) {
    throw new Error(`Parent nav_item "${PARENT_SLUG}" not found in saas.entities`);
  }

  const relRows = [];
  for (const slug of portalSlugs) {
    const child = bySlug.get(slug);
    if (!child) continue;
    if (child.parent_id !== parent.id) {
      await rest(`entities?id=eq.${encodeURIComponent(child.id)}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { parent_id: parent.id },
      });
    }
    relRows.push({
      app_slug: APP_SLUG,
      from_entity_id: parent.id,
      to_entity_id: child.id,
      relationship_type: 'nav_contains',
      is_active: true,
      metadata: {
        kind: 'nav_contains',
        parent_nav_key: PARENT_SLUG,
        child_nav_key: slug,
        level: 2,
        app_domain: 'cloudbaud.com',
      },
    });
  }

  if (relRows.length > 0) {
    await rest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: relRows,
    });
  }

  const existingEvents = await rest(
    `events?app_slug=eq.${APP_SLUG}&payload->>operation_key=eq.${OP_KEY}&select=id&limit=1`
  );
  if (!existingEvents || existingEvents.length === 0) {
    await rest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: APP_SLUG,
        entity_id: ws.id,
        entity_type: 'workspace',
        entity_slug: WORKSPACE_SLUG,
        event_type: 'nav_seed.sc_l2_portals_and_l3_label_applied',
        actor: 'jish.nath@cloudbaud.com',
        payload: {
          operation_key: OP_KEY,
          l3_label: 'Collaboration Workspace',
          portals: portalSlugs,
          timestamp: new Date().toISOString(),
        },
      },
    });
  }

  console.log('Applied 029 SC L2 portals and L3 label successfully.');
}

if (VERIFY_ONLY) {
  await verify();
} else {
  await apply();
  await verify();
}
