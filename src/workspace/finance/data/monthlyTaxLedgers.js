import { getAssumptionsForYear } from './taxAssumptions';
import { ASSEMBLED_MONTHLY_LEDGERS } from './assembledWorksheetData';

export const MONTH_KEYS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const MONTHLY_LEDGER_TABS = [
  { key: 'cb', prefix: 'CB', label: 'CloudBaud Consulting', schedule: 'Schedule C / Form 8829', currency: 'USD' },
  { key: 'cc', prefix: 'CC', label: 'Cherry Crest Rental', schedule: 'Schedule E', currency: 'USD' },
  { key: 'oc', prefix: 'OC', label: 'Olympic Court Condo', schedule: 'Schedule E (CAD → USD)', currency: 'CAD' },
  { key: 'home_office', prefix: 'HO', label: 'Home Office (Woodridge)', schedule: 'Form 8829', currency: 'USD' },
];

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const emptyMonths = () => ({
  jan: 0, feb: 0, mar: 0, apr: 0, may: 0, jun: 0,
  jul: 0, aug: 0, sep: 0, oct: 0, nov: 0, dec: 0,
});

const evenMonths = (val) => {
  const m = {};
  for (const k of MONTH_KEYS) m[k] = val;
  return m;
};

const makeMonths = (overrides = {}) => ({ ...emptyMonths(), ...overrides });

/**
 * Seeded 2019 monthly ledgers reconciled against Drive source PDFs & Consolidated workbook.
 */
const SEEDED_2019_LEDGERS = {
  cb: {
    year: 2019,
    ledgerKey: 'cb',
    title: 'CLOUDBAUD CONSULTING 2019 ONLY',
    currency: 'USD',
    fxDivisor: 1,
    homeUsePercent: 17,
    mileageRate: 0.58,
    auditFlags: [
      { id: 'cb19_missing_stmts', severity: 'warning', label: '2019 Umpqua 4386 & First Tech CC statements missing from Drive — using CB-19 monthly baseline' },
      { id: 'cb19_sep_5498', severity: 'info', label: 'SEP IRA Form 5498 shows $12,700 (vs $5,000 on Schedule 1) — confirm 2019 vs 2018 designation with CPA' },
      { id: 'cb19_se_cap', severity: 'info', label: 'Schedule SE uses per-individual 2019 OASDI cap ($132,900) with no spousal W-2 offset' },
    ],
    rows: [
      {
        id: 'cb_rev_consulting',
        name: 'Consulting Revenue',
        section: 'revenue',
        irsLine: 'Sch C L1',
        rate: 1,
        rateEditable: false,
        currency: 'USD',
        months: makeMonths({ jan: 20000, feb: 20000, mar: 20000, apr: 20000, may: 20000, jun: 20000, aug: 10000 }),
      },
      {
        id: 'cb_exp_shirish',
        name: '1099 Contractor — Shirish Sharma',
        section: 'direct_expense',
        irsLine: 'Sch C L11',
        rate: 1,
        rateEditable: false,
        currency: 'USD',
        months: makeMonths({ feb: 7200, apr: 14400, jul: 7200, aug: 7200, sep: 7200 }),
      },
      {
        id: 'cb_exp_wador',
        name: 'WA DOR Excise Tax',
        section: 'direct_expense',
        irsLine: 'Sch C L23',
        rate: 1,
        rateEditable: false,
        currency: 'USD',
        months: makeMonths({ jan: 911.59, feb: 559.19, mar: 542.87, apr: 421.88, may: 326.25, jul: 996.29, nov: 80.54 }),
      },
      {
        id: 'cb_exp_garnishment',
        name: 'Garnishment Fee',
        section: 'direct_expense',
        irsLine: 'Sch C L23',
        rate: 1,
        rateEditable: false,
        currency: 'USD',
        months: makeMonths({ jan: 125, sep: 125 }),
      },
      {
        id: 'cb_exp_lni',
        name: 'LNI Insurance',
        section: 'direct_expense',
        irsLine: 'Sch C L23',
        rate: 1,
        rateEditable: false,
        currency: 'USD',
        months: makeMonths({ jan: 207.45 }),
      },
      {
        id: 'cb_exp_esd',
        name: 'WA Employment Security',
        section: 'direct_expense',
        irsLine: 'Sch C L23',
        rate: 1,
        rateEditable: false,
        currency: 'USD',
        months: makeMonths({ sep: 719.71 }),
      },
      {
        id: 'cb_exp_apple_warranty',
        name: 'Apple Warranty (50% Biz)',
        section: 'direct_expense',
        irsLine: 'Sch C L25',
        rate: 0.5,
        rateEditable: true,
        currency: 'USD',
        months: makeMonths({ apr: 329 }),
      },
      {
        id: 'cb_exp_tmobile',
        name: 'Cellular Service — T-Mobile (50% Biz)',
        section: 'direct_expense',
        irsLine: 'Sch C L25',
        rate: 0.5,
        rateEditable: true,
        currency: 'USD',
        months: makeMonths({ jan: 45.08, mar: 90.16, may: 90.16, jul: 90.16, aug: 45.08, oct: 90.16, dec: 90.16 }),
      },
      {
        id: 'cb_exp_bank_fees',
        name: 'Bank Fees',
        section: 'direct_expense',
        irsLine: 'Sch C L27a',
        rate: 1,
        rateEditable: false,
        currency: 'USD',
        months: makeMonths({ jan: 1.25, feb: 71.25, mar: 13.75, may: 2.5, jun: 6.68, jul: 126.96, aug: 15.21, sep: 8.25 }),
      },
      // Woodridge Home Office utilities tracked monthly in CB-19 (routed to Form 8829, NOT double-counted in Sch C direct)
      {
        id: 'cb_ho_electricity',
        name: 'Electricity (Home Office 17% → 8829)',
        section: 'home_office',
        irsLine: 'Form 8829 L18',
        rate: 0.17,
        rateEditable: true,
        currency: 'USD',
        months: makeMonths({ jan: 255.12, feb: 272.7, mar: 289.18, apr: 249.83, may: 175.36, jun: 142.83, jul: 142.83, aug: 67.14, oct: 119.23, nov: 207.14, dec: 248.08 }),
      },
      {
        id: 'cb_ho_waste',
        name: 'Waste & Recycle (Home Office 17% → 8829)',
        section: 'home_office',
        irsLine: 'Form 8829 L18',
        rate: 0.17,
        rateEditable: true,
        currency: 'USD',
        months: makeMonths({ apr: 130.33 }),
      },
      {
        id: 'cb_ho_water',
        name: 'Water & Sewer (Home Office 17% → 8829)',
        section: 'home_office',
        irsLine: 'Form 8829 L18',
        rate: 0.17,
        rateEditable: true,
        currency: 'USD',
        months: makeMonths({ feb: 754.44, apr: 415.58, jun: 373.2, aug: 342.93, oct: 373.2, dec: 677.86 }),
      },
      {
        id: 'cb_ho_security',
        name: 'Security (Home Office 17% → 8829)',
        section: 'home_office',
        irsLine: 'Form 8829 L18',
        rate: 0.17,
        rateEditable: true,
        currency: 'USD',
        months: evenMonths(50),
      },
      {
        id: 'cb_ho_landscaping',
        name: 'Landscaping (Home Office 17% → 8829)',
        section: 'home_office',
        irsLine: 'Form 8829 L18',
        rate: 0.17,
        rateEditable: true,
        currency: 'USD',
        months: evenMonths(140),
      },
      {
        id: 'cb_ho_mortgage_int',
        name: 'Woodridge Mortgage Interest (1098 @ 17% → 8829)',
        section: 'home_office',
        irsLine: 'Form 8829 L10',
        rate: 0.17,
        rateEditable: true,
        currency: 'USD',
        months: makeMonths({
          jan: 1559.95, feb: 1559.95, mar: 1559.95, apr: 1559.95, may: 1559.95, jun: 1559.95,
          jul: 1559.95, aug: 1559.95, sep: 1559.95, oct: 1559.95, nov: 1559.95, dec: 1559.91,
        }),
      },
      {
        id: 'cb_ho_re_tax',
        name: 'Woodridge RE Taxes (1098 Box 10 @ 17% → 8829)',
        section: 'home_office',
        irsLine: 'Form 8829 L11',
        rate: 0.17,
        rateEditable: true,
        currency: 'USD',
        months: makeMonths({ apr: 3316.83, oct: 3316.82 }),
      },
      {
        id: 'cb_ho_insurance',
        name: 'Woodridge Home Insurance (17% → 8829)',
        section: 'home_office',
        irsLine: 'Form 8829 L16',
        rate: 0.17,
        rateEditable: true,
        currency: 'USD',
        months: makeMonths({ jan: 1750 }),
      },
    ],
  },

  cc: {
    year: 2019,
    ledgerKey: 'cc',
    title: 'CHERRY CREST RENTAL 2019 ONLY',
    currency: 'USD',
    fxDivisor: 1,
    homeUsePercent: 17,
    mileageRate: 0.58,
    auditFlags: [
      { id: 'cc19_1099', severity: 'ok', label: 'CherryCrest_1099_2019.pdf verified: $6,690 ($2,230/mo Oct–Dec)' },
      { id: 'cc19_retax', severity: 'warning', label: 'RE Tax uses 2019 current year $2,724.69 (CC-19 cash paid $11,013.73 incl. prior arrears — confirm cash-basis deduction with CPA)' },
      { id: 'cc19_rehab', severity: 'info', label: 'Jan–Sep rehab ($19,408.82) separated as capitalizable improvement basis (27.5-yr depreciation starting Oct 2019)' },
    ],
    rows: [
      {
        id: 'cc_rev_rent',
        name: 'Rental Revenue (1099-MISC North Pacific)',
        section: 'revenue',
        irsLine: 'Sch E L3',
        rate: 1,
        rateEditable: false,
        currency: 'USD',
        months: makeMonths({ oct: 2230, nov: 2230, dec: 2230 }),
      },
      {
        id: 'cc_exp_hoa',
        name: 'HOA Dues ($417.67/mo)',
        section: 'direct_expense',
        irsLine: 'Sch E L19',
        rate: 1,
        rateEditable: false,
        currency: 'USD',
        months: evenMonths(417.67),
      },
      {
        id: 'cc_exp_mgmt',
        name: 'Management Fees (8% of Rent)',
        section: 'direct_expense',
        irsLine: 'Sch E L11',
        rate: 1,
        rateEditable: false,
        currency: 'USD',
        months: makeMonths({ oct: 178.4, nov: 178.4, dec: 178.4 }),
      },
      {
        id: 'cc_exp_retax',
        name: 'Real Estate Taxes (2019 Current Year)',
        section: 'direct_expense',
        irsLine: 'Sch E L16',
        rate: 1,
        rateEditable: false,
        currency: 'USD',
        months: makeMonths({ jun: 1362.35, dec: 1362.34 }),
      },
      // Capitalizable Jan–Sep Rehab (basis, excluded from immediate operating deduction)
      {
        id: 'cc_rehab_temp',
        name: 'Rehab — Temp Services (Capitalizable)',
        section: 'capitalizable_rehab',
        irsLine: 'Form 4562 Basis',
        rate: 1,
        rateEditable: false,
        currency: 'USD',
        months: makeMonths({ jan: 2000, apr: 694, jun: 1339, jul: 1564, aug: 1251, sep: 300 }),
      },
      {
        id: 'cc_rehab_flooring',
        name: 'Rehab — Flooring (Capitalizable)',
        section: 'capitalizable_rehab',
        irsLine: 'Form 4562 Basis',
        rate: 1,
        rateEditable: false,
        currency: 'USD',
        months: makeMonths({ jan: 1100, apr: 3100, jun: 1404.81 }),
      },
      {
        id: 'cc_rehab_paint',
        name: 'Rehab — Paint (Capitalizable)',
        section: 'capitalizable_rehab',
        irsLine: 'Form 4562 Basis',
        rate: 1,
        rateEditable: false,
        currency: 'USD',
        months: makeMonths({ apr: 300 }),
      },
      {
        id: 'cc_rehab_bath',
        name: 'Rehab — Bathroom (Capitalizable)',
        section: 'capitalizable_rehab',
        irsLine: 'Form 4562 Basis',
        rate: 1,
        rateEditable: false,
        currency: 'USD',
        months: makeMonths({ jan: 1574.43, apr: 1000 }),
      },
      {
        id: 'cc_rehab_elec',
        name: 'Rehab — Electrical Work (Capitalizable)',
        section: 'capitalizable_rehab',
        irsLine: 'Form 4562 Basis',
        rate: 1,
        rateEditable: false,
        currency: 'USD',
        months: makeMonths({ may: 1825 }),
      },
      {
        id: 'cc_rehab_plumb',
        name: 'Rehab — Plumbing (Capitalizable)',
        section: 'capitalizable_rehab',
        irsLine: 'Form 4562 Basis',
        rate: 1,
        rateEditable: false,
        currency: 'USD',
        months: makeMonths({ mar: 1848.58, may: 108 }),
      },
    ],
  },

  oc: {
    year: 2019,
    ledgerKey: 'oc',
    title: 'OLYMPIC COURT CONDO 2019 ONLY',
    currency: 'CAD',
    fxDivisor: 1.3268,
    homeUsePercent: 17,
    mileageRate: 0.58,
    auditFlags: [
      { id: 'oc19_fx', severity: 'ok', label: 'FX fixed to 1.3268 CAD/USD (0.753693 USD/CAD, replacing erroneous 1.2965 in OC-19)' },
      { id: 'oc19_depreciation', severity: 'info', label: 'Foreign residential condo depreciation (Form 4562 30-yr ADS) not yet claimed — flag for CPA' },
    ],
    rows: [
      {
        id: 'oc_rev_rent',
        name: 'Rental Revenue (CAD)',
        section: 'revenue',
        irsLine: 'Sch E L3',
        rate: 1,
        rateEditable: false,
        currency: 'CAD',
        months: evenMonths(1460),
      },
      {
        id: 'oc_exp_mortgage',
        name: 'Mortgage Interest (CAD)',
        section: 'direct_expense',
        irsLine: 'Sch E L12',
        rate: 1,
        rateEditable: false,
        currency: 'CAD',
        months: makeMonths({ dec: 2839.05 }),
      },
      {
        id: 'oc_exp_insurance',
        name: 'Home Insurance (CAD)',
        section: 'direct_expense',
        irsLine: 'Sch E L9',
        rate: 1,
        rateEditable: false,
        currency: 'CAD',
        months: makeMonths({ jan: 1200 }),
      },
      {
        id: 'oc_exp_hoa',
        name: 'HOA / Strata Dues (CAD)',
        section: 'direct_expense',
        irsLine: 'Sch E L19',
        rate: 1,
        rateEditable: false,
        currency: 'CAD',
        months: evenMonths(181.72),
      },
      {
        id: 'oc_exp_retax',
        name: 'Property Taxes (CAD)',
        section: 'direct_expense',
        irsLine: 'Sch E L16',
        rate: 1,
        rateEditable: false,
        currency: 'CAD',
        months: evenMonths(95),
      },
      {
        id: 'oc_exp_mgmt',
        name: 'Property Management (CAD)',
        section: 'direct_expense',
        irsLine: 'Sch E L11',
        rate: 1,
        rateEditable: false,
        currency: 'CAD',
        months: evenMonths(160),
      },
      {
        id: 'oc_exp_repairs',
        name: 'Paint & Repairs (CAD)',
        section: 'direct_expense',
        irsLine: 'Sch E L14',
        rate: 1,
        rateEditable: false,
        currency: 'CAD',
        months: makeMonths({ dec: 1200 }),
      },
      {
        id: 'oc_exp_mileage_usd',
        name: 'Auto Mileage — Condo Visits (USD @ $0.58/mi)',
        section: 'direct_expense',
        irsLine: 'Sch E L6',
        rate: 1,
        rateEditable: false,
        currency: 'USD',
        months: makeMonths({ dec: 932.64 }),
      },
    ],
  },

  home_office: {
    year: 2019,
    ledgerKey: 'home_office',
    title: 'HOME OFFICE — WOODRIDGE 2019 (FORM 8829)',
    currency: 'USD',
    fxDivisor: 1,
    homeUsePercent: 17,
    mileageRate: 0.58,
    auditFlags: [
      { id: 'ho19_1098', severity: 'ok', label: 'Mortgage_1098.pdf verified: $18,719.36 interest + $6,633.65 escrow RE tax' },
      { id: 'ho19_nodup', severity: 'ok', label: 'Woodridge utilities (17% = $1,277.89) included here in Form 8829 — excluded from Sch C direct L25 to prevent double counting' },
    ],
    rows: [
      {
        id: 'ho_mortgage_int',
        name: 'Woodridge Mortgage Interest (Form 1098)',
        section: 'home_office',
        irsLine: 'Form 8829 L10',
        rate: 0.17,
        rateEditable: true,
        currency: 'USD',
        months: makeMonths({
          jan: 1559.95, feb: 1559.95, mar: 1559.95, apr: 1559.95, may: 1559.95, jun: 1559.95,
          jul: 1559.95, aug: 1559.95, sep: 1559.95, oct: 1559.95, nov: 1559.95, dec: 1559.91,
        }),
      },
      {
        id: 'ho_re_tax',
        name: 'Woodridge Real Estate Taxes (1098 Box 10)',
        section: 'home_office',
        irsLine: 'Form 8829 L11',
        rate: 0.17,
        rateEditable: true,
        currency: 'USD',
        months: makeMonths({ apr: 3316.83, oct: 3316.82 }),
      },
      {
        id: 'ho_insurance',
        name: 'Woodridge Home Owners Insurance',
        section: 'home_office',
        irsLine: 'Form 8829 L16',
        rate: 0.17,
        rateEditable: true,
        currency: 'USD',
        months: makeMonths({ jan: 1750 }),
      },
      {
        id: 'ho_electricity',
        name: 'Electricity (Woodridge)',
        section: 'home_office',
        irsLine: 'Form 8829 L18',
        rate: 0.17,
        rateEditable: true,
        currency: 'USD',
        months: makeMonths({ jan: 255.12, feb: 272.7, mar: 289.18, apr: 249.83, may: 175.36, jun: 142.83, jul: 142.83, aug: 67.14, oct: 119.23, nov: 207.14, dec: 248.08 }),
      },
      {
        id: 'ho_waste',
        name: 'Waste & Recycle (Woodridge)',
        section: 'home_office',
        irsLine: 'Form 8829 L18',
        rate: 0.17,
        rateEditable: true,
        currency: 'USD',
        months: makeMonths({ apr: 130.33 }),
      },
      {
        id: 'ho_water',
        name: 'Water & Sewer (Woodridge)',
        section: 'home_office',
        irsLine: 'Form 8829 L18',
        rate: 0.17,
        rateEditable: true,
        currency: 'USD',
        months: makeMonths({ feb: 754.44, apr: 415.58, jun: 373.2, aug: 342.93, oct: 373.2, dec: 677.86 }),
      },
      {
        id: 'ho_security',
        name: 'Security (Woodridge)',
        section: 'home_office',
        irsLine: 'Form 8829 L18',
        rate: 0.17,
        rateEditable: true,
        currency: 'USD',
        months: evenMonths(50),
      },
      {
        id: 'ho_landscaping',
        name: 'Landscaping (Woodridge)',
        section: 'home_office',
        irsLine: 'Form 8829 L18',
        rate: 0.17,
        rateEditable: true,
        currency: 'USD',
        months: evenMonths(140),
      },
    ],
  },
};

function cloneLedger(ledger) {
  return {
    ...ledger,
    auditFlags: [...(ledger.auditFlags || [])],
    rows: (ledger.rows || []).map((row) => ({
      ...row,
      months: { ...emptyMonths(), ...(row.months || {}) },
    })),
  };
}

/**
 * Return the default monthly ledger for a given tax year and tab key (`cb`, `cc`, `oc`, `home_office`).
 * Uses reconciled 2019 seed data when year === 2019, assembled 2017-2025 worksheet baselines when present,
 * and a clean editable template for 2026+ or custom years.
 */
export function getDefaultMonthlyLedger(year, ledgerKey = 'cb') {
  const yr = Number(year) || 2019;
  const key = String(ledgerKey || 'cb').toLowerCase();

  if (yr === 2019 && SEEDED_2019_LEDGERS[key]) {
    return cloneLedger(SEEDED_2019_LEDGERS[key]);
  }

  const assembledForYear = ASSEMBLED_MONTHLY_LEDGERS?.[String(yr)]?.[key];
  if (assembledForYear) {
    return cloneLedger(assembledForYear);
  }

  const assumptions = getAssumptionsForYear(yr);
  const hoRate = Number(assumptions.homeUsePercent || 20) / 100;
  const cadToUsd = Number(assumptions.cadToUsd || 0.75);
  const fxDivisor = cadToUsd > 0 ? Number((1 / cadToUsd).toFixed(4)) : 1.33;
  const mileageRate = Number(assumptions.mileageRate || 0.655);

  if (key === 'cb') {
    return {
      year: yr,
      ledgerKey: 'cb',
      title: `CLOUDBAUD CONSULTING ${yr} ONLY`,
      currency: 'USD',
      fxDivisor: 1,
      homeUsePercent: Number(assumptions.homeUsePercent || 20),
      mileageRate,
      auditFlags: [],
      rows: [
        { id: 'cb_rev_consulting', name: 'Consulting Revenue', section: 'revenue', irsLine: 'Sch C L1', rate: 1, rateEditable: false, currency: 'USD', months: emptyMonths() },
        { id: 'cb_exp_contract', name: 'Contract Labor (1099)', section: 'direct_expense', irsLine: 'Sch C L11', rate: 1, rateEditable: false, currency: 'USD', months: emptyMonths() },
        { id: 'cb_exp_wador', name: 'WA DOR Excise / B&O Tax', section: 'direct_expense', irsLine: 'Sch C L23', rate: 1, rateEditable: false, currency: 'USD', months: emptyMonths() },
        { id: 'cb_exp_govt', name: 'Licensing & Govt Fees', section: 'direct_expense', irsLine: 'Sch C L23', rate: 1, rateEditable: false, currency: 'USD', months: emptyMonths() },
        { id: 'cb_exp_software', name: 'Software & Subscriptions', section: 'direct_expense', irsLine: 'Sch C L27a', rate: 1, rateEditable: false, currency: 'USD', months: emptyMonths() },
        { id: 'cb_exp_phone', name: 'Cellular & Broadband (50% Biz)', section: 'direct_expense', irsLine: 'Sch C L25', rate: 0.5, rateEditable: true, currency: 'USD', months: emptyMonths() },
        { id: 'cb_exp_bank', name: 'Bank Fees & Professional Services', section: 'direct_expense', irsLine: 'Sch C L27a', rate: 1, rateEditable: false, currency: 'USD', months: emptyMonths() },
        { id: 'cb_ho_mortgage_int', name: 'Home Office Mortgage Interest (→ 8829)', section: 'home_office', irsLine: 'Form 8829 L10', rate: hoRate, rateEditable: true, currency: 'USD', months: emptyMonths() },
        { id: 'cb_ho_re_tax', name: 'Home Office RE Taxes (→ 8829)', section: 'home_office', irsLine: 'Form 8829 L11', rate: hoRate, rateEditable: true, currency: 'USD', months: emptyMonths() },
      ],
    };
  }

  if (key === 'cc') {
    return {
      year: yr,
      ledgerKey: 'cc',
      title: `CHERRY CREST RENTAL ${yr} ONLY`,
      currency: 'USD',
      fxDivisor: 1,
      homeUsePercent: Number(assumptions.homeUsePercent || 20),
      mileageRate,
      auditFlags: [],
      rows: [
        { id: 'cc_rev_rent', name: 'Rental Revenue', section: 'revenue', irsLine: 'Sch E L3', rate: 1, rateEditable: false, currency: 'USD', months: emptyMonths() },
        { id: 'cc_exp_hoa', name: 'HOA Dues', section: 'direct_expense', irsLine: 'Sch E L19', rate: 1, rateEditable: false, currency: 'USD', months: emptyMonths() },
        { id: 'cc_exp_mgmt', name: 'Management Fees', section: 'direct_expense', irsLine: 'Sch E L11', rate: 1, rateEditable: false, currency: 'USD', months: emptyMonths() },
        { id: 'cc_exp_retax', name: 'Real Estate Taxes', section: 'direct_expense', irsLine: 'Sch E L16', rate: 1, rateEditable: false, currency: 'USD', months: emptyMonths() },
        { id: 'cc_exp_ins', name: 'Insurance', section: 'direct_expense', irsLine: 'Sch E L9', rate: 1, rateEditable: false, currency: 'USD', months: emptyMonths() },
        { id: 'cc_exp_repairs', name: 'Repairs & Maintenance', section: 'direct_expense', irsLine: 'Sch E L14', rate: 1, rateEditable: false, currency: 'USD', months: emptyMonths() },
      ],
    };
  }

  if (key === 'oc') {
    return {
      year: yr,
      ledgerKey: 'oc',
      title: `OLYMPIC COURT CONDO ${yr} ONLY`,
      currency: 'CAD',
      fxDivisor,
      homeUsePercent: Number(assumptions.homeUsePercent || 20),
      mileageRate,
      auditFlags: [],
      rows: [
        { id: 'oc_rev_rent', name: 'Rental Revenue (CAD)', section: 'revenue', irsLine: 'Sch E L3', rate: 1, rateEditable: false, currency: 'CAD', months: emptyMonths() },
        { id: 'oc_exp_mortgage', name: 'Mortgage Interest (CAD)', section: 'direct_expense', irsLine: 'Sch E L12', rate: 1, rateEditable: false, currency: 'CAD', months: emptyMonths() },
        { id: 'oc_exp_insurance', name: 'Home Insurance (CAD)', section: 'direct_expense', irsLine: 'Sch E L9', rate: 1, rateEditable: false, currency: 'CAD', months: emptyMonths() },
        { id: 'oc_exp_hoa', name: 'HOA / Strata Dues (CAD)', section: 'direct_expense', irsLine: 'Sch E L19', rate: 1, rateEditable: false, currency: 'CAD', months: emptyMonths() },
        { id: 'oc_exp_retax', name: 'Property Taxes (CAD)', section: 'direct_expense', irsLine: 'Sch E L16', rate: 1, rateEditable: false, currency: 'CAD', months: emptyMonths() },
        { id: 'oc_exp_mgmt', name: 'Property Management (CAD)', section: 'direct_expense', irsLine: 'Sch E L11', rate: 1, rateEditable: false, currency: 'CAD', months: emptyMonths() },
        { id: 'oc_exp_repairs', name: 'Repairs & Maintenance (CAD)', section: 'direct_expense', irsLine: 'Sch E L14', rate: 1, rateEditable: false, currency: 'CAD', months: emptyMonths() },
        { id: 'oc_exp_mileage_usd', name: `Auto Mileage (USD @ $${mileageRate}/mi)`, section: 'direct_expense', irsLine: 'Sch E L6', rate: 1, rateEditable: false, currency: 'USD', months: emptyMonths() },
      ],
    };
  }

  return {
    year: yr,
    ledgerKey: 'home_office',
    title: `HOME OFFICE ${yr} (FORM 8829)`,
    currency: 'USD',
    fxDivisor: 1,
    homeUsePercent: Number(assumptions.homeUsePercent || 20),
    mileageRate,
    auditFlags: [],
    rows: [
      { id: 'ho_mortgage_int', name: 'Mortgage Interest (Form 1098)', section: 'home_office', irsLine: 'Form 8829 L10', rate: hoRate, rateEditable: true, currency: 'USD', months: emptyMonths() },
      { id: 'ho_re_tax', name: 'Real Estate Taxes', section: 'home_office', irsLine: 'Form 8829 L11', rate: hoRate, rateEditable: true, currency: 'USD', months: emptyMonths() },
      { id: 'ho_insurance', name: 'Home Owners Insurance', section: 'home_office', irsLine: 'Form 8829 L16', rate: hoRate, rateEditable: true, currency: 'USD', months: emptyMonths() },
      { id: 'ho_utilities', name: 'Utilities & Maintenance', section: 'home_office', irsLine: 'Form 8829 L18', rate: hoRate, rateEditable: true, currency: 'USD', months: emptyMonths() },
    ],
  };
}

/**
 * Pure deterministic aggregator for any monthly tax ledger.
 * Computes row annual/prorated/USD totals, monthly totals, YTD revenue, and Schedule C/E/8829 net USD.
 */
export function computeMonthlyLedgerSummary(ledger) {
  if (!ledger) {
    return {
      rowsWithTotals: [],
      monthlyTotals: { revenue: emptyMonths(), expense: emptyMonths(), net: emptyMonths() },
      ytdRevenue: emptyMonths(),
      annualRevenueNative: 0,
      annualRevenueUsd: 0,
      annualDirectExpensesUsd: 0,
      annualCapitalizableRehabUsd: 0,
      annualHomeOfficeUsd: 0,
      netIncomeUsd: 0,
      auditFlags: [],
    };
  }

  const fxDivisor = Number(ledger.fxDivisor) > 0 ? Number(ledger.fxDivisor) : 1;
  const ledgerCurrency = ledger.currency || 'USD';

  const toUsd = (amt, rowCurrency) => {
    const cur = rowCurrency || ledgerCurrency;
    if (cur === 'CAD' && fxDivisor > 0) {
      return amt / fxDivisor;
    }
    return amt;
  };

  const monthlyTotals = {
    revenue: emptyMonths(),
    expense: emptyMonths(),
    net: emptyMonths(),
  };

  let annualRevenueNative = 0;
  let annualRevenueUsd = 0;
  let annualDirectExpensesUsd = 0;
  let annualCapitalizableRehabUsd = 0;
  let annualHomeOfficeUsd = 0;

  const rowsWithTotals = (ledger.rows || []).map((row) => {
    const rate = row.rate != null ? Number(row.rate) : 1;
    const months = { ...emptyMonths(), ...(row.months || {}) };
    let annualNative = 0;

    for (const mKey of MONTH_KEYS) {
      const mVal = Number(months[mKey]) || 0;
      annualNative += mVal;
      const mProratedUsd = toUsd(mVal * rate, row.currency);
      if (row.section === 'revenue') {
        monthlyTotals.revenue[mKey] += mProratedUsd;
      } else if (row.section === 'direct_expense' || row.section === 'home_office') {
        monthlyTotals.expense[mKey] += mProratedUsd;
      }
    }

    const annualProratedNative = annualNative * rate;
    const annualExactUsd = toUsd(annualProratedNative, row.currency);
    const annualUsd = round2(annualExactUsd);

    if (row.section === 'revenue') {
      annualRevenueNative += annualProratedNative;
      annualRevenueUsd += annualExactUsd;
    } else if (row.section === 'direct_expense') {
      annualDirectExpensesUsd += annualExactUsd;
    } else if (row.section === 'capitalizable_rehab') {
      annualCapitalizableRehabUsd += annualExactUsd;
    } else if (row.section === 'home_office') {
      annualHomeOfficeUsd += annualExactUsd;
    }

    return {
      ...row,
      rate,
      months,
      annualNative: round2(annualNative),
      annualProrated: round2(annualProratedNative),
      annualUsd,
    };
  });

  const ytdRevenue = emptyMonths();
  let runningRev = 0;
  for (const mKey of MONTH_KEYS) {
    monthlyTotals.revenue[mKey] = round2(monthlyTotals.revenue[mKey]);
    monthlyTotals.expense[mKey] = round2(monthlyTotals.expense[mKey]);
    monthlyTotals.net[mKey] = round2(monthlyTotals.revenue[mKey] - monthlyTotals.expense[mKey]);
    runningRev = round2(runningRev + monthlyTotals.revenue[mKey]);
    ytdRevenue[mKey] = runningRev;
  }

  annualRevenueNative = round2(annualRevenueNative);
  annualRevenueUsd = round2(annualRevenueUsd);
  annualDirectExpensesUsd = round2(annualDirectExpensesUsd);
  annualCapitalizableRehabUsd = round2(annualCapitalizableRehabUsd);
  annualHomeOfficeUsd = round2(annualHomeOfficeUsd);

  const netIncomeUsd = ledger.ledgerKey === 'home_office'
    ? annualHomeOfficeUsd
    : round2(annualRevenueUsd - annualDirectExpensesUsd - annualHomeOfficeUsd);

  return {
    rowsWithTotals,
    monthlyTotals,
    ytdRevenue,
    annualRevenueNative,
    annualRevenueUsd,
    annualDirectExpensesUsd,
    annualCapitalizableRehabUsd,
    annualHomeOfficeUsd,
    netIncomeUsd,
    auditFlags: ledger.auditFlags || [],
  };
}
