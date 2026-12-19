import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ENV_PATH = path.resolve(__dirname, '../.env');

const THEME_ROW_ID = 'dacbe7f6-b7ad-47ec-9b89-0e7df65fd1e3';
const ENTITY_SLUG = 'brand-theme-default';
const ACTOR_EMAIL = 'jish.nath@cloudbaud.com';
const OPERATION_KEY = 'seed:cloudbaud:theme-purple-migration-2026-12-18';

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

async function main() {
  const env = loadEnv(ENV_PATH);
  const url = env.CLOUDBAUD_SUPABASE_SPOKE_URL;
  const key = env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Missing CLOUDBAUD_SUPABASE_SPOKE_URL or CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY in .env');
  }

  const client = createRestClient(url, key);

  let rows = await client.select(
    'saas',
    'entities',
    `select=id,slug,name,status,is_active,data&id=eq.${THEME_ROW_ID}&limit=1`
  );
  if (!Array.isArray(rows) || rows.length === 0) {
    rows = await client.select(
      'saas',
      'entities',
      `select=id,slug,name,status,is_active,data&entity_type=eq.theme_config&slug=eq.${ENTITY_SLUG}&limit=1`
    );
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('theme_config row not found in saas.entities');
  }

  const row = rows[0];
  const prev = row.data && typeof row.data === 'object' ? row.data : {};
  const nextData = {
    ...prev,
    preset: 'monochrome-ink',
    accent: '#6d28d9',
    brand: {
      ...(prev.brand && typeof prev.brand === 'object' ? prev.brand : {}),
      logoDarkUrl: '/src/assets/images/CB_transparent_white_cropped.png',
      logoLightUrl: '/src/assets/images/CB_transparent_dark_purple.png',
      faviconUrl: '/src/assets/images/CB_transparent_dark_purple.png',
    },
    statusColors: {
      ...(prev.statusColors && typeof prev.statusColors === 'object' ? prev.statusColors : {}),
      ok: '#10b981',
      info: '#6d28d9',
      warn: '#fbbf24',
      error: '#f87171',
      syncOkWithAccent: false,
      syncInfoWithAccent: true,
    },
  };

  const alreadyMigrated =
    prev.preset === nextData.preset &&
    prev.accent === nextData.accent &&
    prev.brand?.logoDarkUrl === nextData.brand.logoDarkUrl &&
    prev.brand?.logoLightUrl === nextData.brand.logoLightUrl &&
    prev.brand?.faviconUrl === nextData.brand.faviconUrl &&
    prev.statusColors?.ok === nextData.statusColors.ok &&
    prev.statusColors?.info === nextData.statusColors.info &&
    prev.statusColors?.syncOkWithAccent === false &&
    prev.statusColors?.syncInfoWithAccent === true;

  if (alreadyMigrated) {
    console.log(`[theme_config] already_purple: ${row.slug} (${row.id})`);
  } else {
    const updated = await client.patch('saas', 'entities', `id=eq.${row.id}`, {
      status: 'ACTIVE',
      is_active: true,
      data: nextData,
    });
    console.log(`[theme_config] updated: ${updated?.slug || row.slug} (${row.id})`);
  }

  const existingEvent = await client.select(
    'saas',
    'events',
    `select=id&event_type=eq.theme.deep_purple_migration_applied&entity_slug=eq.${ENTITY_SLUG}&limit=1`
  );
  if (!Array.isArray(existingEvent) || existingEvent.length === 0) {
    const ev = await client.insert('saas', 'events', {
      app_slug: 'cloudbaud',
      entity_id: row.id,
      entity_type: 'theme_config',
      entity_slug: ENTITY_SLUG,
      event_type: 'theme.deep_purple_migration_applied',
      actor: ACTOR_EMAIL,
      payload: {
        operation_key: OPERATION_KEY,
        preset: 'monochrome-ink',
        accent: '#6d28d9',
        palette: ['#2b1240', '#381850', '#4c1d95', '#5b21b6', '#6d28d9', '#7e22ce'],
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
