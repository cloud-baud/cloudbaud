/**
 * Canonical Form 1040 & Supporting Schedules Line Catalog
 * Shared by TaxByYearPage (Lens B & Lens C) and TaxMultiYearPage (Lens A).
 * Every line carries its Form 1040 section tag ('income' | 'deductions' | 'tax_credits' | 'payments' | 'refund_owe')
 * so top tabs in By Year and L4 filters in Multi-Year filter consistently.
 */
export function build1040FormsForYear(year, amounts) {
    const rules = amounts?.rules || {};
    const marginalPct = Math.round((amounts?.marginalRate || 0.1) * 1000) / 10;
    const effectivePct = Math.round((amounts?.effectiveRate || 0) * 1000) / 10;
    const refundOrDue = Number(amounts?.refundOrDue || 0);

    return [
        {
            id: 'form_1040',
            formCode: '1040',
            number: 'Form 1040',
            title: 'U.S. Individual Income Tax Return',
            sections: ['income', 'deductions', 'tax_credits', 'payments', 'refund_owe'],
            lines: [
                { lineNo: '1a', section: 'income', label: 'Line 1a — W-2 Wages, salaries, tips (Box 1)', value: amounts.w2Wages },
                { lineNo: '2a', section: 'income', label: 'Line 2a — Tax-exempt interest', value: amounts.taxExemptInterest },
                { lineNo: '2b', section: 'income', label: 'Line 2b — Taxable interest (Schedule B)', value: amounts.taxableInterest },
                { lineNo: '3a', section: 'income', label: 'Line 3a — Qualified dividends', value: amounts.qualifiedDividends },
                { lineNo: '3b', section: 'income', label: 'Line 3b — Ordinary dividends (Schedule B)', value: amounts.ordinaryDividends },
                { lineNo: '4b', section: 'income', label: 'Line 4b — Taxable IRA / pension distributions', value: amounts.iraDistributions },
                { lineNo: '6b', section: 'income', label: 'Line 6b — Taxable Social Security benefits', value: amounts.socialSecurityTaxable },
                {
                    lineNo: String(rules.capitalGainsLine || '7'),
                    keyLine: 'CAP_GAIN',
                    section: 'income',
                    label: `Line ${rules.capitalGainsLine || '7'} — Capital gain or (loss) (Schedule D)`,
                    value: amounts.capitalGainNetFor1040,
                },
                { lineNo: '8', section: 'income', label: 'Line 8 — Additional income from Schedule 1, line 10', value: amounts.totalAdditionalIncome },
                { lineNo: '9', section: 'income', label: 'Line 9 — Total Income', value: amounts.totalIncome, isTotal: true },

                { lineNo: '10', section: 'deductions', label: 'Line 10 — Adjustments to income (Schedule 1, line 26)', value: amounts.totalAdjustments },
                { lineNo: '11', section: 'deductions', label: 'Line 11 — Adjusted Gross Income (AGI)', value: amounts.agi, isHighlight: true },
                {
                    lineNo: '12',
                    section: 'deductions',
                    label: `Line 12 — ${amounts.usedItemized ? 'Itemized deductions (Schedule A)' : 'Standard deduction (MFJ)'}`,
                    value: amounts.deductionUsed,
                },
                {
                    lineNo: '13',
                    section: 'deductions',
                    label: rules.qbiActive
                        ? 'Line 13 — Qualified business income deduction (Form 8995)'
                        : 'Line 13 — Qualified business income deduction (Not active pre-2018)',
                    value: amounts.qbiDeduction,
                },
                { lineNo: '14', section: 'deductions', label: 'Line 14 — Total deductions (Lines 12 + 13)', value: amounts.totalDeductionsLine14, isTotal: true },
                { lineNo: '15', section: 'deductions', label: 'Line 15 — Taxable Income', value: amounts.taxableIncome, isTotal: true },

                {
                    lineNo: '16',
                    section: 'tax_credits',
                    label: `Line 16 — Income Tax (${marginalPct}% marginal / ${effectivePct}% effective MFJ)`,
                    value: amounts.estTaxLiability,
                },
                { lineNo: '17', section: 'tax_credits', label: 'Line 17 — Schedule 2, Part I (AMT)', value: amounts.amtTax },
                { lineNo: '18', section: 'tax_credits', label: 'Line 18 — Tax + AMT (Lines 16 + 17)', value: amounts.taxPlusAmtLine18, isTotal: true },
                { lineNo: '19', section: 'tax_credits', label: 'Line 19 — Child tax credit / credit for other dependents (8812)', value: amounts.childTaxCredit },
                { lineNo: '20', section: 'tax_credits', label: 'Line 20 — Schedule 3, Part I nonrefundable credits', value: amounts.schedule3Nonrefundable },
                { lineNo: '21', section: 'tax_credits', label: 'Line 21 — Total nonrefundable credits (Lines 19 + 20)', value: amounts.totalNonrefundableCredits, isTotal: true },
                { lineNo: '22', section: 'tax_credits', label: 'Line 22 — Tax after credits (Line 18 − Line 21)', value: amounts.taxAfterCredits, isTotal: true },
                { lineNo: '23', section: 'tax_credits', label: 'Line 23 — Other taxes (Schedule 2: SE, 8959, 8960)', value: amounts.otherTaxesTotal },
                { lineNo: '24', section: 'tax_credits', label: 'Line 24 — Total Tax', value: amounts.totalTax, isTotal: true, isHighlight: true },

                { lineNo: '25a', section: 'payments', label: 'Line 25a — Federal income tax withheld (Form W-2 Box 2)', value: amounts.w2Withholding ?? amounts.withholding },
                { lineNo: '25b', section: 'payments', label: 'Line 25b — Federal income tax withheld (Form 1099)', value: amounts.withholding1099 ?? 0 },
                { lineNo: '25c', section: 'payments', label: 'Line 25c — Other withholding (Form 8959 Additional Medicare)', value: amounts.additionalMedicareWithheld ?? 0 },
                { lineNo: '25d', section: 'payments', label: 'Line 25d — Total federal income tax withheld (25a + 25b + 25c)', value: amounts.withholding, isTotal: true },
                { lineNo: '26', section: 'payments', label: 'Line 26 — Estimated tax payments & prior overpayment applied', value: amounts.estimatedTaxPayments },
                { lineNo: '32', section: 'payments', label: 'Line 32 — Other payments & refundable credits (Sch 3 Pt II)', value: amounts.totalRefundableCredits ?? amounts.refundableCredits },
                { lineNo: '33', section: 'payments', label: 'Line 33 — Total Payments', value: amounts.totalPayments, isTotal: true, isHighlight: true },

                {
                    lineNo: '34',
                    section: 'refund_owe',
                    label: 'Line 34 — Overpayment / Refund',
                    value: Math.max(0, refundOrDue),
                    isRefund: true,
                    isHighlight: refundOrDue >= 0,
                },
                {
                    lineNo: '37',
                    section: 'refund_owe',
                    label: 'Line 37 — Amount You Owe',
                    value: Math.max(0, -refundOrDue),
                    isOwed: true,
                    isHighlight: refundOrDue < 0,
                },
            ],
        },
        {
            id: 'schedule_1',
            formCode: 'SCH1',
            number: 'Schedule 1',
            title: 'Additional Income and Adjustments to Income',
            sections: ['income', 'deductions'],
            lines: [
                { lineNo: '3', section: 'income', label: 'Line 3 — Business income or (loss) (Schedule C)', value: amounts.scheduleCNet },
                { lineNo: '5', section: 'income', label: 'Line 5 — Rental real estate (Schedule E)', value: amounts.rentalNet },
                { lineNo: '10', section: 'income', label: 'Line 10 — Total Additional Income', value: amounts.totalAdditionalIncome, isTotal: true },
                { lineNo: '13', section: 'deductions', label: 'Line 13 — Health savings account deduction (Form 8889)', value: amounts.hsaDeduction },
                { lineNo: '15', section: 'deductions', label: 'Line 15 — Deductible half of SE tax (Schedule SE)', value: amounts.seTaxDeduction },
                { lineNo: '16', section: 'deductions', label: 'Line 16 — Self-employed SEP-IRA deduction', value: amounts.sepIraDeduction },
                { lineNo: '26', section: 'deductions', label: 'Line 26 — Total Adjustments to Income', value: amounts.totalAdjustments, isTotal: true },
            ],
        },
        {
            id: 'schedule_b',
            formCode: 'SCHB',
            number: 'Schedule B',
            title: 'Interest and Ordinary Dividends',
            sections: ['income'],
            lines: [
                { lineNo: '4', section: 'income', label: 'Part I Line 4 — Taxable interest (1099-INT)', value: amounts.taxableInterest },
                { lineNo: '6', section: 'income', label: 'Part II Line 6 — Ordinary dividends (1099-DIV)', value: amounts.ordinaryDividends, isTotal: true },
            ],
        },
        {
            id: 'schedule_c',
            formCode: 'SCHC',
            number: 'Schedule C',
            title: 'Profit or Loss From Business (CloudBaud LLC & Comfort Foods)',
            sections: ['income'],
            lines: [
                { lineNo: '1', section: 'income', label: `Line 1 — CloudBaud LLC gross receipts (${rules.nonemployeeCompForm || '1099-NEC'})`, value: amounts.cloudbaud },
                { lineNo: '17', section: 'income', label: 'Line 17 — Legal & professional services (CPA fees)', value: amounts.profServices },
                { lineNo: '30', section: 'income', label: 'Line 30 — Home office deduction (Form 8829)', value: amounts.homeOffice },
                { lineNo: 'CF', section: 'income', label: 'Comfort Foods (dba Robertos) — Net business income/(loss)', value: amounts.comfortFoods },
                { lineNo: '31', section: 'income', label: 'Line 31 — Combined Schedule C Net Profit / (Loss)', value: amounts.scheduleCNet, isTotal: true },
            ],
        },
        {
            id: 'schedule_d',
            formCode: 'SCHD',
            number: 'Schedule D',
            title: 'Capital Gains & Losses (Form 8949 / 1099-B & Carryforward)',
            sections: ['income'],
            lines: [
                { lineNo: '1-8', section: 'income', label: 'Form 8949 — Current-year realized capital gain/(loss)', value: amounts.capitalGainRaw },
                { lineNo: '6-14', section: 'income', label: 'Prior-year Capital Loss Carryforward applied', value: -amounts.priorCapitalLossCarryforward },
                { lineNo: '21', section: 'income', label: 'Line 21 — Net Capital Gain/(Loss) to Form 1040 ($3,000 loss cap)', value: amounts.capitalGainNetFor1040, isTotal: true },
                { lineNo: 'CF', section: 'income', label: `Ending Capital Loss Carryforward to ${Number(year) + 1}`, value: amounts.endingCapitalLossCarryforward },
            ],
        },
        {
            id: 'schedule_e',
            formCode: 'SCHE',
            number: 'Schedule E',
            title: 'Supplemental Income & Loss — Multi-Property Rentals (Form 8582)',
            sections: ['income'],
            lines: [
                { lineNo: 'P1', section: 'income', label: 'Property A — Cherry Crest (Bellevue, USD Net)', value: amounts.rentalCherryCrest },
                { lineNo: 'P2', section: 'income', label: 'Property B — Olympic Court (Canada, CAD → USD Net)', value: amounts.rentalOlympicCourt },
                { lineNo: 'P3', section: 'income', label: 'Property C — Woodridge (Bellevue, USD Net)', value: amounts.rentalWoodridge },
                { lineNo: 'P4', section: 'income', label: 'Other Rental / Pass-Through Net', value: amounts.rentalOther },
                { lineNo: '8582', section: 'income', label: 'Form 8582 — Prior-Year Passive Activity Loss Carryforward', value: amounts.priorPassiveLossCarryforward },
                { lineNo: '26', section: 'income', label: 'Line 26 — Total Rental Real Estate Income/(Loss)', value: amounts.rentalNet, isTotal: true },
            ],
        },
        {
            id: 'schedule_a',
            formCode: 'SCHA',
            number: 'Schedule A',
            title: 'Itemized Deductions (Real Estate & State Taxes)',
            sections: ['deductions'],
            lines: [
                { lineNo: '5a', section: 'deductions', label: 'Line 5a — State & local income taxes (W-2 Box 17 / 19)', value: amounts.stateLocalIncomeTax ?? 0 },
                { lineNo: '5b', section: 'deductions', label: 'Line 5b — State & local real estate taxes', value: amounts.propertyTax ?? 0 },
                {
                    lineNo: '5e',
                    section: 'deductions',
                    label: rules.saltCap != null
                        ? `Line 5e — SALT deduction allowed (capped at $${rules.saltCap.toLocaleString()})`
                        : 'Line 5e — SALT deduction allowed (Uncapped pre-TCJA)',
                    value: amounts.saltDeductible,
                },
                { lineNo: '8a', section: 'deductions', label: 'Line 8a — Home mortgage interest (Form 1098)', value: amounts.mortgageInterest },
                { lineNo: '14', section: 'deductions', label: 'Line 14 — Gifts to charity', value: amounts.charityGifts },
                { lineNo: '17', section: 'deductions', label: 'Line 17 — Total Itemized Deductions', value: amounts.itemizedDeductions, isTotal: true },
            ],
        },
        {
            id: 'form_8995',
            formCode: '8995',
            number: 'Form 8995',
            title: 'Qualified Business Income (QBI) Deduction (Section 199A)',
            sections: ['deductions'],
            lines: [
                { lineNo: '1i', section: 'deductions', label: 'Line 1(i) — Qualified Business Income (CloudBaud LLC)', value: rules.qbiActive ? Math.max(0, amounts.scheduleCNet) : 0 },
                { lineNo: '15', section: 'deductions', label: 'Line 15 — Section 199A QBI Deduction Allowed', value: amounts.qbiDeduction, isTotal: true },
            ],
        },
        {
            id: 'schedule_se',
            formCode: 'SCHSE',
            number: 'Schedule SE',
            title: 'Self-Employment Tax Computation',
            sections: ['tax_credits'],
            lines: [
                { lineNo: '4a', section: 'tax_credits', label: 'Line 4a — Net business profit × 92.35%', value: amounts.seTaxableBase },
                { lineNo: '10', section: 'tax_credits', label: 'Line 10 — Total Self-Employment Tax', value: amounts.seTax, isTotal: true },
                { lineNo: '11', section: 'tax_credits', label: 'Line 11 — Deductible half of SE tax (Sch 1, line 15)', value: amounts.seTaxDeduction },
            ],
        },
        {
            id: 'schedule_2',
            formCode: 'SCH2',
            number: 'Schedule 2',
            title: 'Additional Taxes (AMT, SE Tax, Forms 8959 & 8960)',
            sections: ['tax_credits'],
            lines: [
                { lineNo: '1', section: 'tax_credits', label: 'Part I Line 1 — Alternative Minimum Tax (Form 6251)', value: amounts.amtTax },
                { lineNo: '4', section: 'tax_credits', label: 'Part II Line 4 — Self-employment tax (Schedule SE)', value: amounts.seTax },
                { lineNo: '11', section: 'tax_credits', label: 'Part II Line 11 — Additional Medicare Tax (Form 8959)', value: amounts.additionalMedicareTax },
                { lineNo: '12', section: 'tax_credits', label: 'Part II Line 12 — Net Investment Income Tax (Form 8960)', value: amounts.niitTax },
                { lineNo: '21', section: 'tax_credits', label: 'Part II Line 21 — Total Other Taxes (1040 Line 23)', value: amounts.otherTaxesTotal, isTotal: true },
            ],
        },
        {
            id: 'schedule_3',
            formCode: 'SCH3',
            number: 'Schedule 3',
            title: 'Additional Credits and Payments',
            sections: ['tax_credits', 'payments'],
            lines: [
                { lineNo: '1', section: 'tax_credits', label: 'Part I Line 1 — Foreign tax credit (Form 1116)', value: amounts.foreignTaxCredit },
                { lineNo: '8', section: 'tax_credits', label: 'Part I Line 8 — Total additional nonrefundable credits', value: amounts.schedule3Nonrefundable, isTotal: true },
                { lineNo: '11', section: 'payments', label: 'Part II Line 11 — Excess Social Security tax withheld (W-2 Box 4)', value: amounts.excessSocialSecurityTax ?? 0 },
                { lineNo: '15', section: 'payments', label: 'Part II Line 15 — Total other payments & refundable credits', value: amounts.totalRefundableCredits ?? amounts.refundableCredits, isTotal: true },
            ],
        },
    ];
}

/**
 * Returns flat unique list of canonical Form 1040 & schedule line definitions for Multi-Year Matrix.
 */
export function getCanonicalMultiYearLineCatalog(sampleYear = 2022, sampleAmounts = null) {
    const fallbackAmounts = sampleAmounts || {
        w2Wages: 0,
        w2SocialSecurityWages: 0,
        w2SocialSecurityTax: 0,
        w2MedicareWages: 0,
        w2MedicareTax: 0,
        w2DependentCare: 0,
        w2Box12Hsa: 0,
        stateLocalIncomeTax: 0,
        saltCombined: 0,
        w2Withholding: 0,
        withholding1099: 0,
        additionalMedicareWithheld: 0,
        excessSocialSecurityTax: 0,
        totalRefundableCredits: 0,
        propertyTax: 0,
        taxExemptInterest: 0,
        taxableInterest: 0,
        qualifiedDividends: 0,
        ordinaryDividends: 0,
        iraDistributions: 0,
        socialSecurityTaxable: 0,
        capitalGainNetFor1040: 0,
        totalAdditionalIncome: 0,
        totalIncome: 0,
        totalAdjustments: 0,
        agi: 0,
        usedItemized: false,
        deductionUsed: 0,
        qbiDeduction: 0,
        totalDeductionsLine14: 0,
        taxableIncome: 0,
        marginalRate: 0.24,
        effectiveRate: 0.15,
        estTaxLiability: 0,
        amtTax: 0,
        taxPlusAmtLine18: 0,
        childTaxCredit: 0,
        schedule3Nonrefundable: 0,
        totalNonrefundableCredits: 0,
        taxAfterCredits: 0,
        otherTaxesTotal: 0,
        totalTax: 0,
        withholding: 0,
        estimatedTaxPayments: 0,
        refundableCredits: 0,
        totalPayments: 0,
        refundOrDue: 0,
        scheduleCNet: 0,
        rentalNet: 0,
        hsaDeduction: 0,
        seTaxDeduction: 0,
        sepIraDeduction: 0,
        cloudbaud: 0,
        profServices: 0,
        homeOffice: 0,
        comfortFoods: 0,
        capitalGainRaw: 0,
        priorCapitalLossCarryforward: 0,
        endingCapitalLossCarryforward: 0,
        rentalCherryCrest: 0,
        rentalOlympicCourt: 0,
        rentalWoodridge: 0,
        rentalOther: 0,
        priorPassiveLossCarryforward: 0,
        saltDeductible: 0,
        mortgageInterest: 0,
        charityGifts: 0,
        itemizedDeductions: 0,
        seTaxableBase: 0,
        seTax: 0,
        additionalMedicareTax: 0,
        niitTax: 0,
        foreignTaxCredit: 0,
        rules: { saltCap: 10000, qbiActive: true, nonemployeeCompForm: '1099-NEC', capitalGainsLine: '7' },
    };

    const forms = build1040FormsForYear(sampleYear, fallbackAmounts);
    const rows = [];
    for (const f of forms) {
        for (const l of f.lines) {
            const key = l.keyLine === 'CAP_GAIN' ? '1040:CAP_GAIN' : `${f.formCode}:${l.lineNo}`;
            rows.push({
                key,
                formCode: f.formCode,
                formNumber: f.number,
                lineNo: l.lineNo,
                keyLine: l.keyLine || null,
                section: l.section,
                label: l.keyLine === 'CAP_GAIN' ? 'Capital gain or (loss) (Schedule D)' : l.label,
                isTotal: Boolean(l.isTotal),
                isHighlight: Boolean(l.isHighlight),
            });
        }
    }
    return rows;
}
