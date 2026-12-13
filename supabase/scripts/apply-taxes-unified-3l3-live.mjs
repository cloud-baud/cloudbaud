#!/usr/bin/env node
// Applies 039 (Unified 3-L3 Taxes nav: Checklist, By Year (1040), Multi-Year) to live CBDC-SPOKE
// and removes preparer software metadata from live finance.entities. Pass --verify for read-only check.
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const APP_SLUG = 'cloudbaud';
const CLOUDBAUD_WS_ID = '3b632c8c-849a-463f-88f6-1e9cceb050c9';

function loadEnv() {
  const out = {};
  for (const line of fs.readFileSync(path.resolve(process.cwd(), '.env'), 'utf8').split(/\r?\n/)) {
    if (!/^[A-Z0-9_]+=/.test(line)) continue;
    const i = line.indexOf('=');
    out[line.slice(0, i)] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const env = loadEnv();
const SPOKE_URL = (env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').replace(/\/$/, '');
const SPOKE_KEY = env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '';
if (!SPOKE_URL || !SPOKE_KEY) {
  console.error('Missing SPOKE env vars');
  process.exit(2);
}

async function rest(relPath, { schema = 'saas', method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: SPOKE_KEY,
    Authorization: `Bearer ${SPOKE_KEY}`,
    'Accept-Profile': schema,
  };
  if (body !== undefined || method === 'PATCH' || method === 'POST') {
    headers['Content-Profile'] = schema;
    headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;
  }
  const res = await fetch(`${SPOKE_URL}/rest/v1/${relPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`[${schema}] ${method} ${relPath.split('?')[0]} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const ROLES = ['app_admin', 'sys_admin', 'client_admin', 'accountant', 'cpa_external'];

const ARCHIVE_SLUGS = [
  'l3_fin_tax_taxpayer',
  'l3_fin_tax_cpa_lacerte',
  'l3_fin_tax_workbench',
  'l4_tax_tp_all',
  'l4_tax_tp_missing',
  'l4_tax_tp_ready',
  'l4_tax_tp_action',
  'l4_tax_cpa_all',
  'l4_tax_cpa_ready',
  'l4_tax_cpa_entered',
  'l4_tax_cpa_reconciled',
];

const SPECS = [
  ['l3_fin_tax_checklist', 'Checklist', 'checklist', 3, 10, 'app_taxes', '/finance/taxes/checklist', 'left_nav_item'],
  ['l3_fin_tax_by_year', 'By Year (1040)', 'by-year', 3, 20, 'app_taxes', '/finance/taxes/by-year', 'left_nav_item'],
  ['l3_fin_tax_multi_year', 'Multi-Year', 'multi-year', 3, 30, 'app_taxes', '/finance/taxes/multi-year', 'left_nav_item'],

  ['l4_tax_chk_all', 'All Items', 'all', 4, 10, 'l3_fin_tax_checklist', '/finance/taxes/checklist', 'filter_nav_item'],
  ['l4_tax_chk_taxpayer', 'My Action', 'taxpayer', 4, 20, 'l3_fin_tax_checklist', '/finance/taxes/checklist?filter=taxpayer', 'filter_nav_item'],
  ['l4_tax_chk_cpa', 'With CPA', 'cpa', 4, 30, 'l3_fin_tax_checklist', '/finance/taxes/checklist?filter=cpa', 'filter_nav_item'],
  ['l4_tax_chk_reconciled', 'Reconciled', 'reconciled', 4, 40, 'l3_fin_tax_checklist', '/finance/taxes/checklist?filter=reconciled', 'filter_nav_item'],

  ['l4_tax_my_all', 'All 1040 Lines', 'all', 4, 10, 'l3_fin_tax_multi_year', '/finance/taxes/multi-year', 'filter_nav_item'],
  ['l4_tax_my_income', 'Income', 'income', 4, 20, 'l3_fin_tax_multi_year', '/finance/taxes/multi-year?section=income', 'filter_nav_item'],
  ['l4_tax_my_deductions', 'Deductions', 'deductions', 4, 30, 'l3_fin_tax_multi_year', '/finance/taxes/multi-year?section=deductions', 'filter_nav_item'],
  ['l4_tax_my_tax_credits', 'Tax & Credits', 'tax-credits', 4, 40, 'l3_fin_tax_multi_year', '/finance/taxes/multi-year?section=tax_credits', 'filter_nav_item'],
  ['l4_tax_my_payments', 'Payments', 'payments', 4, 50, 'l3_fin_tax_multi_year', '/finance/taxes/multi-year?section=payments', 'filter_nav_item'],
  ['l4_tax_my_refund_owe', 'Refund / Owe', 'refund-owe', 4, 60, 'l3_fin_tax_multi_year', '/finance/taxes/multi-year?section=refund_owe', 'filter_nav_item'],
  ['l4_tax_my_carryforwards', 'Carryforwards', 'carryforwards', 4, 70, 'l3_fin_tax_multi_year', '/finance/taxes/multi-year?section=carryforwards', 'filter_nav_item'],
];

const SLUGS = SPECS.map((s) => s[0]);

if (!VERIFY_ONLY) {
  const nowIso = new Date().toISOString();

  const [hubFinRows, appTaxesRows] = await Promise.all([
    rest(`entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=eq.hub_finance&is_active=eq.true&select=id,slug`),
    rest(`entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=eq.app_taxes&select=id,slug,data`),
  ]);
  const hubFinanceId = hubFinRows?.[0]?.id;
  const appTaxesRow = appTaxesRows?.[0];
  if (!hubFinanceId || !appTaxesRow?.id) throw new Error('Missing hub_finance or app_taxes in live CBDC-SPOKE');

  // 1. Archive previous split checklist / workbench L3 & L4s
  const archiveRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=in.(${ARCHIVE_SLUGS.map((s) => encodeURIComponent(s)).join(',')})&select=id,slug`
  );
  const archiveIds = (archiveRows || []).map((r) => r.id).filter(Boolean);
  if (archiveIds.length > 0) {
    await rest(`entities?app_slug=eq.${APP_SLUG}&id=in.(${archiveIds.join(',')})`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: { is_active: false, status: 'ARCHIVED', updated_at: nowIso },
    });
    await rest(
      `relationships?app_slug=eq.${APP_SLUG}&relationship_type=eq.nav_contains&is_active=eq.true&to_entity_id=in.(${archiveIds.join(',')})`,
      { method: 'PATCH', prefer: 'return=minimal', body: { is_active: false } }
    );
    await rest(
      `relationships?app_slug=eq.${APP_SLUG}&relationship_type=eq.nav_contains&is_active=eq.true&from_entity_id=in.(${archiveIds.join(',')})`,
      { method: 'PATCH', prefer: 'return=minimal', body: { is_active: false } }
    );
  }

  // 2. Update app_taxes L2 landing_page -> /finance/taxes/checklist
  await rest(`entities?id=eq.${encodeURIComponent(appTaxesRow.id)}&app_slug=eq.${APP_SLUG}`, {
    method: 'PATCH',
    prefer: 'return=minimal',
    body: {
      name: 'Taxes',
      status: 'ACTIVE',
      is_active: true,
      parent_id: hubFinanceId,
      data: {
        ...(appTaxesRow.data || {}),
        kind: 'app_nav_item',
        nav_key: 'app_taxes',
        slug: 'taxes',
        label: 'Taxes',
        level: 2,
        rank: 30,
        parent_id: 'hub_finance',
        landing_page: '/finance/taxes/checklist',
        roles: ROLES,
      },
      updated_at: nowIso,
    },
  });

  // 3. Upsert the 3 unified L3s + L4 filters
  await rest('entities?on_conflict=app_slug,entity_type,slug', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: SPECS.map(([key, label, slug, level, rank, parentKey, landing, kind]) => ({
      app_slug: APP_SLUG,
      entity_type: 'nav_item',
      slug: key,
      name: label,
      status: 'ACTIVE',
      is_active: true,
      parent_id: parentKey === 'app_taxes' ? appTaxesRow.id : null,
      data: {
        kind,
        nav_key: key,
        slug,
        label,
        level,
        rank,
        roles: ROLES,
        parent_id: parentKey,
        landing_page: landing,
      },
      updated_at: nowIso,
    })),
  });

  const seeded = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=in.(${SLUGS.map((s) => encodeURIComponent(s)).join(',')})&select=id,slug,parent_id`
  );
  const idBySlug = new Map((seeded || []).map((r) => [r.slug, r.id]));
  idBySlug.set('app_taxes', appTaxesRow.id);

  for (const [key, , , , , parentKey] of SPECS) {
    const id = idBySlug.get(key);
    const parentId = idBySlug.get(parentKey);
    const cur = seeded.find((r) => r.slug === key);
    if (!id || !parentId) throw new Error(`Missing UUID for ${key} -> ${parentKey}`);
    if (cur.parent_id !== parentId) {
      await rest(`entities?id=eq.${encodeURIComponent(id)}&app_slug=eq.${APP_SLUG}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { parent_id: parentId, updated_at: nowIso },
      });
    }
  }

  // 4. Re-parent active l4_tax_year_* to l3_fin_tax_by_year
  const byYearId = idBySlug.get('l3_fin_tax_by_year');
  const yearNavRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=like.l4_tax_year_*&is_active=eq.true&select=id,slug,name,data`
  );
  for (const yrRow of yearNavRows || []) {
    const yrStr = String(yrRow.data?.slug || yrRow.name || '').trim();
    await rest(`entities?id=eq.${encodeURIComponent(yrRow.id)}&app_slug=eq.${APP_SLUG}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: {
        parent_id: byYearId,
        data: {
          ...(yrRow.data || {}),
          parent_id: 'l3_fin_tax_by_year',
          roles: ROLES,
          landing_page: `/finance/taxes/by-year?year=${yrStr}`,
        },
        updated_at: nowIso,
      },
    });
  }

  // 5. Upsert nav_contains edges
  const relPayload = [
    ...SPECS.map(([key, , , level, , parentKey]) => ({
      app_slug: APP_SLUG,
      from_entity_id: idBySlug.get(parentKey),
      to_entity_id: idBySlug.get(key),
      relationship_type: 'nav_contains',
      is_active: true,
      metadata: {
        kind: 'nav_contains',
        parent_nav_key: parentKey,
        child_nav_key: key,
        level,
        app_domain: 'cloudbaud.com',
        source: '039_cbdc_spoke_taxes_unified_3l3',
      },
    })),
    ...(yearNavRows || []).map((yrRow) => ({
      app_slug: APP_SLUG,
      from_entity_id: byYearId,
      to_entity_id: yrRow.id,
      relationship_type: 'nav_contains',
      is_active: true,
      metadata: {
        kind: 'nav_contains',
        parent_nav_key: 'l3_fin_tax_by_year',
        child_nav_key: yrRow.slug,
        level: 4,
        app_domain: 'cloudbaud.com',
        source: '039_cbdc_spoke_taxes_unified_3l3',
      },
    })),
  ];

  await rest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: relPayload,
  });

  // 6. Clean preparer software labels from finance.entities (david-rumsey + tax_return rows)
  const finRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&workspace_id=eq.${CLOUDBAUD_WS_ID}&entity_type=in.(person,tax_return)&is_active=eq.true&select=id,slug,data`,
    { schema: 'finance' }
  );
  for (const row of finRows || []) {
    if (!row?.data) continue;
    if ('software' in row.data || 'preparer_software' in row.data) {
      const nextData = { ...row.data };
      delete nextData.software;
      delete nextData.preparer_software;
      await rest(`entities?id=eq.${encodeURIComponent(row.id)}`, {
        schema: 'finance',
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { data: nextData, updated_at: nowIso },
      });
    }
  }

  // 7. Audit event
  const opKey = crypto.createHash('md5').update('cloudbaud|spoke|039_cbdc_spoke_taxes_unified_3l3|v1').digest('hex');
  const existingEv = await rest(
    `events?app_slug=eq.${APP_SLUG}&payload->>operation_key=eq.${opKey}&select=id&limit=1`
  );
  if (!existingEv?.length) {
    await rest('events', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        app_slug: APP_SLUG,
        entity_id: appTaxesRow.id,
        entity_type: 'nav_item',
        entity_slug: 'app_taxes',
        event_type: 'nav_seed.taxes_unified_3l3_applied',
        actor: 'jish.nath@cloudbaud.com',
        payload: {
          operation_key: opKey,
          l2_key: 'app_taxes',
          l3_keys: ['l3_fin_tax_checklist', 'l3_fin_tax_by_year', 'l3_fin_tax_multi_year'],
        },
      },
    });
  }

  console.log('Applied unified 3-L3 Taxes nav tree to live CBDC-SPOKE.');
}

// Verification
const allActiveNav = await rest(
  `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&is_active=eq.true&select=id,slug,name,parent_id,data`
);
const activeTaxL2s = (allActiveNav || []).filter(
  (r) => (r.data?.level === 2 || r.data?.kind === 'app_nav_item') && (r.slug === 'app_tax' || r.slug === 'app_taxes')
);
const activeUnderTaxes = (allActiveNav || []).filter((r) => {
  const p = r.data?.parent_id;
  return (
    p === 'app_taxes' ||
    p === 'l3_fin_tax_checklist' ||
    p === 'l3_fin_tax_by_year' ||
    p === 'l3_fin_tax_multi_year'
  );
});

const nodeIds = activeUnderTaxes.map((r) => r.id);
const relRows = nodeIds.length
  ? await rest(
      `relationships?app_slug=eq.${APP_SLUG}&is_active=eq.true&relationship_type=eq.nav_contains&to_entity_id=in.(${nodeIds.join(',')})&select=from_entity_id,to_entity_id`
    )
  : [];

console.log('=== ACTIVE TAXES L3/L4 TREE ===');
console.table(
  activeUnderTaxes
    .map((r) => ({
      level: r.data?.level,
      rank: r.data?.rank,
      slug: r.slug,
      label: r.data?.label || r.name,
      parent_key: r.data?.parent_id,
      has_parent_uuid: Boolean(r.parent_id),
      landing_page: r.data?.landing_page,
    }))
    .sort((a, b) => a.level - b.level || a.rank - b.rank || a.slug.localeCompare(b.slug))
);

console.log('=== VERIFICATION SUMMARY ===', {
  active_tax_l2_count: activeTaxL2s.length,
  active_l3_count: activeUnderTaxes.filter((r) => r.data?.level === 3).length,
  active_l4_count: activeUnderTaxes.filter((r) => r.data?.level === 4).length,
  all_have_parent_uuid: activeUnderTaxes.every((r) => Boolean(r.parent_id)),
  active_nav_contains_count: relRows.length,
  any_lacerte_in_nav: activeUnderTaxes.some((r) => JSON.stringify(r).toLowerCase().includes('lacerte')),
});
