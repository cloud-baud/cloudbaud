/**
 * CloudBaud (cbdc) Finance & Federal Tax Prep 2D Agent Matrix
 *
 * Mirrors the 24 agent entities persisted in cbdc-spoke `saas.entities`
 * (`supabase/spoke/004_finance_tax_agents.sql` + `005_finance_bank_and_schedule_agents.sql`)
 * and governed by `ai.cbdc_federal_tax_orchestration` + `finance.tax_agent_matrix`:
 *   - 1 Shared Accounting Bank Statement & Reconciliation Subagent (`BANK_STMT`)
 *   - 1 Department Orchestrator (`cbdc-federal-tax-orchestrator`)
 *   - 10 Vertical Tax-Year Subagents (`2017`-`2026`)
 *   - 12 Horizontal IRS-Schedule Form 1040 Item Subagents (across all years)
 *
 * Pure agent-registry metadata/lookup module (no static financial figures).
 */

export const BANK_STATEMENT_SUBAGENT = {
  slug: 'cbdc-acct-bank-statements',
  name: 'Accounting · Bank Statements & Reconciliation',
  domain: 'Finance',
  department: 'Accounting & Ledger',
  category: 'Bank Statement & Reconciliation Subagent',
  role_tier: 'ingestion_subagent',
  scope_axis: 'bank_statements',
  schedule_token: 'BANK_STMT',
  runtime: 'langgraph',
  file_path: '.agent/agents/bank_statement_subagent.md',
  feeds_agents: [
    'cbdc-tax-1040-business-sch-c',
    'cbdc-tax-1040-rentals-sch-e',
    'cbdc-tax-1040-deductions-sch-a',
    'cbdc-tax-1040-interest-dividends',
    'cbdc-tax-1040-payments-refund',
    'cbdc-federal-tax-orchestrator',
  ],
  guardrails: [
    'no_pii_ssn_dob',
    'no_full_account_numbers',
    'human_approval_required',
    'append_only_events',
    'soft_archive_only',
  ],
};

export const DETERMINISTIC_1040_TOTAL_LINES = [
  '1z', '9', '11', '14', '15', '18', '21', '22', '24', '25d', '32', '33', '34', '37',
];

export const FEDERAL_TAX_ORCHESTRATOR = {
  slug: 'cbdc-federal-tax-orchestrator',
  name: 'Federal Tax Prep Orchestrator',
  domain: 'Finance',
  department: 'Federal Taxes',
  category: 'Tax Orchestrator',
  role_tier: 'department_orchestrator',
  scope_axis: 'department',
  runtime: 'langgraph',
  file_path: '.agent/agents/federal_tax_orchestrator.md',
  guardrails: [
    'no_pii_ssn_dob',
    'human_approval_required',
    'append_only_events',
    'soft_archive_only',
  ],
};

export const TAX_YEAR_SUBAGENTS = [
  {
    slug: 'cbdc-tax-year-2017',
    name: 'Federal Tax Year 2017 Subagent',
    tax_year: 2017,
    year_status: 'REFERENCE',
    role_tier: 'year_subagent',
    scope_axis: 'year',
    file_path: '.agent/agents/tax_year_subagent.md',
    irs_rules: {
      mfj_standard_deduction: 12700,
      nonemployee_comp_form: '1099-MISC Box 7',
      capital_gains_1040_line: '13',
      salt_cap: null,
      qbi_active: false,
      verify_irs_pub: false,
    },
  },
  {
    slug: 'cbdc-tax-year-2018',
    name: 'Federal Tax Year 2018 Subagent',
    tax_year: 2018,
    year_status: 'READY',
    role_tier: 'year_subagent',
    scope_axis: 'year',
    file_path: '.agent/agents/tax_year_subagent.md',
    irs_rules: {
      mfj_standard_deduction: 24000,
      nonemployee_comp_form: '1099-MISC Box 7',
      capital_gains_1040_line: '13 (Sch 1)',
      salt_cap: 10000,
      qbi_active: true,
      verify_irs_pub: false,
    },
  },
  {
    slug: 'cbdc-tax-year-2019',
    name: 'Federal Tax Year 2019 Subagent',
    tax_year: 2019,
    year_status: 'ACTIVE_FOCUS',
    role_tier: 'year_subagent',
    scope_axis: 'year',
    file_path: '.agent/agents/tax_year_subagent.md',
    irs_rules: {
      mfj_standard_deduction: 24400,
      nonemployee_comp_form: '1099-MISC Box 7',
      capital_gains_1040_line: '6',
      salt_cap: 10000,
      qbi_active: true,
      verify_irs_pub: false,
    },
  },
  {
    slug: 'cbdc-tax-year-2020',
    name: 'Federal Tax Year 2020 Subagent',
    tax_year: 2020,
    year_status: 'READY',
    role_tier: 'year_subagent',
    scope_axis: 'year',
    file_path: '.agent/agents/tax_year_subagent.md',
    irs_rules: {
      mfj_standard_deduction: 24800,
      nonemployee_comp_form: '1099-NEC',
      capital_gains_1040_line: '7',
      salt_cap: 10000,
      qbi_active: true,
      verify_irs_pub: false,
    },
  },
  {
    slug: 'cbdc-tax-year-2021',
    name: 'Federal Tax Year 2021 Subagent',
    tax_year: 2021,
    year_status: 'READY',
    role_tier: 'year_subagent',
    scope_axis: 'year',
    file_path: '.agent/agents/tax_year_subagent.md',
    irs_rules: {
      mfj_standard_deduction: 25100,
      nonemployee_comp_form: '1099-NEC',
      capital_gains_1040_line: '7',
      salt_cap: 10000,
      qbi_active: true,
      verify_irs_pub: false,
    },
  },
  {
    slug: 'cbdc-tax-year-2022',
    name: 'Federal Tax Year 2022 Subagent',
    tax_year: 2022,
    year_status: 'READY',
    role_tier: 'year_subagent',
    scope_axis: 'year',
    file_path: '.agent/agents/tax_year_subagent.md',
    irs_rules: {
      mfj_standard_deduction: 25900,
      nonemployee_comp_form: '1099-NEC',
      capital_gains_1040_line: '7',
      salt_cap: 10000,
      qbi_active: true,
      verify_irs_pub: false,
    },
  },
  {
    slug: 'cbdc-tax-year-2023',
    name: 'Federal Tax Year 2023 Subagent',
    tax_year: 2023,
    year_status: 'READY',
    role_tier: 'year_subagent',
    scope_axis: 'year',
    file_path: '.agent/agents/tax_year_subagent.md',
    irs_rules: {
      mfj_standard_deduction: 27700,
      nonemployee_comp_form: '1099-NEC',
      capital_gains_1040_line: '7',
      salt_cap: 10000,
      qbi_active: true,
      verify_irs_pub: false,
    },
  },
  {
    slug: 'cbdc-tax-year-2024',
    name: 'Federal Tax Year 2024 Subagent',
    tax_year: 2024,
    year_status: 'READY',
    role_tier: 'year_subagent',
    scope_axis: 'year',
    file_path: '.agent/agents/tax_year_subagent.md',
    irs_rules: {
      mfj_standard_deduction: 29200,
      nonemployee_comp_form: '1099-NEC',
      capital_gains_1040_line: '7',
      salt_cap: 10000,
      qbi_active: true,
      verify_irs_pub: false,
    },
  },
  {
    slug: 'cbdc-tax-year-2025',
    name: 'Federal Tax Year 2025 Subagent',
    tax_year: 2025,
    year_status: 'READY',
    role_tier: 'year_subagent',
    scope_axis: 'year',
    file_path: '.agent/agents/tax_year_subagent.md',
    irs_rules: {
      mfj_standard_deduction: 30000,
      nonemployee_comp_form: '1099-NEC',
      capital_gains_1040_line: '7',
      salt_cap: 40000,
      qbi_active: true,
      verify_irs_pub: true,
    },
  },
  {
    slug: 'cbdc-tax-year-2026',
    name: 'Federal Tax Year 2026 Subagent',
    tax_year: 2026,
    year_status: 'READY',
    role_tier: 'year_subagent',
    scope_axis: 'year',
    file_path: '.agent/agents/tax_year_subagent.md',
    irs_rules: {
      mfj_standard_deduction: null,
      nonemployee_comp_form: '1099-NEC',
      capital_gains_1040_line: '7',
      salt_cap: 40000,
      qbi_active: true,
      verify_irs_pub: true,
    },
  },
];

export const FORM_1040_ITEM_SUBAGENTS = [
  {
    slug: 'cbdc-tax-1040-w2-wages',
    name: 'Form 1040 · Wages & Earned Income (W-2 / 8919)',
    item_key: 'w2_wages',
    schedule_token: 'F1040_W2',
    role_tier: 'item_subagent',
    scope_axis: 'form_1040_item',
    file_path: '.agent/agents/tax_1040_item_subagent.md',
    forms: ['1040', '8919'],
    lines_2019: ['1'],
    lines_2020_plus: ['1a', '1b', '1c', '1d', '1e', '1f', '1g', '1h', '1i'],
    tracks_carryforwards: [],
  },
  {
    slug: 'cbdc-tax-1040-interest-dividends',
    name: 'Form 1040 · Interest & Dividends (Sch B)',
    item_key: 'interest_dividends',
    schedule_token: 'SCH_B',
    role_tier: 'item_subagent',
    scope_axis: 'form_1040_item',
    file_path: '.agent/agents/tax_1040_item_subagent.md',
    forms: ['1040', 'SCHB'],
    lines_2019: ['2a', '2b', '3a', '3b'],
    lines_2020_plus: ['2a', '2b', '3a', '3b'],
    tracks_carryforwards: [],
  },
  {
    slug: 'cbdc-tax-1040-retirement-ira',
    name: 'Form 1040 · Retirement, IRA, Pensions & SS',
    item_key: 'retirement_ira',
    schedule_token: 'F1099R',
    role_tier: 'item_subagent',
    scope_axis: 'form_1040_item',
    file_path: '.agent/agents/tax_1040_item_subagent.md',
    forms: ['1040', 'SCH1', '5498', '8889', 'SSA-1099'],
    lines_2019: ['4a', '4b', '4c', '4d', '5a', '5b'],
    lines_2020_plus: ['4a', '4b', '5a', '5b', '6a', '6b', '6c'],
    tracks_carryforwards: ['excess_ira_contribution'],
  },
  {
    slug: 'cbdc-tax-1040-capital-gains',
    name: 'Form 1040 · Capital Gains & Losses (Sch D / 8949)',
    item_key: 'capital_gains',
    schedule_token: 'SCH_D',
    role_tier: 'item_subagent',
    scope_axis: 'form_1040_item',
    file_path: '.agent/agents/tax_1040_item_subagent.md',
    forms: ['1040', 'SCHD', '8949'],
    lines_2019: ['6'],
    lines_2020_plus: ['7'],
    tracks_carryforwards: ['capital_loss_carryforward'],
  },
  {
    slug: 'cbdc-tax-1040-business-sch-c',
    name: 'Form 1040 · Business Income & Home Office (Sch C / 8829)',
    item_key: 'business_sch_c',
    schedule_token: 'SCH_C',
    role_tier: 'item_subagent',
    scope_axis: 'form_1040_item',
    file_path: '.agent/agents/tax_1040_item_subagent.md',
    forms: ['SCH1', 'SCHC', '8829'],
    lines_2019: ['SCH1-3'],
    lines_2020_plus: ['SCH1-3'],
    tracks_carryforwards: ['home_office_8829_carryforward', 'business_depreciation_basis'],
  },
  {
    slug: 'cbdc-tax-1040-rentals-sch-e',
    name: 'Form 1040 · Rental Real Estate (Sch E / 8582)',
    item_key: 'rentals_sch_e',
    schedule_token: 'SCH_E',
    role_tier: 'item_subagent',
    scope_axis: 'form_1040_item',
    file_path: '.agent/agents/tax_1040_item_subagent.md',
    forms: ['SCH1', 'SCHE', '8582'],
    lines_2019: ['SCH1-5'],
    lines_2020_plus: ['SCH1-5'],
    tracks_carryforwards: ['passive_activity_loss_8582', 'rental_depreciation_basis'],
    properties: ['Cherry Crest', 'Olympic Court (CAD)', 'Woodridge'],
  },
  {
    slug: 'cbdc-tax-1040-adjustments-se',
    name: 'Form 1040 · Adjustments, SE Tax & AGI (Sch 1 / Sch SE)',
    item_key: 'adjustments_se',
    schedule_token: 'SCH_1_SE',
    role_tier: 'item_subagent',
    scope_axis: 'form_1040_item',
    file_path: '.agent/agents/tax_1040_item_subagent.md',
    forms: ['1040', 'SCH1', 'SCHSE'],
    lines_2019: ['8a', '8b'],
    lines_2020_plus: ['10', '23 (SE)'],
    tracks_carryforwards: [],
  },
  {
    slug: 'cbdc-tax-1040-deductions-sch-a',
    name: 'Form 1040 · Deductions (Sch A vs Standard)',
    item_key: 'deductions_sch_a',
    schedule_token: 'SCH_A',
    role_tier: 'item_subagent',
    scope_axis: 'form_1040_item',
    file_path: '.agent/agents/tax_1040_item_subagent.md',
    forms: ['1040', 'SCHA'],
    lines_2019: ['9'],
    lines_2020_plus: ['12'],
    tracks_carryforwards: ['charitable_carryforward'],
  },
  {
    slug: 'cbdc-tax-1040-qbi-8995',
    name: 'Form 1040 · QBI Deduction (Form 8995)',
    item_key: 'qbi_8995',
    schedule_token: 'F8995',
    role_tier: 'item_subagent',
    scope_axis: 'form_1040_item',
    file_path: '.agent/agents/tax_1040_item_subagent.md',
    forms: ['1040', '8995', '8995-A'],
    lines_2019: ['10'],
    lines_2020_plus: ['13'],
    tracks_carryforwards: ['qbi_loss_carryforward'],
  },
  {
    slug: 'cbdc-tax-1040-taxes-credits',
    name: 'Form 1040 · Income Tax & Other Taxes (Sch 2 / 8959 / 8960)',
    item_key: 'taxes_other',
    schedule_token: 'SCH_2',
    role_tier: 'item_subagent',
    scope_axis: 'form_1040_item',
    file_path: '.agent/agents/tax_1040_item_subagent.md',
    forms: ['1040', 'SCH2', '8959', '8960'],
    lines_2019: ['12a', '15'],
    lines_2020_plus: ['16', '17', '23'],
    tracks_carryforwards: ['amt_credit_8801'],
  },
  {
    slug: 'cbdc-tax-1040-credits',
    name: 'Form 1040 · Credits (Nonrefundable & Refundable)',
    item_key: 'tax_credits',
    schedule_token: 'SCH_3',
    role_tier: 'item_subagent',
    scope_axis: 'form_1040_item',
    file_path: '.agent/agents/tax_1040_item_subagent.md',
    forms: ['1040', 'SCH3', '8812', '8863', '8839', '1116'],
    lines_2019: ['13a', '13b', '18a', '18b', '18c'],
    lines_2020_plus: ['19', '20', '27', '28', '29', '30', '31'],
    tracks_carryforwards: ['foreign_tax_credit_1116', 'adoption_credit_8839'],
  },
  {
    slug: 'cbdc-tax-1040-payments-refund',
    name: 'Form 1040 · Withholding, Estimates & Refund/Due',
    item_key: 'payments_refund',
    schedule_token: 'F1040_PAY',
    role_tier: 'item_subagent',
    scope_axis: 'form_1040_item',
    file_path: '.agent/agents/tax_1040_item_subagent.md',
    forms: ['1040', '1040-ES', '1040-X'],
    lines_2019: ['17', '18d', '19', '20', '21a', '22', '24'],
    lines_2020_plus: ['25a', '25b', '25c', '26', '35', '36', '38'],
    tracks_carryforwards: ['prior_year_overpayment_applied'],
  },
];

/**
 * Resolve the orchestrator, upstream bank statement ingestion subagent,
 * vertical year subagent, and matching horizontal Form 1040 schedule subagent(s)
 * for a given taxYear, formCode, itemKey, and/or scheduleToken.
 */
export function resolveTaxAgents({ taxYear, formCode, itemKey, scheduleToken } = {}) {
  const yearNum = taxYear != null ? Number(taxYear) : null;
  const yearSubagent = yearNum
    ? TAX_YEAR_SUBAGENTS.find((a) => a.tax_year === yearNum) || null
    : null;

  const normForm = formCode ? String(formCode).trim().toUpperCase() : null;
  const normToken = scheduleToken ? String(scheduleToken).trim().toUpperCase() : null;
  const itemSubagents = FORM_1040_ITEM_SUBAGENTS.filter((a) => {
    if (normToken && a.schedule_token === normToken) return true;
    if (itemKey && a.item_key === itemKey) return true;
    if (normForm && a.forms.includes(normForm)) return true;
    return !normToken && !itemKey && !normForm;
  });

  return {
    orchestrator: FEDERAL_TAX_ORCHESTRATOR,
    bankStatementSubagent: BANK_STATEMENT_SUBAGENT,
    yearSubagent,
    itemSubagents,
    deterministicTotalLines: DETERMINISTIC_1040_TOTAL_LINES,
  };
}
