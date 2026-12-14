/**
 * Maps extracted PDF/OCR fields to CloudBaud Finance categories & Form 1040 lines,
 * computes before/after impacts across ALL Form 1040 sections and schedules,
 * and prepares PII-safe tax_entry and tax_line payloads.
 */
import { calculateForm1040ForYear } from './irsTaxCalculator.js';
import { build1040FormsForYear } from '../data/form1040Catalog.js';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const CANONICAL_CATEGORY_SPECS = {
  w2_wages: {
    fallbackId: '1',
    displayName: 'W2 Wages',
    accountNamePatterns: ['w2 wage', 'w-2 wage', 'wages'],
  },
  w2_withholding: {
    fallbackId: 'tax_withheld',
    displayName: 'Taxes Withheld',
    accountNamePatterns: ['taxes withheld', 'tax withheld', 'withholding'],
  },
  w2_ss_wages: {
    fallbackId: 'w2_ss_wages',
    displayName: 'W-2 Box 3 Social Security Wages',
    accountNamePatterns: ['social security wage', 'w-2 box 3', 'w2 box 3'],
  },
  w2_ss_tax: {
    fallbackId: 'w2_ss_tax',
    displayName: 'W-2 Box 4 Social Security Tax Withheld',
    accountNamePatterns: ['social security tax', 'w-2 box 4', 'w2 box 4'],
  },
  w2_medicare_wages: {
    fallbackId: 'w2_medicare_wages',
    displayName: 'W-2 Box 5 Medicare Wages',
    accountNamePatterns: ['medicare wage', 'w-2 box 5', 'w2 box 5'],
  },
  w2_medicare_tax: {
    fallbackId: 'w2_medicare_tax',
    displayName: 'W-2 Box 6 Medicare Tax Withheld',
    accountNamePatterns: ['medicare tax withheld', 'w-2 box 6', 'w2 box 6'],
  },
  w2_dependent_care: {
    fallbackId: 'w2_dependent_care',
    displayName: 'W-2 Box 10 Dependent Care Benefits',
    accountNamePatterns: ['dependent care benefit', 'w-2 box 10', 'w2 box 10'],
  },
  w2_box12_w: {
    fallbackId: 'w2_box12_w',
    displayName: 'W-2 Box 12 Code W Employer HSA',
    accountNamePatterns: ['box 12 code w', 'employer hsa'],
  },
  state_local_income_tax: {
    fallbackId: 'state_local_income_tax',
    displayName: 'State & Local Income Tax (W-2 Box 17)',
    accountNamePatterns: ['state income tax', 'state & local income tax', 'local income tax', 'w-2 box 17', 'w2 box 17'],
  },
  withholding_1099: {
    fallbackId: 'withholding_1099',
    displayName: '1099 Federal Tax Withheld',
    accountNamePatterns: ['1099 withholding', '1099 tax withheld', '1099 federal tax'],
  },
  schedule_c_gross: {
    fallbackId: '3',
    displayName: 'CloudBaud LLC',
    accountNamePatterns: ['cloudbaud'],
  },
  rental_income: {
    fallbackId: 'rental_net',
    displayName: 'Rental Income',
    accountNamePatterns: ['cherry crest', 'rental'],
  },
  mortgage_interest: {
    fallbackId: 'mortgage_interest',
    displayName: 'Real Estate Interest Woodridge',
    accountNamePatterns: ['mortgage interest', 'real estate interest', '1098'],
  },
  property_tax: {
    fallbackId: 'property_tax',
    displayName: 'Real Estate Taxes Woodridge',
    accountNamePatterns: ['real estate tax', 'property tax'],
  },
  taxable_interest: {
    fallbackId: 'taxable_interest',
    displayName: 'Taxable Interest (1099-INT)',
    accountNamePatterns: ['1099-int', 'taxable interest', 'interest income', 'bank interest'],
  },
  tax_exempt_interest: {
    fallbackId: 'tax_exempt_interest',
    displayName: 'Tax-Exempt Interest',
    accountNamePatterns: ['tax-exempt interest', 'tax exempt interest', 'muni'],
  },
  ordinary_dividends: {
    fallbackId: 'ordinary_dividends',
    displayName: 'Ordinary Dividends (1099-DIV)',
    accountNamePatterns: ['1099-div', 'dividend'],
  },
  qualified_dividends: {
    fallbackId: 'qualified_dividends',
    displayName: 'Qualified Dividends',
    accountNamePatterns: ['qualified dividend'],
  },
  capital_gains: {
    fallbackId: 'capital_gains',
    displayName: 'Capital Gains & Losses (1099-B)',
    accountNamePatterns: ['1099-b', 'capital gain', 'capital loss', '8949'],
  },
  ira_distributions: {
    fallbackId: 'ira_distributions',
    displayName: 'IRA / Pension Distributions (1099-R)',
    accountNamePatterns: ['1099-r', 'ira distribution', 'pension'],
  },
  sep_ira: {
    fallbackId: 'sep_ira',
    displayName: 'SEP IRA',
    accountNamePatterns: ['sep ira', 'sep-ira', '5498'],
  },
  hsa_deduction: {
    fallbackId: 'hsa',
    displayName: 'HSA Deduction (Form 8889)',
    accountNamePatterns: ['hsa', '8889'],
  },
  foreign_tax_credit: {
    fallbackId: 'foreign_tax_credit',
    displayName: 'Foreign Tax Credit (Form 1116)',
    accountNamePatterns: ['foreign tax', '1116'],
  },
};

export const FORM_1040_SECTION_ORDER = [
  { id: 'income', label: 'Income' },
  { id: 'deductions', label: 'Deductions' },
  { id: 'tax_credits', label: 'Tax & Credits' },
  { id: 'payments', label: 'Payments' },
  { id: 'refund_owe', label: 'Refund / Owe' },
];

export function resolveCategoryForTarget(targetKey, accounts = [], existingEntries = []) {
  const spec = CANONICAL_CATEGORY_SPECS[targetKey];
  if (!spec) {
    return {
      categoryId: targetKey,
      categoryName: targetKey,
    };
  }

  // 1. Prefer an existing account from COA whose name matches the canonical pattern
  for (const pattern of spec.accountNamePatterns) {
    const matchedAcc = (accounts || []).find((a) =>
      String(a?.name || a?.label || '').toLowerCase().includes(pattern)
    );
    if (matchedAcc?.id != null) {
      return {
        categoryId: String(matchedAcc.id),
        categoryName: matchedAcc.name || matchedAcc.label || spec.displayName,
      };
    }
  }

  // 2. Check existing entries for a matching category_id or category_name
  for (const entry of existingEntries || []) {
    const entryId = String(entry?.category_id ?? entry?.account_id ?? '');
    const entryName = String(entry?.category?.name || entry?.category_name || '').toLowerCase();
    if (entryId === spec.fallbackId) {
      return {
        categoryId: entryId,
        categoryName: entry?.category?.name || entry?.category_name || spec.displayName,
      };
    }
    if (entryName && spec.accountNamePatterns.some((p) => entryName.includes(p))) {
      return {
        categoryId: entryId || spec.fallbackId,
        categoryName: entry?.category?.name || entry?.category_name || spec.displayName,
      };
    }
  }

  // 3. Fallback to canonical string ID (supported natively by irsTaxCalculator)
  return {
    categoryId: spec.fallbackId,
    categoryName: spec.displayName,
  };
}

export function resolveChecklistItemForExtraction(extraction) {
  const ft = String(extraction?.formType || '').toUpperCase();
  if (ft === 'W-2') return 'w2_jishnu_deepika';
  if (ft === '1099-NEC') return '1099_nec_misc';
  if (ft === '1099-MISC') {
    const hasRents = (extraction?.fields || []).some((f) => f.targetCategoryKey === 'rental_income');
    return hasRents ? 'cc_lease_rent' : '1099_nec_misc';
  }
  if (ft === '1098') return 'pr_1098_mortgage';
  if (['1099-INT', '1099-DIV', '1099-B', '1099-CONSOLIDATED'].includes(ft)) return 'inv_1099_consolidated';
  if (ft === '1099-R') return 'ret_1099_r';
  if (ft === '5498') return 'ret_sep_ira';
  if (ft === '5498-SA') return 'ret_hsa_1099_sa';
  return null;
}

export function computeForm1040PopulationPlan({
  extraction,
  year,
  entries = [],
  accounts = [],
  carryforwards = [],
  applyMode = null,
  docId = null,
  fileName = '',
} = {}) {
  const yearNum = Number(year) || 2022;
  const fields = Array.isArray(extraction?.fields) ? extraction.fields : [];
  const activeFields = fields.filter(
    (f) => !f.informational && f.targetCategoryKey && Number.isFinite(Number(f.value))
  );

  // Group extracted field amounts by resolved categoryId
  const aggregatedByCat = new Map();
  for (const field of activeFields) {
    const resolved = resolveCategoryForTarget(field.targetCategoryKey, accounts, entries);
    const prev = aggregatedByCat.get(resolved.categoryId) || {
      targetKey: field.targetCategoryKey,
      categoryId: resolved.categoryId,
      categoryName: resolved.categoryName,
      extractedAmount: 0,
      sourceBoxes: [],
      targetFormRefs: [],
    };
    prev.extractedAmount = round2(prev.extractedAmount + Number(field.value || 0));
    if (field.box && !prev.sourceBoxes.includes(field.box)) prev.sourceBoxes.push(field.box);
    if (field.targetFormRef && !prev.targetFormRefs.includes(field.targetFormRef)) {
      prev.targetFormRefs.push(field.targetFormRef);
    }
    aggregatedByCat.set(resolved.categoryId, prev);
  }

  const existingByCat = new Map();
  for (const e of entries || []) {
    const cid = String(e?.category_id ?? e?.account_id ?? '');
    if (!cid) continue;
    if (Number(e.year) !== yearNum && e.year != null) continue;
    existingByCat.set(cid, e);
  }

  // Recommend 'add' when an existing nonzero entry came from a different document
  let hasDifferentDocCollision = false;
  for (const item of aggregatedByCat.values()) {
    const existing = existingByCat.get(item.categoryId);
    const existingVal = Number(existing?.amount || 0);
    if (existingVal > 0) {
      const sameDocId = docId && existing?.source_doc_id && String(existing.source_doc_id) === String(docId);
      const sameDocName =
        fileName &&
        existing?.source_doc_name &&
        String(existing.source_doc_name).trim().toLowerCase() === String(fileName).trim().toLowerCase();
      if (!sameDocId && !sameDocName) {
        hasDifferentDocCollision = true;
      }
    }
  }
  const suggestedApplyMode = hasDifferentDocCollision ? 'add' : 'replace';
  const effectiveApplyMode = applyMode === 'add' || applyMode === 'replace' ? applyMode : suggestedApplyMode;

  const entryMutations = [];
  for (const item of aggregatedByCat.values()) {
    const existing = existingByCat.get(item.categoryId);
    const existingAmount = round2(Number(existing?.amount || 0));
    const nextAmount =
      effectiveApplyMode === 'add' ? round2(existingAmount + item.extractedAmount) : round2(item.extractedAmount);

    entryMutations.push({
      ...item,
      existingAmount,
      nextAmount,
      delta: round2(nextAmount - existingAmount),
    });
  }

  // Simulate nextEntries for before/after Form 1040 calculation
  const yrEntriesBefore = (entries || []).filter((e) => e && (e.year == null || Number(e.year) === yearNum));
  const nextEntriesMap = new Map();
  const passthroughEntries = [];
  for (const e of yrEntriesBefore) {
    const cid = String(e.category_id ?? e.account_id ?? '');
    if (cid) nextEntriesMap.set(cid, { ...e });
    else passthroughEntries.push(e);
  }
  for (const mut of entryMutations) {
    const existing = nextEntriesMap.get(mut.categoryId);
    nextEntriesMap.set(mut.categoryId, {
      ...(existing || {}),
      category_id: mut.categoryId,
      account_id: mut.categoryId,
      category_name: mut.categoryName,
      year: yearNum,
      amount: mut.nextAmount,
    });
  }
  const yrEntriesAfter = [...passthroughEntries, ...nextEntriesMap.values()];

  const yrCfs = (carryforwards || []).filter(
    (c) => c && (Number(c.to_year) === yearNum || Number(c.from_year) === yearNum)
  );

  const beforeAmounts = calculateForm1040ForYear({
    year: yearNum,
    entries: yrEntriesBefore,
    accounts,
    carryforwards: yrCfs,
  });
  const afterAmounts = calculateForm1040ForYear({
    year: yearNum,
    entries: yrEntriesAfter,
    accounts,
    carryforwards: yrCfs,
  });

  const beforeForms = build1040FormsForYear(yearNum, beforeAmounts);
  const afterForms = build1040FormsForYear(yearNum, afterAmounts);

  const beforeMap = new Map();
  for (const f of beforeForms) {
    for (const l of f.lines) {
      beforeMap.set(`${f.formCode}:${l.lineNo}`, round2(Number(l.value || 0)));
    }
  }

  const sectionImpacts = {
    income: [],
    deductions: [],
    tax_credits: [],
    payments: [],
    refund_owe: [],
  };
  const taxLinePayloads = [];
  const changedLineKeys = [];

  for (const f of afterForms) {
    for (const l of f.lines) {
      const key = `${f.formCode}:${l.lineNo}`;
      const beforeVal = beforeMap.get(key) ?? 0;
      const afterVal = round2(Number(l.value || 0));
      const delta = round2(afterVal - beforeVal);
      const changed = Math.abs(delta) >= 0.01;

      if (changed && sectionImpacts[l.section]) {
        changedLineKeys.push(key);
        sectionImpacts[l.section].push({
          key,
          formCode: f.formCode,
          formNumber: f.number,
          lineNo: l.lineNo,
          label: l.label,
          section: l.section,
          before: beforeVal,
          after: afterVal,
          delta,
          isTotal: Boolean(l.isTotal),
          isHighlight: Boolean(l.isHighlight),
          isRefund: Boolean(l.isRefund),
          isOwed: Boolean(l.isOwed),
        });
      }

      if (changed || afterVal !== 0) {
        taxLinePayloads.push({
          key,
          formCode: f.formCode,
          lineNo: l.lineNo,
          label: l.label,
          amount_draft: afterVal,
          changed,
        });
      }
    }
  }

  const touchedSections = FORM_1040_SECTION_ORDER.filter((s) => sectionImpacts[s.id].length > 0).map(
    (s) => s.id
  );

  return {
    year: yearNum,
    suggestedApplyMode,
    effectiveApplyMode,
    entryMutations,
    beforeAmounts,
    afterAmounts,
    sectionImpacts,
    touchedSections,
    changedLineKeys,
    taxLinePayloads,
    checklistItemId: resolveChecklistItemForExtraction(extraction),
  };
}
