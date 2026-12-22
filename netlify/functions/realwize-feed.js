// Live RealWize -> CloudBaud Finance Feed API (Netlify Functions v2 + Vite dev middleware)
// Reads/syncs real_estate_property, real_estate_schedule_e, real_estate_expense, and
// real_estate_capital_gain entities strictly in CBDC-SPOKE `finance` schema (4 primitives only).
// Hub JWT Bearer token required.

const CB_APP_SLUG = 'cloudbaud';
const CB_FINANCE_WORKSPACE_ID = '3b632c8c-849a-463f-88f6-1e9cceb050c9';
const RW_APP_SLUG = 'realwize-pro';

const FINANCE_READ_ROLES = new Set([
  'app_admin',
  'app_owner',
  'client_admin',
  'finance_admin',
  'spouse_cofiler',
  'cpa_external',
  'accountant',
  'cfo',
  'sys_admin',
  'sysadmin',
]);
const FINANCE_WRITE_ROLES = new Set([
  'app_admin',
  'app_owner',
  'client_admin',
  'finance_admin',
  'spouse_cofiler',
]);

function getHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return headers.get(name) || headers.get(name.toLowerCase()) || '';
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return Array.isArray(v) ? v[0] || '' : String(v || '');
  }
  return '';
}

function resolveEnv(env = process.env) {
  return {
    hubUrl: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || env.VITE_HUB_SUPABASE_URL || env.VITE_SUPABASE_HUB_URL || '').trim().replace(/\/$/, ''),
    hubKey: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY || env.VITE_HUB_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_HUB_PUBLISHABLE_KEY || '').trim(),
    spokeUrl: String(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, ''),
    spokeKey: String(env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim(),
    rwUrl: String(env.REAL_SUPABASE_SPOKE_URL || env.REALWIZE_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, ''),
    rwKey: String(env.REAL_SUPABASE_SPOKE_SERVICE_ROLE_KEY || env.REALWIZE_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim(),
  };
}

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

export function computeCapitalGainMetrics(disp) {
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

async function verifyHubCaller(headers, cfg, appSlug = CB_APP_SLUG) {
  const auth = getHeader(headers, 'authorization');
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) return { ok: false, status: 401, error: 'Hub JWT Bearer token required.' };

  const userRes = await fetch(`${cfg.hubUrl}/auth/v1/user`, {
    headers: { apikey: cfg.hubKey, Authorization: `Bearer ${token}` },
  });
  if (!userRes.ok) return { ok: false, status: 401, error: `Invalid or expired Hub session (HTTP ${userRes.status}).` };
  const user = await userRes.json();
  const email = String(user?.email || '').trim().toLowerCase();
  if (!email) return { ok: false, status: 401, error: 'Hub session user has no email.' };

  let roles = [];
  try {
    const rpcRes = await fetch(`${cfg.hubUrl}/rest/v1/rpc/current_roles`, {
      method: 'POST',
      headers: {
        apikey: cfg.hubKey,
        Authorization: `Bearer ${token}`,
        'Content-Profile': 'udm',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_app_slug: appSlug }),
    });
    if (rpcRes.ok) {
      const parsed = await rpcRes.json();
      if (Array.isArray(parsed)) {
        roles = parsed.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean);
      }
    }
  } catch {
    // Fail closed with empty roles.
  }

  return { ok: true, email, roles };
}

async function upsertCbFinanceEntity(cbFin, { entityType, slug, name, status = 'ACTIVE', data }) {
  const existingRows = await cbFin(
    `entities?app_slug=eq.${CB_APP_SLUG}&workspace_id=eq.${CB_FINANCE_WORKSPACE_ID}&entity_type=eq.${encodeURIComponent(entityType)}&slug=eq.${encodeURIComponent(slug)}&version=eq.1.0&limit=1&select=id`
  );
  const existing = existingRows?.[0] || null;
  if (existing?.id) {
    const rows = await cbFin(`entities?id=eq.${encodeURIComponent(existing.id)}`, {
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
    return rows?.[0] || null;
  }
  const rows = await cbFin(`entities`, {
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
  return rows?.[0] || null;
}

async function upsertCbFinancePolicy(cbFin, { policyType, scope, rule }) {
  const existingRows = await cbFin(
    `policies?app_slug=eq.${CB_APP_SLUG}&workspace_id=eq.${CB_FINANCE_WORKSPACE_ID}&policy_type=eq.${encodeURIComponent(policyType)}&limit=1&select=id`
  );
  const existing = existingRows?.[0] || null;
  if (existing?.id) {
    return cbFin(`policies?id=eq.${encodeURIComponent(existing.id)}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: { scope, rule, is_active: true, updated_at: new Date().toISOString() },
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

async function loadFeedPayload(cbFin, cfg) {
  const [propRows, schERows, expRows, cgRows, policyRows] = await Promise.all([
    cbFin(`entities?app_slug=eq.${CB_APP_SLUG}&entity_type=eq.real_estate_property&is_active=eq.true&order=name.asc&limit=200`),
    cbFin(`entities?app_slug=eq.${CB_APP_SLUG}&entity_type=eq.real_estate_schedule_e&is_active=eq.true&order=name.asc&limit=1000`),
    cbFin(`entities?app_slug=eq.${CB_APP_SLUG}&entity_type=eq.real_estate_expense&is_active=eq.true&order=created_at.desc&limit=2000`),
    cbFin(`entities?app_slug=eq.${CB_APP_SLUG}&entity_type=eq.real_estate_capital_gain&is_active=eq.true&order=name.asc&limit=200`),
    cbFin(`policies?app_slug=eq.${CB_APP_SLUG}&policy_type=eq.integration.realwize_feed&is_active=eq.true&limit=1`),
  ]);

  const properties = Array.isArray(propRows) ? propRows : [];
  const scheduleE = (Array.isArray(schERows) ? schERows : []).sort((a, b) => {
    const yd = Number(b.data?.tax_year || 0) - Number(a.data?.tax_year || 0);
    if (yd !== 0) return yd;
    return String(a.data?.property_name || a.name || '').localeCompare(String(b.data?.property_name || b.name || ''));
  });
  const expenses = (Array.isArray(expRows) ? expRows : []).sort((a, b) =>
    String(b.data?.entry_date || '').localeCompare(String(a.data?.entry_date || ''))
  );
  const capitalGains = Array.isArray(cgRows) ? cgRows : [];
  const feedStatus = policyRows?.[0]?.rule || null;

  const portfolioValueUsd = properties.reduce((acc, p) => acc + numOrZero(p.data?.current_fmv), 0);
  const totalLiabilitiesUsd = properties.reduce(
    (acc, p) => acc + numOrZero(p.data?.loan_balance) + numOrZero(p.data?.other_liens_balance),
    0
  );
  const latestYear = scheduleE.reduce((max, r) => Math.max(max, Number(r.data?.tax_year || 0)), 0) || null;
  const latestYearNetSchE = latestYear
    ? round2(
        scheduleE
          .filter((r) => Number(r.data?.tax_year || 0) === latestYear)
          .reduce((acc, r) => acc + numOrZero(r.data?.net_income), 0)
      )
    : 0;
  const bankExpenseTotal = round2(
    expenses
      .filter((e) => String(e.data?.tx_type || '').toLowerCase() === 'expense')
      .reduce((acc, e) => acc + Math.abs(numOrZero(e.data?.amount)), 0)
  );
  const bankIncomeTotal = round2(
    expenses
      .filter((e) => String(e.data?.tx_type || '').toLowerCase() === 'income')
      .reduce((acc, e) => acc + Math.abs(numOrZero(e.data?.amount)), 0)
  );

  return {
    ok: true,
    feedStatus,
    realwizeConfigured: Boolean(cfg.rwUrl && cfg.rwKey),
    summary: {
      propertiesCount: properties.length,
      portfolioValueUsd: round2(portfolioValueUsd),
      totalLiabilitiesUsd: round2(totalLiabilitiesUsd),
      estimatedEquityUsd: round2(portfolioValueUsd - totalLiabilitiesUsd),
      latestScheduleEYear: latestYear,
      latestYearNetSchE,
      scheduleERowCount: scheduleE.length,
      expenseRowCount: expenses.length,
      bankExpenseTotal,
      bankIncomeTotal,
      capitalGainsCount: capitalGains.length,
    },
    properties,
    scheduleE,
    expenses,
    capitalGains,
  };
}

function normalizeMonthlyTotals(monthlyBreakdown, fxRate = 1) {
  if (!monthlyBreakdown || typeof monthlyBreakdown !== 'object') return null;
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

async function runLiveSyncFromRealWize(cbFin, rwSaas, actorEmail) {
  const nowIso = new Date().toISOString();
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

  const ledgerMap = new Map();
  for (const l of ledgers) {
    const pSlug = String(l.data?.property_slug || '').trim();
    const yr = Number(l.data?.year || l.data?.tax_year || 0);
    if (pSlug && yr) ledgerMap.set(`${pSlug}|${yr}`, l);
  }

  let countProps = 0;
  let countSchE = 0;
  let countExpenses = 0;
  let countCapGains = 0;

  for (const p of props) {
    const d = p.data || {};
    const f433 = d.form_433 || {};
    const tc = d.title_commitment || {};
    const currency = d.native_currency || (d.country === 'Canada' ? 'CAD' : d.country === 'India' ? 'INR' : 'USD');

    await upsertCbFinanceEntity(cbFin, {
      entityType: 'real_estate_property',
      slug: `rw-${p.slug}`,
      name: p.name,
      status: p.status || 'ACTIVE',
      data: {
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
      },
    });
    countProps += 1;

    const seenYears = new Set();
    const history = Array.isArray(d.schedule_e_history) ? d.schedule_e_history : [];
    for (const row of history) {
      const yr = Number(row?.year || 0);
      if (!yr) continue;
      seenYears.add(yr);
      const ml = ledgerMap.get(`${p.slug}|${yr}`);
      await upsertCbFinanceEntity(cbFin, {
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
          fx_rate: numOrNull(row.fx_rate ?? ml?.data?.fx_rate) ?? 1,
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

    for (const [k, ml] of ledgerMap.entries()) {
      const [mSlug, mYrStr] = k.split('|');
      const mYr = Number(mYrStr);
      if (mSlug !== p.slug || !mYr || seenYears.has(mYr)) continue;
      const fxRate = numOrNull(ml.data?.fx_rate) ?? 1;
      const totals = normalizeMonthlyTotals(ml.data?.months || ml.data?.monthly, fxRate) || {};
      await upsertCbFinanceEntity(cbFin, {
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
        tax_forms:
          existingCg.tax_forms ||
          srcDisp.tax_forms ||
          (d.country === 'Canada' ? ['Form 4797', 'Schedule D', 'Form 8949', 'Form 1116'] : ['Form 4797', 'Schedule D', 'Form 8949']),
        notes: existingCg.notes || srcDisp.notes || '',
      };
      const metrics = computeCapitalGainMetrics(mergedDisp);
      await upsertCbFinanceEntity(cbFin, {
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

  for (const tx of txs) {
    const td = tx.data || {};
    const entryDate = String(td.entry_date || td.date || td.tx_date || '');
    const yrMatch = entryDate.match(/^(\d{4})/);
    const taxYear = yrMatch ? Number(yrMatch[1]) : numOrNull(td.tax_year);
    await upsertCbFinanceEntity(cbFin, {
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

  const counts = {
    properties: countProps,
    schedule_e_years: countSchE,
    expenses: countExpenses,
    capital_gains: countCapGains,
  };
  await upsertCbFinancePolicy(cbFin, {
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
      actor: actorEmail,
      payload: { source_app: RW_APP_SLUG, synced_at: nowIso, counts },
    },
  });
  return counts;
}

export async function handleRealwizeFeedRequest({ method, headers, body, env = process.env }) {
  const cfg = resolveEnv(env);
  if (!cfg.spokeUrl || !cfg.spokeKey) {
    return { status: 500, body: { ok: false, message: 'CloudBaud Spoke database is not configured.' } };
  }
  const caller = await verifyHubCaller(headers, cfg, CB_APP_SLUG);
  if (!caller.ok) {
    return { status: caller.status, body: { ok: false, message: caller.error } };
  }
  const upperMethod = String(method || 'GET').toUpperCase();
  const isRead = upperMethod === 'GET' || upperMethod === 'HEAD';
  const roleSet = new Set(caller.roles || []);
  const canRead = [...roleSet].some((r) => FINANCE_READ_ROLES.has(r));
  const canWrite = [...roleSet].some((r) => FINANCE_WRITE_ROLES.has(r));

  if (isRead ? !canRead : !canWrite) {
    return { status: 403, body: { ok: false, message: 'Access denied.' } };
  }

  const cbFin = makeRest(cfg.spokeUrl, cfg.spokeKey, 'finance');

  try {
    if (isRead) {
      const payload = await loadFeedPayload(cbFin, cfg);
      return { status: 200, body: payload };
    }

    if (upperMethod !== 'POST') {
      return { status: 405, body: { ok: false, message: 'Method not allowed.' } };
    }

    const input = body && typeof body === 'object' ? body : {};
    const action = String(input.action || '').trim().toLowerCase();

    if (action === 'sync') {
      if (!cfg.rwUrl || !cfg.rwKey) {
        return {
          status: 503,
          body: {
            ok: false,
            code: 'REALWIZE_ENV_MISSING',
            message: 'Set REAL_SUPABASE_SPOKE_URL and REAL_SUPABASE_SPOKE_SERVICE_ROLE_KEY on the server to run live on-demand sync.',
          },
        };
      }
      const rwSaas = makeRest(cfg.rwUrl, cfg.rwKey, 'saas');
      const syncCounts = await runLiveSyncFromRealWize(cbFin, rwSaas, caller.email);
      const payload = await loadFeedPayload(cbFin, cfg);
      return { status: 200, body: { ...payload, synced: true, syncCounts } };
    }

    if (action === 'upsert_disposition') {
      const rawPropSlug = String(input.property_slug || '').trim().toLowerCase();
      const cleanPropSlug = rawPropSlug.replace(/[^a-z0-9_-]/g, '');
      if (!cleanPropSlug) {
        return { status: 400, body: { ok: false, message: 'Valid property_slug is required.' } };
      }

      const cgSlug = `rw-capgain-${cleanPropSlug}`;
      const existingCgRows = await cbFin(
        `entities?app_slug=eq.${CB_APP_SLUG}&workspace_id=eq.${CB_FINANCE_WORKSPACE_ID}&entity_type=eq.real_estate_capital_gain&slug=eq.${encodeURIComponent(cgSlug)}&version=eq.1.0&limit=1&select=id,name,data`
      );
      const existingCg = existingCgRows?.[0]?.data || {};
      const propName = String(input.property_name || existingCg.property_name || cleanPropSlug).trim();
      const currency = String(input.currency || existingCg.currency || 'USD').trim().toUpperCase();
      const country = String(input.country || existingCg.country || (currency === 'CAD' ? 'Canada' : 'USA')).trim();

      const purchaseNative = numOrNull(input.purchase_price_native);
      const fxPurchase = numOrNull(input.fx_rate_purchase) ?? (currency === 'USD' ? 1 : null);
      const purchaseUsd =
        numOrNull(input.purchase_price_usd) ??
        (purchaseNative !== null && fxPurchase !== null ? round2(purchaseNative * fxPurchase) : null);

      const saleNative = numOrNull(input.sale_price_native);
      const fxSale = numOrNull(input.fx_rate_sale) ?? (currency === 'USD' ? 1 : null);
      const saleUsd =
        numOrNull(input.sale_price_usd) ??
        (saleNative !== null && fxSale !== null ? round2(saleNative * fxSale) : null);

      const disposition = {
        ...existingCg,
        source_app: existingCg.source_app || RW_APP_SLUG,
        property_slug: cleanPropSlug,
        property_name: propName,
        status: String(input.status || existingCg.status || 'SOLD').trim().toUpperCase(),
        country,
        currency,
        tax_year: numOrNull(input.tax_year),
        purchase_date: input.purchase_date ? String(input.purchase_date).trim() : null,
        sale_date: input.sale_date ? String(input.sale_date).trim() : null,
        purchase_price_native: purchaseNative,
        fx_rate_purchase: fxPurchase,
        purchase_price_usd: purchaseUsd,
        capital_improvements_usd: numOrZero(input.capital_improvements_usd),
        accumulated_depreciation_usd: numOrZero(input.accumulated_depreciation_usd),
        sale_price_native: saleNative,
        fx_rate_sale: fxSale,
        sale_price_usd: saleUsd,
        selling_expenses_usd: numOrZero(input.selling_expenses_usd),
        foreign_tax_paid_usd: numOrZero(input.foreign_tax_paid_usd),
        tax_forms:
          existingCg.tax_forms ||
          (country === 'Canada'
            ? ['Form 4797', 'Schedule D', 'Form 8949', 'Form 1116']
            : ['Form 4797', 'Schedule D', 'Form 8949']),
        notes: String(input.notes ?? existingCg.notes ?? '').trim(),
        updated_by: caller.email,
        updated_at: new Date().toISOString(),
      };
      const metrics = computeCapitalGainMetrics(disposition);
      const fullCgData = { ...disposition, ...metrics };

      const savedCg = await upsertCbFinanceEntity(cbFin, {
        entityType: 'real_estate_capital_gain',
        slug: cgSlug,
        name: `${propName} — Sale / Capital Gain`,
        data: fullCgData,
      });

      // Mirror sale_disposition onto matching CBDC real_estate_property entity
      const propRows = await cbFin(
        `entities?app_slug=eq.${CB_APP_SLUG}&workspace_id=eq.${CB_FINANCE_WORKSPACE_ID}&entity_type=eq.real_estate_property&slug=eq.rw-${encodeURIComponent(cleanPropSlug)}&version=eq.1.0&limit=1&select=id,name,data`
      );
      if (propRows?.[0]?.id) {
        await cbFin(`entities?id=eq.${encodeURIComponent(propRows[0].id)}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: {
            data: { ...(propRows[0].data || {}), sale_disposition: fullCgData },
            updated_at: new Date().toISOString(),
          },
        }).catch(() => {});
      }

      // Mirror sale_disposition back to RealWize Spoke property if configured
      let mirroredToRealWize = false;
      if (cfg.rwUrl && cfg.rwKey) {
        try {
          const rwSaas = makeRest(cfg.rwUrl, cfg.rwKey, 'saas');
          const rwPropRows = await rwSaas(
            `entities?app_slug=eq.${RW_APP_SLUG}&entity_type=eq.property&slug=eq.${encodeURIComponent(cleanPropSlug)}&limit=1&select=id,data`
          );
          if (rwPropRows?.[0]?.id) {
            await rwSaas(`entities?id=eq.${encodeURIComponent(rwPropRows[0].id)}`, {
              method: 'PATCH',
              prefer: 'return=minimal',
              body: { data: { ...(rwPropRows[0].data || {}), sale_disposition: fullCgData } },
            });
            mirroredToRealWize = true;
          }
        } catch {
          // Non-blocking mirror back to RealWize
        }
      }

      await cbFin(`events`, {
        method: 'POST',
        prefer: 'return=minimal',
        body: {
          app_slug: CB_APP_SLUG,
          workspace_id: CB_FINANCE_WORKSPACE_ID,
          entity_id: savedCg?.id || null,
          entity_type: 'real_estate_capital_gain',
          entity_slug: cgSlug,
          event_type: 'real_estate.disposition_updated',
          actor: caller.email,
          payload: {
            property_slug: cleanPropSlug,
            status: fullCgData.status,
            tax_year: fullCgData.tax_year,
            total_gain_usd: fullCgData.total_gain_usd,
            mirrored_to_realwize: mirroredToRealWize,
          },
        },
      }).catch(() => {});

      const payload = await loadFeedPayload(cbFin, cfg);
      return {
        status: 200,
        body: { ...payload, savedDisposition: savedCg, mirroredToRealWize },
      };
    }

    return { status: 400, body: { ok: false, message: `Unknown action: ${action || 'empty'}` } };
  } catch (err) {
    return { status: 500, body: { ok: false, message: err?.message || 'RealWize feed error.' } };
  }
}

export default async (req) => {
  let body = null;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    try {
      body = await req.json();
    } catch {
      body = null;
    }
  }
  const result = await handleRealwizeFeedRequest({
    method: req.method,
    url: req.url,
    headers: req.headers,
    body,
    env: process.env,
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};
