#!/usr/bin/env node
// Additive, idempotent backfill ensuring every active CloudBaud nav_item in saas.entities
// has a non-empty data.landing_page (Policy: nav.every_item_requires_landing_page).
// Never overwrites an existing valid landing_page. Pass --verify for read-only verification.
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const APP_SLUG = 'cloudbaud';

function loadEnv() {
  const out = {};
  const envPath = path.resolve(process.cwd(), '.env');
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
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
  console.error('Missing Spoke service role configuration in .env');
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
    throw new Error(`saas ${method} ${relPath.split('?')[0]} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

function isValidLandingPage(val) {
  if (typeof val !== 'string') return false;
  const s = val.trim();
  return Boolean(s) && /^(\/|https?:\/\/)/i.test(s);
}

function computeCanonicalLandingPage(row, byNavKey) {
  const data = row?.data || {};
  const navKey = String(data.nav_key || row.slug || '');
  const slug = String(data.slug || row.slug || '').replace(/^\/+|\/+$/g, '');
  const level = Number(data.level || 1);

  if (navKey === 'hub_home' || navKey === 'app_home_portal' || navKey === 'l3_home_overview') {
    return '/collaboration';
  }
  if (navKey === 'hub_finance') {
    return '/collaboration/finance';
  }
  if (navKey === 'l3_ops_hr_directory') {
    return '/collaboration/directory';
  }

  // Check if inside Settings tree
  const ancestors = [];
  let cur = row;
  const seen = new Set();
  let inSettings = false;
  while (cur) {
    const key = String(cur.data?.nav_key || cur.slug || '');
    if (!key || seen.has(key)) break;
    seen.add(key);
    ancestors.unshift(cur);
    if (key === 'hub_settings' || cur.data?.slug === 'settings' || cur.data?.slug === '/settings') {
      inSettings = true;
    }
    const parentKey = cur.data?.parent_id || null;
    cur = parentKey ? byNavKey.get(String(parentKey)) : null;
  }

  if (inSettings) {
    if (navKey === 'hub_settings') return '/settings';
    if (navKey === 'settings_cat_general') return '/settings/profile';
    if (navKey === 'settings_cat_shell') return '/settings/navigation';
    if (navKey === 'settings_cat_admin') return '/settings/primitives';
    if (level === 3) return `/settings/${slug || 'profile'}`;
    if (level >= 4) {
      const parentBlade = byNavKey.get(String(data.parent_id || ''));
      const bladeSlug = String(parentBlade?.data?.slug || parentBlade?.slug || 'profile').replace(/^\/+|\/+$/g, '');
      return `/settings/${bladeSlug}/${slug || 'all'}`;
    }
    return '/settings';
  }

  const existingHref = String(data.href || '').trim();
  if (isValidLandingPage(existingHref)) {
    return existingHref;
  }

  const segments = [];
  for (const a of ancestors) {
    const seg = String(a.data?.slug || a.slug || '').replace(/^\/+|\/+$/g, '');
    if (seg && seg !== '/') segments.push(seg);
  }
  return segments.length > 0 ? `/collaboration/${segments.join('/')}` : '/collaboration';
}

const rows = await rest(
  `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&is_active=eq.true&select=id,slug,name,data`
);
const navRows = Array.isArray(rows) ? rows : [];
const byNavKey = new Map();
for (const r of navRows) {
  if (r.id) byNavKey.set(String(r.id), r);
  if (r.slug) byNavKey.set(String(r.slug), r);
  if (r.data?.nav_key) byNavKey.set(String(r.data.nav_key), r);
}

const missing = [];
for (const r of navRows) {
  const lp = r?.data?.landing_page;
  if (!isValidLandingPage(lp)) {
    missing.push({
      row: r,
      computed: computeCanonicalLandingPage(r, byNavKey),
    });
  }
}

console.log(`[CBDC-SPOKE] Active nav_item count=${navRows.length}, missing landing_page=${missing.length}`);

if (!VERIFY_ONLY && missing.length > 0) {
  const updatedIds = [];
  for (const { row, computed } of missing) {
    const nextData = {
      ...(row.data || {}),
      landing_page: computed,
    };
    await rest(`entities?id=eq.${encodeURIComponent(row.id)}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: {
        data: nextData,
        updated_at: new Date().toISOString(),
      },
    });
    updatedIds.push({ id: row.id, slug: row.slug, landing_page: computed });
    console.log(`  + Backfilled ${row.slug} (${row.name}) -> ${computed}`);
  }

  const digest = crypto
    .createHash('sha256')
    .update(JSON.stringify(updatedIds.map((u) => [u.id, u.landing_page]).sort()))
    .digest('hex')
    .slice(0, 16);
  const opKey = `cbdc-spoke:nav:backfill_landing_pages:${digest}`;
  const existingEv = await rest(
    `events?app_slug=eq.${APP_SLUG}&payload->>operation_key=eq.${encodeURIComponent(opKey)}&select=id&limit=1`
  );
  if (!Array.isArray(existingEv) || existingEv.length === 0) {
    await rest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: APP_SLUG,
        entity_type: 'app',
        entity_slug: APP_SLUG,
        event_type: 'nav.landing_pages_backfilled',
        actor: 'admin@cloudbaud.com',
        payload: {
          kind: 'nav_backfill',
          policy_type: 'nav.every_item_requires_landing_page',
          updated_count: updatedIds.length,
          items: updatedIds,
          operation_key: opKey,
          event_key: crypto.createHash('sha256').update(`${opKey}|${Date.now()}`).digest('hex'),
        },
      },
    });
  }
}

// Re-verify after backfill (or read-only in --verify mode)
const checkRows = await rest(
  `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&is_active=eq.true&select=id,slug,name,data`
);
const stillMissing = (Array.isArray(checkRows) ? checkRows : []).filter(
  (r) => !isValidLandingPage(r?.data?.landing_page)
);
if (stillMissing.length > 0) {
  console.error(
    `[CBDC-SPOKE] Verification failed: ${stillMissing.length} active nav_item(s) still missing landing_page:`,
    stillMissing.map((r) => `${r.slug} (${r.name})`)
  );
  process.exit(1);
}
console.log(`[CBDC-SPOKE] Verified all ${Array.isArray(checkRows) ? checkRows.length : 0} active nav_item rows have valid landing_page.`);
