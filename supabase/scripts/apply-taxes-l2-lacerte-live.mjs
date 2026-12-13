#!/usr/bin/env node
// Applies 038 (Taxes L2 consolidation + Taxpayer Prep / David Lacerte / 1040 Workbench L3/L4 tree)
// to live CBDC-SPOKE via PostgREST. Pass --verify for read-only verification. Never prints secret values.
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

async function rest(relPath, { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: SPOKE_KEY,
    Authorization: `Bearer ${SPOKE_KEY}`,
    'Accept-Profile': 'saas',
  };
  if (body !== undefined || method === 'PATCH' || method === 'POST') {
    headers['Content-Profile'] = 'saas';
    headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;
  }
  const res = await fetch(`${SPOKE_URL}/rest/v1/${relPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${relPath.split('?')[0]} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const ROLES = ['app_admin', 'sys_admin', 'client_admin', 'accountant', 'cpa_external'];

const ARCHIVE_SLUGS = [
  'app_tax',
  'l3_fin_tax_profiles',
  'l3_fin_tax_returns',
  'l3_fin_tax_notices',
  'l4_fin_tax_prof_all',
  'l4_fin_tax_prof_us',
  'l4_fin_tax_prof_in',
  'l4_fin_tax_ret_all',
  'l4_fin_tax_ret_draft',
  'l4_fin_tax_ret_filed',
  'l4_fin_tax_not_all',
  'l4_fin_tax_not_open',
  'l4_fin_tax_not_closed',
  'l3_fin_tax_filings',
  'l3_fin_tax_estimates',
  'l3_fin_tax_documents',
  'l3_fin_tax_compliance',
  'l4_fin_tax_fil_all',
  'l4_fin_tax_fil_fed',
  'l4_fin_tax_fil_state',
  'l4_fin_tax_fil_sales',
  'l4_fin_tax_fil_submitted',
  'l4_fin_tax_fil_accepted',
  'l4_fin_tax_est_current',
  'l4_fin_tax_est_upcoming',
  'l4_fin_tax_est_paid',
  'l4_fin_tax_doc_all',
  'l4_fin_tax_doc_1099',
  'l4_fin_tax_doc_sources',
  'l4_fin_tax_doc_k1',
  'l4_fin_tax_doc_notices',
  'l4_fin_tax_comp_deadlines',
  'l4_fin_tax_comp_nexus',
  'l4_fin_tax_comp_audit',
];

const SPECS = [
  ['l3_fin_tax_taxpayer', 'Taxpayer Prep (Me)', 'taxpayer', 3, 10, 'app_taxes', '/finance/taxes/taxpayer', 'left_nav_item'],
  ['l3_fin_tax_cpa_lacerte', 'David / Lacerte (CPA)', 'cpa-lacerte', 3, 20, 'app_taxes', '/finance/taxes/cpa-lacerte', 'left_nav_item'],
  ['l3_fin_tax_workbench', '1040 Workbench', 'workbench', 3, 30, 'app_taxes', '/finance/taxes/workbench', 'left_nav_item'],

  ['l4_tax_tp_all', 'All Items', 'all', 4, 10, 'l3_fin_tax_taxpayer', '/finance/taxes/taxpayer', 'filter_nav_item'],
  ['l4_tax_tp_missing', 'Missing / To Upload', 'missing', 4, 20, 'l3_fin_tax_taxpayer', '/finance/taxes/taxpayer?filter=missing', 'filter_nav_item'],
  ['l4_tax_tp_ready', 'Ready for David', 'ready', 4, 30, 'l3_fin_tax_taxpayer', '/finance/taxes/taxpayer?filter=ready_for_cpa', 'filter_nav_item'],
  ['l4_tax_tp_action', 'Open Q&A / Sign-Off', 'signoff', 4, 40, 'l3_fin_tax_taxpayer', '/finance/taxes/taxpayer?filter=needs_action', 'filter_nav_item'],

  ['l4_tax_cpa_all', 'All Lacerte Screens', 'all', 4, 10, 'l3_fin_tax_cpa_lacerte', '/finance/taxes/cpa-lacerte', 'filter_nav_item'],
  ['l4_tax_cpa_ready', 'Ready to Key In', 'ready-to-key', 4, 20, 'l3_fin_tax_cpa_lacerte', '/finance/taxes/cpa-lacerte?filter=ready_to_key', 'filter_nav_item'],
  ['l4_tax_cpa_entered', 'Entered in Lacerte', 'in-lacerte', 4, 30, 'l3_fin_tax_cpa_lacerte', '/finance/taxes/cpa-lacerte?filter=entered_lacerte', 'filter_nav_item'],
  ['l4_tax_cpa_reconciled', 'Reconciled & E-File', 'reconciled', 4, 40, 'l3_fin_tax_cpa_lacerte', '/finance/taxes/cpa-lacerte?filter=reconciled', 'filter_nav_item'],
];

const SLUGS = SPECS.map((s) => s[0]);

if (!VERIFY_ONLY) {
  const nowIso = new Date().toISOString();

  // 1. Locate hub_finance and app_taxes
  const [hubFinRows, appTaxesRows] = await Promise.all([
    rest(`entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=eq.hub_finance&is_active=eq.true&select=id,slug`),
    rest(`entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=eq.app_taxes&select=id,slug,data`),
  ]);
  const hubFinanceId = hubFinRows?.[0]?.id;
  if (!hubFinanceId) throw new Error('Missing hub_finance nav_item in live CBDC-SPOKE');
  const appTaxesRow = appTaxesRows?.[0];
  if (!appTaxesRow?.id) throw new Error('Missing app_taxes nav_item in live CBDC-SPOKE');

  // 2. Soft-archive duplicate app_tax subtree & legacy generic L3/L4s
  const archiveRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=in.(${ARCHIVE_SLUGS.map((s) => encodeURIComponent(s)).join(',')})&select=id,slug,is_active`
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
      {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { is_active: false },
      }
    );
    await rest(
      `relationships?app_slug=eq.${APP_SLUG}&relationship_type=eq.nav_contains&is_active=eq.true&from_entity_id=in.(${archiveIds.join(',')})`,
      {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { is_active: false },
      }
    );
  }

  // 3. Ensure app_taxes L2 points to /finance/taxes/taxpayer with CPA roles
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
        landing_page: '/finance/taxes/taxpayer',
        roles: ROLES,
      },
      updated_at: nowIso,
    },
  });

  // 4. Upsert the 3 lean L3s + L4 filters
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
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=in.(${SLUGS.map((s) => encodeURIComponent(s)).join(',')})&select=id,slug,parent_id,data`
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

  // 5. Re-parent existing active l4_tax_year_* nodes to l3_fin_tax_workbench
  const workbenchId = idBySlug.get('l3_fin_tax_workbench');
  const yearNavRows = await rest(
    `entities?app_slug=eq.${APP_SLUG}&entity_type=eq.nav_item&slug=like.l4_tax_year_*&is_active=eq.true&select=id,slug,name,parent_id,data`
  );
  for (const yrRow of yearNavRows || []) {
    const yrStr = String(yrRow.data?.slug || yrRow.name || '').trim();
    const nextData = {
      ...(yrRow.data || {}),
      parent_id: 'l3_fin_tax_workbench',
      roles: ROLES,
      landing_page: `/finance/taxes/workbench?year=${yrStr}`,
    };
    await rest(`entities?id=eq.${encodeURIComponent(yrRow.id)}&app_slug=eq.${APP_SLUG}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: {
        parent_id: workbenchId,
        data: nextData,
        updated_at: nowIso,
      },
    });
  }

  // 6. Upsert nav_contains edges for new L3/L4s and re-parented year L4s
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
        source: '038_cbdc_spoke_taxes_l2_taxpayer_cpa_lacerte',
      },
    })),
    ...(yearNavRows || []).map((yrRow) => ({
      app_slug: APP_SLUG,
      from_entity_id: workbenchId,
      to_entity_id: yrRow.id,
      relationship_type: 'nav_contains',
      is_active: true,
      metadata: {
        kind: 'nav_contains',
        parent_nav_key: 'l3_fin_tax_workbench',
        child_nav_key: yrRow.slug,
        level: 4,
        app_domain: 'cloudbaud.com',
        source: '038_cbdc_spoke_taxes_l2_taxpayer_cpa_lacerte',
      },
    })),
  ];

  await rest('relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: relPayload,
  });

  // 7. Append idempotent audit event
  const opKey = crypto
    .createHash('md5')
    .update('cloudbaud|spoke|038_cbdc_spoke_taxes_l2_taxpayer_cpa_lacerte|v1')
    .digest('hex');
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
        event_type: 'nav_seed.taxes_l2_taxpayer_cpa_lacerte_applied',
        actor: 'jish.nath@cloudbaud.com',
        payload: {
          operation_key: opKey,
          l2_key: 'app_taxes',
          l3_keys: ['l3_fin_tax_taxpayer', 'l3_fin_tax_cpa_lacerte', 'l3_fin_tax_workbench'],
          archived_count: archiveIds.length,
          year_count: (yearNavRows || []).length,
        },
      },
    });
  }

  console.log(
    `Applied Taxes L2/L3/L4 redesign: archived ${archiveIds.length} stale nodes, upserted ${SPECS.length} nodes, re-parented ${(yearNavRows || []).length} tax year L4s.`
  );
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
    p === 'l3_fin_tax_taxpayer' ||
    p === 'l3_fin_tax_cpa_lacerte' ||
    p === 'l3_fin_tax_workbench'
  );
});

const nodeIds = activeUnderTaxes.map((r) => r.id);
const relRows = nodeIds.length
  ? await rest(
      `relationships?app_slug=eq.${APP_SLUG}&is_active=eq.true&relationship_type=eq.nav_contains&to_entity_id=in.(${nodeIds.join(',')})&select=from_entity_id,to_entity_id`
    )
  : [];

const evRows = await rest(
  `events?app_slug=eq.${APP_SLUG}&entity_slug=eq.app_taxes&event_type=eq.nav_seed.taxes_l2_taxpayer_cpa_lacerte_applied&select=event_type,actor,created_at`
);

console.log('=== ACTIVE TAX L2 NODES ===');
console.table(
  activeTaxL2s.map((r) => ({
    slug: r.slug,
    label: r.data?.label || r.name,
    landing_page: r.data?.landing_page,
  }))
);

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

console.log('=== LIVE VERIFICATION SUMMARY ===', {
  active_tax_l2_count: activeTaxL2s.length,
  active_l3_count: activeUnderTaxes.filter((r) => r.data?.level === 3).length,
  active_l4_count: activeUnderTaxes.filter((r) => r.data?.level === 4).length,
  all_have_parent_uuid: activeUnderTaxes.every((r) => Boolean(r.parent_id)),
  active_nav_contains_count: relRows.length,
  audit_event_count: evRows.length,
});
