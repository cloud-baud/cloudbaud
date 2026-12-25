#!/usr/bin/env node
// Applies Tier 2 L2 screen primitive (component-tier2-l2-bar) & shell.tier2_clean_l2_bar /
// nav.runtime_mouse_reorder policies to live CBDC-HUB (udm) and CBDC-SPOKE (saas).
// Pass --verify to run read-only verification only. Never prints secret values.
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const CBDC_APP_SLUG = 'cloudbaud';
const SCREEN_SLUG = 'component-tier2-l2-bar';

const POLICY_SPECS = [
  {
    policy_type: 'shell.tier2_clean_l2_bar',
    scope: 'shell',
    rule: {
      description:
        '40px Tier 2 domain sub-header renders only clean, flat horizontal L2 underline tabs (h-full, border-b-2, transparent background, rounded-none; never pill/chip boxes) — zero redundant breadcrumbs, zero duplicated Settings blades, and zero pane toggles — hydrated dynamically from saas.entities (entity_type = screen, slug = component-tier2-l2-bar). Supports data-driven l2_align: right and mouse pointer drag reordering.',
      app_domain: 'cloudbaud.com',
      screen_entity_type: 'screen',
      screen_slug: SCREEN_SLUG,
      height_px: 40,
      tab_style: 'underline',
      forbid_pill_l2_items: true,
      l2_align_field: 'l2_align',
      allow_data_driven_l2_right_align: true,
      forbid_breadcrumbs_in_tier2: true,
      forbid_auth_buttons_in_tier2: true,
      forbid_pane_toggles_in_tier2: true,
      forbid_hardcoded_l2_align_slugs: true,
      forbid_settings_blade_duplication_in_tier2: true,
      promoted_from: 'synolic-hub',
    },
  },
  {
    policy_type: 'nav.runtime_mouse_reorder',
    scope: 'nav',
    rule: {
      description:
        'Every L1-L4 menu item rendered in runtime workspace chrome supports direct mouse drag-and-drop reordering. Tier 2 L2 tabs hydrate all pointer-drag rules, allowed roles, thresholds, and visual cues from saas.entities (entity_type = screen, slug = component-tier2-l2-bar) with zero hardcoded UI configuration, persisting rank and l2_align to Spoke saas.entities and saas.events.',
      app_domain: 'cloudbaud.com',
      screen_entity_type: 'screen',
      screen_slug: SCREEN_SLUG,
      control_id: 't2_l2_nav',
      max_depth: 4,
      axes: {
        vertical_up_down: ['L3_left_rail', 'L4_filter_pane', 'settings_left_rail'],
        horizontal_left_right: ['L1_topbar', 'L2_sub_header'],
      },
      persist_targets: ['saas.entities', 'saas.relationships', 'saas.events'],
      protected_roots: ['hub_home', 'hub_settings'],
      settings_boundary_isolation: true,
      promoted_from: 'synolic-hub',
    },
  },
];

const TIER2_L2_SCREEN_DATA = {
  id: SCREEN_SLUG,
  version: 'v1',
  screenSlug: SCREEN_SLUG,
  kind: 'screen',
  name: 'Tier 2 L2 Navigation Bar',
  publicRead: true,
  heightPx: 40,
  controls: [
    {
      id: 't2_l2_nav',
      kind: 'nav_bar',
      label: 'L2 Domain Tabs',
      props: {
        axis: 'horizontal',
        tabStyle: 'underline',
        forbidPillItems: true,
        reorderEnabled: true,
        reorderMode: 'pointer',
        allowedRoles: ['app_admin', 'app_owner'],
        allowCrossAlign: true,
        allowExternalPortals: true,
        allowIsolatedWorkspaces: true,
        allowCompactDesktop: true,
        allowSettingsL2: true,
        showGripHandle: true,
        showDropIndicator: true,
        showDragGhost: true,
        dragThresholdPx: 5,
        autoScrollEdgePx: 36,
        autoScrollStepPx: 10,
        rightZoneThresholdPx: 24,
        clickSuppressMs: 300,
        indicatorWidthPx: 2.5,
        indicatorInsetYPx: 5,
        reorderTooltip: 'Drag left/right with mouse to reorder',
        settingsCategoryReorderTooltip: 'Drag up/down to reorder category',
      },
    },
  ],
};

function parseEnvFile(envPath) {
  const out = {};
  if (!fs.existsSync(envPath)) return out;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i > 0) out[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const cbdcEnv = parseEnvFile(path.resolve(process.cwd(), '.env'));

const HUB_URL = (cbdcEnv.VITE_CLOUDBAUD_SUPABASE_HUB_URL || cbdcEnv.VITE_SUPABASE_HUB_URL || '').replace(/\/$/, '');
const HUB_KEY = cbdcEnv.CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY || cbdcEnv.SUPABASE_HUB_SERVICE_ROLE_KEY || '';
const SPOKE_URL = (cbdcEnv.CLOUDBAUD_SUPABASE_SPOKE_URL || '').replace(/\/$/, '');
const SPOKE_KEY = cbdcEnv.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '';

async function rest(baseUrl, key, schema, relPath, { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: key,
    'Accept-Profile': schema,
  };
  if (!String(key || '').startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${key}`;
  }
  if (body !== undefined || method === 'PATCH' || method === 'POST') {
    headers['Content-Profile'] = schema;
    headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;
  }
  const res = await fetch(`${baseUrl}/rest/v1/${relPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${schema} ${method} ${relPath.split('?')[0]} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

async function applyTarget(label, baseUrl, key, schema, opKey) {
  const policyRows = POLICY_SPECS.map((p) => ({
    app_slug: CBDC_APP_SLUG,
    policy_type: p.policy_type,
    scope: p.scope,
    rule: p.rule,
    is_active: true,
  }));

  await rest(baseUrl, key, schema, 'policies?on_conflict=app_slug,policy_type', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: policyRows,
  });

  if (schema === 'saas') {
    await rest(baseUrl, key, schema, 'entities?on_conflict=app_slug,entity_type,slug', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: [
        {
          app_slug: CBDC_APP_SLUG,
          entity_type: 'screen',
          slug: SCREEN_SLUG,
          name: 'Tier 2 L2 Navigation Bar',
          status: 'ACTIVE',
          is_active: true,
          data: TIER2_L2_SCREEN_DATA,
        },
      ],
    });
  }

  const existingEvent = await rest(
    baseUrl,
    key,
    schema,
    `events?app_slug=eq.${CBDC_APP_SLUG}&payload->>operation_key=eq.${encodeURIComponent(opKey)}&select=id&limit=1`
  );
  if (!Array.isArray(existingEvent) || existingEvent.length === 0) {
    await rest(baseUrl, key, schema, 'events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: CBDC_APP_SLUG,
        entity_type: schema === 'saas' ? 'screen' : 'app',
        entity_slug: schema === 'saas' ? SCREEN_SLUG : CBDC_APP_SLUG,
        event_type: schema === 'saas' ? 'screen.tier2_l2_bar_seeded' : 'policy.tier2_l2_screen_and_reorder_applied',
        actor: 'admin@cloudbaud.com',
        payload: {
          kind: schema === 'saas' ? 'screen_seed' : 'policy_update',
          app_domain: 'cloudbaud.com',
          app_slug: CBDC_APP_SLUG,
          screen_slug: SCREEN_SLUG,
          policy_types: POLICY_SPECS.map((p) => p.policy_type),
          source: 'apply-tier2-l2-screen-live.mjs',
          operation_key: opKey,
        },
      },
    });
  }

  console.log(`[${label}] Upserted ${policyRows.length} policies${schema === 'saas' ? ` + screen (${SCREEN_SLUG})` : ''}`);
}

async function verifyTarget(label, baseUrl, key, schema, opKey) {
  const typeList = POLICY_SPECS.map((p) => p.policy_type).join(',');
  const rows = await rest(
    baseUrl,
    key,
    schema,
    `policies?app_slug=eq.${CBDC_APP_SLUG}&policy_type=in.(${typeList})&is_active=eq.true&select=policy_type,scope,is_active`
  );
  let screenCount = 0;
  let reorderEnabled = null;
  if (schema === 'saas') {
    const sRows = await rest(
      baseUrl,
      key,
      schema,
      `entities?app_slug=eq.${CBDC_APP_SLUG}&entity_type=eq.screen&slug=eq.${SCREEN_SLUG}&is_active=eq.true&select=slug,name,status,is_active,data`
    );
    screenCount = Array.isArray(sRows) ? sRows.length : 0;
    const ctrl = sRows?.[0]?.data?.controls?.find((c) => c?.id === 't2_l2_nav' || c?.kind === 'nav_bar');
    reorderEnabled = ctrl?.props?.reorderEnabled ?? null;
  }
  const evRows = await rest(
    baseUrl,
    key,
    schema,
    `events?app_slug=eq.${CBDC_APP_SLUG}&payload->>operation_key=eq.${encodeURIComponent(opKey)}&select=id,event_type&limit=1`
  );
  const eventCount = Array.isArray(evRows) ? evRows.length : 0;
  console.log(
    `[VERIFY ${label}] policies=${Array.isArray(rows) ? rows.length : 0}/${POLICY_SPECS.length}${
      schema === 'saas' ? ` screen(${SCREEN_SLUG})=${screenCount} reorderEnabled=${reorderEnabled}` : ''
    } auditEvent=${eventCount}/1`
  );
  return {
    policyCount: Array.isArray(rows) ? rows.length : 0,
    screenCount,
    eventCount,
  };
}

async function main() {
  if (!HUB_URL || !HUB_KEY || !SPOKE_URL || !SPOKE_KEY) {
    console.error('Missing CloudBaud Hub or Spoke service role configuration in .env');
    process.exit(2);
  }

  const hubOpKey = 'cbdc-hub:policy:tier2_l2_screen_and_reorder:v2-underline';
  const spokeOpKey = 'cbdc-spoke:screen:component-tier2-l2-bar:v2-underline';

  if (!VERIFY_ONLY) {
    await applyTarget('CBDC-HUB', HUB_URL, HUB_KEY, 'udm', hubOpKey);
    await applyTarget('CBDC-SPOKE', SPOKE_URL, SPOKE_KEY, 'saas', spokeOpKey);
  }

  const hubRes = await verifyTarget('CBDC-HUB', HUB_URL, HUB_KEY, 'udm', hubOpKey);
  const spokeRes = await verifyTarget('CBDC-SPOKE', SPOKE_URL, SPOKE_KEY, 'saas', spokeOpKey);

  if (
    hubRes.policyCount < POLICY_SPECS.length ||
    hubRes.eventCount < 1 ||
    spokeRes.policyCount < POLICY_SPECS.length ||
    spokeRes.screenCount < 1 ||
    spokeRes.eventCount < 1
  ) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[ERROR]', err?.message || err);
  process.exit(1);
});
