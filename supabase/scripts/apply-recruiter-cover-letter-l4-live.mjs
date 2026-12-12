/**
 * Moves Cover Letter into L4 under Role Alignment & Bio (recruiter_app_alignment)
 * directly above Resume (rank 15), and soft-archives the redundant L3 Cover Letter node.
 *
 * Usage: node supabase/scripts/apply-recruiter-cover-letter-l4-live.mjs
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
const TARGET_SLUG = 'recruiter_app_alignment_l4_cover_letter';
const TARGET_HREF = '/apply/wtw-ai-architect?tab=alignment&section=cover-letter';
const ARCHIVE_SLUGS = [
  'recruiter_app_cover_letter',
  'recruiter_app_cover_letter_l4_picture',
  'recruiter_app_cover_letter_l4_contacts',
  'recruiter_app_cover_letter_l4_body',
];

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

const NODE = {
  slug: TARGET_SLUG,
  name: 'Cover Letter',
  data: {
    kind: 'filter_nav_item',
    nav_key: TARGET_SLUG,
    slug: 'cover-letter',
    label: 'Cover Letter',
    level: 4,
    rank: 15,
    order: 15,
    sort_order: 15,
    icon: 'mail',
    roles: ['recruiter'],
    parent_id: PARENT_SLUG,
    href: TARGET_HREF,
    landing_page: TARGET_HREF,
  },
};

await rest('entities?on_conflict=app_slug,entity_type,slug', {
  method: 'POST',
  prefer: 'resolution=merge-duplicates,return=minimal',
  body: [
    {
      app_slug: APP_SLUG,
      entity_type: 'nav_item',
      slug: NODE.slug,
      name: NODE.name,
      status: 'ACTIVE',
      is_active: true,
      data: NODE.data,
    },
  ],
});

const allNav = await rest(
  `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&select=id,slug,name,parent_id,is_active,data`
);
const bySlug = new Map(allNav.map((r) => [r.slug, r]));
const parent = bySlug.get(PARENT_SLUG);
if (!parent) {
  throw new Error(`Parent nav_item "${PARENT_SLUG}" was not found in saas.entities.`);
}

const child = bySlug.get(TARGET_SLUG);
if (child && child.parent_id !== parent.id) {
  await rest(`entities?id=eq.${encodeURIComponent(child.id)}`, {
    method: 'PATCH',
    prefer: 'return=minimal',
    body: { parent_id: parent.id },
  });
}

if (child) {
  await rest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: [
      {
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
      },
    ],
  });
}

const archiveIds = [];
for (const slug of ARCHIVE_SLUGS) {
  const row = bySlug.get(slug);
  if (!row) continue;
  archiveIds.push(row.id);
  if (row.is_active) {
    await rest(`entities?id=eq.${encodeURIComponent(row.id)}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: { is_active: false, status: 'INACTIVE', updated_at: new Date().toISOString() },
    });
  }
}

if (archiveIds.length > 0) {
  const inClause = archiveIds.join(',');
  await rest(
    `relationships?app_slug=eq.${APP_SLUG}&relationship_type=eq.nav_contains&or=(from_entity_id.in.(${inClause}),to_entity_id.in.(${inClause}))`,
    {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: { is_active: false },
    }
  );
}

await rest('events', {
  method: 'POST',
  prefer: 'return=minimal',
  body: {
    app_slug: APP_SLUG,
    entity_id: child?.id || parent.id,
    entity_type: 'nav_item',
    entity_slug: TARGET_SLUG,
    event_type: 'nav.l4_reorganized',
    actor: 'apply-recruiter-cover-letter-l4-live.mjs',
    payload: {
      operation_key: 'apply-recruiter-cover-letter-l4:cloudbaud:recruiter_app_alignment:v1',
      added_slug: TARGET_SLUG,
      soft_archived_slugs: ARCHIVE_SLUGS,
    },
  },
});

const verified = await rest(
  `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&is_active=eq.true&select=slug,name,data`
);
const appItems = verified
  .filter((r) => r.data?.level === 3 && r.data?.section === 'Application')
  .sort((a, b) => (a.data?.rank || 0) - (b.data?.rank || 0));
const l4Items = verified
  .filter((r) => r.data?.level === 4 && r.data?.parent_id === PARENT_SLUG)
  .sort((a, b) => (a.data?.rank || 0) - (b.data?.rank || 0));

console.log('=== Application L3 Items ===');
for (const item of appItems) {
  console.log(`  [${item.data?.rank}] ${item.name} (${item.slug}) -> ${item.data?.href}`);
}
console.log(`=== L4 under ${PARENT_SLUG} ===`);
for (const item of l4Items) {
  console.log(`  [${item.data?.rank}] ${item.name} (${item.slug}) -> ${item.data?.href}`);
}
