#!/usr/bin/env node
// Applies 023 (Settings -> Integrations -> Communication Channels nav blade) to live CBDC-SPOKE via PostgREST.
// Pass --verify to run read-only verification only. Never prints secret values.
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const APP_SLUG = 'cloudbaud';
const OP_SEED = 'cloudbaud|spoke|023_cbdc_spoke_communication_channels_settings_nav|v1';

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
  const headers = { apikey: SPOKE_KEY, Authorization: `Bearer ${SPOKE_KEY}`, 'Accept-Profile': 'saas' };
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

const ROLES = ['app_admin', 'sys_admin'];

function node(slug, name, kind, level, rank, parentKey, extra = {}) {
  return {
    entity_type: 'nav_item',
    slug,
    name,
    status: 'ACTIVE',
    is_active: true,
    data: { kind, nav_key: slug, label: name, level, rank, roles: ROLES, parent_id: parentKey, landing_page: null, ...extra },
  };
}

const NAV_NODES = [
  node('settings_cat_integrations', 'Integrations', 'app_nav_item', 2, 25, 'hub_settings', { slug: 'integrations' }),
  node('settings_blade_channels', 'Communication Channels', 'left_nav_item', 3, 10, 'settings_cat_integrations', {
    slug: 'channels',
    landing_page: '/settings/channels',
  }),
  node('l4_set_chan_email', 'Email', 'filter_nav_item', 4, 10, 'settings_blade_channels', { slug: 'email' }),
  node('l4_set_chan_sms', 'SMS', 'filter_nav_item', 4, 20, 'settings_blade_channels', { slug: 'sms' }),
  node('l4_set_chan_whatsapp', 'WhatsApp', 'filter_nav_item', 4, 30, 'settings_blade_channels', { slug: 'whatsapp' }),
  node('l4_set_chan_slack', 'Slack', 'filter_nav_item', 4, 40, 'settings_blade_channels', { slug: 'slack' }),
  node('l4_set_chan_telegram', 'Telegram', 'filter_nav_item', 4, 50, 'settings_blade_channels', { slug: 'telegram' }),
];
const NAV_SLUGS = NAV_NODES.map((n) => n.slug);

if (!VERIFY_ONLY) {
  const rootRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=eq.hub_settings&is_active=eq.true&select=id,slug`
  );
  const rootId = rootRows?.[0]?.id;
  if (!rootId) throw new Error('Missing hub_settings nav_item in live CBDC-SPOKE saas.entities');

  // 1. Upsert nodes (parent UUIDs patched after we know them)
  await rest('entities?on_conflict=app_slug,entity_type,slug', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: NAV_NODES.map((n) => ({ app_slug: APP_SLUG, ...n })),
  });

  const seeded = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=in.(${NAV_SLUGS.join(',')})&select=id,slug,parent_id`
  );
  const idBySlug = new Map([['hub_settings', rootId], ...seeded.map((r) => [r.slug, r.id])]);

  // 2. parent_id wiring
  for (const n of NAV_NODES) {
    const row = seeded.find((r) => r.slug === n.slug);
    const parentId = idBySlug.get(n.data.parent_id);
    if (!row || !parentId) throw new Error(`Failed to resolve UUIDs for ${n.slug}`);
    if (row.parent_id !== parentId) {
      await rest(`entities?id=eq.${encodeURIComponent(row.id)}&app_slug=eq.${APP_SLUG}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { parent_id: parentId },
      });
    }
  }

  // 3. nav_contains relationships
  await rest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: NAV_NODES.map((n) => ({
      app_slug: APP_SLUG,
      from_entity_id: idBySlug.get(n.data.parent_id),
      to_entity_id: idBySlug.get(n.slug),
      relationship_type: 'nav_contains',
      is_active: true,
      metadata: {
        kind: 'nav_contains',
        parent_nav_key: n.data.parent_id,
        child_nav_key: n.slug,
        level: n.data.level,
        app_domain: 'cloudbaud.com',
      },
    })),
  });

  // 4. Idempotent audit event
  const opKey = crypto.createHash('md5').update(OP_SEED).digest('hex');
  const existingEv = await rest(`events?app_slug=eq.${APP_SLUG}&payload->>operation_key=eq.${opKey}&select=id&limit=1`);
  if (!existingEv?.length) {
    await rest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: APP_SLUG,
        entity_id: idBySlug.get('settings_blade_channels'),
        entity_type: 'nav_item',
        entity_slug: 'settings_blade_channels',
        event_type: 'nav_seed.communication_channels_blade_applied',
        actor: 'jish.nath@cloudbaud.com',
        payload: { operation_key: opKey, node_count: NAV_NODES.length, parent_key: 'hub_settings', blade_slug: 'channels' },
      },
    });
  }
  console.log(`Seeded Settings -> Integrations -> Communication Channels (${NAV_NODES.length} nav nodes) into live CBDC-SPOKE.`);
}

// Verification
const [navRows, evRows] = await Promise.all([
  rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=in.(${NAV_SLUGS.join(',')})&is_active=eq.true&select=id,slug,name,parent_id,data`
  ),
  rest(
    `events?app_slug=eq.${APP_SLUG}&entity_slug=eq.settings_blade_channels&event_type=eq.nav_seed.communication_channels_blade_applied&select=event_type,created_at`
  ),
]);
const nodeIds = navRows.map((r) => r.id);
const relRows = nodeIds.length
  ? await rest(
      `relationships?app_slug=eq.${APP_SLUG}&is_active=eq.true&relationship_type=eq.nav_contains&to_entity_id=in.(${nodeIds.join(',')})&select=from_entity_id,to_entity_id`
    )
  : [];

console.log('=== COMMUNICATION CHANNELS SETTINGS NAV ===');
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
