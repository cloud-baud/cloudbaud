#!/usr/bin/env node
// Applies 023 (Engineering -> Backlog L2/L3/L4 nav subtree) to live CBDC-SPOKE via PostgREST.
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

const SPECS = [
  ['app_backlog', 'Backlog', 'backlog', 2, 15, 'hub_engineering', '/engineering/backlog', 'app_nav_item'],

  ['l3_backlog_items', 'Work Items', 'items', 3, 10, 'app_backlog', '/engineering/backlog/items', 'left_nav_item'],
  ['l4_backlog_items_all', 'All Items', 'all', 4, 10, 'l3_backlog_items', '/engineering/backlog/items', 'filter_nav_item'],
  ['l4_backlog_items_ready', 'Ready', 'ready', 4, 20, 'l3_backlog_items', '/engineering/backlog/items/ready', 'filter_nav_item'],
  ['l4_backlog_items_in_progress', 'In Progress', 'in-progress', 4, 30, 'l3_backlog_items', '/engineering/backlog/items/in-progress', 'filter_nav_item'],
  ['l4_backlog_items_blocked', 'Blocked', 'blocked', 4, 40, 'l3_backlog_items', '/engineering/backlog/items/blocked', 'filter_nav_item'],
  ['l4_backlog_items_done', 'Done', 'done', 4, 50, 'l3_backlog_items', '/engineering/backlog/items/done', 'filter_nav_item'],

  ['l3_backlog_sprints', 'Sprints', 'sprints', 3, 20, 'app_backlog', '/engineering/backlog/sprints', 'left_nav_item'],
  ['l4_backlog_sprints_active', 'Active Sprint', 'active', 4, 10, 'l3_backlog_sprints', '/engineering/backlog/sprints/active', 'filter_nav_item'],
  ['l4_backlog_sprints_upcoming', 'Upcoming', 'upcoming', 4, 20, 'l3_backlog_sprints', '/engineering/backlog/sprints/upcoming', 'filter_nav_item'],
  ['l4_backlog_sprints_completed', 'Completed', 'completed', 4, 30, 'l3_backlog_sprints', '/engineering/backlog/sprints/completed', 'filter_nav_item'],

  ['l3_backlog_epics', 'Epics & Milestones', 'epics', 3, 30, 'app_backlog', '/engineering/backlog/epics', 'left_nav_item'],
  ['l4_backlog_epics_all', 'All Epics', 'all', 4, 10, 'l3_backlog_epics', '/engineering/backlog/epics', 'filter_nav_item'],
  ['l4_backlog_epics_active', 'Active', 'active', 4, 20, 'l3_backlog_epics', '/engineering/backlog/epics/active', 'filter_nav_item'],
  ['l4_backlog_epics_completed', 'Completed', 'completed', 4, 30, 'l3_backlog_epics', '/engineering/backlog/epics/completed', 'filter_nav_item'],

  ['l3_backlog_bugs', 'Bugs & Issues', 'bugs', 3, 40, 'app_backlog', '/engineering/backlog/bugs', 'left_nav_item'],
  ['l4_backlog_bugs_open', 'Open', 'open', 4, 10, 'l3_backlog_bugs', '/engineering/backlog/bugs/open', 'filter_nav_item'],
  ['l4_backlog_bugs_critical', 'Critical', 'critical', 4, 20, 'l3_backlog_bugs', '/engineering/backlog/bugs/critical', 'filter_nav_item'],
  ['l4_backlog_bugs_resolved', 'Resolved', 'resolved', 4, 30, 'l3_backlog_bugs', '/engineering/backlog/bugs/resolved', 'filter_nav_item'],
];

const SLUGS = SPECS.map((s) => s[0]);

if (!VERIFY_ONLY) {
  const hubRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=eq.hub_engineering&is_active=eq.true&select=id,slug`
  );
  const hubEngId = hubRows?.[0]?.id;
  if (!hubEngId) throw new Error('Missing hub_engineering nav_item in live CBDC-SPOKE saas.entities');

  await rest('entities?on_conflict=app_slug,entity_type,slug', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: SPECS.map(([key, label, slug, level, rank, parentKey, landing, kind]) => ({
      app_slug: APP_SLUG,
      entity_type: 'nav_item',
      slug: key,
      name: label,
      status: 'ACTIVE',
      is_active: true,
      parent_id: parentKey === 'hub_engineering' ? hubEngId : null,
      data: {
        kind,
        nav_key: key,
        slug,
        label,
        level,
        rank,
        roles: ROLES,
        parent_id: parentKey,
        landing_page: landing,
      },
    })),
  });

  const seeded = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=in.(${SLUGS.map((s) => encodeURIComponent(s)).join(',')})&select=id,slug,parent_id`
  );
  const idBySlug = new Map(seeded.map((r) => [r.slug, r.id]));
  idBySlug.set('hub_engineering', hubEngId);

  for (const [key, , , , , parentKey] of SPECS) {
    const id = idBySlug.get(key);
    const parentId = idBySlug.get(parentKey);
    const cur = seeded.find((r) => r.slug === key);
    if (!id || !parentId) throw new Error(`Missing UUID for ${key} -> ${parentKey}`);
    if (cur.parent_id !== parentId) {
      await rest(`entities?id=eq.${encodeURIComponent(id)}&app_slug=eq.${APP_SLUG}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { parent_id: parentId },
      });
    }
  }

  const relPayload = SPECS.map(([key, , , level, , parentKey]) => ({
    app_slug: APP_SLUG,
    from_entity_id: idBySlug.get(parentKey),
    to_entity_id: idBySlug.get(key),
    relationship_type: 'nav_contains',
    is_active: true,
    metadata: {
      kind: 'nav_contains',
      parent_nav_key: parentKey,
      child_nav_key: key,
      level,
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
    .update('cloudbaud|spoke|023_cbdc_spoke_engineering_backlog_l2|v1')
    .digest('hex');
  const existingEv = await rest(`events?app_slug=eq.${APP_SLUG}&payload->>operation_key=eq.${opKey}&select=id&limit=1`);
  if (!existingEv?.length) {
    await rest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: APP_SLUG,
        entity_id: idBySlug.get('app_backlog'),
        entity_type: 'nav_item',
        entity_slug: 'app_backlog',
        event_type: 'nav_seed.engineering_backlog_l2_applied',
        actor: 'jish.nath@cloudbaud.com',
        payload: {
          operation_key: opKey,
          node_count: 19,
          parent_key: 'hub_engineering',
          l2_key: 'app_backlog',
        },
      },
    });
  }
  console.log('Seeded Engineering -> Backlog L2/L3/L4 nav subtree (19 nodes + 19 nav_contains rels) into live CBDC-SPOKE.');
}

// Verification
const [navRows, evRows] = await Promise.all([
  rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=in.(${SLUGS.map((s) => encodeURIComponent(s)).join(',')})&is_active=eq.true&select=id,slug,name,parent_id,data`
  ),
  rest(
    `events?app_slug=eq.${APP_SLUG}&entity_slug=eq.app_backlog&event_type=eq.nav_seed.engineering_backlog_l2_applied&select=event_type,actor,payload,created_at`
  ),
]);

const nodeIds = navRows.map((r) => r.id);
const relRows = nodeIds.length
  ? await rest(
      `relationships?app_slug=eq.${APP_SLUG}&is_active=eq.true&relationship_type=eq.nav_contains&to_entity_id=in.(${nodeIds.join(',')})&select=from_entity_id,to_entity_id,metadata`
    )
  : [];

console.log('=== ENGINEERING -> BACKLOG NAV ===');
console.table(
  navRows
    .map((r) => ({
      slug: r.slug,
      level: r.data?.level,
      rank: r.data?.rank,
      parent_key: r.data?.parent_id,
      has_parent_uuid: Boolean(r.parent_id),
      landing_page: r.data?.landing_page,
    }))
    .sort((a, b) => a.level - b.level || a.rank - b.rank || a.slug.localeCompare(b.slug))
);
console.log('=== LIVE VERIFICATION SUMMARY ===', {
  nav_node_count: navRows.length,
  all_have_parent_uuid: navRows.every((r) => Boolean(r.parent_id)),
  nav_contains_rel_count: relRows.length,
  audit_event_count: evRows.length,
});
