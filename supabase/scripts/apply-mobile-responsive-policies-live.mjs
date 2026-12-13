#!/usr/bin/env node
// Applies mobile responsive + AutoFit + device preview policies & component-mobile-shell screen
// primitive to live CBDC-HUB (udm), CBDC-SPOKE (saas), and Synolic Hub (udm, synolic-hub).
// Pass --verify to run read-only verification only. Never prints secret values.
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const CBDC_APP_SLUG = 'cloudbaud';
const SYNOLIC_HUB_APP_SLUG = 'synolic-hub';
const SCREEN_SLUG = 'component-mobile-shell';

const POLICY_SPECS = [
  {
    policy_type: 'shell.mobile_responsive_from_screen_primitive',
    scope: 'shell',
    rule: {
      description:
        'Mobile and compact (<1024px) workspace shells hydrate compact slide-over drawers for L3, L4, and the right assistant pane, a scrollable top L1 strip (36px portrait / 30px landscape), compact landscape chrome (42px Tier 1, 32px Tier 2), 100dvh height, viewport-fit=cover, and zero horizontal overflow from saas.entities (entity_type = screen, slug = component-mobile-shell).',
      screen_entity_type: 'screen',
      screen_slug: SCREEN_SLUG,
      compact_max_width_px: 1023,
      landscape_max_height_px: 500,
      show_top_l1_bar: true,
      portrait_heights_px: { tier1: 52, mobile_l1: 36, tier2: 40, logo: 28 },
      landscape_heights_px: { tier1: 42, mobile_l1: 30, tier2: 32, logo: 24 },
      use_slide_over_drawers_on_compact: true,
      viewport_fit_cover: true,
      forbid_horizontal_overflow: true,
      source: 'synolic.core',
    },
  },
  {
    policy_type: 'ui.mobile_auto_fit_subsections',
    scope: 'ui',
    rule: {
      description:
        'Mobile portrait and landscape sub-sections that would otherwise clip, overflow, or truncate key lines must scale cleanly using AutoFitSection imported strictly from synolic.core/blueprints (factory.components_from_synolic_only), alongside ResizeObserver auto-fit scaling for wide document previews.',
      blueprint_component: 'AutoFitSection',
      import_path: 'synolic.core/blueprints',
      require_synolic_core_import: true,
      default_min_scale: 0.5,
      fit_height_on_compact_sections: true,
      auto_fit_document_previews: true,
      source: 'synolic.core',
    },
  },
  {
    policy_type: 'ui.mobile_device_preview',
    scope: 'ui',
    rule: {
      description:
        'Consuming apps expose a multi-device mobile preview (/mobile-preview.html) supporting Samsung Galaxy (S24 360x800, S24 Ultra 412x915) and iPhone (iPhone 16 390x844, iPhone 16 Pro Max 430x932) presets with Portrait/Landscape rotation and Auto-Fit stage scaling hydrated dynamically from saas.entities (component-mobile-shell).',
      preview_route: '/mobile-preview.html',
      screen_slug: SCREEN_SLUG,
      supported_families: ['samsung', 'iphone'],
      default_presets: [
        { id: 's24', name: 'Galaxy S24', width_px: 360, height_px: 800, kind: 'samsung' },
        { id: 's24u', name: 'Galaxy S24 Ultra', width_px: 412, height_px: 915, kind: 'samsung' },
        { id: 'iphone16', name: 'iPhone 16', width_px: 390, height_px: 844, kind: 'iphone' },
        { id: 'iphone16pm', name: 'iPhone 16 Pro Max', width_px: 430, height_px: 932, kind: 'iphone' },
      ],
      require_rotate_and_auto_fit: true,
      source: 'synolic.core',
    },
  },
  {
    policy_type: 'ui.mobile_concise_copy_budget',
    scope: 'ui',
    rule: {
      description:
        'Mobile viewports (<=639px portrait or <=500px landscape height) must keep headlines and section intros concise (<=2 lines, CTAs/nav 1 line) by authoring compact mobile copy variants (headline_mobile, subtitle_mobile, summary_mobile) rendered via ResponsiveCopy imported from synolic.core/blueprints, preferring authored mobile wording over CSS ellipsis truncation, with inline expandable More/Less for detailed copy.',
      blueprint_component: 'ResponsiveCopy',
      import_path: 'synolic.core/blueprints',
      screen_slug: SCREEN_SLUG,
      mobile_max_width_px: 639,
      landscape_max_height_px: 500,
      max_hero_headline_lines: 2,
      max_section_headline_lines: 2,
      max_subtitle_lines: 2,
      max_cta_label_lines: 1,
      prefer_authored_mobile_copy_over_truncation: true,
      allow_expandable_detail: true,
      source: 'synolic.core',
    },
  },
];

const MOBILE_SHELL_SCREEN_DATA = {
  version: 'v1',
  screenSlug: SCREEN_SLUG,
  kind: 'screen',
  publicRead: true,
  compactMaxWidthPx: 1023,
  landscapeMaxHeightPx: 500,
  showTopL1Bar: true,
  portrait: { tier1HeightPx: 52, mobileL1HeightPx: 36, tier2HeightPx: 40, logoSizePx: 28 },
  landscape: { tier1HeightPx: 42, mobileL1HeightPx: 30, tier2HeightPx: 32, logoSizePx: 24 },
  autoFit: {
    enabled: true,
    minScalePortrait: 0.5,
    minScaleLandscape: 0.5,
    minContentWidthTerminalPx: 420,
    coverLetterWidthPx: 740,
  },
  copyBudget: {
    mobileMaxWidthPx: 639,
    landscapeMaxHeightPx: 500,
    maxHeroHeadlineLines: 2,
    maxSectionHeadlineLines: 2,
    maxSubtitleLines: 2,
    maxCtaLabelLines: 1,
  },
  devicePresets: [
    { id: 's24', name: 'Galaxy S24', widthPx: 360, heightPx: 800, kind: 'samsung' },
    { id: 's24u', name: 'Galaxy S24 Ultra', widthPx: 412, heightPx: 915, kind: 'samsung' },
    { id: 'iphone16', name: 'iPhone 16', widthPx: 390, heightPx: 844, kind: 'iphone' },
    { id: 'iphone16pm', name: 'iPhone 16 Pro Max', widthPx: 430, heightPx: 932, kind: 'iphone' },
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
const sdpEnv = parseEnvFile(path.resolve(process.cwd(), '../systemsdesign.pro/app/.env'));

const HUB_URL = (cbdcEnv.VITE_CLOUDBAUD_SUPABASE_HUB_URL || cbdcEnv.VITE_SUPABASE_HUB_URL || '').replace(/\/$/, '');
const HUB_KEY = cbdcEnv.CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY || '';
const SPOKE_URL = (cbdcEnv.CLOUDBAUD_SUPABASE_SPOKE_URL || '').replace(/\/$/, '');
const SPOKE_KEY = cbdcEnv.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '';

const SYNOLIC_HUB_URL = (sdpEnv.VITE_SYSTEMSDESIGN_SUPABASE_HUB_URL || '').replace(/\/$/, '');
const SYNOLIC_PAT =
  sdpEnv.SYSTEMSDESIGN_SUPABASE_PAT ||
  sdpEnv.SYSTEMSDESIGN_SUPABASE_PROVISIONING_ACCESS_TOKEN ||
  sdpEnv.SYSTEMSDESIGN_SUPABASE_ACCESS_TOKEN ||
  '';

async function rest(baseUrl, key, schema, relPath, { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Accept-Profile': schema,
  };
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

async function mgmtQuery(projectRef, pat, sql) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${pat}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query: sql }),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Synolic Hub SQL -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

function sqlLiteral(val) {
  return `'${String(val).replace(/'/g, "''")}'`;
}

async function applyCbdcTarget(label, baseUrl, key, schema, opKey) {
  const rows = POLICY_SPECS.map((p) => ({
    app_slug: CBDC_APP_SLUG,
    policy_type: p.policy_type,
    scope: p.scope,
    rule: { ...p.rule, app_domain: 'cloudbaud.com', promoted_from: SYNOLIC_HUB_APP_SLUG },
    is_active: true,
  }));

  await rest(baseUrl, key, schema, 'policies?on_conflict=app_slug,policy_type', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: rows,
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
          name: 'Mobile Responsive Shell & Device Preview',
          status: 'ACTIVE',
          is_active: true,
          data: MOBILE_SHELL_SCREEN_DATA,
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
        event_type: 'policy.mobile_responsive_blueprint_promoted',
        actor: 'admin@cloudbaud.com',
        payload: {
          kind: 'policy_update',
          app_domain: 'cloudbaud.com',
          app_slug: CBDC_APP_SLUG,
          policy_types: POLICY_SPECS.map((p) => p.policy_type),
          screen_slug: SCREEN_SLUG,
          source: 'apply-mobile-responsive-policies-live.mjs',
          operation_key: opKey,
        },
      },
    });
  }
  console.log(`[${label}] Upserted ${rows.length} policies${schema === 'saas' ? ` + screen (${SCREEN_SLUG})` : ''}`);
}

async function verifyCbdcTarget(label, baseUrl, key, schema) {
  const typeList = POLICY_SPECS.map((p) => p.policy_type).join(',');
  const rows = await rest(
    baseUrl,
    key,
    schema,
    `policies?app_slug=eq.${CBDC_APP_SLUG}&policy_type=in.(${typeList})&select=policy_type,scope,is_active`
  );
  let screenCount = 0;
  if (schema === 'saas') {
    const sRows = await rest(
      baseUrl,
      key,
      schema,
      `entities?app_slug=eq.${CBDC_APP_SLUG}&entity_type=eq.screen&slug=eq.${SCREEN_SLUG}&is_active=eq.true&select=slug,name,is_active`
    );
    screenCount = Array.isArray(sRows) ? sRows.length : 0;
  }
  console.log(
    `[VERIFY ${label}] policies=${Array.isArray(rows) ? rows.length : 0}/${POLICY_SPECS.length}${
      schema === 'saas' ? ` screen(${SCREEN_SLUG})=${screenCount}` : ''
    }`
  );
  return Array.isArray(rows) ? rows.length : 0;
}

async function applySynolicHub() {
  if (!SYNOLIC_HUB_URL || !SYNOLIC_PAT) {
    console.log('[SYNOLIC-HUB] Skipped (no SDP Hub URL/PAT found in ../systemsdesign.pro/app/.env)');
    return;
  }
  const ref = new URL(SYNOLIC_HUB_URL).hostname.split('.')[0];
  const valuesSql = POLICY_SPECS.map(
    (p) =>
      `(${sqlLiteral(SYNOLIC_HUB_APP_SLUG)}, ${sqlLiteral(p.policy_type)}, ${sqlLiteral(p.scope)}, ${sqlLiteral(JSON.stringify(p.rule))}::jsonb, true)`
  ).join(',\n');

  const opKey = 'synolic-hub:policy:mobile_responsive_and_autofit:v2';
  const sql = `
    begin;
    insert into udm.policies (app_slug, policy_type, scope, rule, is_active) values
    ${valuesSql}
    on conflict (app_slug, policy_type) do update
      set rule = excluded.rule, scope = excluded.scope, is_active = true, updated_at = now();

    insert into udm.events (app_slug, entity_type, entity_slug, event_type, actor, payload)
    select
      'synolic-hub',
      'app',
      'synolic-hub',
      'policy.mobile_responsive_blueprint_promoted',
      'admin@synolic.tech',
      jsonb_build_object(
        'kind', 'policy_update',
        'app_slug', 'synolic-hub',
        'policy_types', jsonb_build_array(
          'shell.mobile_responsive_from_screen_primitive',
          'ui.mobile_auto_fit_subsections',
          'ui.mobile_device_preview',
          'ui.mobile_concise_copy_budget'
        ),
        'source', 'cloudbaud:apply-mobile-responsive-policies-live.mjs',
        'operation_key', '${opKey}'
      )
    where not exists (
      select 1 from udm.events
      where app_slug = 'synolic-hub' and payload->>'operation_key' = '${opKey}'
    );
    commit;
  `;
  await mgmtQuery(ref, SYNOLIC_PAT, sql);
  console.log(`[SYNOLIC-HUB] Upserted ${POLICY_SPECS.length} synolic-hub policies into udm.policies`);
}

async function verifySynolicHub() {
  if (!SYNOLIC_HUB_URL || !SYNOLIC_PAT) {
    console.log('[VERIFY SYNOLIC-HUB] Skipped (no SDP Hub URL/PAT)');
    return 0;
  }
  const ref = new URL(SYNOLIC_HUB_URL).hostname.split('.')[0];
  const inClause = POLICY_SPECS.map((p) => sqlLiteral(p.policy_type)).join(', ');
  const rows = await mgmtQuery(
    ref,
    SYNOLIC_PAT,
    `select policy_type, scope, is_active from udm.policies where app_slug = 'synolic-hub' and policy_type in (${inClause}) order by policy_type;`
  );
  const count = Array.isArray(rows) ? rows.length : 0;
  console.log(`[VERIFY SYNOLIC-HUB] policies=${count}/${POLICY_SPECS.length}`);
  return count;
}

async function main() {
  if (!HUB_URL || !HUB_KEY || !SPOKE_URL || !SPOKE_KEY) {
    console.error('Missing CloudBaud Hub or Spoke service role configuration in .env');
    process.exit(2);
  }

  if (!VERIFY_ONLY) {
    await applyCbdcTarget('CBDC-HUB', HUB_URL, HUB_KEY, 'udm', 'cbdc-hub:policy:mobile_responsive_and_autofit:v2');
    await applyCbdcTarget('CBDC-SPOKE', SPOKE_URL, SPOKE_KEY, 'saas', 'cbdc-spoke:screen:component-mobile-shell:v2');
    await applySynolicHub();
  }

  const hubCount = await verifyCbdcTarget('CBDC-HUB', HUB_URL, HUB_KEY, 'udm');
  const spokeCount = await verifyCbdcTarget('CBDC-SPOKE', SPOKE_URL, SPOKE_KEY, 'saas');
  const synolicCount = await verifySynolicHub();

  if (hubCount < POLICY_SPECS.length || spokeCount < POLICY_SPECS.length) {
    process.exit(1);
  }
  if (SYNOLIC_HUB_URL && SYNOLIC_PAT && synolicCount < POLICY_SPECS.length) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
