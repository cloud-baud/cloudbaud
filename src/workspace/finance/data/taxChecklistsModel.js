import {
    Briefcase,
    Building,
    CreditCard,
    FileText,
    Home,
    PiggyBank,
    ShieldCheck,
    TrendingUp,
    Users,
} from 'lucide-react';

// ─────────────────────────────────────────────────────────────────────────────
// UNIFIED 4-STAGE TAX WORKFLOW STATUS (NO SEPARATE TAXPAYER VS CPA BLADES)
// ─────────────────────────────────────────────────────────────────────────────
export const WORKFLOW_STATUS = {
    MISSING: 'missing',
    READY_FOR_CPA: 'ready_for_cpa',
    ENTERED_BY_CPA: 'entered_by_cpa',
    RECONCILED: 'reconciled',
};

// Backward-compatible alias
export const HANDOFF_STATUS = WORKFLOW_STATUS;

export const WORKFLOW_STATUS_ORDER = [
    WORKFLOW_STATUS.MISSING,
    WORKFLOW_STATUS.READY_FOR_CPA,
    WORKFLOW_STATUS.ENTERED_BY_CPA,
    WORKFLOW_STATUS.RECONCILED,
];

export const WORKFLOW_STATUS_META = {
    [WORKFLOW_STATUS.MISSING]: {
        id: WORKFLOW_STATUS.MISSING,
        label: 'Missing',
        shortLabel: 'Missing',
        owner: 'Taxpayer',
        badgeClass: 'bg-slate-500/15 text-slate-300 border-white/15',
    },
    [WORKFLOW_STATUS.READY_FOR_CPA]: {
        id: WORKFLOW_STATUS.READY_FOR_CPA,
        label: 'Ready for CPA',
        shortLabel: 'Ready',
        owner: 'David Rumsey CPA',
        badgeClass: 'bg-blue-500/20 text-blue-200 border-blue-400/40',
    },
    [WORKFLOW_STATUS.ENTERED_BY_CPA]: {
        id: WORKFLOW_STATUS.ENTERED_BY_CPA,
        label: 'Entered by CPA',
        shortLabel: 'Entered',
        owner: 'David Rumsey CPA',
        badgeClass: 'bg-purple-500/20 text-purple-200 border-purple-400/40',
    },
    [WORKFLOW_STATUS.RECONCILED]: {
        id: WORKFLOW_STATUS.RECONCILED,
        label: 'Reconciled',
        shortLabel: 'Reconciled',
        owner: 'Done',
        badgeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
    },
};

export const HANDOFF_STATUS_META = WORKFLOW_STATUS_META;

// ─────────────────────────────────────────────────────────────────────────────
// CANONICAL FORM 1040 SECTION TABS & L4 SLICES
// ─────────────────────────────────────────────────────────────────────────────
export const FORM_1040_SECTIONS = [
    {
        id: 'all',
        label: 'All (Full 1040)',
        shortLabel: 'All 1040 Lines',
        description: 'Every Form 1040 line and supporting schedule (Sch 1–3, A–E, SE, 8995)',
        forms: ['1040', 'SCH1', 'SCH2', 'SCH3', 'SCHA', 'SCHB', 'SCHC', 'SCHD', 'SCHE', 'SCHSE', '8995'],
    },
    {
        id: 'income',
        label: 'Income',
        shortLabel: 'Income',
        description: 'Wages, interest, dividends, capital gains, business (Sch C) & rentals (Sch E)',
        forms: ['1040', 'SCH1', 'SCHB', 'SCHC', 'SCHD', 'SCHE'],
    },
    {
        id: 'deductions',
        label: 'Deductions',
        shortLabel: 'Deductions',
        description: 'Adjustments to income, AGI, standard vs itemized (Sch A) & QBI (Form 8995)',
        forms: ['1040', 'SCH1', 'SCHA', '8995'],
    },
    {
        id: 'tax_credits',
        label: 'Tax & Credits',
        shortLabel: 'Tax & Credits',
        description: 'Income tax, AMT, self-employment tax (Sch SE), surtaxes (Sch 2) & credits (Sch 3)',
        forms: ['1040', 'SCH2', 'SCH3', 'SCHSE'],
    },
    {
        id: 'payments',
        label: 'Payments',
        shortLabel: 'Payments',
        description: 'W-2 withholding, 1040-ES estimated payments & refundable credits',
        forms: ['1040', 'SCH3'],
    },
    {
        id: 'refund_owe',
        label: 'Refund / Owe',
        shortLabel: 'Refund / Owe',
        description: 'Overpayment / refund or balance due & estimated tax penalty (Lines 34–38)',
        forms: ['1040'],
    },
    {
        id: 'carryforwards',
        label: 'Carryforwards',
        shortLabel: 'Carryforwards',
        description: 'Cross-year carryforward chain: Sch D, Form 8582, Form 8829, QBI, FTC & Overpayment',
        forms: ['SCHD', 'SCHE', '8582', '8829', '8995'],
    },
];

// ─────────────────────────────────────────────────────────────────────────────
// 1. PERMANENT HOUSEHOLD PROFILE (COLLECT ONCE — GLOBAL)
// ─────────────────────────────────────────────────────────────────────────────
export const TAXPAYER_PERMANENT_SECTION = {
    id: 'permanent_personal',
    title: '1. Permanent Household & Identity Profile',
    icon: ShieldCheck,
    folder: '00-Profile-Permanent',
    isPermanent: true,
    description: 'Collected ONCE for family record — applies across all filing years (2017–2026)',
    items: [
        {
            num: '1.1',
            id: 'perm_photo_ids_ssns',
            label: 'Photo IDs + SSNs (Jishnu, Deepika, Suhavi)',
            subtext: 'Government issued photo IDs and SSN cards for all 3 household members (stored offline/vault only — never persisted in DB)',
            isSensitive: true,
            formRef: '1040 Header',
        },
        {
            num: '1.2',
            id: 'perm_dobs',
            label: 'Dates of Birth (All 3)',
            subtext: 'Required for Child Tax Credit qualifying child age test & IRS identity verification',
            isSensitive: true,
            formRef: '1040 Header',
        },
        {
            num: '1.3',
            id: 'perm_primary_address',
            label: 'Primary Residence Address & History',
            subtext: '2455 130th Ave SE + previous residence addresses',
            formRef: '1040 Header',
        },
        {
            num: '1.4',
            id: 'perm_marriage_cert',
            label: 'Marriage Certificate',
            subtext: 'Permanent copy on file for Married Filing Jointly (MFJ) substantiation if requested by CPA',
            formRef: '1040 MFJ',
        },
        {
            num: '1.5',
            id: 'perm_prior_returns',
            label: 'Historical Prior Filed Tax Returns',
            subtext: 'Prior Form 1040 returns for AGI verification and capital loss / PAL / QBI carryovers',
            docMatch: '1040',
            formRef: 'Carryforwards',
        },
    ],
};

// ─────────────────────────────────────────────────────────────────────────────
// 2. ANNUAL TAX CHECKLIST (COLLECTED & RECONCILED PER YEAR)
// ─────────────────────────────────────────────────────────────────────────────
export const TAXPAYER_ANNUAL_SECTIONS = [
    {
        id: 'income',
        title: '2. Income — W-2 & Business Consulting',
        icon: Briefcase,
        folder: '02-Income',
        description: 'Wages, consulting 1099s, business bank deposits & client invoices',
        items: [
            {
                num: '2.1',
                id: 'w2_jishnu_deepika',
                label: 'W-2s (Jishnu & Deepika)',
                subtext: 'Box 1 Taxable Wages & Box 2 Withholding for Jishnu + Deepika (use Box 1 Taxable Wages, not Box 3/5 Social Security)',
                docMatch: 'W2',
                isSensitive: true,
                formRef: '1040 Line 1a / 25a',
            },
            {
                num: '2.2',
                id: '1099_nec_misc',
                label: '1099-NEC / 1099-MISC (Consulting)',
                subtext: '$351,520 business gross income in 2022 (1099-MISC Box 7 pre-2020; 1099-NEC 2020+)',
                docMatch: '1099',
                isSensitive: true,
                formRef: 'Sch C / Form 8995',
            },
            {
                num: '2.3',
                id: 'bank_statements_deposits',
                label: 'Business Bank Statements',
                subtext: 'All monthly statements with CloudBaud LLC deposit records',
                isSensitive: true,
                formRef: 'Sch C Line 1',
            },
            {
                num: '2.4',
                id: 'invoices_issued',
                label: 'Invoices Issued',
                subtext: 'Complete invoice copies sent to consulting clients',
                formRef: 'Sch C Line 1',
            },
            {
                num: '2.5',
                id: '1099_k',
                label: '1099-K (Payment Processors)',
                subtext: 'Stripe / PayPal / merchant accounts if any',
                docMatch: '1099-K',
                isSensitive: true,
                formRef: 'Sch C Line 1',
            },
        ],
    },
    {
        id: 'rentals_olympic',
        title: '3A. Rental — Olympic Court (Canada CAD)',
        icon: Building,
        badge: 'Real Estate • Canada',
        folder: '03-Rentals/A-Olympic-Court-Canada',
        description: 'Canadian property income & deductions (CAD converted with Bank of Canada FX)',
        items: [
            {
                num: '3A.1',
                id: 'oc_lease_rent',
                label: 'Lease Agreement + CAD Rent Deposits',
                subtext: '2022: CAD 17,520 gross rent',
                formRef: 'Sch E',
            },
            {
                num: '3A.2',
                id: 'oc_1099_manager',
                label: '1099-MISC / Statement from CA Manager',
                subtext: 'Canadian property manager year-end statement',
                formRef: 'Sch E',
            },
            {
                num: '3A.3',
                id: 'oc_hoa',
                label: 'HOA Statements (Strata Fees)',
                subtext: '2022: CAD 3,190.56 annual strata dues',
                formRef: 'Sch E',
            },
            {
                num: '3A.4',
                id: 'oc_insurance',
                label: 'Landlord Hazard Insurance Receipt',
                subtext: '2022: CAD 1,200 premium',
                formRef: 'Sch E',
            },
            {
                num: '3A.5',
                id: 'oc_mgmt_invoices',
                label: 'Property Management Invoices',
                subtext: '2022: CAD 1,920 management fees',
                formRef: 'Sch E',
            },
            {
                num: '3A.6',
                id: 'oc_repairs',
                label: 'Repairs Invoices & Receipts',
                subtext: '2022: CAD 2,000 + maintenance proof',
                formRef: 'Sch E',
            },
            {
                num: '3A.7',
                id: 'oc_mortgage_1098',
                label: 'Mortgage Interest Statement (1098 equiv.)',
                subtext: 'Canadian lender annual mortgage interest',
                docMatch: 'Mortgage',
                formRef: 'Sch E',
            },
            {
                num: '3A.8',
                id: 'oc_fx_rates',
                label: 'Bank of Canada FX Rate Documentation',
                subtext: '2022: 0.798008 | 2023: 0.769107 | 2024: 0.741166',
                formRef: 'Sch E FX',
            },
            {
                num: '3A.9',
                id: 'oc_cra_t776_fbar',
                label: 'Canadian T776 + CRA Filing + FBAR / 8833',
                subtext: 'CRA tax return + FBAR if CA account > $10k + Form 8833 treaty',
                isSensitive: true,
                formRef: 'Form 1116 / 8833 / FBAR',
            },
        ],
    },
    {
        id: 'rentals_cherry',
        title: '3B. Rental — Cherry Crest (12517 NE 23rd Pl, Bellevue USD)',
        icon: Building,
        badge: 'Real Estate • Bellevue',
        folder: '03-Rentals/B-Cherry-Crest',
        description: 'Bellevue rental property income, HOA, taxes, mortgage interest',
        items: [
            {
                num: '3B.1',
                id: 'cc_lease_rent',
                label: 'Lease + Rent Received + 1099-MISC',
                subtext: '2022: $26,760 rent received (on hand)',
                docMatch: 'CherryCrest',
                formRef: 'Sch E',
            },
            {
                num: '3B.2',
                id: 'cc_hoa',
                label: 'HOA Statements',
                subtext: '2022: $5,012.04 — David had only this doc',
                formRef: 'Sch E',
            },
            {
                num: '3B.3',
                id: 'cc_re_taxes',
                label: 'RE Taxes (King County Parcel Statement)',
                subtext: '2022: $6,762.94',
                warning: 'MISSING from 2022 filed return',
                formRef: 'Sch E',
            },
            {
                num: '3B.4',
                id: 'cc_insurance',
                label: 'Hazard / Landlord Insurance Receipt',
                subtext: 'Annual premium proof',
                warning: 'MISSING from 2022 return',
                formRef: 'Sch E',
            },
            {
                num: '3B.5',
                id: 'cc_mortgage_1098',
                label: 'Mortgage Interest Form 1098',
                subtext: 'Lender year-end 1098 statement',
                warning: 'MISSING in return',
                docMatch: '1098',
                formRef: 'Sch E',
            },
            {
                num: '3B.6',
                id: 'cc_repairs_mgmt',
                label: 'Management & Repair Invoices',
                subtext: 'Contractor / handyman receipts',
                formRef: 'Sch E',
            },
            {
                num: '3B.7',
                id: 'cc_depreciation_basis',
                label: 'Depreciation Schedule & Settlement Docs',
                subtext: 'Purchase price basis + structural allocation (Form 4562 / 8582)',
                formRef: 'Form 4562 / 8582',
            },
        ],
    },
    {
        id: 'rentals_woodridge',
        title: '3C. Rental — Woodridge (3rd Rental Property)',
        icon: Building,
        badge: 'Real Estate • Woodridge',
        folder: '03-Rentals/C-Woodridge',
        description: 'Rental deposits from tenants Zhan Shi & Patrick Graham',
        items: [
            {
                num: '3C.1',
                id: 'wr_lease_rent',
                label: 'Lease + Chase Bank Rent Deposits',
                subtext: 'Tenant deposits from Zhan Shi / Patrick Graham',
                warning: 'WR-22 and WR-23 rent was BLANK',
                formRef: 'Sch E',
            },
            {
                num: '3C.2',
                id: 'wr_hoa',
                label: 'HOA Dues Statements',
                subtext: 'Monthly / annual dues statements',
                formRef: 'Sch E',
            },
            {
                num: '3C.3',
                id: 'wr_re_taxes',
                label: 'King County Real Estate Taxes',
                subtext: 'Property tax parcel statement',
                docMatch: 'Condo real estate',
                formRef: 'Sch E',
            },
            {
                num: '3C.4',
                id: 'wr_insurance',
                label: 'Landlord Insurance Policy',
                subtext: '2022: $1,667 (in Home Insurance tab)',
                formRef: 'Sch E',
            },
            {
                num: '3C.5',
                id: 'wr_mortgage_1098',
                label: 'Chase Mortgage Interest 1098',
                subtext: 'Chase annual form 1098',
                docMatch: 'Mortgage',
                formRef: 'Sch E',
            },
            {
                num: '3C.6',
                id: 'wr_repairs_lawn',
                label: 'Repairs, Lawn Care & Handyman',
                subtext: 'Service receipts & invoices',
                formRef: 'Sch E',
            },
        ],
    },
    {
        id: 'real_estate_residence',
        title: '4. Primary Residence — 2455 130th Ave SE',
        icon: Home,
        folder: '04-Primary-Residence',
        description: 'Mortgage interest, property taxes, home office allocation',
        items: [
            {
                num: '4.1',
                id: 'pr_1098_mortgage',
                label: 'Form 1098 Mortgage Interest Statement',
                subtext: '2022: $10,516.14 reported on Schedule A line 8a',
                docMatch: '1098',
                formRef: 'Sch A Line 8a',
            },
            {
                num: '4.2',
                id: 'pr_property_tax',
                label: 'Property Tax Statement (King County)',
                subtext: '2022: $7,271.09 reported on Schedule A line 5b',
                docMatch: 'tax',
                formRef: 'Sch A Line 5b',
            },
            {
                num: '4.3',
                id: 'pr_home_office',
                label: 'Home Office Measurement & Square Footage',
                subtext: 'Required for Form 8829 / Schedule C home office deduction',
                formRef: 'Form 8829 / Sch C',
            },
            {
                num: '4.4',
                id: 'pr_utilities',
                label: 'Annual Utilities (Electric, Gas, Internet, Water)',
                subtext: 'Prorated for home office business use %',
                formRef: 'Form 8829',
            },
        ],
    },
    {
        id: 'investments',
        title: '5. Investments & Brokerage',
        icon: TrendingUp,
        folder: '05-Investments',
        description: 'Brokerage 1099-B/DIV/INT, capital gains, crypto transactions',
        items: [
            {
                num: '5.1',
                id: 'inv_1099_consolidated',
                label: '1099 Consolidated Statements (1099-B / DIV / INT)',
                subtext: 'Fidelity (9414 / 7692), Schwab, E*Trade year-end tax packages',
                docMatch: 'Fidelity',
                isSensitive: true,
                formRef: 'Sch B / Sch D / 8949',
            },
            {
                num: '5.2',
                id: 'inv_crypto',
                label: 'Cryptocurrency Form 8949 / Tax Report',
                subtext: 'Coinbase / exchange gain/loss summary if traded',
                formRef: 'Sch D / Form 8949',
            },
            {
                num: '5.3',
                id: 'inv_foreign_assets',
                label: 'Foreign Asset Statements (Form 8938 / FBAR)',
                subtext: 'Foreign bank & investment accounts exceeding $10k/$50k threshold',
                isSensitive: true,
                formRef: 'Form 8938 / FinCEN 114',
            },
        ],
    },
    {
        id: 'retirement',
        title: '6. Retirement & Health Savings',
        icon: PiggyBank,
        folder: '06-Retirement',
        description: 'IRA contributions/distributions, Form 5498, 1099-R, HSA Form 1099-SA',
        items: [
            {
                num: '6.1',
                id: 'ret_sep_ira',
                label: 'SEP-IRA / Traditional IRA Contribution Receipts',
                subtext: 'Form 5498 or contribution confirmation for above-the-line deduction',
                docMatch: 'SEP',
                formRef: 'Sch 1 Line 16',
            },
            {
                num: '6.2',
                id: 'ret_1099_r',
                label: 'Form 1099-R (Distributions / Rollovers)',
                subtext: 'If any IRA / 401(k) rollover or distribution took place',
                docMatch: '1099-R',
                isSensitive: true,
                formRef: '1040 Lines 4a–5b',
            },
            {
                num: '6.3',
                id: 'ret_hsa_1099_sa',
                label: 'HSA Form 1099-SA & 5498-SA',
                subtext: 'Health Savings Account distributions & contributions',
                formRef: 'Form 8889 / Sch 1 Line 13',
            },
        ],
    },
    {
        id: 'business_expenses',
        title: '7. Business Deductions (CloudBaud LLC)',
        icon: CreditCard,
        folder: '07-Business-Expenses',
        description: 'Schedule C expense receipts, CPA fees, cloud hosting, software',
        items: [
            {
                num: '7.1',
                id: 'biz_cpa_fees',
                label: 'CPA / Professional Tax Prep Invoices',
                subtext: '2022: $3,500 NRI Essentials / CPA fee deduction receipt',
                formRef: 'Sch C Line 17',
            },
            {
                num: '7.2',
                id: 'biz_software_cloud',
                label: 'Software, Cloud Hosting & SaaS Receipts',
                subtext: 'AWS, GCP, domain registrar, dev tools receipts',
                docMatch: 'expenses',
                formRef: 'Sch C Pt II',
            },
            {
                num: '7.3',
                id: 'biz_travel_meals',
                label: 'Business Travel, Mileage & Meals Logs',
                subtext: 'Vehicle mileage log & qualifying client meal receipts',
                formRef: 'Sch C Pt II',
            },
            {
                num: '7.4',
                id: 'biz_telecom',
                label: 'Cell Phone & Business Internet Bills',
                subtext: 'Business allocation percentage',
                formRef: 'Sch C Pt II',
            },
        ],
    },
    {
        id: 'estimated_taxes',
        title: '8. Estimated Tax Payments (State & Federal)',
        icon: Users,
        folder: '08-Tax-Payments',
        description: 'IRS EFTPS & WA state DOR quarterly estimated tax payments',
        items: [
            {
                num: '8.1',
                id: 'est_irs_1040es',
                label: 'IRS Form 1040-ES Quarterly Payment Confirmations',
                subtext: 'Q1, Q2, Q3, Q4 estimated payments made for the year',
                isSensitive: true,
                formRef: '1040 Line 26',
            },
            {
                num: '8.2',
                id: 'est_wa_dor',
                label: 'WA State Department of Revenue Filings / B&O',
                subtext: 'Quarterly excise / B&O tax returns & payment receipts',
                docMatch: 'DOR',
                formRef: 'Sch C Line 23',
            },
        ],
    },
    {
        id: 'taxpayer_signoff',
        title: '9. CPA Review, Filing & Sign-Off',
        icon: FileText,
        folder: '09-CPA-Deliverables',
        description: 'Draft Form 1040 tie-out, CPA Q&A, Form 8879 e-file authorization & IRS acceptance',
        isActionSection: true,
        items: [
            {
                num: '9.1',
                id: 'tp_review_draft',
                label: 'Draft Form 1040 Reconciliation vs. Worksheet',
                subtext: 'Compare Draft Form 1040 lines against CloudBaud Worksheet & tie out variances with David Rumsey CPA',
                docMatch: '1040',
                isSensitive: true,
                formRef: 'Draft 1040',
            },
            {
                num: '9.2',
                id: 'tp_answer_qa',
                label: 'Open CPA Questions & Diagnostics Cleared',
                subtext: 'Resolve Comfort Foods, rental expenses, carryforwards, or missing statement queries before e-file',
                formRef: 'CPA Q&A',
            },
            {
                num: '9.3',
                id: 'tp_sign_8879',
                label: 'Form 8879 IRS e-file Authorization Signed',
                subtext: 'Taxpayer & spouse signature authorizing David Rumsey CPA to e-file federal/state returns',
                isSensitive: true,
                formRef: 'Form 8879',
            },
            {
                num: '9.4',
                id: 'tp_confirm_payment',
                label: 'IRS E-File Accepted, Payment Confirmed & Final Return Archived',
                subtext: 'Verify IRS Direct Debit / Direct Deposit instructions and archive accepted Form 1040',
                docMatch: '1040',
                isSensitive: true,
                formRef: 'Final 1040',
            },
        ],
    },
];

export const ALL_CHECKLIST_ITEMS_BY_ID = (() => {
    const map = {};
    for (const item of TAXPAYER_PERMANENT_SECTION.items) {
        map[item.id] = { ...item, isPermanent: true, sectionId: TAXPAYER_PERMANENT_SECTION.id };
    }
    for (const sec of TAXPAYER_ANNUAL_SECTIONS) {
        for (const item of sec.items) {
            map[item.id] = { ...item, isPermanent: false, sectionId: sec.id };
        }
    }
    return map;
})();

export function normalizeWorkflowStatus(val) {
    if (val === true) return WORKFLOW_STATUS.READY_FOR_CPA;
    if (!val || val === false || val === WORKFLOW_STATUS.MISSING) return WORKFLOW_STATUS.MISSING;
    if (val === 'entered_lacerte' || val === WORKFLOW_STATUS.ENTERED_BY_CPA) {
        return WORKFLOW_STATUS.ENTERED_BY_CPA;
    }
    if (val === WORKFLOW_STATUS.READY_FOR_CPA || val === WORKFLOW_STATUS.RECONCILED) {
        return val;
    }
    if (typeof val === 'object' && val.status) {
        return normalizeWorkflowStatus(val.status);
    }
    return WORKFLOW_STATUS.MISSING;
}
