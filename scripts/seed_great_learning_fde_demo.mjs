#!/usr/bin/env node
/**
 * Adds the "FDE Workbench Demo" L3 menu item to the Great Learning workspace. Safe to run twice.
 *   node scripts/seed_great_learning_fde_demo.mjs           (dry run: reads only)
 *   node scripts/seed_great_learning_fde_demo.mjs --apply
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env'), quiet: true });

const APPLY = process.argv.includes('--apply');
const APP_SLUG = 'cloudbaud';
const PARENT_KEY = 'app_home_portal';
const NAV_KEY = 'l3_gl_fde_demo';
const URL_BASE = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, '');
const KEY = String(process.env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();
if (!URL_BASE || !KEY) throw new Error('Missing Spoke URL or service role key in .env');

async function rest(pathAndQuery, init = {}) {
  const res = await fetch(`${URL_BASE}/rest/v1/${pathAndQuery}`, {
    ...init,
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${KEY}`,
      'Accept-Profile': 'saas',
      'Content-Profile': 'saas',
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
  });
  if (!res.ok) throw new Error(`${init.method || 'GET'} failed (${res.status}): ${await res.text()}`);
  return res.json();
}

const findNav = async (slug) =>
  (await rest(`entities?select=id,data&app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=eq.${slug}&limit=1`))[0];

const parent = await findNav(PARENT_KEY);
if (!parent) throw new Error(`Menu parent ${PARENT_KEY} not found`);

const row = {
  app_slug: APP_SLUG,
  entity_type: 'nav_item',
  slug: NAV_KEY,
  name: 'FDE Workbench Demo',
  status: 'ACTIVE',
  is_active: true,
  data: {
    icon: 'Sparkles',
    kind: 'left_nav_item',
    rank: 5,
    slug: 'fde',
    label: 'FDE Workbench Demo',
    level: 3,
    // Includes viewer, so invited Great Learning reviewers can open it.
    roles: ['app_admin', 'app_owner', 'sys_admin', 'client_admin', 'architect', 'member', 'viewer'],
    nav_key: NAV_KEY,
    parent_id: PARENT_KEY,
    sort_order: 5,
    description: 'Multi-agent RAG demo: scope, run, evaluate, hand over',
    landing_page: '/fde',
    workspace_slug: 'great-learning',
    visible_in_workspaces: ['great-learning'],
  },
};

const existing = await findNav(NAV_KEY);
console.log(`${existing ? 'Update' : 'Create'} menu item "${row.name}" -> /collaboration/great-learning/fde`);
if (!APPLY) {
  console.log('Dry run. Add --apply to write it.');
} else {
  const [item] = existing
    ? await rest(`entities?id=eq.${existing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...row, data: { ...existing.data, ...row.data } }),
      })
    : await rest('entities', { method: 'POST', body: JSON.stringify(row) });
  const links = await rest(
    `relationships?select=id&from_entity_id=eq.${parent.id}&to_entity_id=eq.${item.id}&relationship_type=eq.nav_contains`
  );
  if (links.length === 0) {
    await rest('relationships', {
      method: 'POST',
      body: JSON.stringify({
        app_slug: APP_SLUG,
        from_entity_id: parent.id,
        to_entity_id: item.id,
        relationship_type: 'nav_contains',
        is_active: true,
        metadata: { kind: 'nav_contains', level: 3, app_domain: 'cloudbaud.com', child_nav_key: NAV_KEY, parent_nav_key: PARENT_KEY },
      }),
    });
  }
  console.log('Applied.');
}
