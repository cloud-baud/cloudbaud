/**
 * Applies the L3 Engagement Timeline menu (recruiter_app_timeline)
 * under hub_home (section: Application) to live CBDC-SPOKE via PostgREST.
 *
 * Usage: node supabase/scripts/apply-recruiter-timeline-nav-live.mjs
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
const PARENT_SLUG = 'hub_home';
const TARGET_SLUG = 'recruiter_app_timeline';
const TARGET_HREF = '/apply/wtw-ai-architect?tab=timeline';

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
  name: 'Engagement Timeline',
  data: {
    kind: 'left_nav_item',
    nav_key: TARGET_SLUG,
    slug: 'application-timeline',
    label: 'Engagement Timeline',
    level: 3,
    rank: 40,
    order: 40,
    sort_order: 40,
    icon: 'clock',
    section: 'Application',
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
  `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&is_active=eq.true&select=id,slug,name,parent_id,data`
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
          level: 3,
        },
      },
    ],
  });
}

await rest('events', {
  method: 'POST',
  prefer: 'return=minimal',
  body: {
    app_slug: APP_SLUG,
    entity_id: child?.id || parent.id,
    entity_type: 'nav_item',
    entity_slug: TARGET_SLUG,
    event_type: 'nav.l3_seeded',
    actor: 'apply-recruiter-timeline-nav-live.mjs',
    payload: {
      operation_key: 'apply-recruiter-timeline-l3:cloudbaud:recruiter_app_timeline:v1',
      parent_slug: PARENT_SLUG,
      target_slug: TARGET_SLUG,
    },
  },
});

const verified = await rest(
  `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&is_active=eq.true&select=slug,name,data`
);
const appItems = verified
  .filter((r) => r.data?.level === 3 && r.data?.section === 'Application')
  .sort((a, b) => (a.data?.rank || 0) - (b.data?.rank || 0));

console.log('=== Application L3 Items ===');
for (const item of appItems) {
  console.log(`  [${item.data?.rank}] ${item.name} (${item.slug}) -> ${item.data?.href}`);
}
