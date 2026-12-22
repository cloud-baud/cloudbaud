#!/usr/bin/env node
// Idempotent, additive sync: realwize.pro (saas.*) -> cloudbaud.com (finance.*)
// 1. Ensures Surrey Evolve Condo + Cherry Crest sale_disposition exist in RealWize Spoke (no-overwrite).
// 2. Pulls all properties, property_monthly_ledger rows, and property-tagged ledger_transaction rows.
// 3. Upserts normalized real_estate_property, real_estate_schedule_e, real_estate_expense,
//    real_estate_capital_gain (no-overwrite merge!), and prop-surrey-evolve tax_subject into CBDC finance.*
// 4. Updates finance.policies (integration.realwize_feed) and appends an idempotent finance.events record.
// Pass --verify for read-only verification. Never prints secrets.
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const VERIFY_ONLY = process.argv.includes('--verify');
const CB_APP_SLUG = 'cloudbaud';
const CB_FINANCE_WORKSPACE_ID = '3b632c8c-849a-463f-88f6-1e9cceb050c9';
const RW_APP_SLUG = 'realwize-pro';
const RW_WORKSPACE_SLUG = 'rudins-holdings';
const RW_OWNER_EMAIL = 'rudins.holdings@realwize.pro';

function parseEnvFile(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const i = trimmed.indexOf('=');
    if (i === -1) continue;
    out[trimmed.slice(0, i).trim()] = trimmed.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const cbEnv = parseEnvFile(path.resolve(process.cwd(), '.env'));
const rwEnv = parseEnvFile(path.resolve(process.cwd(), '../realwize.pro/.env'));

const CB_SPOKE_URL = (cbEnv.CLOUDBAUD_SUPABASE_SPOKE_URL || '').replace(/\/$/, '');
const CB_SPOKE_KEY = (cbEnv.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();
const RW_SPOKE_URL = (
  cbEnv.REAL_SUPABASE_SPOKE_URL ||
  cbEnv.REALWIZE_SUPABASE_SPOKE_URL ||
  rwEnv.REAL_SUPABASE_SPOKE_URL ||
  rwEnv.REALWIZE_SUPABASE_SPOKE_URL ||
  ''
).replace(/\/$/, '');
const RW_SPOKE_KEY = (
  cbEnv.REAL_SUPABASE_SPOKE_SERVICE_ROLE_KEY ||
  cbEnv.REALWIZE_SUPABASE_SPOKE_SERVICE_ROLE_KEY ||
  rwEnv.REAL_SUPABASE_SPOKE_SERVICE_ROLE_KEY ||
  rwEnv.REALWIZE_SUPABASE_SPOKE_SERVICE_ROLE_KEY ||
  ''
).trim();

if (!CB_SPOKE_URL || !CB_SPOKE_KEY) {
  console.error('Missing CloudBaud Spoke credentials in .env');
  process.exit(2);
}
if (!VERIFY_ONLY && (!RW_SPOKE_URL || !RW_SPOKE_KEY)) {
  console.error('Missing RealWize Spoke credentials (checked .env and ../realwize.pro/.env)');
  process.exit(2);
}

function makeRest(baseUrl, key, schema) {
  return async function rest(relPath, { method = 'GET', body, prefer } = {}) {
    const headers = {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Accept-Profile': schema,
    };
    if (body !== undefined || method === 'POST' || method === 'PATCH') {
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
      throw new Error(`[${schema}] ${method} ${relPath.split('?')[0]} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
    }
    return text ? JSON.parse(text) : null;
  };
}

const rwSaas = RW_SPOKE_URL && RW_SPOKE_KEY ? makeRest(RW_SPOKE_URL, RW_SPOKE_KEY, 'saas') : null;
const cbFin = makeRest(CB_SPOKE_URL, CB_SPOKE_KEY, 'finance');

function numOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function numOrZero(v) {
  const n = numOrNull(v);
  return n === null ? 0 : n;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function computeCapitalGainMetrics(disp) {
  const purchaseUsd = numOrNull(disp?.purchase_price_usd);
  const saleUsd = numOrNull(disp?.sale_price_usd);
  const improvements = numOrZero(disp?.capital_improvements_usd);
  const depr = numOrZero(disp?.accumulated_depreciation_usd);
  const sellingExp = numOrZero(disp?.selling_expenses_usd);

  if (purchaseUsd === null || saleUsd === null) {
    return {
      adjusted_basis_usd: null,
      net_proceeds_usd: saleUsd !== null ? round2(saleUsd - sellingExp) : null,
      total_gain_usd: null,
      section_1250_recapture_usd: null,
      long_term_capital_gain_usd: null,
      is_complete: false,
    };
  }
  const adjustedBasis = round2(purchaseUsd + improvements - depr);
  const netProceeds = round2(saleUsd - sellingExp);
  const totalGain = round2(netProceeds - adjustedBasis);
  const sec1250 = totalGain > 0 ? round2(Math.min(depr, totalGain)) : 0;
  const ltcg = round2(totalGain - sec1250);
  return {
    adjusted_basis_usd: adjustedBasis,
    net_proceeds_usd: netProceeds,
    total_gain_usd: totalGain,
    section_1250_recapture_usd: sec1250,
    long_term_capital_gain_usd: ltcg,
    is_complete: true,
  };
}

function normalizeMonthlyTotals(monthlyBreakdown, fxRate = 1) {
  const out = {
    rents_received: 0,
    hoa: 0,
    taxes: 0,
    insurance: 0,
    repairs: 0,
    cleaning: 0,
    management: 0,
    commissions: 0,
    mortgage_interest: 0,
    professional: 0,
    other: 0,
  };
  if (!monthlyBreakdown || typeof monthlyBreakdown !== 'object') return null;
  for (const m of Object.values(monthlyBreakdown)) {
    if (!m || typeof m !== 'object') continue;
    out.rents_received += numOrZero(m.rents_received);
    out.hoa += numOrZero(m.hoa_other);
    out.taxes += numOrZero(m.taxes);
    out.insurance += numOrZero(m.insurance);
    out.repairs += numOrZero(m.repairs);
    out.cleaning += numOrZero(m.cleaning_maintenance);
    out.management += numOrZero(m.management_fees);
    out.commissions += numOrZero(m.commissions);
    out.mortgage_interest += numOrZero(m.mortgage_interest) + numOrZero(m.other_interest);
    out.professional += numOrZero(m.legal_professional);
    out.other += numOrZero(m.advertising) + numOrZero(m.auto_travel) + numOrZero(m.supplies) + numOrZero(m.utilities);
  }
  const grossNative = round2(out.rents_received);
  const expNative = round2(
    out.hoa + out.taxes + out.insurance + out.repairs + out.cleaning + out.management + out.commissions + out.mortgage_interest + out.professional + out.other
  );
  const netNative = round2(grossNative - expNative);
  return {
    gross_rents: round2(grossNative * fxRate),
    hoa: round2(out.hoa * fxRate),
    taxes: round2(out.taxes * fxRate),
    insurance: round2(out.insurance * fxRate),
    repairs: round2(out.repairs * fxRate),
    cleaning: round2(out.cleaning * fxRate),
    management: round2(out.management * fxRate),
    commissions: round2(out.commissions * fxRate),
    mortgage_interest: round2(out.mortgage_interest * fxRate),
    professional: round2(out.professional * fxRate),
    other: round2(out.other * fxRate),
    total_expenses: round2(expNative * fxRate),
    net_income: round2(netNative * fxRate),
    gross_native: grossNative,
    expenses_native: expNative,
    net_native: netNative,
  };
}

async function ensureRealWizeSourceProperties() {
  const wsRows = await rwSaas(
    `entities?app_slug=eq.${RW_APP_SLUG}&entity_type=eq.workspace&slug=eq.${RW_WORKSPACE_SLUG}&is_active=eq.true&select=id,slug,name&limit=1`
  );
  const ws = wsRows?.[0] || null;
  if (!ws?.id) {
    throw new Error(`RealWize workspace '${RW_WORKSPACE_SLUG}' not found.`);
  }

  // 1. Additively ensure Surrey Evolve Condo exists in RealWize Spoke
  const surreySlug = 'prop-surrey-evolve-canada';
  const existingSurreyRows = await rwSaas(
    `entities?app_slug=eq.${RW_APP_SLUG}&entity_type=eq.property&slug=eq.${surreySlug}&limit=1&select=id,data`
  );
  const existingSurrey = existingSurreyRows?.[0] || null;
  const surreyDefaultDisposition = {
    status: 'SOLD',
    country: 'Canada',
    currency: 'CAD',
    tax_year: null,
    sale_date: null,
    purchase_date: null,
    purchase_price_native: null,
    fx_rate_purchase: null,
    purchase_price_usd: null,
    capital_improvements_usd: 0,
    accumulated_depreciation_usd: 0,
    sale_price_native: null,
    fx_rate_sale: null,
    sale_price_usd: null,
    selling_expenses_usd: 0,
    foreign_tax_paid_usd: 0,
    tax_forms: ['Form 4797', 'Schedule D', 'Form 8949', 'Form 1116'],
    notes: 'Surrey Evolve Condo (Canada) — enter closing statement purchase/sale figures to compute Schedule D / Form 4797 capital gain.',
  };

  let surreyId = existingSurrey?.id || null;
  if (!existingSurrey) {
    const inserted = await rwSaas(`entities?on_conflict=app_slug,entity_type,slug`, {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: {
        app_slug: RW_APP_SLUG,
        entity_type: 'property',
        slug: surreySlug,
        name: 'Surrey Evolve Condo',
        status: 'ACTIVE',
        is_active: true,
        data: {
          name: 'Surrey Evolve Condo',
          city: 'Surrey',
          state_province: 'BC',
          country: 'Canada',
          native_currency: 'CAD',
          property_type: 'Condo',
          asset_role: 'investment_rental',
          owner_email: RW_OWNER_EMAIL,
          owner_org_id: ws.id,
          workspace_id: ws.id,
          units: 1,
          occupied: 0,
          is_owner_occupied: false,
          is_published: false,
          tax_schedules: ['Schedule E', 'Schedule D', 'Form 8949', 'Form 4797', 'Form 1116'],
          sale_disposition: surreyDefaultDisposition,
        },
      },
    });
    surreyId = inserted?.[0]?.id || null;
    console.log('Created Surrey Evolve Condo in RealWize Spoke:', surreyId);
  } else {
    const prev = existingSurrey.data || {};
    const merged = {
      ...prev,
      tax_schedules: prev.tax_schedules || ['Schedule E', 'Schedule D', 'Form 8949', 'Form 4797', 'Form 1116'],
      sale_disposition: prev.sale_disposition || surreyDefaultDisposition,
    };
    if (JSON.stringify(merged) !== JSON.stringify(prev)) {
      await rwSaas(`entities?id=eq.${encodeURIComponent(existingSurrey.id)}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { data: merged },
      });
      console.log('Enriched existing Surrey Evolve Condo in RealWize Spoke.');
    }
  }

  if (surreyId) {
    const relCheck = await rwSaas(
      `relationships?app_slug=eq.${RW_APP_SLUG}&from_entity_id=eq.${encodeURIComponent(ws.id)}&to_entity_id=eq.${encodeURIComponent(surreyId)}&relationship_type=eq.owns_property&limit=1&select=id`
    );
    if (!relCheck?.length) {
      await rwSaas(`relationships`, {
        method: 'POST',
        prefer: 'resolution=ignore-duplicates,return=minimal',
        body: {
          app_slug: RW_APP_SLUG,
          from_entity_id: ws.id,
          to_entity_id: surreyId,
          relationship_type: 'owns_property',
          is_active: true,
          metadata: { source: 'sync-realwize-to-cloudbaud-live', property_slug: surreySlug },
        },
      });
    }
  }

  // 2. Additively enrich Cherry Crest Rental with sale_disposition (ONLY if missing)
  const cherrySlug = 'prop-cherry-crest-bellevue';
  const cherryRows = await rwSaas(
    `entities?app_slug=eq.${RW_APP_SLUG}&entity_type=eq.property&slug=eq.${cherrySlug}&limit=1&select=id,data`
  );
  const cherry = cherryRows?.[0] || null;
  if (cherry?.id && !cherry.data?.sale_disposition) {
    const tc = cherry.data?.title_commitment || {};
    const proposedSale = numOrNull(tc.proposed_sale_price_insured);
    const listPct = numOrNull(tc.listing_commission_pct) ?? 0;
    const buyPct = numOrNull(tc.buyer_broker_commission_pct) ?? 0;
    const totalPct = listPct + buyPct;
    const sellingExp = proposedSale !== null && totalPct > 0 ? round2((proposedSale * totalPct) / 100) : 0;

    const cherryDisposition = {
      status: 'PENDING_SALE',
      country: 'USA',
      currency: 'USD',
      tax_year: 2026,
      sale_date: null,
      purchase_date: cherry.data?.form_433?.purchase_date || null,
      purchase_price_native: numOrNull(cherry.data?.form_433?.purchase_price),
      fx_rate_purchase: 1,
      purchase_price_usd: numOrNull(cherry.data?.form_433?.purchase_price),
      capital_improvements_usd: 0,
      accumulated_depreciation_usd: 0,
      sale_price_native: proposedSale,
      fx_rate_sale: 1,
      sale_price_usd: proposedSale,
      listing_commission_pct: listPct || null,
      buyer_broker_commission_pct: buyPct || null,
      selling_expenses_usd: sellingExp,
      foreign_tax_paid_usd: 0,
      escrow_company: tc.company || null,
      escrow_order_number: tc.order_number || null,
      proposed_buyers: tc.proposed_buyers || null,
      tax_forms: ['Form 4797', 'Schedule D', 'Form 8949'],
      notes:
        'Proposed sale $485,000 per First American Title Commitment #4201-4379066 (5% total broker commission = $24,250). Enter original purchase basis and accumulated depreciation to finalize Schedule D / Form 4797 gain.',
    };

    await rwSaas(`entities?id=eq.${encodeURIComponent(cherry.id)}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: {
        data: {
          ...(cherry.data || {}),
          sale_disposition: cherryDisposition,
        },
      },
    });
    console.log('Enriched Cherry Crest Rental with sale_disposition (from verified Title Commitment).');
  }
}

async function upsertCbFinanceEntity({ entityType, slug, name, status = 'ACTIVE', data }) {
  const existingRows = await cbFin(
    `entities?app_slug=eq.${CB_APP_SLUG}&workspace_id=eq.${CB_FINANCE_WORKSPACE_ID}&entity_type=eq.${encodeURIComponent(entityType)}&slug=eq.${encodeURIComponent(slug)}&version=eq.1.0&limit=1&select=id,status,name,is_active,data`
  );
  const existing = existingRows?.[0] || null;
  if (existing?.id) {
    return cbFin(`entities?id=eq.${encodeURIComponent(existing.id)}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        name,
        status,
        is_active: true,
        data,
        updated_at: new Date().toISOString(),
      },
    });
  }
  return cbFin(`entities`, {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      app_slug: CB_APP_SLUG,
      workspace_id: CB_FINANCE_WORKSPACE_ID,
      entity_type: entityType,
      slug,
      name,
      status,
      is_active: true,
      version: '1.0',
      data,
    },
  });
}

async function upsertCbFinancePolicy({ policyType, scope, rule }) {
  const existingRows = await cbFin(
    `policies?app_slug=eq.${CB_APP_SLUG}&workspace_id=eq.${CB_FINANCE_WORKSPACE_ID}&policy_type=eq.${encodeURIComponent(policyType)}&limit=1&select=id`
  );
  const existing = existingRows?.[0] || null;
  if (existing?.id) {
    return cbFin(`policies?id=eq.${encodeURIComponent(existing.id)}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: {
        scope,
        rule,
        is_active: true,
        updated_at: new Date().toISOString(),
      },
    });
  }
  return cbFin(`policies`, {
    method: 'POST',
    prefer: 'return=minimal',
    body: {
      app_slug: CB_APP_SLUG,
      workspace_id: CB_FINANCE_WORKSPACE_ID,
      policy_type: policyType,
      scope,
      is_active: true,
      rule,
    },
  });
}

async function runSync() {
  const nowIso = new Date().toISOString();
  console.log('1/4 Ensuring Surrey Evolve Condo & Cherry Crest sale_disposition in RealWize Spoke...');
  await ensureRealWizeSourceProperties();

  console.log('2/4 Reading live properties, monthly ledgers, and property-tagged transactions from RealWize Spoke...');
  const [rwProps, rwLedgers, rwTxs, existingCapGains] = await Promise.all([
    rwSaas(`entities?app_slug=eq.${RW_APP_SLUG}&entity_type=eq.property&is_active=eq.true&select=id,slug,name,status,data&limit=200`),
    rwSaas(`entities?app_slug=eq.${RW_APP_SLUG}&entity_type=eq.property_monthly_ledger&is_active=eq.true&select=id,slug,name,status,data&limit=500`),
    rwSaas(`entities?app_slug=eq.${RW_APP_SLUG}&entity_type=eq.ledger_transaction&is_active=eq.true&data->>property_slug=not.is.null&select=id,slug,name,status,data&limit=2000`),
    cbFin(`entities?app_slug=eq.${CB_APP_SLUG}&entity_type=eq.real_estate_capital_gain&is_active=eq.true&select=id,slug,name,data&limit=200`),
  ]);

  const props = Array.isArray(rwProps) ? rwProps : [];
  const ledgers = Array.isArray(rwLedgers) ? rwLedgers : [];
  const txs = Array.isArray(rwTxs) ? rwTxs : [];
  const capGainBySlug = new Map((Array.isArray(existingCapGains) ? existingCapGains : []).map((r) => [r.slug, r]));

  console.log(`   Pulled ${props.length} properties, ${ledgers.length} monthly ledgers, ${txs.length} property-tagged transactions.`);

  // Index monthly ledgers by property_slug|year
  const ledgerMap = new Map();
  for (const l of ledgers) {
    const pSlug = String(l.data?.property_slug || '').trim();
    const yr = Number(l.data?.year || l.data?.tax_year || 0);
    if (pSlug && yr) ledgerMap.set(`${pSlug}|${yr}`, l);
  }

  console.log('3/4 Syncing normalized entities into CBDC-SPOKE finance schema...');
  let countProps = 0;
  let countSchE = 0;
  let countExpenses = 0;
  let countCapGains = 0;

  for (const p of props) {
    const d = p.data || {};
    const f433 = d.form_433 || {};
    const tc = d.title_commitment || {};
    const currency = d.native_currency || (d.country === 'Canada' ? 'CAD' : d.country === 'India' ? 'INR' : 'USD');
    const propSnap = {
      source_app: RW_APP_SLUG,
      source_domain: 'realwize.pro',
      source_entity_id: p.id,
      property_slug: p.slug,
      property_name: p.name,
      address_line1: d.street_address || d.address_line1 || tc.property_address_on_title || '',
      address_line2: d.street_address_2 || d.address_line2 || '',
      city: d.city || '',
      state_province: d.state_province || d.state || '',
      postal_code: d.postal_code || d.zip || '',
      country: d.country || '',
      currency,
      property_type: d.property_type || '',
      asset_role: d.asset_role || '',
      is_owner_occupied: Boolean(d.is_owner_occupied),
      occupying_entity: d.occupying_entity || null,
      vesting: f433.title_holders || tc.vesting || null,
      current_fmv: numOrNull(f433.current_fmv ?? d.current_fmv),
      assessed_value: numOrNull(f433.assessed_value),
      loan_balance: numOrNull(f433.loan_balance),
      other_liens_balance: numOrNull(f433.other_liens_balance),
      lender_name: f433.lender_name || d.mortgage_summary?.lender || null,
      lien_status: f433.lien_status || null,
      monthly_revenue: numOrNull(d.monthly_revenue ?? d.expected_rent),
      monthly_hoa: numOrNull(f433.monthly_hoa ?? d.hoa_summary?.monthly_dues),
      annual_property_tax: numOrNull(f433.annual_property_tax),
      annual_insurance: numOrNull(f433.annual_insurance ?? d.insurance_summary?.annual_premium),
      tax_schedules: d.tax_schedules || f433.tax_schedules || [],
      sale_disposition: d.sale_disposition || null,
      title_commitment: tc.order_number ? tc : null,
      synced_at: nowIso,
    };

    await upsertCbFinanceEntity({
      entityType: 'real_estate_property',
      slug: `rw-${p.slug}`,
      name: p.name,
      status: p.status || 'ACTIVE',
      data: propSnap,
    });
    countProps += 1;

    // Schedule E annual rows from property.data.schedule_e_history + matching monthly ledgers
    const seenYears = new Set();
    const history = Array.isArray(d.schedule_e_history) ? d.schedule_e_history : [];
    for (const row of history) {
      const yr = Number(row?.year || 0);
      if (!yr) continue;
      seenYears.add(yr);
      const ml = ledgerMap.get(`${p.slug}|${yr}`);
      const fxRate = numOrNull(row.fx_rate ?? ml?.data?.fx_rate) ?? 1;
      await upsertCbFinanceEntity({
        entityType: 'real_estate_schedule_e',
        slug: `rw-sche-${p.slug}-${yr}`,
        name: `${p.name} — Schedule E (${yr})`,
        data: {
          source_app: RW_APP_SLUG,
          property_slug: p.slug,
          property_name: p.name,
          country: d.country || '',
          tax_year: yr,
          currency,
          fx_rate: fxRate,
          gross_rents: numOrZero(row.gross_rents),
          hoa: numOrZero(row.hoa),
          taxes: numOrZero(row.taxes),
          insurance: numOrZero(row.insurance),
          repairs: numOrZero(row.repairs),
          cleaning: numOrZero(row.cleaning),
          management: numOrZero(row.management),
          commissions: numOrZero(row.commissions),
          mortgage_interest: numOrZero(row.mortgage_interest),
          professional: numOrZero(row.professional),
          total_expenses: numOrZero(row.total_expenses),
          net_income: numOrZero(row.net_income),
          gross_native: numOrNull(row.gross_cad),
          expenses_native: numOrNull(row.expenses_cad),
          net_native: numOrNull(row.net_cad),
          monthly_breakdown: ml?.data?.months || ml?.data?.monthly || null,
          synced_at: nowIso,
        },
      });
      countSchE += 1;
    }

    // Also include any monthly ledger year missing from schedule_e_history
    for (const [k, ml] of ledgerMap.entries()) {
      const [mSlug, mYrStr] = k.split('|');
      const mYr = Number(mYrStr);
      if (mSlug !== p.slug || !mYr || seenYears.has(mYr)) continue;
      const fxRate = numOrNull(ml.data?.fx_rate) ?? 1;
      const totals = normalizeMonthlyTotals(ml.data?.months || ml.data?.monthly, fxRate) || {};
      await upsertCbFinanceEntity({
        entityType: 'real_estate_schedule_e',
        slug: `rw-sche-${p.slug}-${mYr}`,
        name: `${p.name} — Schedule E (${mYr})`,
        data: {
          source_app: RW_APP_SLUG,
          property_slug: p.slug,
          property_name: p.name,
          country: d.country || '',
          tax_year: mYr,
          currency: ml.data?.currency || currency,
          fx_rate: fxRate,
          ...totals,
          monthly_breakdown: ml.data?.months || ml.data?.monthly || null,
          synced_at: nowIso,
        },
      });
      countSchE += 1;
    }

    // Capital gain / disposition rows (no-overwrite merge preserving any CB user edits!)
    if (d.sale_disposition || tc.proposed_sale_price_insured) {
      const cgSlug = `rw-capgain-${p.slug}`;
      const existingCg = capGainBySlug.get(cgSlug)?.data || {};
      const srcDisp = d.sale_disposition || {};
      const mergedDisp = {
        status: existingCg.status || srcDisp.status || (tc.proposed_sale_price_insured ? 'PENDING_SALE' : 'SOLD'),
        country: existingCg.country || srcDisp.country || d.country || 'USA',
        currency: existingCg.currency || srcDisp.currency || currency,
        tax_year: existingCg.tax_year ?? srcDisp.tax_year ?? null,
        purchase_date: existingCg.purchase_date ?? srcDisp.purchase_date ?? null,
        sale_date: existingCg.sale_date ?? srcDisp.sale_date ?? null,
        purchase_price_native: existingCg.purchase_price_native ?? srcDisp.purchase_price_native ?? null,
        fx_rate_purchase: existingCg.fx_rate_purchase ?? srcDisp.fx_rate_purchase ?? (currency === 'USD' ? 1 : null),
        purchase_price_usd: existingCg.purchase_price_usd ?? srcDisp.purchase_price_usd ?? null,
        capital_improvements_usd: existingCg.capital_improvements_usd ?? srcDisp.capital_improvements_usd ?? 0,
        accumulated_depreciation_usd: existingCg.accumulated_depreciation_usd ?? srcDisp.accumulated_depreciation_usd ?? 0,
        sale_price_native: existingCg.sale_price_native ?? srcDisp.sale_price_native ?? numOrNull(tc.proposed_sale_price_insured),
        fx_rate_sale: existingCg.fx_rate_sale ?? srcDisp.fx_rate_sale ?? (currency === 'USD' ? 1 : null),
        sale_price_usd: existingCg.sale_price_usd ?? srcDisp.sale_price_usd ?? numOrNull(tc.proposed_sale_price_insured),
        selling_expenses_usd: existingCg.selling_expenses_usd ?? srcDisp.selling_expenses_usd ?? 0,
        foreign_tax_paid_usd: existingCg.foreign_tax_paid_usd ?? srcDisp.foreign_tax_paid_usd ?? 0,
        escrow_company: existingCg.escrow_company || srcDisp.escrow_company || tc.company || null,
        escrow_order_number: existingCg.escrow_order_number || srcDisp.escrow_order_number || tc.order_number || null,
        proposed_buyers: existingCg.proposed_buyers || srcDisp.proposed_buyers || tc.proposed_buyers || null,
        tax_forms: existingCg.tax_forms || srcDisp.tax_forms || (d.country === 'Canada' ? ['Form 4797', 'Schedule D', 'Form 8949', 'Form 1116'] : ['Form 4797', 'Schedule D', 'Form 8949']),
        notes: existingCg.notes || srcDisp.notes || '',
      };
      const metrics = computeCapitalGainMetrics(mergedDisp);
      await upsertCbFinanceEntity({
        entityType: 'real_estate_capital_gain',
        slug: cgSlug,
        name: `${p.name} — Sale / Capital Gain`,
        data: {
          source_app: RW_APP_SLUG,
          property_slug: p.slug,
          property_name: p.name,
          ...mergedDisp,
          ...metrics,
          synced_at: nowIso,
        },
      });
      countCapGains += 1;
    }
  }

  // Upsert property-tagged income/expense ledger transactions
  for (const tx of txs) {
    const td = tx.data || {};
    const entryDate = String(td.entry_date || td.date || td.tx_date || '');
    const yrMatch = entryDate.match(/^(\d{4})/);
    const taxYear = yrMatch ? Number(yrMatch[1]) : numOrNull(td.tax_year);
    await upsertCbFinanceEntity({
      entityType: 'real_estate_expense',
      slug: `rw-tx-${tx.slug}`,
      name: String(tx.name || td.description || tx.slug).slice(0, 180),
      data: {
        source_app: RW_APP_SLUG,
        source_entity_id: tx.id,
        property_slug: td.property_slug || '',
        property_name: td.property_name || '',
        entry_date: entryDate,
        tax_year: taxYear,
        tx_type: td.tx_type || td.type || 'expense',
        coa_name: td.coa_name || '',
        coa_number: td.coa_number || '',
        amount: numOrZero(td.amount),
        signed_amount: numOrZero(td.signed_amount ?? td.amount),
        debit: numOrZero(td.debit),
        credit: numOrZero(td.credit),
        description: td.description || tx.name || '',
        source_statement: td.source_statement || '',
        bank_account_slug: td.bank_account_slug || '',
        currency: td.currency || 'USD',
        synced_at: nowIso,
      },
    });
    countExpenses += 1;
  }

  // Ensure Surrey Evolve Condo tax_subject exists in Finance -> Taxes
  await upsertCbFinanceEntity({
    entityType: 'tax_subject',
    slug: 'prop-surrey-evolve',
    name: 'Surrey Evolve Condo (Surrey, BC, Canada)',
    data: {
      kind: 'rental_property',
      country: 'CA',
      currency: 'CAD',
      schedule: 'SCHE',
      schedules: ['SCHE', 'SCHD', '8949', '4797', '1116'],
      disposition_status: 'SOLD',
      source_app: RW_APP_SLUG,
      source_property_slug: 'prop-surrey-evolve-canada',
    },
  });

  console.log('4/4 Updating finance.policies and appending audit event...');
  const counts = {
    properties: countProps,
    schedule_e_years: countSchE,
    expenses: countExpenses,
    capital_gains: countCapGains,
  };
  await upsertCbFinancePolicy({
    policyType: 'integration.realwize_feed',
    scope: 'own_workspace',
    rule: {
      source_app: RW_APP_SLUG,
      source_domain: 'realwize.pro',
      target_schema: 'finance',
      last_synced_at: nowIso,
      counts,
    },
  });

  await cbFin(`events`, {
    method: 'POST',
    prefer: 'return=minimal',
    body: {
      app_slug: CB_APP_SLUG,
      workspace_id: CB_FINANCE_WORKSPACE_ID,
      entity_type: 'integration',
      entity_slug: 'realwize-feed',
      event_type: 'realwize_feed.synced',
      actor: 'admin@cloudbaud.com',
      payload: { source_app: RW_APP_SLUG, synced_at: nowIso, counts },
    },
  });

  console.log('SYNC COMPLETE:', JSON.stringify(counts));
}

async function verify() {
  const [props, schE, exps, capGains, surreySubj, policy] = await Promise.all([
    cbFin(`entities?app_slug=eq.${CB_APP_SLUG}&entity_type=eq.real_estate_property&is_active=eq.true&select=slug,name,data->>country`),
    cbFin(`entities?app_slug=eq.${CB_APP_SLUG}&entity_type=eq.real_estate_schedule_e&is_active=eq.true&select=slug`),
    cbFin(`entities?app_slug=eq.${CB_APP_SLUG}&entity_type=eq.real_estate_expense&is_active=eq.true&select=slug`),
    cbFin(`entities?app_slug=eq.${CB_APP_SLUG}&entity_type=eq.real_estate_capital_gain&is_active=eq.true&select=slug,name,data`),
    cbFin(`entities?app_slug=eq.${CB_APP_SLUG}&entity_type=eq.tax_subject&slug=eq.prop-surrey-evolve&is_active=eq.true&select=slug,name`),
    cbFin(`policies?app_slug=eq.${CB_APP_SLUG}&policy_type=eq.integration.realwize_feed&is_active=eq.true&select=policy_type,rule`),
  ]);

  const report = {
    properties_count: props.length,
    property_names: props.map((p) => p.name).sort(),
    schedule_e_count: schE.length,
    expenses_count: exps.length,
    capital_gains_count: capGains.length,
    capital_gains: capGains.map((c) => ({
      slug: c.slug,
      name: c.name,
      status: c.data?.status,
      sale_price_usd: c.data?.sale_price_usd,
      selling_expenses_usd: c.data?.selling_expenses_usd,
      is_complete: c.data?.is_complete,
    })),
    surrey_tax_subject_present: surreySubj.length === 1,
    policy_present: policy.length === 1,
    policy_rule: policy[0]?.rule || null,
  };
  console.log(JSON.stringify(report, null, 2));

  const hasSurrey = report.property_names.some((n) => /surrey/i.test(n));
  const hasCherry = report.property_names.some((n) => /cherry/i.test(n));
  const ok =
    report.properties_count >= 7 &&
    hasSurrey &&
    hasCherry &&
    report.schedule_e_count > 0 &&
    report.expenses_count >= 70 &&
    report.capital_gains_count >= 2 &&
    report.surrey_tax_subject_present &&
    report.policy_present;
  if (!ok) {
    console.error('VERIFICATION FAILED');
    process.exit(1);
  }
  console.log('VERIFICATION PASSED');
}

async function main() {
  if (!VERIFY_ONLY) {
    await runSync();
  }
  await verify();
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
