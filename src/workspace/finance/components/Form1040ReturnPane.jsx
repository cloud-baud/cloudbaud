import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  FileCheck,
  ChevronDown,
  ChevronRight,
  Download,
  Upload,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  ZoomIn,
  ZoomOut,
  ChevronLeft as ChevronLeftIcon,
  ChevronRight as ChevronRightIcon,
  Link2,
  Loader2,
  Printer,
  Pencil,
  Check,
  X
} from 'lucide-react';
import HighlightablePdfViewer from './HighlightablePdfViewer';
import { CONNECTED_TAX_NODES } from '../data/taxNamedRanges';
import {
  getYearReturnDocument,
  uploadYearReturnDocument,
  getTaxLines,
  saveTaxLine,
  getTaxCarryforwards
} from '../api/taxService';
import { saveTaxDocumentBlob, getTaxDocumentBlob } from '../utils/taxDocumentStorage';
import { calculateForm1040ForYear } from '../utils/irsTaxCalculator';
import { DETERMINISTIC_1040_TOTAL_LINES } from '../ai/taxAgentMatrix';

const DETERMINISTIC_LINE_SET = new Set(DETERMINISTIC_1040_TOTAL_LINES);

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const formatCurrency = (val) =>
  Number(val || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function Form1040ReturnPane({
  year = 2022,
  accounts = [],
  entries = [],
  selectedCat,
  setSelectedCat,
  setSelectedFormLine,
  threads = {},
  openReviewPanel,
  isFormCollapsed = false,
  setIsFormCollapsed,
  activeConnectedNode,
  setActiveConnectedNode,
  hoveredConnectedNode,
  setHoveredConnectedNode
}) {
  const [viewMode, setViewMode] = useState('accordion'); // 'accordion' | 'pdf'
  const [expandedForms, setExpandedForms] = useState({
    'form_1040': true,
    'schedule_1': true,
    'schedule_2': false,
    'schedule_3': false,
    'schedule_a': false,
    'schedule_b': false,
    'schedule_c': true,
    'schedule_d': false,
    'schedule_e': false,
    'schedule_se': false,
    'form_8995': false
  });

  const [taxLinesMap, setTaxLinesMap] = useState({});
  const [carryforwards, setCarryforwards] = useState([]);
  const [editingLineKey, setEditingLineKey] = useState(null);
  const [cpaInputValue, setCpaInputValue] = useState('');
  const [cpaNoteValue, setCpaNoteValue] = useState('');
  const [savingLineKey, setSavingLineKey] = useState(null);
  const [lineSaveBanner, setLineSaveBanner] = useState(null);

  // Auto-expand form accordion when active connected node changes
  useEffect(() => {
    if (activeConnectedNode) {
      const node = CONNECTED_TAX_NODES[activeConnectedNode];
      if (node?.form1040FormId) {
        setExpandedForms(prev => ({
          ...prev,
          [node.form1040FormId]: true
        }));
      }
    }
  }, [activeConnectedNode]);

  const fileInputRef = useRef(null);
  const pdfViewerRef = useRef(null);
  const blobUrlRef = useRef(null);
  const [pdfState, setPdfState] = useState({ currentPage: 1, numPages: 1, scale: 1.3, loading: false });
  const [uploadedReturnUrl, setUploadedReturnUrl] = useState(null);
  const [uploadedReturnName, setUploadedReturnName] = useState(null);
  const [isUploadingReturn, setIsUploadingReturn] = useState(false);

  const setActiveReturnObjectUrl = (nextUrl) => {
    if (blobUrlRef.current && blobUrlRef.current !== nextUrl && blobUrlRef.current.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(blobUrlRef.current);
      } catch {
        // Ignore revoke errors
      }
    }
    blobUrlRef.current = nextUrl && nextUrl.startsWith('blob:') ? nextUrl : null;
    setUploadedReturnUrl(nextUrl || null);
  };

  useEffect(() => {
    return () => {
      if (blobUrlRef.current && blobUrlRef.current.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(blobUrlRef.current);
        } catch {
          // Ignore revoke errors on unmount
        }
      }
    };
  }, []);

  // Hydrate uploaded Form 1040 Return PDF for active year (Spoke Storage -> IndexedDB -> 2017 disk fallback)
  useEffect(() => {
    let cancelled = false;
    setActiveReturnObjectUrl(null);
    setUploadedReturnName(null);

    (async () => {
      // 1. Spoke tax_document (doc_type = RETURN)
      const remote = await getYearReturnDocument(year);
      if (cancelled) return;
      if (remote?.fileUrl) {
        setActiveReturnObjectUrl(remote.fileUrl);
        setUploadedReturnName(remote.fileName || `Form 1040 Return ${year}.pdf`);
        return;
      }

      // 2. Persistent IndexedDB blob
      const localBlob = await getTaxDocumentBlob(year, 'form_1040_return');
      if (cancelled) return;
      if (localBlob) {
        const objectUrl = URL.createObjectURL(localBlob);
        setActiveReturnObjectUrl(objectUrl);
        let savedName = null;
        try {
          savedName = localStorage.getItem(`cloudbaud_tax_1040_return_name_${year}`);
        } catch {
          // Ignore storage access errors
        }
        setUploadedReturnName(savedName || `Form 1040 Return ${year}.pdf`);
        return;
      }

      // 3. Verified disk fallback for 2017
      if (Number(year) === 2017) {
        const diskPath = '/src/workspace/data/Documents - Taxes/2017/Nath2017Form1040.pdf';
        try {
          const res = await fetch(encodeURI(diskPath), { method: 'HEAD' });
          if (!cancelled && res.ok) {
            setActiveReturnObjectUrl(encodeURI(diskPath));
            setUploadedReturnName('Nath2017Form1040.pdf');
          }
        } catch {
          // Ignore network probe error
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [year]);

  // Handle Upload 1040 Return PDF (persists to IndexedDB + Supabase Storage/Spoke; never stores blob: URLs)
  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingReturn(true);

    const previewUrl = URL.createObjectURL(file);
    setActiveReturnObjectUrl(previewUrl);
    setUploadedReturnName(file.name);
    setViewMode('pdf');

    try {
      localStorage.setItem(`cloudbaud_tax_1040_return_name_${year}`, file.name);
    } catch {
      // Ignore storage quota errors
    }

    try {
      await saveTaxDocumentBlob(year, 'form_1040_return', file);
      const uploaded = await uploadYearReturnDocument(file, year);
      if (uploaded?.fileUrl) {
        setActiveReturnObjectUrl(uploaded.fileUrl);
      }
    } catch (err) {
      console.warn('Form 1040 cloud sync skipped, saved persistently in IndexedDB:', err);
    } finally {
      setIsUploadingReturn(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Toggle Accordion section
  const toggleForm = (formId) => {
    setExpandedForms(prev => ({
      ...prev,
      [formId]: !prev[formId]
    }));
  };

  // Hydrate persisted tax_line (Draft vs CPA) and tax_carryforward rows per year (strict workspace isolation on year switch)
  useEffect(() => {
    let cancelled = false;
    setTaxLinesMap({});
    setCarryforwards([]);
    setEditingLineKey(null);
    setCpaInputValue('');
    setCpaNoteValue('');
    setLineSaveBanner(null);

    (async () => {
      const [lines, cfs] = await Promise.all([
        getTaxLines(year).catch(() => ({})),
        getTaxCarryforwards(year).catch(() => []),
      ]);
      if (cancelled) return;
      setTaxLinesMap(lines || {});
      setCarryforwards(Array.isArray(cfs) ? cfs : []);
    })();

    return () => {
      cancelled = true;
    };
  }, [year]);

  // Expand / Collapse all 11 forms & schedules
  const toggleAllForms = (expand) => {
    setExpandedForms({
      'form_1040': expand,
      'schedule_1': expand,
      'schedule_2': expand,
      'schedule_3': expand,
      'schedule_a': expand,
      'schedule_b': expand,
      'schedule_c': expand,
      'schedule_d': expand,
      'schedule_e': expand,
      'schedule_se': expand,
      'form_8995': expand
    });
  };

  // Derive year-accurate deterministic IRS amounts from active entries, accounts, and carryforwards
  const amounts = useMemo(
    () => calculateForm1040ForYear({ year, entries, accounts, carryforwards }),
    [year, entries, accounts, carryforwards]
  );

  const marginalPct = Math.round((amounts.marginalRate || 0.1) * 1000) / 10;
  const effectivePct = Math.round((amounts.effectiveRate || 0) * 1000) / 10;

  // Official IRS Forms Structure (All 11 Forms & Schedules) with Google Sheets Summary Tab Named Cell Mapping
  const irsForms = [
    {
      id: 'form_1040',
      formCode: '1040',
      number: 'Form 1040',
      title: 'U.S. Individual Income Tax Return',
      cpaStatus: amounts.rules.verifyIrsPub ? 'Projected IRS Rules' : 'Reviewed by David Rumsey CPA',
      lines: [
        { lineNo: '1a', label: 'Line 1a — Total amount from Form(s) W-2, box 1', value: amounts.w2Wages, cat: 'W2 Wages', namedCellPrefix: 'W2_WAGES' },
        { lineNo: '2b', label: 'Line 2b — Taxable interest (Schedule B)', value: amounts.taxableInterest, cat: '1099-DIV/INT', namedCellPrefix: 'INC_1099_INT' },
        { lineNo: '3b', label: 'Line 3b — Ordinary dividends (Schedule B)', value: amounts.ordinaryDividends, cat: '1099-DIV/INT', namedCellPrefix: 'INC_1099_DIV' },
        { lineNo: amounts.rules.capitalGainsLine, label: `Line ${amounts.rules.capitalGainsLine} — Capital gain or (loss) (Schedule D / 8949)`, value: amounts.capitalGainNetFor1040, cat: '1099-B', namedCellPrefix: 'INC_1099_B' },
        { lineNo: '8', label: 'Line 8 — Additional income from Schedule 1, line 10', value: amounts.totalAdditionalIncome, cat: 'CloudBaud LLC', namedCellPrefix: 'CLOUDBAUD_NET' },
        { lineNo: '9', label: 'Line 9 — Total Income (Add lines 1z, 2b, 3b, cap gains, and 8)', value: amounts.totalIncome, isTotal: true, namedCellPrefix: 'TOTAL_INCOME' },
        { lineNo: '10', label: 'Line 10 — Adjustments to income from Schedule 1, line 26', value: amounts.totalAdjustments, namedCellPrefix: 'SE_TAX_DED' },
        { lineNo: '11', label: 'Line 11 — Adjusted Gross Income (AGI)', value: amounts.agi, isHighlight: true, namedCellPrefix: 'AGI' },
        {
          lineNo: '12',
          label: `Line 12 — ${amounts.usedItemized ? 'Itemized deductions (Schedule A)' : 'Standard deduction (MFJ)'}`,
          value: amounts.deductionUsed,
          namedCellPrefix: 'DEDUCTIONS'
        },
        {
          lineNo: '13',
          label: amounts.rules.qbiActive
            ? 'Line 13 — Qualified business income deduction (Form 8995)'
            : 'Line 13 — Qualified business income deduction (Not active pre-2018)',
          value: amounts.qbiDeduction,
          namedCellPrefix: 'QBI_DEDUCTION'
        },
        { lineNo: '14', label: 'Line 14 — Total deductions (Add lines 12 and 13)', value: amounts.totalDeductionsLine14, isTotal: true, namedCellPrefix: 'TOTAL_DEDUCTIONS' },
        { lineNo: '15', label: 'Line 15 — Taxable Income (Subtract line 14 from line 11)', value: amounts.taxableIncome, isTotal: true, namedCellPrefix: 'TAXABLE_INCOME' },
        {
          lineNo: '16',
          label: `Line 16 — Tax Liability (${marginalPct}% marginal / ${effectivePct}% effective MFJ)`,
          value: amounts.estTaxLiability,
          namedCellPrefix: 'TAX_LIABILITY'
        },
        { lineNo: '17', label: 'Line 17 — Amount from Schedule 2, line 3 (AMT / Part I)', value: amounts.amtTax, namedCellPrefix: 'SCH2_PART1' },
        { lineNo: '18', label: 'Line 18 — Add lines 16 and 17', value: amounts.taxPlusAmtLine18, isTotal: true, namedCellPrefix: 'TAX_PLUS_AMT' },
        { lineNo: '21', label: 'Line 21 — Total nonrefundable credits (Lines 19 + 20)', value: amounts.totalNonrefundableCredits, isTotal: true, namedCellPrefix: 'TOTAL_CREDITS' },
        { lineNo: '22', label: 'Line 22 — Subtract line 21 from line 18', value: amounts.taxAfterCredits, isTotal: true, namedCellPrefix: 'TAX_AFTER_CREDITS' },
        { lineNo: '23', label: 'Line 23 — Other taxes (Schedule 2: SE Tax, 8959, 8960)', value: amounts.otherTaxesTotal, namedCellPrefix: 'SE_TAX' },
        { lineNo: '24', label: 'Line 24 — Total Tax (Add line 22 and line 23)', value: amounts.totalTax, isTotal: true, namedCellPrefix: 'TOTAL_TAX' },
        { lineNo: '25a', label: 'Line 25a — Federal income tax withheld from Form(s) W-2', value: amounts.w2Withholding ?? amounts.withholding, cat: 'Taxes Withheld', namedCellPrefix: 'TAX_WITHHELD' },
        { lineNo: '25b', label: 'Line 25b — Federal income tax withheld from Form(s) 1099', value: amounts.withholding1099 ?? 0, namedCellPrefix: 'TAX_WITHHELD_1099' },
        { lineNo: '25c', label: 'Line 25c — Other withholding (Form 8959 Additional Medicare)', value: amounts.additionalMedicareWithheld ?? 0, namedCellPrefix: 'TAX_WITHHELD_8959' },
        { lineNo: '25d', label: 'Line 25d — Total Federal income tax withheld', value: amounts.withholding, isHighlight: true, namedCellPrefix: 'TAX_WITHHELD_TOTAL' },
        { lineNo: '26', label: 'Line 26 — Estimated tax payments & prior-year overpayment applied', value: amounts.estimatedTaxPayments, namedCellPrefix: 'EST_TAX_PAYMENTS' },
        { lineNo: '32', label: 'Line 32 — Other payments & refundable credits (Schedule 3, line 15)', value: amounts.totalRefundableCredits ?? amounts.refundableCredits, namedCellPrefix: 'SCH3_PART2' },
        { lineNo: '33', label: 'Line 33 — Total Payments (Add lines 25d, 26, and 32)', value: amounts.totalPayments, isTotal: true, namedCellPrefix: 'TOTAL_PAYMENTS' },
        {
          lineNo: amounts.refundOrDue >= 0 ? '34' : '37',
          label: amounts.refundOrDue >= 0 ? 'Line 34 — Amount OVERPAID / REFUND' : 'Line 37 — Amount You OWE',
          value: Math.abs(amounts.refundOrDue),
          isRefund: amounts.refundOrDue >= 0,
          isOwed: amounts.refundOrDue < 0,
          isHighlight: true,
          namedCellPrefix: amounts.refundOrDue >= 0 ? 'REFUND_AMOUNT' : 'AMOUNT_OWED'
        },
      ]
    },
    {
      id: 'schedule_1',
      formCode: 'SCH1',
      number: 'Schedule 1',
      title: 'Additional Income and Adjustments to Income',
      cpaStatus: 'Reconciled',
      lines: [
        { lineNo: '3', label: 'Line 3 — Business income or (loss) (Attach Schedule C)', value: amounts.scheduleCNet, cat: 'CloudBaud LLC', namedCellPrefix: 'CLOUDBAUD_NET' },
        { lineNo: '5', label: 'Line 5 — Rental real estate, royalties, partnerships (Schedule E)', value: amounts.rentalNet, cat: 'Rental Cherry Crest', namedCellPrefix: 'RENTAL_NET_TOTAL' },
        { lineNo: '10', label: 'Line 10 — Total Additional Income (Combine lines 1 through 9)', value: amounts.totalAdditionalIncome, isTotal: true, namedCellPrefix: 'SCH1_ADDITIONAL_INC' },
        { lineNo: '13', label: 'Line 13 — Health savings account deduction (Form 8889)', value: amounts.hsaDeduction, namedCellPrefix: 'HSA_DED' },
        { lineNo: '15', label: 'Line 15 — Deductible part of self-employment tax (Attach Schedule SE)', value: amounts.seTaxDeduction, namedCellPrefix: 'SE_TAX_DED' },
        { lineNo: '16', label: 'Line 16 — Self-employed SEP, SIMPLE, and qualified plans', value: amounts.sepIraDeduction, namedCellPrefix: 'SEP_IRA' },
        { lineNo: '26', label: 'Line 26 — Total Adjustments to Income (Combine lines 11 through 25)', value: amounts.totalAdjustments, isTotal: true, namedCellPrefix: 'SCH1_ADJUSTMENTS' },
      ]
    },
    {
      id: 'schedule_2',
      formCode: 'SCH2',
      number: 'Schedule 2',
      title: 'Additional Taxes (AMT, SE Tax, Form 8959 & Form 8960)',
      cpaStatus: 'Computed',
      lines: [
        { lineNo: '1', label: 'Part I Line 1 — Alternative Minimum Tax (Form 6251)', value: amounts.amtTax, namedCellPrefix: 'AMT_TAX' },
        { lineNo: '4', label: 'Part II Line 4 — Self-employment tax (Attach Schedule SE)', value: amounts.seTax, namedCellPrefix: 'SE_TAX' },
        { lineNo: '11', label: 'Part II Line 11 — Additional Medicare Tax (Form 8959, 0.9% > $250k)', value: amounts.additionalMedicareTax, namedCellPrefix: 'FORM_8959' },
        { lineNo: '12', label: 'Part II Line 12 — Net Investment Income Tax (Form 8960, 3.8% > $250k)', value: amounts.niitTax, namedCellPrefix: 'FORM_8960' },
        { lineNo: '21', label: 'Part II Line 21 — Total Other Taxes (Enter on Form 1040, line 23)', value: amounts.otherTaxesTotal, isTotal: true, isHighlight: true, namedCellPrefix: 'SCH2_TOTAL' }
      ]
    },
    {
      id: 'schedule_3',
      formCode: 'SCH3',
      number: 'Schedule 3',
      title: 'Additional Credits and Payments (Foreign Tax, Education, Extensions)',
      cpaStatus: 'Computed',
      lines: [
        { lineNo: '1', label: 'Part I Line 1 — Foreign tax credit (Form 1116)', value: amounts.foreignTaxCredit, namedCellPrefix: 'FTC_1116' },
        { lineNo: '2-6', label: 'Part I Lines 2–6 — Dependent care, education (8863), energy credits', value: amounts.otherNonrefundableCredits, namedCellPrefix: 'OTHER_CREDITS' },
        { lineNo: '8', label: 'Part I Line 8 — Total additional nonrefundable credits (1040 line 20)', value: amounts.schedule3Nonrefundable, isTotal: true, namedCellPrefix: 'SCH3_PART1' },
        { lineNo: '11', label: 'Part II Line 11 — Excess Social Security tax withheld (W-2 Box 4)', value: amounts.excessSocialSecurityTax ?? 0, namedCellPrefix: 'EXCESS_SS_TAX' },
        { lineNo: '10-15', label: 'Part II Line 15 — Total other payments & refundable credits (1040 line 32)', value: amounts.totalRefundableCredits ?? amounts.refundableCredits, isTotal: true, namedCellPrefix: 'SCH3_PART2' }
      ]
    },
    {
      id: 'schedule_a',
      formCode: 'SCHA',
      number: 'Schedule A',
      title: 'Itemized Deductions (Real Estate & State Taxes)',
      cpaStatus: 'Reconciled',
      lines: [
        { lineNo: '5a', label: 'Line 5a — State and local income taxes (W-2 Box 17 / 19)', value: amounts.stateLocalIncomeTax ?? 0, namedCellPrefix: 'STATE_INCOME_TAX' },
        { lineNo: '5b', label: 'Line 5b — State and local real estate taxes', value: amounts.propertyTax ?? 0, cat: 'Real Estate Taxes Woodridge', namedCellPrefix: 'PROPTAX_WR' },
        {
          lineNo: '5e',
          label: amounts.rules.saltCap != null
            ? `Line 5e — SALT deduction allowed (capped at $${amounts.rules.saltCap.toLocaleString()})`
            : 'Line 5e — SALT deduction allowed (Uncapped pre-TCJA)',
          value: amounts.saltDeductible,
          namedCellPrefix: 'SALT_DEDUCTIBLE'
        },
        { lineNo: '8a', label: 'Line 8a — Home mortgage interest and points reported on Form 1098', value: amounts.mortgageInterest, cat: 'Real Estate Interest Woodridge', namedCellPrefix: 'MORTGAGE_WR' },
        { lineNo: '14', label: 'Line 14 — Gifts to charity', value: amounts.charityGifts, namedCellPrefix: 'CHARITY_GIFTS' },
        { lineNo: '17', label: 'Line 17 — Total Itemized Deductions', value: amounts.itemizedDeductions, isTotal: true, namedCellPrefix: 'ITEMIZED_TOTAL' },
        {
          lineNo: 'CMP',
          label: amounts.usedItemized
            ? `Comparison — Itemized Chosen ($${amounts.itemizedDeductions.toLocaleString()} > $${amounts.standardDeduction.toLocaleString()})`
            : `Comparison — Standard Deduction Chosen ($${amounts.standardDeduction.toLocaleString()} >= $${amounts.itemizedDeductions.toLocaleString()})`,
          value: amounts.deductionUsed,
          isHighlight: true,
          namedCellPrefix: 'STANDARD_DEDUCTION'
        }
      ]
    },
    {
      id: 'schedule_b',
      formCode: 'SCHB',
      number: 'Schedule B',
      title: 'Interest and Ordinary Dividends (1099-INT / 1099-DIV)',
      cpaStatus: 'Computed',
      lines: [
        { lineNo: '1', label: 'Part I Line 1/4 — Taxable interest (Form 1099-INT)', value: amounts.taxableInterest, cat: '1099-DIV/INT', namedCellPrefix: 'INC_1099_INT' },
        { lineNo: '2a', label: 'Form 1040 Line 2a — Tax-exempt municipal bond interest', value: amounts.taxExemptInterest, namedCellPrefix: 'TAX_EXEMPT_INT' },
        { lineNo: '5', label: 'Part II Line 5/6 — Ordinary dividends (Form 1099-DIV)', value: amounts.ordinaryDividends, cat: '1099-DIV/INT', isTotal: true, namedCellPrefix: 'INC_1099_DIV' },
        { lineNo: '3a', label: 'Form 1040 Line 3a — Qualified dividends (subset of Line 3b)', value: amounts.qualifiedDividends, namedCellPrefix: 'QUAL_DIV' }
      ]
    },
    {
      id: 'schedule_c',
      formCode: 'SCHC',
      number: 'Schedule C',
      title: 'Profit or Loss From Business (CloudBaud LLC)',
      cpaStatus: 'Reviewed by David Rumsey CPA',
      lines: [
        { lineNo: '1', label: `Line 1 — Gross receipts or sales (${amounts.rules.nonemployeeCompForm} / Direct revenue)`, value: amounts.cloudbaud, cat: 'CloudBaud LLC', namedCellPrefix: 'CLOUDBAUD_GROSS' },
        { lineNo: '7', label: 'Line 7 — Gross income', value: amounts.cloudbaud, isTotal: true, namedCellPrefix: 'CLOUDBAUD_GROSS' },
        { lineNo: '9', label: 'Line 9 — Car and truck expenses', value: 0, namedCellPrefix: 'CLOUDBAUD_CAR_EXP' },
        { lineNo: '17', label: 'Line 17 — Legal and professional services (CPA fees)', value: amounts.profServices, cat: 'Professional Services / CPA', namedCellPrefix: 'CPA_FEES' },
        { lineNo: '30', label: 'Line 30 — Expenses for business use of your home (Form 8829)', value: amounts.homeOffice, cat: 'Home Office & Utilities', namedCellPrefix: 'HOME_OFFICE' },
        { lineNo: '31', label: 'Line 31 — Net profit or (loss) (Enter on Schedule 1, line 3)', value: amounts.scheduleCNet, isHighlight: true, isTotal: true, namedCellPrefix: 'CLOUDBAUD_NET' }
      ]
    },
    {
      id: 'schedule_d',
      formCode: 'SCHD',
      number: 'Schedule D',
      title: 'Capital Gains & Losses (Form 8949 / 1099-B & Carryforwards)',
      cpaStatus: 'Computed',
      lines: [
        { lineNo: '1-8', label: 'Form 8949 — Current-year net realized capital gain or (loss)', value: amounts.capitalGainRaw, cat: '1099-B', namedCellPrefix: 'INC_1099_B' },
        { lineNo: '6-14', label: 'Prior-year Capital Loss Carryforward applied (negative offset)', value: -amounts.priorCapitalLossCarryforward, namedCellPrefix: 'CAP_LOSS_CF_IN' },
        { lineNo: '21', label: `Line 21 — Net Capital Gain/(Loss) to Form 1040 Line ${amounts.rules.capitalGainsLine} ($3,000 loss cap)`, value: amounts.capitalGainNetFor1040, isTotal: true, isHighlight: true, namedCellPrefix: 'CAP_GAIN_NET' },
        { lineNo: 'CF', label: `Ending Capital Loss Carryforward to Tax Year ${Number(year) + 1}`, value: amounts.endingCapitalLossCarryforward, namedCellPrefix: 'CAP_LOSS_CF_OUT' }
      ]
    },
    {
      id: 'schedule_e',
      formCode: 'SCHE',
      number: 'Schedule E',
      title: 'Supplemental Income & Loss — Multi-Property Rentals (Form 8582)',
      cpaStatus: 'Computed',
      lines: [
        { lineNo: 'P1', label: 'Property A — Cherry Crest (Bellevue, USD Net)', value: amounts.rentalCherryCrest, cat: 'Rental Cherry Crest', namedCellPrefix: 'RENTAL_CHERRY' },
        { lineNo: 'P2', label: 'Property B — Olympic Court (Canada, CAD -> USD Net)', value: amounts.rentalOlympicCourt, cat: 'Rental Olympic Court', namedCellPrefix: 'RENTAL_OLYMPIC' },
        { lineNo: 'P3', label: 'Property C — Woodridge (Bellevue, USD Net)', value: amounts.rentalWoodridge, cat: 'Rental Woodridge', namedCellPrefix: 'RENTAL_WOODRIDGE' },
        { lineNo: 'P4', label: 'Other Rental / Pass-Through Net', value: amounts.rentalOther, namedCellPrefix: 'RENTAL_OTHER' },
        { lineNo: '8582', label: 'Form 8582 — Prior-Year Passive Activity Loss Carryforward Balance', value: amounts.priorPassiveLossCarryforward, namedCellPrefix: 'PAL_8582_CF' },
        { lineNo: '26', label: 'Line 26 — Total Rental Real Estate Income/(Loss) (Sch 1, line 5)', value: amounts.rentalNet, isTotal: true, isHighlight: true, namedCellPrefix: 'RENTAL_NET_TOTAL' }
      ]
    },
    {
      id: 'schedule_se',
      formCode: 'SCHSE',
      number: 'Schedule SE',
      title: 'Self-Employment Tax Computation',
      cpaStatus: 'Reconciled',
      lines: [
        { lineNo: '2', label: 'Line 2 — Net farm / business profit from Schedule C', value: amounts.scheduleCNet, namedCellPrefix: 'CLOUDBAUD_NET' },
        { lineNo: '4a', label: 'Line 4a — Multiply net profit by 92.35% (0.9235)', value: amounts.seTaxableBase, namedCellPrefix: 'SE_TAXABLE_BASE' },
        { lineNo: '10', label: `Line 10 — Self-employment tax (OASDI cap $${amounts.rules.oasdiWageBase.toLocaleString()} + 2.9% Medicare)`, value: amounts.seTax, isHighlight: true, namedCellPrefix: 'SE_TAX' },
        { lineNo: '11', label: 'Line 11 — Deduction for one-half of self-employment tax (Sch 1, line 15)', value: amounts.seTaxDeduction, isTotal: true, namedCellPrefix: 'SE_TAX_DED' }
      ]
    },
    {
      id: 'form_8995',
      formCode: '8995',
      number: 'Form 8995',
      title: 'Qualified Business Income (QBI) Deduction Simplified Computation',
      cpaStatus: amounts.rules.qbiActive ? 'Reviewed by David Rumsey CPA' : 'Pre-TCJA (N/A for 2017)',
      lines: [
        { lineNo: '1i', label: 'Line 1(i) — CloudBaud LLC Qualified Business Income', value: amounts.rules.qbiActive ? Math.max(0, amounts.scheduleCNet) : 0 },
        { lineNo: '2', label: 'Line 2 — Total qualified business income', value: amounts.rules.qbiActive ? Math.max(0, amounts.scheduleCNet) : 0 },
        {
          lineNo: '4',
          label: amounts.rules.qbiActive
            ? 'Line 4 — Multiply QBI by 20% (0.20)'
            : 'Line 4 — QBI deduction not enacted prior to 2018',
          value: amounts.qbiDeduction,
          isHighlight: true
        },
        { lineNo: '15', label: 'Line 15 — Section 199A QBI Deduction Allowed (Form 1040, line 13)', value: amounts.qbiDeduction, isTotal: true }
      ]
    }
  ];

  // Open inline CPA amount editor (zero browser prompt/alert dialogs)
  const handleStartEditCpaLine = (e, formCode, line, savedLine) => {
    e.stopPropagation();
    const key = `${formCode}:${line.lineNo}`;
    setEditingLineKey(key);
    setCpaInputValue(savedLine?.amount_cpa != null ? String(savedLine.amount_cpa) : '');
    setCpaNoteValue(savedLine?.notes || '');
  };

  const handleSaveCpaLine = async (e, formCode, line) => {
    e.stopPropagation();
    const key = `${formCode}:${line.lineNo}`;
    const trimmed = String(cpaInputValue ?? '').trim();
    const parsedCpa = trimmed === '' ? null : Number(trimmed);
    if (trimmed !== '' && !Number.isFinite(parsedCpa)) {
      setLineSaveBanner({ type: 'error', text: 'Enter a valid numeric CPA amount or leave blank.' });
      return;
    }

    setSavingLineKey(key);
    setLineSaveBanner(null);
    try {
      const res = await saveTaxLine(year, formCode, line.lineNo, {
        label: line.label,
        amount_draft: Math.round((Number(line.value) || 0) * 100) / 100,
        amount_cpa: parsedCpa,
        notes: cpaNoteValue,
        status: parsedCpa != null ? 'reviewed' : 'pending',
      });
      if (res?.entity) {
        setTaxLinesMap((prev) => ({
          ...prev,
          [key]: {
            id: res.entity.id,
            slug: res.entity.slug,
            tax_year: Number(year),
            form_code: formCode,
            line_no: line.lineNo,
            label: res.entity.label || line.label,
            amount_draft: res.entity.amount_draft != null ? Number(res.entity.amount_draft) : Number(line.value) || 0,
            amount_cpa: res.entity.amount_cpa != null ? Number(res.entity.amount_cpa) : parsedCpa,
            notes: res.entity.notes ?? cpaNoteValue,
            status: res.entity.status || 'reviewed',
          },
        }));
      }
      setEditingLineKey(null);
      setLineSaveBanner({
        type: 'ok',
        text: res?.action === 'unchanged'
          ? `${formCode} Line ${line.lineNo} unchanged (no-op skipped).`
          : `Saved CPA reconciliation for ${formCode} Line ${line.lineNo}.`,
      });
    } catch (err) {
      setLineSaveBanner({ type: 'error', text: err?.message || 'Failed to save CPA line.' });
    } finally {
      setSavingLineKey(null);
    }
  };

  // Generate printable zero-PII Draft Form 1040 Summary for CPA Review
  const handlePrintDraftSummary = () => {
    const saltDisplay = amounts.rules.saltCap != null ? `$${amounts.rules.saltCap.toLocaleString()}` : 'Uncapped';
    const formsHtml = irsForms
      .map((form) => {
        const rowsHtml = form.lines
          .map((line) => {
            const key = `${form.formCode}:${line.lineNo}`;
            const saved = taxLinesMap[key];
            const cpaVal = saved?.amount_cpa != null ? `$${formatCurrency(saved.amount_cpa)}` : '—';
            const variance =
              saved?.amount_cpa != null
                ? `$${formatCurrency((Number(line.value) || 0) - Number(saved.amount_cpa))}`
                : '—';
            const rowWeight = line.isTotal || line.isHighlight ? 'font-weight:700;background:#f8fafc;' : '';
            return `<tr style="${rowWeight}">
              <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(line.lineNo)}</td>
              <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(line.label)}${saved?.notes ? `<div style="font-size:11px;color:#475569;margin-top:2px;">Note: ${escapeHtml(saved.notes)}</div>` : ''}</td>
              <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;">$${formatCurrency(line.value)}</td>
              <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;">${escapeHtml(cpaVal)}</td>
              <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;">${escapeHtml(variance)}</td>
            </tr>`;
          })
          .join('');
        return `<section style="margin-bottom:20px;page-break-inside:avoid;">
          <h2 style="font-size:14px;margin:0 0 6px;padding:6px 8px;background:#0f172a;color:#ffffff;border-radius:4px;">${escapeHtml(form.number)} — ${escapeHtml(form.title)}</h2>
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead>
              <tr style="background:#f1f5f9;text-align:left;">
                <th style="padding:6px 8px;border-bottom:1px solid #cbd5e1;width:64px;">Line</th>
                <th style="padding:6px 8px;border-bottom:1px solid #cbd5e1;">Description</th>
                <th style="padding:6px 8px;border-bottom:1px solid #cbd5e1;text-align:right;width:110px;">Draft</th>
                <th style="padding:6px 8px;border-bottom:1px solid #cbd5e1;text-align:right;width:110px;">CPA</th>
                <th style="padding:6px 8px;border-bottom:1px solid #cbd5e1;text-align:right;width:100px;">Variance</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </section>`;
      })
      .join('');

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>CloudBaud Form 1040 Draft Summary — Tax Year ${escapeHtml(year)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 24px; }
    .meta { display: flex; gap: 16px; flex-wrap: wrap; font-size: 12px; background: #f8fafc; border: 1px solid #cbd5e1; padding: 10px 12px; border-radius: 6px; margin-bottom: 18px; }
    .footer { margin-top: 24px; padding: 10px; border: 2px solid #dc2626; color: #991b1b; font-weight: 700; text-align: center; font-size: 12px; }
  </style>
</head>
<body>
  <h1 style="font-size:18px;margin:0 0 6px;">Federal Form 1040 &amp; Schedules Draft Summary — Tax Year ${escapeHtml(year)}</h1>
  <div class="meta">
    <div><strong>Filing Status:</strong> Married Filing Jointly (MFJ)</div>
    <div><strong>Standard Deduction:</strong> $${escapeHtml(amounts.standardDeduction.toLocaleString())}</div>
    <div><strong>SALT Cap:</strong> ${escapeHtml(saltDisplay)}</div>
    <div><strong>QBI (Sec. 199A):</strong> ${amounts.rules.qbiActive ? 'Active' : 'Inactive'}</div>
    <div><strong>Nonemployee Comp Form:</strong> ${escapeHtml(amounts.rules.nonemployeeCompForm)}</div>
  </div>
  ${formsHtml}
  <div class="footer">DRAFT FOR CPA REVIEW ONLY — DO NOT FILE (NO SSN/TIN/DOB/ACCOUNT NUMBERS INCLUDED)</div>
</body>
</html>`;

    const win = window.open('', '_blank', 'noopener,noreferrer');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.focus();
      win.print();
    } else {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.srcdoc = html;
      document.body.appendChild(iframe);
      iframe.onload = () => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => iframe.remove(), 1000);
      };
    }
  };

  // Slim Collapsed Strip
  if (isFormCollapsed) {
    return (
      <div 
        onClick={() => setIsFormCollapsed(false)}
        className="w-11 h-full border-l border-white/10 bg-[#0a0f1d] hover:bg-[#11192e] cursor-pointer flex flex-col items-center py-4 justify-between transition group select-none shrink-0"
        title="Click to expand Form 1040 Return"
      >
        <div className="flex flex-col items-center gap-3">
          <button className="p-1 rounded hover:bg-white/10 text-purple-400 group-hover:scale-110 transition">
            <PanelRightOpen className="size-4" />
          </button>
          <FileCheck className="size-4 text-purple-400/80" />
        </div>

        <span className="[writing-mode:vertical-rl] rotate-180 text-[11px] font-semibold text-white/60 whitespace-nowrap">
          Form 1040 Return • {year}
        </span>

        <span className="text-[10px] text-purple-400 font-bold bg-purple-500/20 px-1.5 py-0.5 rounded font-mono">
          ${Math.round(amounts.agi / 1000)}k
        </span>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-[#0b0f19] text-white text-xs overflow-hidden select-none">
      {/* Hidden File Input for 1040 Return Upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf"
        onChange={handleFileUpload}
        className="hidden"
      />

      {/* ── SINGLE CONSOLIDATED COMPACT TOP HEADER ── */}
      <div className="bg-[#121829] px-3 py-2 font-semibold border-b border-white/10 flex justify-between items-center shrink-0 flex-wrap gap-2 text-xs">
        {/* Left Side: Title, Year badge & View Mode Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <FileCheck className="size-4 text-purple-400 shrink-0" />
          <span className="font-bold text-sm tracking-tight text-white whitespace-nowrap">Form 1040</span>
          <span className="text-xs text-emerald-300 bg-emerald-500/20 px-1.5 py-0.5 rounded border border-emerald-500/30 font-mono font-bold whitespace-nowrap">
            {year}
          </span>

          {/* View Mode Toggle: Accordion vs Full PDF */}
          <div className="flex items-center bg-white/10 rounded-lg p-0.5 border border-white/15 text-xs ml-1">
            <button
              onClick={() => setViewMode('accordion')}
              className={`px-2.5 py-1 rounded font-bold transition whitespace-nowrap ${
                viewMode === 'accordion' ? 'bg-purple-600 text-white shadow-sm' : 'text-slate-200 hover:text-white'
              }`}
            >
              IRS Forms
            </button>
            <button
              onClick={() => {
                if (uploadedReturnUrl) {
                  setViewMode('pdf');
                } else {
                  fileInputRef.current?.click();
                }
              }}
              className={`px-2.5 py-1 rounded font-bold flex items-center gap-1 transition whitespace-nowrap ${
                viewMode === 'pdf' ? 'bg-purple-600 text-white shadow-sm' : 'text-slate-200 hover:text-white'
              }`}
            >
              <span>Full Return PDF</span>
              {!uploadedReturnUrl && <span className="text-[10px] opacity-75 font-normal">(Upload)</span>}
            </button>
          </div>
        </div>

        {/* Right Side: Mode-Specific Controls + Action Buttons */}
        <div className="flex items-center gap-2 shrink-0">
          {/* PDF Mode Controls (Squeezed from 3rd row) */}
          {viewMode === 'pdf' && uploadedReturnUrl && (
            <div className="flex items-center gap-1.5">
              {/* PDF Page Navigation & Zoom Toolbar */}
              <div className="flex items-center gap-1 bg-[#141b2d] px-2 py-0.5 rounded-lg border border-white/15 text-white">
                <button
                  type="button"
                  onClick={() => pdfViewerRef.current?.prevPage()}
                  disabled={pdfState.currentPage <= 1}
                  className="p-1 rounded hover:bg-white/10 disabled:opacity-30 text-white transition"
                  title="Previous Page"
                >
                  <ChevronLeftIcon className="size-3.5" />
                </button>
                <span className="text-xs font-mono font-bold px-1">
                  {pdfState.currentPage} / {pdfState.numPages || 1}
                </span>
                <button
                  type="button"
                  onClick={() => pdfViewerRef.current?.nextPage()}
                  disabled={pdfState.currentPage >= pdfState.numPages}
                  className="p-1 rounded hover:bg-white/10 disabled:opacity-30 text-white transition"
                  title="Next Page"
                >
                  <ChevronRightIcon className="size-3.5" />
                </button>
                <span className="text-white/20 mx-0.5">|</span>
                <button
                  type="button"
                  onClick={() => pdfViewerRef.current?.zoomOut()}
                  className="p-1 rounded hover:bg-white/10 text-white transition"
                  title="Zoom Out"
                >
                  <ZoomOut className="size-3.5" />
                </button>
                <span className="text-xs font-mono font-bold px-1">
                  {Math.round((pdfState.scale || 1.3) * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => pdfViewerRef.current?.zoomIn()}
                  className="p-1 rounded hover:bg-white/10 text-white transition"
                  title="Zoom In"
                >
                  <ZoomIn className="size-3.5" />
                </button>
              </div>

              {/* Download PDF Button */}
              <a
                href={uploadedReturnUrl}
                download={uploadedReturnName || `Form 1040 Return (${year}).pdf`}
                className="text-emerald-300 hover:text-emerald-200 flex items-center gap-1 text-xs font-bold bg-emerald-950/60 border border-emerald-500/40 px-2 py-1 rounded"
                title="Download Form 1040 PDF"
              >
                <Download className="size-3.5" />
                <span className="hidden sm:inline">Download</span>
              </a>
            </div>
          )}

          {/* Accordion Mode Quick Expand/Collapse */}
          {viewMode === 'accordion' && (
            <div className="flex items-center gap-1.5 text-xs text-slate-300 mr-1">
              <button
                onClick={() => toggleAllForms(true)}
                className="hover:text-white underline font-semibold px-1"
              >
                Expand All
              </button>
              <span className="text-white/20">•</span>
              <button
                onClick={() => toggleAllForms(false)}
                className="hover:text-white underline font-semibold px-1"
              >
                Collapse All
              </button>
            </div>
          )}

          {/* Print Draft Form 1040 Summary Button */}
          <button
            type="button"
            onClick={handlePrintDraftSummary}
            className="p-1.5 rounded-lg hover:bg-white/10 text-emerald-300 hover:text-white border border-white/10 transition"
            title="Print Draft Form 1040 Summary for CPA Review (Zero PII)"
          >
            <Printer className="size-4" />
          </button>

          {/* Upload 1040 PDF Button */}
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploadingReturn}
            className="p-1.5 rounded-lg hover:bg-white/10 disabled:opacity-50 text-blue-300 hover:text-white border border-white/10 transition"
            title="Upload David Ramsey 1040 Return PDF"
          >
            {isUploadingReturn ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
          </button>

          {/* Collapse Panel Button */}
          <button
            onClick={() => setIsFormCollapsed(true)}
            className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 transition"
            title="Collapse Form 1040 Return Panel"
          >
            <PanelRightClose className="size-4" />
          </button>
        </div>
      </div>

      {/* ── MODE 1: FULL 1040 RETURN PDF AS-IS ── */}
      {viewMode === 'pdf' && (
        <div className="flex-1 flex flex-col overflow-hidden bg-[#050811] p-1">
          {uploadedReturnUrl ? (
            <div className="w-full h-full flex flex-col rounded-lg overflow-hidden border border-white/10 bg-slate-950 shadow-2xl">
              <div className="flex-1 overflow-auto bg-[#03060c] flex justify-center items-start p-1">
                <HighlightablePdfViewer
                  ref={pdfViewerRef}
                  url={uploadedReturnUrl}
                  onStateChange={setPdfState}
                  className="bg-transparent"
                />
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-[#0b101c] rounded-xl border border-white/10 m-auto max-w-[440px] shadow-xl">
              <FileCheck className="size-14 text-purple-400/80 mb-3" />
              <h3 className="font-bold text-base text-white mb-1.5">Upload 1040 Return PDF</h3>
              <p className="text-xs text-slate-300 mb-4 leading-relaxed">
                Upload the complete Form 1040 PDF return package received from David Ramsey for Tax Year <b className="text-white">{year}</b> to view it as-is in this panel.
              </p>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-500 rounded-lg text-white font-bold text-xs flex items-center gap-2 shadow-lg transition"
              >
                <Upload className="size-4" />
                <span>Upload Form 1040 PDF</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── MODE 2: ACCORDION OF IRS FORMS AS-IS ── */}
      {viewMode === 'accordion' && (
        <div className="flex-1 overflow-auto p-3 space-y-3">
          {/* Inline CPA Save Notification Banner */}
          {lineSaveBanner && (
            <div className={`rounded-lg px-3 py-2 text-xs flex items-center justify-between border ${
              lineSaveBanner.type === 'error'
                ? 'bg-red-950/60 border-red-500/40 text-red-200'
                : 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
            }`}>
              <span>{lineSaveBanner.text}</span>
              <button
                type="button"
                onClick={() => setLineSaveBanner(null)}
                className="p-0.5 rounded hover:bg-white/10"
                title="Dismiss"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}

          {/* Focused Highlight Notification */}
          {selectedCat && (
            <div className="bg-purple-950/50 border border-purple-500/40 rounded-lg p-2.5 text-xs text-purple-200 flex items-center justify-between shadow-sm">
              <span>📌 Focused Category: <b className="text-white">{selectedCat.name}</b></span>
              <button 
                onClick={() => openReviewPanel('form_line', selectedCat.name, `Form 1040 - ${selectedCat.name}`)}
                className="text-xs font-bold text-purple-300 hover:text-purple-100 underline"
              >
                CPA Review Note
              </button>
            </div>
          )}

          {/* Accordion Forms List */}
          {irsForms.map((form) => {
            const isExpanded = expandedForms[form.id];

            return (
              <div 
                key={form.id}
                className="border border-white/15 rounded-xl overflow-hidden bg-[#0e1424] shadow-md transition"
              >
                {/* Accordion Header */}
                <div
                  onClick={() => toggleForm(form.id)}
                  className="px-4 py-3 bg-[#11192e] hover:bg-[#16213c] cursor-pointer flex items-center justify-between border-b border-white/10 select-none transition"
                >
                  <div className="flex items-center gap-2.5">
                    {isExpanded ? (
                      <ChevronDown className="size-4 text-purple-400 shrink-0" />
                    ) : (
                      <ChevronRight className="size-4 text-slate-300 shrink-0" />
                    )}
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-base text-white">{form.number}</span>
                        <span className="text-xs text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded border border-emerald-500/30 font-bold">
                          {form.cpaStatus}
                        </span>
                      </div>
                      <div className="text-xs text-slate-200 font-semibold">{form.title}</div>
                    </div>
                  </div>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      openReviewPanel('form_line', form.number, `${form.number} — ${form.title}`);
                    }}
                    className="p-1.5 rounded hover:bg-white/10 text-slate-400 hover:text-purple-300 transition"
                    title={`Add CPA note for ${form.number}`}
                  >
                    <MessageSquare className="size-4" />
                  </button>
                </div>

                {/* Accordion Content — Line Items As-Is */}
                {isExpanded && (
                  <div className="divide-y divide-white/5 bg-[#090d18] text-xs font-mono">
                    {form.lines.map((line, idx) => {
                      const activeNode = CONNECTED_TAX_NODES[activeConnectedNode];
                      const hoveredNode = CONNECTED_TAX_NODES[hoveredConnectedNode];
                      const isLineConnected = activeNode && (
                        (activeNode.id === 'w2_income' && (line.cat === 'W2 Wages' || line.label.includes('Line 1a'))) ||
                        (activeNode.form1040FormId === form.id && line.label.includes(activeNode.form1040LineLabel)) ||
                        (activeNode.accountName === line.cat)
                      );
                      const isLineHoverConnected = hoveredNode && (
                        (hoveredNode.id === 'w2_income' && (line.cat === 'W2 Wages' || line.label.includes('Line 1a'))) ||
                        (hoveredNode.form1040FormId === form.id && line.label.includes(hoveredNode.form1040LineLabel)) ||
                        (hoveredNode.accountName === line.cat)
                      );
                      const isNodeHighlighted = isLineConnected || isLineHoverConnected;
                      const nodeForBadge = activeNode || hoveredNode;

                      const isCatHighlight = selectedCat && line.cat && selectedCat.name.includes(line.cat.split(' ')[0]);
                      const threadKey = `th_form_line_${line.cat || line.label}_${year}`;
                      const lineThread = threads[threadKey];
                      const status = lineThread?.status || 'pending';
                      const commentCount = lineThread?.comments?.length || 0;
                      const lineKey = `${form.formCode}:${line.lineNo}`;
                      const savedLine = taxLinesMap[lineKey];
                      const hasCpaAmount = savedLine?.amount_cpa != null;
                      const variance = hasCpaAmount ? (Number(line.value) || 0) - Number(savedLine.amount_cpa) : 0;
                      const isReconciled = hasCpaAmount && Math.abs(variance) < 0.01;
                      const isDeterministic = form.formCode === '1040' && DETERMINISTIC_LINE_SET.has(String(line.lineNo));
                      const isEditingCpa = editingLineKey === lineKey;

                      return (
                        <div
                          key={idx}
                          onClick={() => {
                            if (line.cat) {
                              setSelectedFormLine?.(line.cat);
                              const match = accounts.find(a => a.name.includes(line.cat));
                              if (match) setSelectedCat?.(match);
                            }
                            const matchedNode = Object.values(CONNECTED_TAX_NODES).find(n => 
                              (n.id === 'w2_income' && (line.cat === 'W2 Wages' || line.label.includes('Line 1a'))) ||
                              (n.accountName === line.cat)
                            );
                            if (matchedNode && setActiveConnectedNode) {
                              setActiveConnectedNode(activeConnectedNode === matchedNode.id ? null : matchedNode.id);
                            }
                          }}
                          onMouseEnter={() => {
                            const matchedNode = Object.values(CONNECTED_TAX_NODES).find(n => 
                              (n.id === 'w2_income' && (line.cat === 'W2 Wages' || line.label.includes('Line 1a'))) ||
                              (n.accountName === line.cat)
                            );
                            if (matchedNode && setHoveredConnectedNode) {
                              setHoveredConnectedNode(matchedNode.id);
                            }
                          }}
                          onMouseLeave={() => {
                            setHoveredConnectedNode?.(null);
                          }}
                          className={`p-3 px-4 flex flex-col gap-2 cursor-pointer transition relative ${
                            isNodeHighlighted
                              ? 'bg-purple-950/40 ring-2 ring-violet-400 border-2 border-violet-400 text-white shadow-[0_0_20px_rgba(124,58,237,0.5)] z-10'
                              : isCatHighlight 
                              ? 'bg-purple-950/70 text-white font-bold' 
                              : 'hover:bg-white/5'
                          } ${line.isTotal ? 'bg-white/10 font-bold border-t border-white/15 text-white' : 'text-slate-100'} ${
                            line.isHighlight && !isNodeHighlighted ? 'bg-purple-900/30 font-bold' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 pr-3 flex-wrap">
                              <span className={`text-xs md:text-sm ${line.isRefund ? 'text-emerald-300 font-bold' : line.isOwed ? 'text-rose-400 font-bold' : isNodeHighlighted ? 'text-violet-200 font-bold' : 'font-medium'}`}>
                                {line.label}
                              </span>

                              {isDeterministic && (
                                <span
                                  className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-200 border border-purple-400/30 shrink-0"
                                  title="Deterministic formula-computed IRS Form 1040 line"
                                >
                                  Formula
                                </span>
                              )}

                              {/* Google Sheet Summary Tab Named Cell Tag */}
                              {line.namedCellPrefix && (
                                <span 
                                  className="font-mono text-[10px] text-blue-300/90 bg-blue-500/10 border border-blue-500/25 px-1 py-0.2 rounded shrink-0 select-all"
                                  title={`Google Sheets Summary Tab Named Range: [${line.namedCellPrefix}_${year}] (Position-Invariant)`}
                                >
                                  [{line.namedCellPrefix}_{year}]
                                </span>
                              )}

                              {/* 3-Panel Connected Line Badge */}
                              {isNodeHighlighted && nodeForBadge && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-violet-500/25 text-violet-200 border border-violet-400/60 font-mono font-bold animate-in fade-in shrink-0">
                                  <Link2 className="size-2.5 text-violet-300 animate-pulse" />
                                  <span>Linked: Sheet [{nodeForBadge.yearCoords[year] || nodeForBadge.cellCoord2022 || 'G2'}] ↔ Checklist {nodeForBadge.checklistNum}</span>
                                </span>
                              )}

                              {/* Dual-Column CPA Amount & Variance Chips */}
                              {hasCpaAmount && (
                                <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono border shrink-0 ${
                                  isReconciled
                                    ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                                    : 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                                }`}>
                                  <span>CPA: ${formatCurrency(savedLine.amount_cpa)}</span>
                                  <span>•</span>
                                  <span>{isReconciled ? 'Reconciled' : `Δ ${variance >= 0 ? '+' : '-'}$${formatCurrency(Math.abs(variance))}`}</span>
                                </span>
                              )}

                              <button
                                type="button"
                                onClick={(e) => handleStartEditCpaLine(e, form.formCode, line, savedLine)}
                                className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-amber-300 transition shrink-0"
                                title="Enter or edit CPA amount for reconciliation"
                              >
                                <Pencil className="size-3" />
                              </button>

                              {line.cat && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openReviewPanel?.('form_line', line.cat, line.label);
                                  }}
                                  className={`size-4.5 rounded-full flex items-center justify-center text-[10px] border transition shrink-0 ${
                                    status === 'accepted' ? 'bg-emerald-500/30 border-emerald-400 text-emerald-200' :
                                    status === 'rejected' ? 'bg-red-500/30 border-red-400 text-red-200' :
                                    commentCount > 0 ? 'bg-amber-500/30 border-amber-400 text-amber-200' :
                                    'bg-white/10 border-white/20 text-slate-300 hover:text-white'
                                  }`}
                                  title="Line Review / Annotation Thread"
                                >
                                  <MessageSquare className="size-3" />
                                </button>
                              )}
                            </div>

                            <span className={`font-mono text-xs md:text-sm shrink-0 ${
                              line.isRefund ? 'text-emerald-300 font-bold text-sm' :
                              line.isOwed ? 'text-rose-400 font-bold text-sm' :
                              line.isTotal ? 'text-white font-bold text-sm' :
                              'text-slate-100 font-semibold'
                            }`}>
                              ${formatCurrency(line.value)}
                            </span>
                          </div>

                          {/* Inline Dual-Column CPA Editor */}
                          {isEditingCpa && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="flex flex-wrap items-center gap-2 bg-[#11192e] border border-amber-500/30 rounded-lg p-2 text-xs"
                            >
                              <label className="flex items-center gap-1.5 text-amber-200 font-semibold">
                                <span>CPA $:</span>
                                <input
                                  type="number"
                                  step="0.01"
                                  value={cpaInputValue}
                                  onChange={(e) => setCpaInputValue(e.target.value)}
                                  placeholder="0.00"
                                  className="w-28 bg-[#090d18] border border-white/20 rounded px-2 py-1 text-white font-mono outline-none focus:border-amber-400"
                                />
                              </label>
                              <input
                                type="text"
                                value={cpaNoteValue}
                                onChange={(e) => setCpaNoteValue(e.target.value)}
                                placeholder="CPA reconciliation note (optional)"
                                className="flex-1 min-w-[160px] bg-[#090d18] border border-white/20 rounded px-2 py-1 text-white font-sans outline-none focus:border-amber-400"
                              />
                              <button
                                type="button"
                                disabled={savingLineKey === lineKey}
                                onClick={(e) => handleSaveCpaLine(e, form.formCode, line)}
                                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold flex items-center gap-1"
                              >
                                <Check className="size-3.5" />
                                <span>{savingLineKey === lineKey ? 'Saving...' : 'Save CPA'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingLineKey(null);
                                }}
                                className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-slate-200 flex items-center gap-1"
                              >
                                <X className="size-3.5" />
                                <span>Cancel</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
