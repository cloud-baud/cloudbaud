/**
 * Applies the 3 L4 menus (Job Description, Resume, Alignment Snapshot)
 * under Role Alignment & Bio (recruiter_app_alignment) to live CBDC-SPOKE
 * via PostgREST (saas schema, additive-only).
 *
 * Usage: node supabase/scripts/apply-recruiter-alignment-l4-live.mjs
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
const PARENT_SLUG = 'recruiter_app_alignment';
const ROLES = ['recruiter'];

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

const l4Node = (slug, label, routeSlug, rank, icon, section) => {
  const href = `/apply/wtw-ai-architect?tab=alignment&section=${section}`;
  return {
    slug,
    name: label,
    data: {
      kind: 'filter_nav_item',
      nav_key: slug,
      slug: routeSlug,
      label,
      level: 4,
      rank,
      order: rank,
      sort_order: rank,
      icon,
      roles: ROLES,
      parent_id: PARENT_SLUG,
      href,
      landing_page: href,
    },
  };
};

const NODES = [
  l4Node('recruiter_app_alignment_l4_job_description', 'Job Description', 'job-description', 10, 'file-text', 'job-description'),
  l4Node('recruiter_app_alignment_l4_resume', 'Resume', 'resume', 20, 'file-text', 'resume'),
  l4Node('recruiter_app_alignment_l4_snapshot', 'Alignment Snapshot', 'snapshot', 30, 'target', 'snapshot'),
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

const allNav = await rest(
  `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&is_active=eq.true&select=id,slug,name,parent_id,data`
);
const bySlug = new Map(allNav.map((r) => [r.slug, r]));
const parent = bySlug.get(PARENT_SLUG);
if (!parent) {
  throw new Error(`Parent nav_item "${PARENT_SLUG}" was not found in saas.entities.`);
}

for (const n of NODES) {
  const child = bySlug.get(n.slug);
  if (child && child.parent_id !== parent.id) {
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
  if (child) {
    relRows.push({
      app_slug: APP_SLUG,
      from_entity_id: parent.id,
      to_entity_id: child.id,
      relationship_type: 'nav_contains',
      is_active: true,
      metadata: {
        kind: 'nav_contains',
        parent_nav_key: parent.slug,
        child_nav_key: child.slug,
        level: 4,
      },
    });
  }
}
await rest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
  method: 'POST',
  prefer: 'resolution=merge-duplicates,return=minimal',
  body: relRows,
});

await rest('events', {
  method: 'POST',
  prefer: 'return=minimal',
  body: {
    app_slug: APP_SLUG,
    entity_id: parent.id,
    entity_type: 'nav_item',
    entity_slug: PARENT_SLUG,
    event_type: 'nav.l4_seeded',
    actor: 'apply-recruiter-alignment-l4-live.mjs',
    payload: {
      operation_key: 'apply-recruiter-alignment-l4:cloudbaud:recruiter_app_alignment:v1',
      child_slugs: NODES.map((n) => n.slug),
    },
  },
});

const verified = await rest(
  `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&is_active=eq.true&select=slug,name,data`
);
const l4Items = verified
  .filter((r) => r.data?.level === 4 && r.data?.parent_id === PARENT_SLUG)
  .sort((a, b) => (a.data?.rank || 0) - (b.data?.rank || 0));

console.log(`=== L4 under ${PARENT_SLUG} (${parent.name}) ===`);
for (const item of l4Items) {
  console.log(`  [${item.data?.rank}] ${item.name} (${item.slug}) -> ${item.data?.href}`);
}
