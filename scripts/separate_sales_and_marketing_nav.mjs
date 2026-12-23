#!/usr/bin/env node
/**
 * Idempotent migration script to separate Sales from Marketing at L1 in CBDC Spoke.
 *
 *   Before:
 *     L1 hub_sales ("Sales & Marketing", rank 40)
 *       ├── L2 app_sales (rank 10)
 *       ├── L2 app_marketing (rank 20)
 *       └── L2 app_crm (rank 30)
 *
 *   After:
 *     L1 hub_sales ("Sales", rank 40)
 *       ├── L2 app_sales (rank 10)
 *       └── L2 app_crm (rank 20)
 *     L1 hub_marketing ("Marketing", rank 45)
 *       └── L2 app_marketing (rank 10)
 *
 * All existing routes (/sales-marketing/...) and child L3/L4 nav_items are preserved.
 *
 * Usage:
 *   node scripts/separate_sales_and_marketing_nav.mjs --dry-run
 *   node scripts/separate_sales_and_marketing_nav.mjs --apply
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const applyMode = process.argv.includes('--apply');
const APP_SLUG = String(process.env.APP_SLUG || process.env.VITE_APP_SLUG || 'cloudbaud')
  .trim()
  .toLowerCase();
const SPOKE_URL = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_URL || '')
  .trim()
  .replace(/\/$/, '');
const SPOKE_KEY = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();

if (!SPOKE_URL || !SPOKE_KEY) {
  throw new Error('Missing CLOUDBAUD_SUPABASE_SPOKE_URL or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env');
}

function headers(extra = {}) {
  return {
    apikey: SPOKE_KEY,
    Authorization: `Bearer ${SPOKE_KEY}`,
    'Accept-Profile': 'saas',
    'Content-Profile': 'saas',
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function fetchNavItem(slug) {
  const res = await fetch(
    `${SPOKE_URL}/rest/v1/entities?select=id,slug,name,status,is_active,data&app_slug=eq.${encodeURIComponent(
      APP_SLUG
    )}&entity_type=eq.nav_item&slug=eq.${encodeURIComponent(slug)}&limit=1`,
    { headers: headers() }
  );
  if (!res.ok) throw new Error(`Fetch ${slug} failed (${res.status}): ${await res.text()}`);
  const rows = await res.json();
  return rows[0] || null;
}

async function patchEntity(id, body, desc) {
  if (!applyMode) {
    console.log(`[dry-run] PATCH ${desc}:`, JSON.stringify(body));
    return null;
  }
  const res = await fetch(`${SPOKE_URL}/rest/v1/entities?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: headers({ Prefer: 'return=representation' }),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`PATCH ${desc} failed (${res.status}): ${await res.text()}`);
  const rows = await res.json();
  console.log(`[applied] PATCH ${desc}`);
  return rows[0] || null;
}

async function upsertHubMarketing() {
  const existing = await fetchNavItem('hub_marketing');
  const data = {
    ...(existing?.data || {}),
    kind: 'hub_item',
    nav_key: 'hub_marketing',
    slug: 'marketing',
    label: 'Marketing',
    level: 1,
    rank: 45,
    roles: ['app_admin', 'sys_admin', 'client_admin'],
    parent_id: null,
    landing_page: '/collaboration/sales-marketing/marketing/campaigns',
  };
  if (existing) {
    return (await patchEntity(existing.id, { name: 'Marketing', status: 'ACTIVE', is_active: true, data }, 'hub_marketing')) || existing;
  }
  if (!applyMode) {
    console.log('[dry-run] INSERT hub_marketing:', JSON.stringify(data));
    return { id: '<new-hub_marketing>', slug: 'hub_marketing' };
  }
  const res = await fetch(`${SPOKE_URL}/rest/v1/entities`, {
    method: 'POST',
    headers: headers({ Prefer: 'return=representation' }),
    body: JSON.stringify({
      app_slug: APP_SLUG,
      entity_type: 'nav_item',
      slug: 'hub_marketing',
      name: 'Marketing',
      status: 'ACTIVE',
      is_active: true,
      data,
    }),
  });
  if (!res.ok) throw new Error(`INSERT hub_marketing failed (${res.status}): ${await res.text()}`);
  const rows = await res.json();
  console.log(`[applied] INSERT hub_marketing (id=${rows[0]?.id})`);
  return rows[0];
}

async function setRelActive(fromId, toId, active, desc) {
  if (!applyMode) {
    console.log(`[dry-run] REL nav_contains ${desc} active=${active}`);
    return;
  }
  if (active) {
    const res = await fetch(
      `${SPOKE_URL}/rest/v1/relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type`,
      {
        method: 'POST',
        headers: headers({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify([
          {
            app_slug: APP_SLUG,
            from_entity_id: fromId,
            to_entity_id: toId,
            relationship_type: 'nav_contains',
            metadata: { kind: 'nav_contains', source: 'separate_sales_and_marketing' },
            is_active: true,
          },
        ]),
      }
    );
    if (!res.ok) throw new Error(`UPSERT rel ${desc} failed (${res.status}): ${await res.text()}`);
    console.log(`[applied] UPSERT rel nav_contains ${desc} (active=true)`);
  } else {
    const res = await fetch(
      `${SPOKE_URL}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(
        APP_SLUG
      )}&from_entity_id=eq.${encodeURIComponent(fromId)}&to_entity_id=eq.${encodeURIComponent(
        toId
      )}&relationship_type=eq.nav_contains`,
      {
        method: 'PATCH',
        headers: headers({ Prefer: 'return=minimal' }),
        body: JSON.stringify({ is_active: false }),
      }
    );
    if (!res.ok) throw new Error(`PATCH rel ${desc} failed (${res.status}): ${await res.text()}`);
    console.log(`[applied] PATCH rel nav_contains ${desc} (active=false)`);
  }
}

async function main() {
  console.log(`Mode: ${applyMode ? 'APPLY' : 'DRY-RUN'} | App: ${APP_SLUG}`);
  const hubSales = await fetchNavItem('hub_sales');
  const appMarketing = await fetchNavItem('app_marketing');
  const appCrm = await fetchNavItem('app_crm');

  if (!hubSales) throw new Error('Missing hub_sales nav_item');
  if (!appMarketing) throw new Error('Missing app_marketing nav_item');

  // 1. Rename hub_sales -> "Sales"
  await patchEntity(
    hubSales.id,
    {
      name: 'Sales',
      data: {
        ...(hubSales.data || {}),
        label: 'Sales',
      },
    },
    'hub_sales ("Sales & Marketing" -> "Sales")'
  );

  // 2. Create/update L1 hub_marketing ("Marketing", rank 45)
  const hubMarketing = await upsertHubMarketing();

  // 3. Reparent app_marketing under hub_marketing
  await patchEntity(
    appMarketing.id,
    {
      data: {
        ...(appMarketing.data || {}),
        parent_id: 'hub_marketing',
        rank: 10,
      },
    },
    'app_marketing (parent_id: hub_sales -> hub_marketing)'
  );

  // 4. Close gap in hub_sales L2 rank for CRM (30 -> 20)
  if (appCrm) {
    await patchEntity(
      appCrm.id,
      {
        data: {
          ...(appCrm.data || {}),
          rank: 20,
        },
      },
      'app_crm (rank: 30 -> 20)'
    );
  }

  // 5. Update nav_contains relationships
  await setRelActive(hubSales.id, appMarketing.id, false, 'hub_sales -> app_marketing');
  await setRelActive(hubMarketing.id, appMarketing.id, true, 'hub_marketing -> app_marketing');

  console.log('Done.');
}

main().catch((err) => {
  console.error('[ERROR]', err?.message || err);
  process.exit(1);
});
