#!/usr/bin/env node
/**
 * Lets members and viewers of the Great Learning workspace see the Great Learning documents in the menu.
 * Only adds roles; the Q&A, checklist and personal paper menu items are left as they are. Safe to run twice.
 *   node scripts/share_great_learning_docs.mjs           (dry run: reads only)
 *   node scripts/share_great_learning_docs.mjs --apply
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env'), quiet: true });

const APPLY = process.argv.includes('--apply');
const NAV_KEYS = ['l3_gl_documents', 'l4_gl_doc_tool_stack', 'l4_gl_doc_jhu_14w', 'l4_gl_doc_mentorship'];
const ADD_ROLES = ['member', 'viewer'];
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

const rows = await rest(
  `entities?select=id,slug,name,data&app_slug=eq.cloudbaud&entity_type=eq.nav_item&is_active=eq.true&slug=in.(${NAV_KEYS.join(',')})`
);
const missing = NAV_KEYS.filter((k) => !rows.some((r) => r.slug === k));
if (missing.length) throw new Error(`Menu items not found: ${missing.join(', ')}`);

for (const row of rows) {
  if (row.data?.workspace_slug !== 'great-learning' && !row.data?.visible_in_workspaces?.includes('great-learning')) {
    throw new Error(`${row.slug} is not limited to the Great Learning workspace; stopping`);
  }
}
for (const row of rows) {
  const current = row.data.roles || [];
  const add = ADD_ROLES.filter((r) => !current.includes(r));
  console.log(`${row.name}: ${add.length ? `add ${add.join(', ')}` : 'already shared'}`);
  if (APPLY && add.length) {
    await rest(`entities?id=eq.${row.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ data: { ...row.data, roles: [...current, ...add] } }),
    });
  }
}
console.log(APPLY ? 'Applied.' : 'Dry run. Add --apply to write it.');
