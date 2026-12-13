#!/usr/bin/env node
// Applies 040 (Separate Filing vs By Year multi-select analysis under Taxes L2) to live CBDC-SPOKE.
// Pass --verify for read-only verification.
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const APP_SLUG = 'cloudbaud';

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
  'l3_fin_tax_multi_year',
  'l3_fin_tax_by_year',
  'l4_tax_my_all',
  'l4_tax_my_income',
  'l4_tax_my_deductions',
  'l4_tax_my_tax_credits',
  'l4_tax_my_payments',
  'l4_tax_my_refund_owe',
  'l4_tax_my_carryforwards',
];

const SPECS = [
  ['l3_fin_tax_checklist', 'Checklist', 'checklist', 3, 10, 'app_taxes', '/finance/taxes/checklist', 'left_nav_item'],
  ['l3_fin_tax_filing', 'Filing', 'filing', 3, 20, 'app_taxes', '/finance/taxes/filing', 'left_nav_item'],

  ['l4_tax_chk_all', 'All Items', 'all', 4, 10, 'l3_fin_tax_checklist', '/finance/taxes/checklist', 'filter_nav_item'],
  ['l4_tax_chk_taxpayer', 'My Action', 'taxpayer', 4, 20, 'l3_fin_tax_checklist', '/finance/taxes/checklist?filter=taxpayer', 'filter_nav_item'],
  ['l4_tax_chk_cpa', 'With CPA', 'cpa', 4, 30, 'l3_fin_tax_checklist', '/finance/taxes/checklist?filter=cpa', 'filter_nav_item'],
  ['l4_tax_chk_reconciled', 'Reconciled', 'reconciled', 4, 40, 'l3_fin_tax_checklist', '/finance/taxes/checklist?filter=reconciled', 'filter_nav_item'],

  ['l4_tax_fil_income', 'Income', 'income', 4, 10, 'l3_fin_tax_filing', '/finance/taxes/filing?section=income', 'filter_nav_item'],
  ['l4_tax_fil_deductions', 'Deductions', 'deductions', 4, 20, 'l3_fin_tax_filing', '/finance/taxes/filing?section=deductions', 'filter_nav_item'],
  ['l4_tax_fil_tax_credits', 'Tax & Credits', 'tax-credits', 4, 30, 'l3_fin_tax_filing', '/finance/taxes/filing?section=tax_credits', 'filter_nav_item'],
  ['l4_tax_fil_payments', 'Payments', 'payments', 4, 40, 'l3_fin_tax_filing', '/finance/taxes/filing?section=payments', 'filter_nav_item'],
  ['l4_tax_fil_refund_owe', 'Refund / Owe', 'refund-owe', 4, 50, 'l3_fin_tax_filing', '/finance/taxes/filing?section=refund_owe', 'filter_nav_item'],
  ['l4_tax_fil_all', 'All Sections', 'all', 4, 60, 'l3_fin_tax_filing', '/finance/taxes/filing?section=all', 'filter_nav_item'],

  ['l4_tax_year_2026', '2026', '2026', 4, 974, 'app_taxes', '/finance/taxes/by-year?years=2026', 'filter_nav_item'],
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

  // 1. Archive l3_fin_tax_multi_year & l4_tax_my_*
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

  // 2. Update app_taxes L2 landing_page -> /finance/taxes/filing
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
        landing_page: '/finance/taxes/filing',
        roles: ROLES,
      },
      updated_at: nowIso,
    },
  });

  // 3. Upsert tax-year-2026 entity
  await rest('entities?on_conflict=app_slug,entity_type,slug', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: {
      app_slug: APP_SLUG,
      entity_type: 'tax_year',
      slug: 'tax-year-2026',
      name: '2026',
      status: 'ACTIVE',
      is_active: true,
      data: {
        kind: 'tax_year',
        year: 2026,
        label: '2026',
        status: 'ACTIVE',
        app_domain: 'cloudbaud.com',
        filing_status: 'baseline',
      },
      updated_at: nowIso,
    },
  });

  // 4. Upsert L3s & L4s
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

  // 5. Parent all active l4_tax_year_* under app_taxes -> ?years=<yr> (By Year removed from L3)
  const yearNavRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=like.l4_tax_year_*&is_active=eq.true&select=id,slug,name,data`
  );
  for (const yrRow of yearNavRows || []) {
    const yrStr = String(yrRow.data?.slug || yrRow.name || '').trim();
    const yrNum = Number(yrStr);
    await rest(`entities?id=eq.${encodeURIComponent(yrRow.id)}&app_slug=eq.${APP_SLUG}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: {
        parent_id: appTaxesRow.id,
        data: {
          ...(yrRow.data || {}),
          parent_id: 'app_taxes',
          rank: Number.isFinite(yrNum) ? 3000 - yrNum : yrRow.data?.rank,
          roles: ROLES,
          landing_page: `/finance/taxes/by-year?years=${yrStr}`,
        },
        updated_at: nowIso,
      },
    });
  }

  // 6. Upsert nav_contains edges (avoid duplicating l4_tax_year_2026)
  const specRelPayload = SPECS.filter(([key]) => !key.startsWith('l4_tax_year_')).map(([key, , , level, , parentKey]) => ({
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
      source: '040_cbdc_spoke_taxes_filing_and_analyze',
    },
  }));
  const yearRelPayload = (yearNavRows || []).map((yrRow) => ({
    app_slug: APP_SLUG,
    from_entity_id: appTaxesRow.id,
    to_entity_id: yrRow.id,
    relationship_type: 'nav_contains',
    is_active: true,
    metadata: {
      kind: 'nav_contains',
      parent_nav_key: 'app_taxes',
      child_nav_key: yrRow.slug,
      level: 4,
      app_domain: 'cloudbaud.com',
      source: '040_cbdc_spoke_taxes_filing_and_analyze',
    },
  }));

  await rest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: [...specRelPayload, ...yearRelPayload],
  });

  // 7. Audit event
  const opKey = crypto.createHash('md5').update('cloudbaud|spoke|040_cbdc_spoke_taxes_filing_and_analyze|v1').digest('hex');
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
        event_type: 'nav_seed.taxes_filing_and_analyze_applied',
        actor: 'jish.nath@cloudbaud.com',
        payload: {
          operation_key: opKey,
          l2_key: 'app_taxes',
          l3_keys: ['l3_fin_tax_checklist', 'l3_fin_tax_filing', 'l3_fin_tax_by_year'],
        },
      },
    });
  }

  console.log('Applied 040 Filing vs By Year Taxes nav tree to live CBDC-SPOKE.');
}

// Verification
const [allActiveNav, taxYear2026Rows] = await Promise.all([
  rest(`entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&is_active=eq.true&select=id,slug,name,parent_id,data`),
  rest(`entities?app_slug=eq.${APP_SLUG}&entity_type=eq.tax_year&slug=eq.tax-year-2026&is_active=eq.true&select=id,slug,name`),
]);

const activeTaxL2s = (allActiveNav || []).filter(
  (r) => (r.data?.level === 2 || r.data?.kind === 'app_nav_item') && (r.slug === 'app_tax' || r.slug === 'app_taxes')
);
const activeUnderTaxes = (allActiveNav || []).filter((r) => {
  const p = r.data?.parent_id;
  return (
    p === 'app_taxes' ||
    p === 'l3_fin_tax_checklist' ||
    p === 'l3_fin_tax_filing'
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
  has_by_year_in_l3: activeUnderTaxes.some((r) => r.data?.level === 3 && (r.slug === 'l3_fin_tax_by_year' || String(r.data?.label || r.name).toLowerCase() === 'by year')),
  any_lacerte_in_nav: activeUnderTaxes.some((r) => JSON.stringify(r).toLowerCase().includes('lacerte')),
  has_2026_tax_year: (taxYear2026Rows || []).length === 1,
});
