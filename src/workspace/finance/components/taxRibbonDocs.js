export const DOC_BASE = '/src/workspace/data/Documents - Taxes';

export const YEAR_DOCUMENTS = {
    2025: { docs: [] },
    2024: {
        docs: [
            { id: 'w2', short: 'W-2 Dolly', label: 'Dolly W2 2024.pdf', status: 'tracked', file: 'Dolly W2 2024.pdf' },
            { id: '1099nec', short: '1099-NEC', label: 'Sankara Jish Nath 1099 Year 24.docx', status: 'tracked', file: 'Sankara Jish Nath 1099 Year 24.docx' },
            { id: '1099b', short: '1099-B Fidelity', label: 'Fidelity 9414 1099-B', status: 'empty', file: null },
            { id: 'schc', short: 'Sched C P&L', label: 'CloudBaud LLC 2024 P&L', status: 'empty', file: null },
        ]
    },
    2023: {
        docs: [
            { id: 'w2', short: 'W-2 Deepika', label: 'Deepika W2 2023.pdf', status: 'tracked', file: 'Deepika W2 2023.pdf' },
            { id: 'schc', short: 'Sched C', label: 'CloudBaud LLC 2023 P&L', status: 'empty', file: null },
            { id: 'health', short: 'Health Ins', label: 'NRI Essentials Payment Receipt', status: 'tracked', file: 'NRI_Essentials_AnnualReport_PaymentReceipt.pdf' },
        ]
    },
    2022: {
        docs: [
            { id: 'w2', short: 'W-2 (Deepika)', label: 'Form W-2 (Deepika)', status: 'empty', file: null },
            { id: '1099nec', short: '1099-NEC Consulting', label: 'CloudBaud LLC Consulting', status: 'empty', file: null },
            { id: '1098_wr', short: '1098 Woodridge', label: 'Form 1098 Mortgage Interest', status: 'empty', file: null },
            { id: 'proptax_wr', short: 'Prop Tax Woodridge', label: 'King County Tax Statement', status: 'empty', file: null },
            { id: 'rental_oc', short: 'Rental Olympic Ct', label: 'Olympic Court Lease + Expenses (CAD)', status: 'empty', file: null },
            { id: 'rental_cc', short: 'Rental Cherry Crest', label: 'Cherry Crest Lease + HOA Statement', status: 'empty', file: null },
        ]
    },
    2021: {
        docs: [
            { id: 'w2', short: 'W-2', label: 'W-2 from employer', status: 'empty', file: null },
            { id: 'schc', short: 'Sched C', label: 'Schedule C P&L', status: 'tracked', file: 'business expenses CloudBaud 2021.xlsx' },
            { id: '1098', short: '1098', label: '1098 (mortgage interest)', status: 'tracked', file: 'GetDocument.pdf' },
            { id: 'rental', short: 'Rental', label: 'Rental income/expenses', status: 'tracked', file: 'CherryCrest_1099_2021.pdf' },
        ]
    },
    2020: {
        consolidated: { label: 'Tax Items', file: '2020 Consolidated Tax Items Jishnu & Deepika Nath.xlsx' },
        docs: [
            { id: 'schc', short: 'Sched C', label: 'Schedule C P&L', status: 'tracked', file: 'business expenses CloudBaud 2020.xlsx' },
            { id: '1098', short: '1098', label: '1098 mortgage interest', status: 'tracked', file: 'Mortgage.pdf' },
            { id: 'proptax', short: 'Prop Tax', label: 'Property tax statement', status: 'tracked', file: 'Condo real estate tax.docx' },
            { id: 'rental', short: 'Rental', label: 'Rental income', status: 'tracked', file: 'CherryCrest_1099_2020.pdf' },
        ]
    },
    2019: {
        consolidated: { label: 'Tax Items', file: '2019 Consolidated Tax Items Jishnu & Deepika Nath.xlsx' },
        docs: [
            { id: 'w2', short: 'W-2', label: '2019 W2.pdf', status: 'tracked', file: '2019 W2.pdf' },
            { id: '1099b', short: '1099-B (9414)', label: '2019-Operations-9414-CORRECTED-Consolidated-Form-1099.pdf', status: 'tracked', file: '2019-Operations-9414-CORRECTED-Consolidated-Form-1099.pdf' },
            { id: '1099b_wr', short: '1099-B (7692)', label: '2019-Woodridge-7692-Consolidated-Form-1099.pdf', status: 'tracked', file: '2019-Woodridge-7692-Consolidated-Form-1099.pdf' },
            { id: '1098', short: 'Mortgage 1098', label: 'Mortgage_1098.pdf', status: 'tracked', file: 'Mortgage_1098.pdf' },
            { id: 'rental', short: 'Cherry Crest 1099', label: 'CherryCrest_1099_2019.pdf', status: 'tracked', file: 'CherryCrest_1099_2019.pdf' },
            { id: 'sep_5498', short: 'SEP 5498', label: '2019-SEP IRA-3704-Form-5498.pdf', status: 'tracked', file: '2019-SEP IRA-3704-Form-5498.pdf' },
        ]
    },
    2018: {
        consolidated: { label: 'Tax Items', file: '2018 Consolidated Tax Items Jishnu & Deepika Nath.xlsx' },
        docs: [
            { id: 'w2', short: 'W-2', label: '2018 W2.pdf', status: 'tracked', file: '2018 W2.pdf' },
            { id: '1099b', short: '1099-B', label: '1099-B Woodridge', status: 'tracked', file: '2018-Woodridge-7692-Consolidated-Form-1099.pdf' },
            { id: 'schc', short: 'Sched C', label: 'Schedule C P&L', status: 'tracked', file: 'business expenses CloudBaud 2018.xlsx' },
            { id: '1098', short: '1098', label: 'Mortgage 1098', status: 'tracked', file: 'Mortgage.pdf' },
        ]
    },
    2017: {
        consolidated: { label: 'Form 1040', file: 'Nath2017Form1040.pdf' },
        docs: [
            { id: 'w2', short: 'W-2', label: '2017 W2.pdf', status: 'tracked', file: '2017 W2.pdf' },
            { id: '1098', short: '1098', label: 'Mortgage 1098', status: 'tracked', file: '2017_1098_Mortgage Interest.pdf' },
            { id: 'ira', short: 'SEP-IRA', label: 'Form 5498', status: 'tracked', file: '2017-SEP-IRA-OLD-5224-Form-5498.pdf' },
        ]
    }
};
