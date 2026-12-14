/**
 * Deterministic U.S. Federal Income Tax Calculator (Married Filing Jointly, 2017-2026).
 * Pure JS module: zero side effects or external dependencies.
 * Aligns with TAX_YEAR_SUBAGENTS.irs_rules in src/workspace/finance/ai/taxAgentMatrix.js.
 */

export const IRS_YEAR_RULES = {
  2017: {
    standardDeduction: 12700,
    saltCap: null,
    qbiActive: false,
    oasdiWageBase: 127200,
    nonemployeeCompForm: '1099-MISC Box 7',
    capitalGainsLine: '13',
    verifyIrsPub: false,
    mfjBrackets: [
      { upTo: 18650, rate: 0.10 },
      { upTo: 75900, rate: 0.15 },
      { upTo: 153100, rate: 0.25 },
      { upTo: 233350, rate: 0.28 },
      { upTo: 416700, rate: 0.33 },
      { upTo: 470700, rate: 0.35 },
      { upTo: Infinity, rate: 0.396 },
    ],
  },
  2018: {
    standardDeduction: 24000,
    saltCap: 10000,
    qbiActive: true,
    oasdiWageBase: 128400,
    nonemployeeCompForm: '1099-MISC Box 7',
    capitalGainsLine: '13 (Sch 1)',
    verifyIrsPub: false,
    mfjBrackets: [
      { upTo: 19050, rate: 0.10 },
      { upTo: 77400, rate: 0.12 },
      { upTo: 165000, rate: 0.22 },
      { upTo: 315000, rate: 0.24 },
      { upTo: 400000, rate: 0.32 },
      { upTo: 600000, rate: 0.35 },
      { upTo: Infinity, rate: 0.37 },
    ],
  },
  2019: {
    standardDeduction: 24400,
    saltCap: 10000,
    qbiActive: true,
    oasdiWageBase: 132900,
    nonemployeeCompForm: '1099-MISC Box 7',
    capitalGainsLine: '6',
    verifyIrsPub: false,
    mfjBrackets: [
      { upTo: 19400, rate: 0.10 },
      { upTo: 78950, rate: 0.12 },
      { upTo: 168400, rate: 0.22 },
      { upTo: 321450, rate: 0.24 },
      { upTo: 408200, rate: 0.32 },
      { upTo: 612350, rate: 0.35 },
      { upTo: Infinity, rate: 0.37 },
    ],
  },
  2020: {
    standardDeduction: 24800,
    saltCap: 10000,
    qbiActive: true,
    oasdiWageBase: 137700,
    nonemployeeCompForm: '1099-NEC',
    capitalGainsLine: '7',
    verifyIrsPub: false,
    mfjBrackets: [
      { upTo: 19750, rate: 0.10 },
      { upTo: 80250, rate: 0.12 },
      { upTo: 171050, rate: 0.22 },
      { upTo: 326600, rate: 0.24 },
      { upTo: 414700, rate: 0.32 },
      { upTo: 622050, rate: 0.35 },
      { upTo: Infinity, rate: 0.37 },
    ],
  },
  2021: {
    standardDeduction: 25100,
    saltCap: 10000,
    qbiActive: true,
    oasdiWageBase: 142800,
    nonemployeeCompForm: '1099-NEC',
    capitalGainsLine: '7',
    verifyIrsPub: false,
    mfjBrackets: [
      { upTo: 19900, rate: 0.10 },
      { upTo: 81050, rate: 0.12 },
      { upTo: 172750, rate: 0.22 },
      { upTo: 329850, rate: 0.24 },
      { upTo: 418850, rate: 0.32 },
      { upTo: 628300, rate: 0.35 },
      { upTo: Infinity, rate: 0.37 },
    ],
  },
  2022: {
    standardDeduction: 25900,
    saltCap: 10000,
    qbiActive: true,
    oasdiWageBase: 147000,
    nonemployeeCompForm: '1099-NEC',
    capitalGainsLine: '7',
    verifyIrsPub: false,
    mfjBrackets: [
      { upTo: 20550, rate: 0.10 },
      { upTo: 83550, rate: 0.12 },
      { upTo: 178150, rate: 0.22 },
      { upTo: 340100, rate: 0.24 },
      { upTo: 431900, rate: 0.32 },
      { upTo: 647850, rate: 0.35 },
      { upTo: Infinity, rate: 0.37 },
    ],
  },
  2023: {
    standardDeduction: 27700,
    saltCap: 10000,
    qbiActive: true,
    oasdiWageBase: 160200,
    nonemployeeCompForm: '1099-NEC',
    capitalGainsLine: '7',
    verifyIrsPub: false,
    mfjBrackets: [
      { upTo: 22000, rate: 0.10 },
      { upTo: 89450, rate: 0.12 },
      { upTo: 190750, rate: 0.22 },
      { upTo: 364200, rate: 0.24 },
      { upTo: 462500, rate: 0.32 },
      { upTo: 693750, rate: 0.35 },
      { upTo: Infinity, rate: 0.37 },
    ],
  },
  2024: {
    standardDeduction: 29200,
    saltCap: 10000,
    qbiActive: true,
    oasdiWageBase: 168600,
    nonemployeeCompForm: '1099-NEC',
    capitalGainsLine: '7',
    verifyIrsPub: false,
    mfjBrackets: [
      { upTo: 23200, rate: 0.10 },
      { upTo: 94300, rate: 0.12 },
      { upTo: 201050, rate: 0.22 },
      { upTo: 383900, rate: 0.24 },
      { upTo: 487450, rate: 0.32 },
      { upTo: 731200, rate: 0.35 },
      { upTo: Infinity, rate: 0.37 },
    ],
  },
  2025: {
    standardDeduction: 30000,
    saltCap: 40000,
    qbiActive: true,
    oasdiWageBase: 176100,
    nonemployeeCompForm: '1099-NEC',
    capitalGainsLine: '7',
    verifyIrsPub: true,
    mfjBrackets: [
      { upTo: 23850, rate: 0.10 },
      { upTo: 96950, rate: 0.12 },
      { upTo: 206700, rate: 0.22 },
      { upTo: 394600, rate: 0.24 },
      { upTo: 501050, rate: 0.32 },
      { upTo: 751600, rate: 0.35 },
      { upTo: Infinity, rate: 0.37 },
    ],
  },
  2026: {
    standardDeduction: 30000,
    saltCap: 40000,
    qbiActive: true,
    oasdiWageBase: 184500,
    nonemployeeCompForm: '1099-NEC',
    capitalGainsLine: '7',
    verifyIrsPub: true,
    mfjBrackets: [
      { upTo: 23850, rate: 0.10 },
      { upTo: 96950, rate: 0.12 },
      { upTo: 206700, rate: 0.22 },
      { upTo: 394600, rate: 0.24 },
      { upTo: 501050, rate: 0.32 },
      { upTo: 751600, rate: 0.35 },
      { upTo: Infinity, rate: 0.37 },
    ],
  },
};

const AVAILABLE_RULE_YEARS = Object.keys(IRS_YEAR_RULES).map(Number).sort((a, b) => a - b);

/**
 * Resolve IRS year rules, clamping cleanly to nearest available year if outside 2017-2026.
 */
export function getIrsRulesForYear(year) {
  const numYear = Number(year);
  if (Number.isFinite(numYear) && IRS_YEAR_RULES[numYear]) {
    return IRS_YEAR_RULES[numYear];
  }
  const minYear = AVAILABLE_RULE_YEARS[0];
  const maxYear = AVAILABLE_RULE_YEARS[AVAILABLE_RULE_YEARS.length - 1];
  if (!Number.isFinite(numYear)) return IRS_YEAR_RULES[2022];
  if (numYear < minYear) return IRS_YEAR_RULES[minYear];
  return IRS_YEAR_RULES[maxYear];
}

/**
 * Compute progressive federal income tax for Married Filing Jointly (MFJ).
 */
export function computeProgressiveIncomeTax(taxableIncome, year) {
  const income = Math.max(0, Number(taxableIncome) || 0);
  const rules = getIrsRulesForYear(year);
  if (income <= 0) {
    return {
      tax: 0,
      marginalRate: rules.mfjBrackets[0]?.rate || 0.10,
      effectiveRate: 0,
    };
  }

  let tax = 0;
  let prevCap = 0;
  let marginalRate = rules.mfjBrackets[0]?.rate || 0.10;

  for (const bracket of rules.mfjBrackets) {
    if (income <= prevCap) break;
    const taxableInBracket = Math.min(income, bracket.upTo) - prevCap;
    if (taxableInBracket > 0) {
      tax += taxableInBracket * bracket.rate;
      marginalRate = bracket.rate;
    }
    prevCap = bracket.upTo;
  }

  return {
    tax,
    marginalRate,
    effectiveRate: income > 0 ? tax / income : 0,
  };
}

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Compute Form 1040 & all 11 Schedules deterministically from worksheet entries, accounts, and carryforwards.
 */
export function calculateForm1040ForYear({ year, entries = [], accounts = [], carryforwards = [] } = {}) {
  const yearNum = Number(year) || 2022;
  const rules = getIrsRulesForYear(yearNum);
  const accountById = new Map();
  for (const acc of accounts || []) {
    if (acc?.id != null) accountById.set(String(acc.id), acc);
  }

  const matchedEntryIndices = new Set();

  const sumMatchingEntries = ({ ids = [], nameSubstrings = [] }) => {
    const idSet = new Set(ids.map((v) => String(v).toLowerCase()));
    const needles = nameSubstrings.map((s) => s.toLowerCase());
    let total = 0;

    (entries || []).forEach((entry, idx) => {
      if (matchedEntryIndices.has(idx) || !entry) return;
      const catId = entry.category_id ?? entry.account_id;
      const catKey = catId != null ? String(catId).toLowerCase() : '';
      const resolvedAccount = catId != null ? accountById.get(String(catId)) : null;
      const accountName = String(
        entry.category?.name || resolvedAccount?.name || entry.category_name || ''
      ).toLowerCase();

      const matchesId = catKey !== '' && idSet.has(catKey);
      const matchesName =
        accountName !== '' && needles.some((needle) => accountName.includes(needle));

      if (matchesId || matchesName) {
        matchedEntryIndices.add(idx);
        const amt = Number(entry.amount);
        if (Number.isFinite(amt)) total += amt;
      }
    });

    return total;
  };

  const sumCarryforwards = (kind) =>
    (carryforwards || []).reduce((acc, cf) => {
      if (!cf || cf.kind !== kind) return acc;
      if (Number(cf.to_year) !== yearNum) return acc;
      const amt = Math.abs(Number(cf.amount) || 0);
      return acc + amt;
    }, 0);

  // Match W-2 Boxes (specific boxes BEFORE generic withholding / wages to prevent substring collisions)
  const w2SocialSecurityWages = sumMatchingEntries({
    ids: ['w2_ss_wages'],
    nameSubstrings: ['social security wage', 'w-2 box 3', 'w2 box 3'],
  });
  const w2SocialSecurityTax = sumMatchingEntries({
    ids: ['w2_ss_tax'],
    nameSubstrings: ['social security tax', 'w-2 box 4', 'w2 box 4'],
  });
  const w2MedicareWages = sumMatchingEntries({
    ids: ['w2_medicare_wages'],
    nameSubstrings: ['medicare wage', 'w-2 box 5', 'w2 box 5'],
  });
  const w2MedicareTax = sumMatchingEntries({
    ids: ['w2_medicare_tax'],
    nameSubstrings: ['medicare tax withheld', 'w-2 box 6', 'w2 box 6'],
  });
  const w2DependentCare = sumMatchingEntries({
    ids: ['w2_dependent_care'],
    nameSubstrings: ['dependent care benefit', 'w-2 box 10', 'w2 box 10'],
  });
  // Tracked for Form 8889 informational display; NOT added to Sch 1 Line 13 because Box 12 Code W is pre-tax excluded from Box 1.
  const w2Box12Hsa = sumMatchingEntries({
    ids: ['w2_box12_w'],
    nameSubstrings: ['box 12 code w', 'employer hsa'],
  });
  const stateLocalIncomeTax = sumMatchingEntries({
    ids: ['state_local_income_tax'],
    nameSubstrings: ['state income tax', 'state & local income tax', 'local income tax', 'w-2 box 17', 'w2 box 17'],
  });
  const withholding1099 = sumMatchingEntries({
    ids: ['withholding_1099'],
    nameSubstrings: ['1099 withholding', '1099 tax withheld', '1099 federal tax'],
  });

  // Match W-2 Box 1 & Box 2 Withholding
  const w2Wages = sumMatchingEntries({
    ids: ['1'],
    nameSubstrings: ['w2 wage', 'w-2 wage', 'wages'],
  });
  const w2Withholding = sumMatchingEntries({
    ids: ['tax_withheld'],
    nameSubstrings: ['taxes withheld', 'tax withheld', 'withholding'],
  });

  // Match Business / Schedule C
  const comfortFoods = sumMatchingEntries({
    ids: ['2'],
    nameSubstrings: ['comfort foods'],
  });
  const cloudbaud = sumMatchingEntries({
    ids: ['3'],
    nameSubstrings: ['cloudbaud'],
  });
  const homeOffice = sumMatchingEntries({
    ids: ['4'],
    nameSubstrings: ['home office'],
  });
  const profServices = sumMatchingEntries({
    ids: ['5'],
    nameSubstrings: ['professional services', 'cpa fee'],
  });

  // Match Mortgage Interest & Property Tax BEFORE Taxable Interest (avoids "Real Estate Interest" collision)
  const mortgageInterest = sumMatchingEntries({
    ids: ['mortgage_interest'],
    nameSubstrings: ['mortgage interest', 'real estate interest', '1098'],
  });
  const propertyTax = sumMatchingEntries({
    ids: ['property_tax'],
    nameSubstrings: ['real estate tax', 'property tax'],
  });
  const charityGifts = sumMatchingEntries({
    ids: ['charity'],
    nameSubstrings: ['charit', 'donation'],
  });

  // Match Schedule E Rental Properties (specific properties first, then catch-all rental)
  const rentalCherryCrest = sumMatchingEntries({
    ids: ['rental_cherry_crest'],
    nameSubstrings: ['cherry crest'],
  });
  const rentalOlympicCourt = sumMatchingEntries({
    ids: ['rental_olympic_court'],
    nameSubstrings: ['olympic court', 'olympic ct', 'canada rental', 't776'],
  });
  const rentalWoodridge = sumMatchingEntries({
    ids: ['rental_woodridge'],
    nameSubstrings: ['rental woodridge', 'woodridge rental'],
  });
  const rentalOther = sumMatchingEntries({
    ids: ['rental_net'],
    nameSubstrings: ['rental'],
  });
  const rentalNet = rentalCherryCrest + rentalOlympicCourt + rentalWoodridge + rentalOther;
  const priorPassiveLossCarryforward = sumCarryforwards('passive_activity_loss_8582');

  // Match Schedule B Interest & Dividends
  const taxExemptInterest = sumMatchingEntries({
    ids: ['tax_exempt_interest'],
    nameSubstrings: ['tax-exempt interest', 'tax exempt interest', 'muni'],
  });
  const taxableInterest = sumMatchingEntries({
    ids: ['taxable_interest', '1099_int'],
    nameSubstrings: ['1099-int', 'taxable interest', 'interest income', 'bank interest'],
  });
  const qualifiedDividends = sumMatchingEntries({
    ids: ['qualified_dividends'],
    nameSubstrings: ['qualified dividend'],
  });
  const ordinaryDividends = sumMatchingEntries({
    ids: ['ordinary_dividends', '1099_div'],
    nameSubstrings: ['1099-div', 'dividend'],
  });

  // Match Retirement, Social Security & Capital Gains (Schedule D / Form 8949)
  const iraDistributions = sumMatchingEntries({
    ids: ['ira_distributions', '1099_r'],
    nameSubstrings: ['1099-r', 'ira distribution', 'pension', 'annuity'],
  });
  const socialSecurityTaxable = sumMatchingEntries({
    ids: ['ssa_1099'],
    nameSubstrings: ['ssa-1099', 'social security'],
  });
  const capitalGainRaw = sumMatchingEntries({
    ids: ['capital_gains', '1099_b'],
    nameSubstrings: ['1099-b', 'capital gain', 'capital loss', 'brokerage', 'sch d', '8949', 'realized gain'],
  });
  const priorCapitalLossCarryforward = sumCarryforwards('capital_loss_carryforward');
  const capitalGainCombined = capitalGainRaw - priorCapitalLossCarryforward;
  const capitalGainNetFor1040 = Math.max(-3000, capitalGainCombined);
  const endingCapitalLossCarryforward =
    capitalGainCombined < -3000 ? Math.abs(capitalGainCombined + 3000) : 0;

  // Match Schedule 1 Part II Adjustments
  const sepIraDeduction = sumMatchingEntries({
    ids: ['sep_ira'],
    nameSubstrings: ['sep ira', 'sep-ira', '5498', 'retirement contribution'],
  });
  const hsaDeduction = sumMatchingEntries({
    ids: ['hsa'],
    nameSubstrings: ['hsa', '8889'],
  });

  // Match Schedule 2 Part I, Schedule 3 Credits, & Additional Payments
  const amtTax = sumMatchingEntries({
    ids: ['amt'],
    nameSubstrings: ['alternative minimum', 'amt tax'],
  });
  const childTaxCredit = sumMatchingEntries({
    ids: ['child_tax_credit'],
    nameSubstrings: ['child tax credit', '8812'],
  });
  const foreignTaxCredit = sumMatchingEntries({
    ids: ['foreign_tax_credit'],
    nameSubstrings: ['foreign tax', '1116'],
  });
  const otherNonrefundableCredits = sumMatchingEntries({
    ids: ['other_nonrefundable_credits'],
    nameSubstrings: ['dependent care', 'education credit', '8863', 'energy credit'],
  });
  const estimatedTaxPayments =
    sumMatchingEntries({
      ids: ['estimated_tax'],
      nameSubstrings: ['estimated tax', '1040-es'],
    }) + sumCarryforwards('prior_year_overpayment_applied');
  const refundableCredits = sumMatchingEntries({
    ids: ['refundable_credits'],
    nameSubstrings: ['eic', 'additional child tax', 'refundable credit', 'extension payment'],
  });

  // Core Form 1040 Income & Schedule SE
  const scheduleCNet = cloudbaud + comfortFoods;
  const totalAdditionalIncome = scheduleCNet + rentalNet;
  const totalIncome =
    w2Wages +
    taxableInterest +
    ordinaryDividends +
    iraDistributions +
    socialSecurityTaxable +
    capitalGainNetFor1040 +
    totalAdditionalIncome;

  const seTaxableBase = scheduleCNet > 0 ? scheduleCNet * 0.9235 : 0;
  const ssWagesForOasdi = w2SocialSecurityWages > 0 ? w2SocialSecurityWages : Math.max(0, w2Wages);
  const remainingOasdiRoom = Math.max(0, rules.oasdiWageBase - ssWagesForOasdi);
  const seTax =
    seTaxableBase > 0
      ? Math.min(seTaxableBase, remainingOasdiRoom) * 0.124 + seTaxableBase * 0.029
      : 0;
  const seTaxDeduction = seTax * 0.5;
  const totalAdjustments = seTaxDeduction + sepIraDeduction + hsaDeduction;
  const agi = Math.max(0, totalIncome - totalAdjustments);

  // Deductions & QBI (Schedule A vs Standard + Form 8995)
  const saltCombined = stateLocalIncomeTax + propertyTax;
  const saltDeductible = rules.saltCap != null ? Math.min(saltCombined, rules.saltCap) : saltCombined;
  const itemizedDeductions = saltDeductible + mortgageInterest + charityGifts;
  const standardDeduction = rules.standardDeduction;
  const usedItemized = itemizedDeductions > standardDeduction;
  const deductionUsed = usedItemized ? itemizedDeductions : standardDeduction;

  const taxableBeforeQbi = Math.max(0, agi - deductionUsed);
  const qbiDeduction =
    rules.qbiActive && scheduleCNet > 0 ? Math.min(scheduleCNet, taxableBeforeQbi) * 0.20 : 0;
  const totalDeductionsLine14 = deductionUsed + qbiDeduction;
  const taxableIncome = Math.max(0, taxableBeforeQbi - qbiDeduction);

  // Tax Liability & Schedule 2 (Form 8959 + Form 8960)
  const { tax: estTaxLiability, marginalRate, effectiveRate } = computeProgressiveIncomeTax(
    taxableIncome,
    yearNum
  );
  const taxPlusAmtLine18 = estTaxLiability + amtTax;

  const medicareWagesBase = w2MedicareWages > 0 ? w2MedicareWages : Math.max(0, w2Wages);
  const additionalMedicareTax = round2(
    Math.max(0, medicareWagesBase + Math.max(0, seTaxableBase) - 250000) * 0.009
  );
  const additionalMedicareWithheld =
    w2MedicareWages > 0 && w2MedicareTax > w2MedicareWages * 0.0145 + 1
      ? round2(w2MedicareTax - w2MedicareWages * 0.0145)
      : 0;
  const netInvestmentIncome = Math.max(
    0,
    taxableInterest + ordinaryDividends + Math.max(0, capitalGainNetFor1040) + Math.max(0, rentalNet)
  );
  const niitTax = Math.min(netInvestmentIncome, Math.max(0, agi - 250000)) * 0.038;
  const otherTaxesTotal = seTax + additionalMedicareTax + niitTax;

  // Credits & Payments (Schedule 3 + Lines 19-37)
  const schedule3Nonrefundable = foreignTaxCredit + otherNonrefundableCredits;
  const totalNonrefundableCredits = childTaxCredit + schedule3Nonrefundable;
  const taxAfterCredits = Math.max(0, taxPlusAmtLine18 - totalNonrefundableCredits);
  const totalTax = taxAfterCredits + otherTaxesTotal;

  const withholding = w2Withholding + withholding1099 + additionalMedicareWithheld;
  const maxOasdiTax = round2(rules.oasdiWageBase * 0.062);
  const excessSocialSecurityTax =
    w2SocialSecurityTax > maxOasdiTax + 1 ? round2(w2SocialSecurityTax - maxOasdiTax) : 0;
  const totalRefundableCredits = refundableCredits + excessSocialSecurityTax;
  const totalPayments = withholding + estimatedTaxPayments + totalRefundableCredits;
  const refundOrDue = totalPayments - totalTax;

  const deterministicLines = {
    '1z': round2(w2Wages),
    '9': round2(totalIncome),
    '11': round2(agi),
    '14': round2(totalDeductionsLine14),
    '15': round2(taxableIncome),
    '18': round2(taxPlusAmtLine18),
    '21': round2(totalNonrefundableCredits),
    '22': round2(taxAfterCredits),
    '24': round2(totalTax),
    '25d': round2(withholding),
    '32': round2(totalRefundableCredits),
    '33': round2(totalPayments),
    '34': round2(Math.max(0, refundOrDue)),
    '37': round2(Math.max(0, -refundOrDue)),
  };

  return {
    w2Wages,
    w2SocialSecurityWages,
    w2SocialSecurityTax,
    w2MedicareWages,
    w2MedicareTax,
    w2DependentCare,
    w2Box12Hsa,
    stateLocalIncomeTax,
    saltCombined,
    w2Withholding,
    withholding1099,
    additionalMedicareWithheld,
    withholding,
    excessSocialSecurityTax,
    totalRefundableCredits,
    comfortFoods,
    cloudbaud,
    homeOffice,
    profServices,
    mortgageInterest,
    propertyTax,
    saltDeductible,
    charityGifts,
    rentalCherryCrest,
    rentalOlympicCourt,
    rentalWoodridge,
    rentalOther,
    rentalNet,
    priorPassiveLossCarryforward,
    taxExemptInterest,
    taxableInterest,
    qualifiedDividends,
    ordinaryDividends,
    iraDistributions,
    socialSecurityTaxable,
    capitalGainRaw,
    priorCapitalLossCarryforward,
    capitalGainCombined,
    capitalGainNetFor1040,
    endingCapitalLossCarryforward,
    sepIraDeduction,
    hsaDeduction,
    scheduleCNet,
    totalAdditionalIncome,
    totalIncome,
    seTaxableBase,
    seTax,
    seTaxDeduction,
    totalAdjustments,
    agi,
    itemizedDeductions,
    standardDeduction,
    usedItemized,
    deductionUsed,
    qbiDeduction,
    totalDeductionsLine14,
    taxableIncome,
    estTaxLiability,
    amtTax,
    taxPlusAmtLine18,
    additionalMedicareTax,
    netInvestmentIncome,
    niitTax,
    otherTaxesTotal,
    childTaxCredit,
    foreignTaxCredit,
    otherNonrefundableCredits,
    schedule3Nonrefundable,
    totalNonrefundableCredits,
    taxAfterCredits,
    marginalRate,
    effectiveRate,
    totalTax,
    estimatedTaxPayments,
    refundableCredits,
    totalPayments,
    refundOrDue,
    deterministicLines,
    rules: {
      standardDeduction: rules.standardDeduction,
      saltCap: rules.saltCap,
      qbiActive: rules.qbiActive,
      verifyIrsPub: rules.verifyIrsPub,
      oasdiWageBase: rules.oasdiWageBase,
      nonemployeeCompForm: rules.nonemployeeCompForm,
      capitalGainsLine: rules.capitalGainsLine,
    },
  };
}
