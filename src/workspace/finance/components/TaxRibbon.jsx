import React, { useState, useEffect } from 'react';
import { cn } from '@/shared/lib/utils';
import {
    Save, FileDown, Upload, Printer, Bold, Italic,
    AlignLeft, AlignCenter, AlignRight,
    Columns, Rows, Eraser, Lock, LockOpen, Filter, Undo, Redo,
    FileText, ChevronLeft, FileSpreadsheet, ListChecks, FolderOpen,
    PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen,
    ExternalLink, CheckCircle2, AlertCircle, ShieldCheck,
    Globe, Car, Home, Sliders, RotateCcw, Link2, MessageSquare, Table, Sparkles,
    Plus, X, XCircle, Calendar
} from 'lucide-react';
import { Ribbon } from 'synolic.core/blueprints';
import TaxAssumptionsModal from './TaxAssumptionsModal';
import { DEFAULT_TAX_YEARS } from '../api/taxYearsService';
import {
    DEFAULT_TAX_ASSUMPTIONS,
    loadTaxAssumptions,
    saveTaxAssumptions,
    getAssumptionsForYear
} from '../data/taxAssumptions';
import { CONNECTED_TAX_NODES } from '../data/taxNamedRanges';
import { TAX_DRIVE_FOLDER_URL, TAX_SHEET_URL } from '@/shared/lib/appConfig';

const DOC_BASE = '/src/workspace/data/Documents - Taxes';
const GDRIVE_URL = TAX_DRIVE_FOLDER_URL;

const YEAR_DOCUMENTS = {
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

export { DOC_BASE, YEAR_DOCUMENTS };

/**
 * Common Master Tax Ribbon — full-width common component spanning across
 * Pane 1 (Worksheet) + Pane 2 (Supporting Docs) + Pane 3 (Form 1040 Return).
 */
export default function TaxRibbon({
    activeYear = 2022,
    years = DEFAULT_TAX_YEARS,
    activeSheet = 'googlesheet',
    onActiveSheetChange,
    onYearChange,
    onAddYear,
    isAddingYear = false,
    onDocPreview,
    onSave,
    onUpload,
    isDocsCollapsed = false,
    setIsDocsCollapsed,
    isFormCollapsed = false,
    setIsFormCollapsed,
    activeConnectedNode,
    setActiveConnectedNode,
    setHoveredConnectedNode,
    entries = [],
    accounts = [],
    docs = [],
    googleSheetUrl = TAX_SHEET_URL,
    googleDriveFolderUrl = TAX_DRIVE_FOLDER_URL,
    activeFileName = '',
    hasOpenFile = false,
    onOpenFile,
    onCloseFile
}) {
    const [activeRibbonTab, setActiveRibbonTab] = useState('home');
    const [isAssumptionsModalOpen, setIsAssumptionsModalOpen] = useState(false);
    const [showAddYearInput, setShowAddYearInput] = useState(false);
    const [newYearValue, setNewYearValue] = useState('');
    const [yearFeedback, setYearFeedback] = useState(null);
    const [assumptionsMatrix, setAssumptionsMatrix] = useState(() => loadTaxAssumptions());
    const [activeYearAssumptions, setActiveYearAssumptions] = useState(() => getAssumptionsForYear(activeYear));

    const minYear = years.length > 0 ? Math.min(...years) : 2017;
    const maxYear = years.length > 0 ? Math.max(...years) : 2025;
    const suggestedNewYear = maxYear + 1;

    const formatTimeWithZone = (date = new Date()) => {
        try {
            return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
        } catch {
            return date.toISOString();
        }
    };

    const handleInlineAddYearSubmit = async (e) => {
        e.preventDefault();
        if (!onAddYear) return;
        const parsed = parseInt(newYearValue || String(suggestedNewYear), 10);
        if (!Number.isInteger(parsed) || parsed < 1990 || parsed > 2100) {
            setYearFeedback({ type: 'error', text: 'Enter year 1990–2100' });
            return;
        }
        try {
            await onAddYear(parsed);
            setShowAddYearInput(false);
            setNewYearValue('');
            setYearFeedback({ type: 'ok', text: `Added ${parsed} (${formatTimeWithZone()})` });
        } catch (err) {
            setYearFeedback({ type: 'error', text: err?.message || 'Add year failed' });
        }
    };

    // Sync active year assumptions
    useEffect(() => {
        setActiveYearAssumptions(getAssumptionsForYear(activeYear, assumptionsMatrix));
    }, [activeYear, assumptionsMatrix]);

    // Cross-tab / update listener
    useEffect(() => {
        const handler = (e) => {
            if (e.detail) {
                setAssumptionsMatrix(e.detail);
                setActiveYearAssumptions(getAssumptionsForYear(activeYear, e.detail));
            }
        };
        window.addEventListener('tax-assumptions-updated', handler);
        return () => window.removeEventListener('tax-assumptions-updated', handler);
    }, [activeYear]);

    const handleInlineAssumptionChange = (field, value) => {
        const num = parseFloat(value);
        const updated = {
            ...activeYearAssumptions,
            [field]: isNaN(num) ? value : num
        };

        if (field === 'cadToUsd' || field === 'inrToUsd') {
            const cad = field === 'cadToUsd' ? num : updated.cadToUsd;
            const inr = field === 'inrToUsd' ? num : updated.inrToUsd;
            if (cad > 0 && inr > 0) {
                updated.inrToCad = parseFloat((inr / cad).toFixed(6));
            }
        }

        setActiveYearAssumptions(updated);
        const nextMatrix = {
            ...assumptionsMatrix,
            [activeYear]: updated
        };
        setAssumptionsMatrix(nextMatrix);
        saveTaxAssumptions(nextMatrix);
    };

    const yearDocs = YEAR_DOCUMENTS[activeYear] || { docs: [] };
    const liveTracked = (docs || [])
        .filter((d) => d && d.doc_type !== 'RETURN' && (d.file_path || d.storage_path || d.hasFile))
        .map((d) => {
            const fileName = d.file_name || d.filename || d.name || 'Document';
            const base = String(fileName).replace(/\.[^.]+$/, '');
            const short = base.length > 18 ? `${base.slice(0, 16)}…` : base;
            return {
                id: d.id || fileName,
                short,
                label: fileName,
                status: 'tracked',
                file: fileName,
                docObj: d,
            };
        });
    const trackedNames = new Set(liveTracked.map((d) => String(d.label).toLowerCase()));
    const staticTracked = liveTracked.length === 0
        ? (yearDocs.docs?.filter((d) => d.status === 'tracked') || [])
        : [];
    const tracked = liveTracked.length > 0 ? liveTracked : staticTracked;
    const empty = (yearDocs.docs || []).filter(
        (d) => d.status !== 'tracked' && !trackedNames.has(String(d.label || d.file || '').toLowerCase())
    );
    const mergedChips = [...tracked, ...empty];

    const renderChip = (doc) => (
        <button
            key={doc.id}
            className={cn(
                "inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium border transition-all whitespace-nowrap",
                doc.status === 'tracked'
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20"
                    : "bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20",
                (doc.file || doc.docObj) ? "cursor-pointer" : "cursor-pointer opacity-80"
            )}
            title={`${doc.label}${doc.file ? ` — Click to view ${doc.file}` : ' — Needs Upload'}`}
            onClick={() => {
                if (doc.docObj) {
                    onDocPreview?.(doc.docObj);
                } else if (doc.file) {
                    onDocPreview?.(`${DOC_BASE}/${activeYear}/${doc.file}`);
                }
            }}
        >
            <span className={cn(
                "w-1.5 h-1.5 rounded-full shrink-0",
                doc.status === 'tracked' ? "bg-emerald-400" : "bg-amber-400"
            )} />
            {doc.short}
        </button>
    );

    const RIBBON_TABS = [
        { id: 'home', label: 'Home / Worksheet' },
        { id: 'assumptions', label: '⚙️ Assumptions & FX' },
        { id: 'docs', label: 'Checklist (65 Docs)' },
        { id: 'form1040', label: 'Form 1040 Return' },
        { id: 'view', label: 'View & Panes' },
    ];

    const effectiveDriveUrl = googleDriveFolderUrl || GDRIVE_URL;
    const fileMenu = [
        {
            id: 'file-open',
            label: 'Open / Switch File…',
            icon: FolderOpen,
            title: 'Open another Google Drive Sheet or local Excel workbook',
            onClick: onOpenFile,
            disabled: !onOpenFile,
        },
        {
            id: 'file-close',
            label: 'Close Current File',
            icon: XCircle,
            title: activeFileName
                ? `Close "${activeFileName}" (keeps file untouched in Google Drive)`
                : 'Close current file',
            onClick: onCloseFile,
            disabled: !hasOpenFile || !onCloseFile,
        },
        {
            id: 'file-save',
            label: 'Save Changes',
            icon: Save,
            variant: 'primary',
            title: 'Save all changes to Worksheet and Document cache',
            onClick: onSave,
            disabled: !onSave,
        },
        {
            id: 'file-upload',
            label: 'Upload File',
            icon: Upload,
            title: 'Upload Supporting Document or Spreadsheet',
            onClick: onUpload,
            disabled: !onUpload,
        },
        ...(effectiveDriveUrl
            ? [
                {
                    id: 'file-drive-folder',
                    label: 'Google Drive Tax Folder',
                    icon: ExternalLink,
                    title: 'Open linked Google Drive tax folder',
                    onClick: () => window.open(effectiveDriveUrl, '_blank', 'noopener,noreferrer'),
                },
            ]
            : []),
    ];

    const assumptionsModal = (
            <TaxAssumptionsModal
                isOpen={isAssumptionsModalOpen}
                onClose={() => setIsAssumptionsModalOpen(false)}
                activeYear={activeYear}
                years={years}
                onAssumptionsSaved={(updated) => {
                    setAssumptionsMatrix(updated);
                    setActiveYearAssumptions(getAssumptionsForYear(activeYear, updated));
                }}
            />
    );

    // Right side of the tab strip: Worksheet View Mode Selector + Assumptions Pill + Year Selector
    const rightAction = (
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar justify-end shrink-0">
                    {/* Integrated Sheet Mode Switcher */}
                    <div className="flex items-center gap-0.5 bg-[#060a14] p-0.5 rounded-lg border border-white/15 text-xs shrink-0">
                        <button
                            onClick={() => onActiveSheetChange?.('googlesheet')}
                            className={`px-2 py-0.5 rounded font-semibold flex items-center gap-1 transition text-[11px] ${
                                activeSheet === 'googlesheet'
                                    ? 'bg-emerald-600 text-white shadow-sm'
                                    : 'text-white/60 hover:text-white hover:bg-white/5'
                            }`}
                            title="Live Connected Google Sheet shared with David Rumsey (CPA)"
                        >
                            <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                            <span className="hidden sm:inline">Live Google Sheet</span>
                            <span className="sm:hidden">Sheet</span>
                        </button>
                        <button
                            onClick={() => onActiveSheetChange?.('worksheet')}
                            className={`px-2 py-0.5 rounded font-semibold flex items-center gap-1 transition text-[11px] ${
                                activeSheet === 'worksheet'
                                    ? 'bg-blue-600 text-white shadow-sm'
                                    : 'text-white/60 hover:text-white hover:bg-white/5'
                            }`}
                            title="High-density interactive calculation grid linked to Form 1040"
                        >
                            <Table className="size-3" />
                            <span className="hidden sm:inline">Calculation Grid</span>
                            <span className="sm:hidden">Grid</span>
                        </button>
                        <button
                            onClick={() => onActiveSheetChange?.('monthly')}
                            className={`px-2 py-0.5 rounded font-semibold flex items-center gap-1 transition text-[11px] ${
                                activeSheet === 'monthly'
                                    ? 'bg-[#5b21b6] text-white shadow-sm'
                                    : 'text-white/60 hover:text-white hover:bg-white/5'
                            }`}
                            title="Monthly Jan–Dec ledgers (CB, CC, OC, Home Office) synced to Grid & Form 1040"
                        >
                            <Calendar className="size-3" />
                            <span className="hidden sm:inline">Monthly Ledgers</span>
                            <span className="sm:hidden">Monthly</span>
                        </button>
                        <button
                            onClick={() => onActiveSheetChange?.('xlsx_master')}
                            className={`px-2 py-0.5 rounded font-semibold flex items-center gap-1 transition text-[11px] ${
                                activeSheet === 'xlsx_master'
                                    ? 'bg-purple-600 text-white shadow-sm'
                                    : 'text-white/60 hover:text-white hover:bg-white/5'
                            }`}
                            title="Preview Consolidated Tax Items Excel workbook"
                        >
                            <FileSpreadsheet className="size-3" />
                            <span className="hidden sm:inline">Consolidated XLSX</span>
                            <span className="sm:hidden">XLSX</span>
                        </button>
                    </div>

                    {/* Live Tax Assumptions Quick Pill Bar */}
                    <button
                        onClick={() => setIsAssumptionsModalOpen(true)}
                        className="hidden xl:flex items-center gap-2 px-2 py-0.5 bg-[#10192e] hover:bg-[#16223e] border border-blue-500/30 rounded text-[11px] font-mono transition shadow-sm shrink-0"
                        title={`Click to view & edit full ${years.length}-Year Tax Assumptions Matrix (${minYear}–${maxYear})`}
                    >
                        <span className="text-blue-300 font-semibold flex items-center gap-1">
                            <span>🇨🇦</span>
                            <span>{activeYearAssumptions.cadToUsd}</span>
                        </span>
                        <span className="text-white/20">|</span>
                        <span className="text-orange-300 font-semibold flex items-center gap-1">
                            <span>🇮🇳</span>
                            <span>{activeYearAssumptions.inrToUsd}</span>
                        </span>
                    </button>

                    {/* Tax Year Picker Dropdown + Inline Add Year */}
                    <div className="flex items-center gap-1 bg-[#060a14] px-2 py-0.5 rounded border border-white/15 shrink-0">
                        <span className="text-[10px] text-white/50 font-semibold hidden sm:inline">Year:</span>
                        <select
                            value={activeYear}
                            onChange={(e) => onYearChange?.(parseInt(e.target.value, 10))}
                            className="bg-transparent text-xs font-bold text-blue-300 outline-none cursor-pointer"
                        >
                            {years.map(y => (
                                <option key={y} value={y} className="bg-[#0b101c] text-white">
                                    {y}
                                </option>
                            ))}
                        </select>
                        {onAddYear && !showAddYearInput && (
                            <button
                                type="button"
                                onClick={() => {
                                    setNewYearValue(String(suggestedNewYear));
                                    setYearFeedback(null);
                                    setShowAddYearInput(true);
                                }}
                                className="ml-0.5 p-0.5 rounded hover:bg-white/10 text-blue-300 hover:text-white transition cursor-pointer"
                                title="Add tax year"
                                aria-label="Add tax year"
                            >
                                <Plus className="size-3.5" />
                            </button>
                        )}
                        {onAddYear && showAddYearInput && (
                            <form onSubmit={handleInlineAddYearSubmit} className="flex items-center gap-1 ml-1 pl-1 border-l border-white/15">
                                <input
                                    type="number"
                                    min={1990}
                                    max={2100}
                                    value={newYearValue}
                                    onChange={(e) => setNewYearValue(e.target.value)}
                                    placeholder={String(suggestedNewYear)}
                                    aria-label="New tax year"
                                    autoFocus
                                    className="w-14 bg-[#0b101c] border border-white/20 rounded px-1 py-0.5 text-xs font-mono text-white outline-none focus:border-blue-400"
                                />
                                <button
                                    type="submit"
                                    disabled={isAddingYear}
                                    className="px-1.5 py-0.5 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-[10px] font-semibold cursor-pointer"
                                >
                                    {isAddingYear ? '...' : 'Add'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowAddYearInput(false);
                                        setYearFeedback(null);
                                    }}
                                    aria-label="Close add tax year"
                                    title="Close"
                                    className="p-0.5 rounded hover:bg-white/10 text-white/60 hover:text-white cursor-pointer"
                                >
                                    <X className="size-3" />
                                </button>
                            </form>
                        )}
                    </div>
                    {yearFeedback && (
                        <span
                            className="text-[10px] px-1.5 py-0.5 rounded border shrink-0"
                            style={{
                                borderColor: 'var(--border)',
                                background: 'var(--bg-elevated)',
                                color: yearFeedback.type === 'error' ? 'var(--status-error)' : 'var(--accent)',
                            }}
                        >
                            {yearFeedback.text}
                        </span>
                    )}
        </div>
    );

    // Command bar content for the active tab (rendered by the Synolic Ribbon)
    const tabBody = (
        <>
                {/* ── HOME / WORKSHEET TAB ── */}
                {activeRibbonTab === 'home' && (
                    <div className="flex items-center justify-between gap-3 w-full overflow-x-auto no-scrollbar">
                        {/* Section 1: Live Google Sheet Controls or Standard Worksheet Controls */}
                        <div className="flex items-center gap-2 shrink-0">
                            {activeSheet === 'googlesheet' ? (
                                <div className="flex items-center gap-2">
                                    <div className="flex items-center gap-1.5 bg-[#080e1a] px-2 py-1 rounded border border-emerald-500/30">
                                        <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                                        <span className="text-[10px] text-emerald-300 font-mono font-semibold">Shared CPA Master</span>
                                        <span className="text-white/20">|</span>
                                        <span className="text-[10px] text-amber-300 font-mono flex items-center gap-1">
                                            <span className="size-1 rounded-full bg-amber-400"></span>
                                            <span>Range Sync</span>
                                        </span>
                                    </div>

                                    <button
                                        onClick={() => window.dispatchEvent(new CustomEvent('tax_ribbon_toggle_comments'))}
                                        className="text-[11px] px-2 py-1 rounded flex items-center gap-1.5 font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/15 shadow-sm transition"
                                        title="Toggle Google Sheets Comments & Discussion Sidebar"
                                    >
                                        <MessageSquare className="size-3 text-blue-400" />
                                        <span>Comments</span>
                                        <span className="px-1 py-0.2 rounded bg-blue-500/30 text-[10px] font-mono text-blue-200">146</span>
                                    </button>

                                    <button
                                        onClick={() => window.dispatchEvent(new CustomEvent('tax_ribbon_edit_sheet_url'))}
                                        className="text-[11px] text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-white/15 px-2 py-1 rounded flex items-center gap-1 font-medium transition"
                                        title="Update Google Sheet URL"
                                    >
                                        <span>Change URL</span>
                                    </button>

                                    <button
                                        onClick={() => onActiveSheetChange?.('worksheet')}
                                        className="text-[11px] text-amber-300 hover:text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 px-2 py-1 rounded flex items-center gap-1 font-semibold transition"
                                        title="View cell highlights in calculation matrix"
                                    >
                                        <Table className="size-3" />
                                        <span>Show Highlights</span>
                                    </button>

                                    {googleSheetUrl && (
                                        <a
                                            href={googleSheetUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-[11px] px-2 py-1 bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/30 rounded flex items-center gap-1 font-semibold transition"
                                            title="Open live Google Spreadsheet in new tab"
                                        >
                                            <ExternalLink className="size-3" />
                                            <span>Open Sheet</span>
                                        </a>
                                    )}
                                </div>
                            ) : (
                                <div className="flex items-center gap-2">
                                    {/* Font / Text Styling */}
                                    <div className="flex items-center gap-1 bg-[#090e18] p-0.5 rounded border border-white/10">
                                        <button className="p-1 rounded hover:bg-white/10 text-white/70 hover:text-white" title="Bold">
                                            <Bold className="size-3.5" />
                                        </button>
                                        <button className="p-1 rounded hover:bg-white/10 text-white/70 hover:text-white" title="Italic">
                                            <Italic className="size-3.5" />
                                        </button>
                                        <div className="h-3.5 w-px bg-white/10 mx-0.5" />
                                        <button className="p-1 rounded hover:bg-white/10 text-white/70 hover:text-white" title="Align Left">
                                            <AlignLeft className="size-3.5" />
                                        </button>
                                        <button className="p-1 rounded hover:bg-white/10 text-white/70 hover:text-white" title="Align Center">
                                            <AlignCenter className="size-3.5" />
                                        </button>
                                        <button className="p-1 rounded hover:bg-white/10 text-white/70 hover:text-white" title="Align Right">
                                            <AlignRight className="size-3.5" />
                                        </button>
                                    </div>

                                    <div className="flex items-center gap-1 bg-[#090e18] px-2 py-1 rounded border border-white/10">
                                        <Lock className="size-3.5 text-amber-400" />
                                        <span className="text-[11px] text-white/70 font-medium">Protect</span>
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="h-5 w-px bg-white/15 hidden md:block" />

                        {/* Section 2: Integrated 3-Panel Trace Nodes & Breadcrumb */}
                        <div className="flex items-center gap-1.5 shrink-0">
                            <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-violet-500/10 border border-violet-500/30 text-violet-300 font-semibold text-[11px] shrink-0">
                                <Link2 className="size-3.5 text-violet-400 animate-pulse" />
                                <span className="hidden sm:inline">3-Panel Trace:</span>
                                <span className="sm:hidden">Trace:</span>
                            </div>

                            {/* Quick Connection Node Selectors */}
                            <div className="flex items-center gap-1 shrink-0">
                                {Object.values(CONNECTED_TAX_NODES).map(node => {
                                    const isActive = activeConnectedNode === node.id;
                                    const cellCoord = node.yearCoords[activeYear] || node.cellCoord2022;
                                    return (
                                        <button
                                            key={node.id}
                                            onClick={() => setActiveConnectedNode?.(isActive ? null : node.id)}
                                            onMouseEnter={() => setHoveredConnectedNode?.(node.id)}
                                            onMouseLeave={() => setHoveredConnectedNode?.(null)}
                                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition flex items-center gap-1 border shadow-sm ${
                                                isActive
                                                    ? 'bg-violet-500/30 border-violet-400 text-violet-100 font-bold ring-1 ring-violet-400'
                                                    : 'bg-slate-900/80 hover:bg-slate-800 text-white/70 hover:text-white border-white/10'
                                            }`}
                                            title={node.description}
                                        >
                                            <span className="font-mono text-[10px] text-amber-300 bg-amber-950/80 px-1 rounded border border-amber-400/30 font-bold">
                                                {cellCoord}
                                            </span>
                                            <span className="truncate max-w-[90px]">{node.title.split('(')[0]}</span>
                                            {isActive && <span className="size-1 rounded-full bg-violet-400 animate-ping" />}
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Active Breadcrumb Flow Indicator */}
                            {activeConnectedNode && (() => {
                                const node = CONNECTED_TAX_NODES[activeConnectedNode];
                                if (!node) return null;
                                const cellCoord = node.yearCoords[activeYear] || node.cellCoord2022;
                                const entryVal = entries.find(e => {
                                    const acc = accounts.find(a => a.name === node.accountName);
                                    return acc && e.category_id === acc.id;
                                })?.amount || node.amount2022;

                                return (
                                    <div className="flex items-center gap-1.5 text-[10px] shrink-0">
                                        <div className="flex items-center gap-1 text-slate-200 bg-slate-950/90 border border-violet-500/40 rounded px-2 py-0.5 font-mono shadow-sm">
                                            <span className="text-amber-300 font-bold">[{cellCoord}: ${Number(entryVal).toLocaleString(undefined, { minimumFractionDigits: 2 })}]</span>
                                            <span className="text-violet-400 font-bold">⟷</span>
                                            <span className="text-blue-300 font-semibold">Checklist [{node.checklistNum}]</span>
                                            <span className="text-violet-400 font-bold">⟷</span>
                                            <span className="text-purple-300 font-semibold">1040 [{node.form1040LineLabel}]</span>
                                        </div>
                                        <button
                                            onClick={() => setActiveConnectedNode?.(null)}
                                            className="text-white/40 hover:text-white text-[10px] underline"
                                            title="Clear active 3-panel highlight"
                                        >
                                            Clear
                                        </button>
                                    </div>
                                );
                            })()}
                        </div>
                    </div>
                )}

                {/* ── ASSUMPTIONS & FX TAB ── */}
                {activeRibbonTab === 'assumptions' && (
                    <div className="flex items-center gap-4 flex-wrap text-xs">
                        <div className="flex items-center gap-3">
                            {/* CAD to USD */}
                            <div className="flex items-center gap-1.5 bg-[#090e18] px-2 py-1 rounded border border-blue-500/30">
                                <span className="text-[11px] font-semibold text-blue-300">🇨🇦 CAD/USD:</span>
                                <input
                                    type="number"
                                    step="0.000001"
                                    value={activeYearAssumptions.cadToUsd ?? ''}
                                    onChange={(e) => handleInlineAssumptionChange('cadToUsd', e.target.value)}
                                    className="w-20 bg-black/40 border border-white/15 rounded px-1.5 py-0.5 font-mono text-white text-right outline-none text-xs focus:border-blue-400"
                                />
                            </div>

                            {/* INR to USD */}
                            <div className="flex items-center gap-1.5 bg-[#090e18] px-2 py-1 rounded border border-orange-500/30">
                                <span className="text-[11px] font-semibold text-orange-300">🇮🇳 INR/USD:</span>
                                <input
                                    type="number"
                                    step="0.0000001"
                                    value={activeYearAssumptions.inrToUsd ?? ''}
                                    onChange={(e) => handleInlineAssumptionChange('inrToUsd', e.target.value)}
                                    className="w-24 bg-black/40 border border-white/15 rounded px-1.5 py-0.5 font-mono text-white text-right outline-none text-xs focus:border-orange-400"
                                />
                            </div>

                            {/* Mileage */}
                            <div className="flex items-center gap-1.5 bg-[#090e18] px-2 py-1 rounded border border-emerald-500/30">
                                <span className="text-[11px] font-semibold text-emerald-300">🚗 Mileage:</span>
                                <span className="text-white/50">$</span>
                                <input
                                    type="number"
                                    step="0.005"
                                    value={activeYearAssumptions.mileageRate ?? ''}
                                    onChange={(e) => handleInlineAssumptionChange('mileageRate', e.target.value)}
                                    className="w-16 bg-black/40 border border-white/15 rounded px-1.5 py-0.5 font-mono text-white text-right outline-none text-xs focus:border-emerald-400"
                                />
                            </div>

                            {/* Home Office % */}
                            <div className="flex items-center gap-1.5 bg-[#090e18] px-2 py-1 rounded border border-violet-500/30">
                                <span className="text-[11px] font-semibold text-violet-300">🏠 Home Use:</span>
                                <input
                                    type="number"
                                    step="1"
                                    value={activeYearAssumptions.homeUsePercent ?? ''}
                                    onChange={(e) => handleInlineAssumptionChange('homeUsePercent', e.target.value)}
                                    className="w-14 bg-black/40 border border-white/15 rounded px-1.5 py-0.5 font-mono text-white text-right outline-none text-xs focus:border-violet-400"
                                />
                                <span className="text-white/50">%</span>
                            </div>
                        </div>

                        <div className="h-6 w-px bg-white/10" />

                        {/* Open Full Matrix Modal */}
                        <button
                            onClick={() => setIsAssumptionsModalOpen(true)}
                            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-1.5 shadow-sm transition"
                        >
                            <Sliders className="size-3.5" />
                            <span>Open {years.length}-Year Assumptions Matrix ({minYear}–{maxYear})</span>
                        </button>
                    </div>
                )}

                {/* ── SUPPORTING DOCS TAB ── */}
                {activeRibbonTab === 'docs' && (
                    <div className="flex items-center gap-3 flex-1 overflow-x-auto">
                        <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] font-semibold text-white/70">
                                {activeYear} Document Repository:
                            </span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">
                                {tracked.length} Attached
                            </span>
                            {empty.length > 0 && (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold">
                                    {empty.length} Needed
                                </span>
                            )}
                        </div>

                        <div className="h-6 w-px bg-white/10 shrink-0" />

                        {/* Quick Document Chips */}
                        <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
                            {mergedChips.length > 0 ? (
                                mergedChips.map(renderChip)
                            ) : (
                                <span className="text-[11px] text-white/40 italic">
                                    Use the Master Checklist or upload docs directly for {activeYear}
                                </span>
                            )}
                        </div>
                    </div>
                )}

                {/* ── FORM 1040 RETURN TAB ── */}
                {activeRibbonTab === 'form1040' && (
                    <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2">
                            <ShieldCheck className="size-4 text-emerald-400" />
                            <span className="font-bold text-xs text-white">
                                {activeYear} Form 1040 & Schedules Return
                            </span>
                            <span className="text-[10px] px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30 font-medium">
                                Interactive IRS 1040 Reconciliation
                            </span>
                        </div>

                        <div className="h-6 w-px bg-white/10" />

                        <button
                            onClick={() => onDocPreview?.(`/src/workspace/data/Documents - Taxes/${activeYear}/Nath${activeYear}Form1040.pdf`)}
                            className="px-2.5 py-1 bg-white/10 hover:bg-white/15 text-white rounded text-xs font-semibold flex items-center gap-1.5 transition border border-white/10"
                        >
                            <FileText className="size-3.5 text-blue-400" />
                            <span>Preview Filed 1040 PDF</span>
                        </button>
                    </div>
                )}

                {/* ── VIEW & PANES TAB ── */}
                {activeRibbonTab === 'view' && (
                    <div className="flex items-center gap-3">
                        <span className="text-[11px] text-white/50 font-medium">Panel Visibility:</span>

                        <button
                            onClick={() => setIsDocsCollapsed?.(!isDocsCollapsed)}
                            className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1.5 transition border ${
                                isDocsCollapsed
                                    ? 'bg-white/5 text-white/50 border-white/10 hover:text-white'
                                    : 'bg-emerald-600/20 text-emerald-300 border-emerald-500/30 font-semibold'
                            }`}
                        >
                            {isDocsCollapsed ? <PanelLeftOpen className="size-3.5" /> : <PanelLeftClose className="size-3.5" />}
                            <span>Supporting Docs Panel: {isDocsCollapsed ? 'Collapsed' : 'Expanded'}</span>
                        </button>

                        <button
                            onClick={() => setIsFormCollapsed?.(!isFormCollapsed)}
                            className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1.5 transition border ${
                                isFormCollapsed
                                    ? 'bg-white/5 text-white/50 border-white/10 hover:text-white'
                                    : 'bg-blue-600/20 text-blue-300 border-blue-500/30 font-semibold'
                            }`}
                        >
                            {isFormCollapsed ? <PanelRightOpen className="size-3.5" /> : <PanelRightClose className="size-3.5" />}
                            <span>Form 1040 Panel: {isFormCollapsed ? 'Collapsed' : 'Expanded'}</span>
                        </button>

                        <div className="h-6 w-px bg-white/10" />

                        <button
                            onClick={() => {
                                setIsDocsCollapsed?.(false);
                                setIsFormCollapsed?.(false);
                            }}
                            className="px-2 py-1 rounded bg-white/5 hover:bg-white/10 text-white/70 hover:text-white text-xs transition"
                        >
                            Reset 3-Pane Layout
                        </button>
                    </div>
                )}
        </>
    );

    return (
        <>
            {assumptionsModal}
            <Ribbon
                storageKey="cloudbaud-tax-ribbon"
                fileMenu={fileMenu}
                activeTabId={activeRibbonTab}
                onTabChange={setActiveRibbonTab}
                rightAction={rightAction}
                tabs={RIBBON_TABS.map((tab) => ({ ...tab, content: tabBody }))}
            />
        </>
    );
}
