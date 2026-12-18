import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ENV_PATH = path.resolve(__dirname, '../.env');

const PARENT_L3_SLUG = 'l3_sc_overview_it_alignment';
const WORKSPACE_SLUGS = ['sc-cont-education', 'sc-bootcamp'];
const OPERATION_KEY = 'seed:sc-cont-education:it-alignment-deck-l4-2026-12-15';

function loadEnv(envPath) {
  const out = {};
  if (!fs.existsSync(envPath)) return out;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return out;
}

function createRestClient(url, key) {
  const baseUrl = url.replace(/\/$/, '');
  const baseHeaders = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };

  return {
    async select(schema, table, query) {
      const res = await fetch(`${baseUrl}/rest/v1/${table}?${query}`, {
        headers: { ...baseHeaders, 'Accept-Profile': schema },
      });
      if (!res.ok) {
        throw new Error(`SELECT ${schema}.${table} failed (${res.status}): ${await res.text()}`);
      }
      return res.json();
    },
    async insert(schema, table, body) {
      const res = await fetch(`${baseUrl}/rest/v1/${table}`, {
        method: 'POST',
        headers: {
          ...baseHeaders,
          'Content-Profile': schema,
          'Accept-Profile': schema,
          Prefer: 'return=representation',
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        throw new Error(`INSERT ${schema}.${table} failed (${res.status}): ${await res.text()}`);
      }
      const rows = await res.json();
      return Array.isArray(rows) ? rows[0] : rows;
    },
    async patch(schema, table, filterQuery, body) {
      const res = await fetch(`${baseUrl}/rest/v1/${table}?${filterQuery}`, {
        method: 'PATCH',
        headers: {
          ...baseHeaders,
          'Content-Profile': schema,
          'Accept-Profile': schema,
          Prefer: 'return=representation',
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        throw new Error(`PATCH ${schema}.${table} failed (${res.status}): ${await res.text()}`);
      }
      const rows = await res.json();
      return Array.isArray(rows) ? rows[0] : rows;
    },
  };
}

async function upsertNavItem(client, { slug, name, data }) {
  const existing = await client.select(
    'saas',
    'entities',
    `select=id,slug,name,data&entity_type=eq.nav_item&slug=eq.${encodeURIComponent(slug)}&limit=1`
  );
  if (Array.isArray(existing) && existing.length > 0) {
    const row = existing[0];
    const updated = await client.patch('saas', 'entities', `id=eq.${row.id}`, {
      name,
      status: 'ACTIVE',
      is_active: true,
      data,
    });
    return { action: 'updated', row: updated || row };
  }
  const inserted = await client.insert('saas', 'entities', {
    app_slug: 'cloudbaud',
    entity_type: 'nav_item',
    slug,
    name,
    status: 'ACTIVE',
    is_active: true,
    data,
  });
  return { action: 'inserted', row: inserted };
}

async function ensureNavContains(client, fromId, toId, order) {
  const existing = await client.select(
    'saas',
    'relationships',
    `select=id,metadata,is_active&from_entity_id=eq.${fromId}&to_entity_id=eq.${toId}&relationship_type=eq.nav_contains&limit=1`
  );
  if (Array.isArray(existing) && existing.length > 0) {
    const rel = existing[0];
    const curOrder = rel.metadata?.order;
    if (!rel.is_active || curOrder !== order) {
      await client.patch('saas', 'relationships', `id=eq.${rel.id}`, {
        is_active: true,
        metadata: { ...(rel.metadata || {}), order },
      });
      return 'updated';
    }
    return 'unchanged';
  }
  await client.insert('saas', 'relationships', {
    app_slug: 'cloudbaud',
    from_entity_id: fromId,
    to_entity_id: toId,
    relationship_type: 'nav_contains',
    metadata: { order },
    is_active: true,
  });
  return 'inserted';
}

async function main() {
  const env = loadEnv(ENV_PATH);
  const url = env.CLOUDBAUD_SUPABASE_SPOKE_URL;
  const key = env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Missing CLOUDBAUD_SUPABASE_SPOKE_URL or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env');
  }

  const client = createRestClient(url, key);

  const parentRows = await client.select(
    'saas',
    'entities',
    `select=id,slug,name&entity_type=eq.nav_item&slug=eq.${encodeURIComponent(PARENT_L3_SLUG)}&is_active=eq.true&limit=1`
  );
  const parent = Array.isArray(parentRows) ? parentRows[0] : null;
  if (!parent?.id) {
    throw new Error(`Parent L3 nav_item '${PARENT_L3_SLUG}' not found`);
  }

  const deckSpec = {
    slug: 'l4_sc_it_deck',
    name: 'Presentation Deck (.pptx)',
    data: {
      kind: 'filter_nav_item',
      nav_key: 'l4_sc_it_deck',
      slug: 'deck',
      label: 'Presentation Deck (.pptx)',
      icon: 'Presentation',
      level: 4,
      parent_id: PARENT_L3_SLUG,
      sort_order: 5,
      landing_page: '/engineering/program-overview/it-alignment/deck',
      description: 'Seattle Technical BYOC Bootcamps — IT Alignment Briefing (13-slide PowerPoint deck viewer & speaker notes)',
      visible_in_workspaces: WORKSPACE_SLUGS,
    },
  };

  const navRes = await upsertNavItem(client, deckSpec);
  console.log(`[nav_item] ${navRes.action}: ${deckSpec.slug} (${navRes.row.id})`);

  const relRes = await ensureNavContains(client, parent.id, navRes.row.id, 5);
  console.log(`[nav_contains] ${relRes}: ${parent.id} -> ${navRes.row.id} (order 5)`);

  const existingEvent = await client.select(
    'saas',
    'events',
    `select=id&event_type=eq.sc_it_deck_l4_seeded&entity_slug=eq.l4_sc_it_deck&limit=1`
  );
  if (!Array.isArray(existingEvent) || existingEvent.length === 0) {
    const ev = await client.insert('saas', 'events', {
      app_slug: 'cloudbaud',
      entity_id: navRes.row.id,
      entity_type: 'nav_item',
      entity_slug: 'l4_sc_it_deck',
      event_type: 'sc_it_deck_l4_seeded',
      actor: 'jish.nath@cloudbaud.com',
      payload: {
        operation_key: OPERATION_KEY,
        workspace_slug: 'sc-cont-education',
        parent_slug: PARENT_L3_SLUG,
        landing_page: deckSpec.data.landing_page,
      },
    });
    console.log(`[events] inserted: ${ev.id}`);
  } else {
    console.log(`[events] already exists: ${existingEvent[0].id}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
