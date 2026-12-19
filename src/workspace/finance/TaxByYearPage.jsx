import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
    ArrowRight,
    CalendarRange,
    Check,
    CheckCircle2,
    FileSpreadsheet,
    History,
    ListChecks,
    Loader2,
    Pencil,
    Plus,
    Table,
    X,
} from 'lucide-react';
import {
    getChartOfAccounts,
    getTaxCarryforwards,
    getTaxEntries,
    getTaxLines,
    saveTaxCarryforward,
    saveTaxLine,
} from './api/taxService';
import { useTaxYears } from './hooks/useTaxYears';
import { calculateForm1040ForYear } from './utils/irsTaxCalculator';
import { FORM_1040_SECTIONS } from './data/taxChecklistsModel';
import { build1040FormsForYear, getCanonicalMultiYearLineCatalog } from './data/form1040Catalog';

const VALID_SECTIONS = new Set(FORM_1040_SECTIONS.map((s) => s.id));

const CARRYFORWARD_KINDS = [
    { id: 'capital_loss_carryforward', label: 'Capital Loss Carryforward (Sch D)' },
    { id: 'passive_activity_loss_8582', label: 'Passive Activity Loss (Form 8582)' },
    { id: 'home_office_8829_carryforward', label: 'Home Office Carryover (Form 8829)' },
    { id: 'qbi_loss_carryforward', label: 'QBI Loss Carryforward (Form 8995)' },
    { id: 'foreign_tax_credit_1116', label: 'Foreign Tax Credit Carryover (Form 1116)' },
    { id: 'prior_year_overpayment_applied', label: 'Prior-Year Overpayment Applied' },
];

function formatUsd(val, { blankZero = false } = {}) {
    if (val == null) return '—';
    const num = Number(val);
    if (!Number.isFinite(num)) return '—';
    if (blankZero && num === 0) return '—';
    const abs = Math.abs(num).toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
    return num < 0 ? `($${abs})` : `$${abs}`;
}

export default function TaxByYearPage() {
    const { workspaceSlug } = useParams();
    const location = useLocation();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();

    const urlYears = searchParams.get('years');
    const urlLegacyYear = searchParams.get('year');
    const urlSection = searchParams.get('section') || searchParams.get('tab');
    const urlMode = searchParams.get('mode');
    const urlLine = searchParams.get('line');

    const activeSection = VALID_SECTIONS.has(urlSection) ? urlSection : 'all';
    const activeMode = urlMode === 'history' ? 'history' : 'matrix';

    const { years: availableYearsRaw, addYear, saving: isAddingYear } = useTaxYears();

    const availableYears = useMemo(
        () =>
            Array.from(
                new Set(
                    (availableYearsRaw || [])
                        .map(Number)
                        .filter((y) => Number.isInteger(y) && y >= 1990 && y <= 2100)
                )
            ).sort((a, b) => b - a),
        [availableYearsRaw]
    );

    const selectedYears = useMemo(() => {
        if (urlYears !== null) {
            if (urlYears.trim() === 'none' || urlYears.trim() === '') return [];
            return Array.from(
                new Set(
                    urlYears
                        .split(',')
                        .map((s) => parseInt(s.trim(), 10))
                        .filter((y) => Number.isInteger(y) && y >= 1990 && y <= 2100)
                )
            ).sort((a, b) => b - a);
        }
        if (urlLegacyYear) {
            const parsed = parseInt(urlLegacyYear, 10);
            if (Number.isInteger(parsed) && parsed >= 1990 && parsed <= 2100) return [parsed];
        }
        try {
            const saved = localStorage.getItem('cloudbaud_tax_selected_years');
            if (saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed)) {
                    const clean = parsed
                        .map(Number)
                        .filter((y) => Number.isInteger(y) && y >= 1990 && y <= 2100);
                    return Array.from(new Set(clean)).sort((a, b) => b - a);
                }
            }
        } catch {
            // Ignore storage errors
        }
        return availableYears.slice(0, 3);
    }, [urlYears, urlLegacyYear, availableYears]);

    const applySelectedYears = useCallback(
        (nextYears) => {
            const sorted = Array.from(
                new Set((nextYears || []).map(Number).filter((y) => Number.isInteger(y) && y >= 1990 && y <= 2100))
            ).sort((a, b) => b - a);
            try {
                localStorage.setItem('cloudbaud_tax_selected_years', JSON.stringify(sorted));
            } catch {
                // Ignore storage errors
            }
            setSearchParams((prev) => {
                const next = new URLSearchParams(prev);
                next.delete('year');
                next.set('years', sorted.length > 0 ? sorted.join(',') : 'none');
                return next;
            });
        },
        [setSearchParams]
    );

    const handleAddYear = async () => {
        const nextYr = (availableYears.length > 0 ? Math.max(...availableYears) : new Date().getFullYear()) + 1;
        await addYear({ year: nextYr });
        applySelectedYears([nextYr, ...selectedYears]);
    };

    const financeBasePath = useMemo(() => {
        if (workspaceSlug) return `/collaboration/${workspaceSlug}/finance`;
        if (location.pathname.startsWith('/collaboration')) return '/collaboration/finance';
        return '/finance';
    }, [workspaceSlug, location.pathname]);

    const [loading, setLoading] = useState(true);
    const [valueMode, setValueMode] = useState('draft'); // 'draft' | 'cpa' | 'variance'
    const [accounts, setAccounts] = useState([]);
    const [allEntries, setAllEntries] = useState([]);
    const [taxLinesByYear, setTaxLinesByYear] = useState({});
    const [carryforwards, setCarryforwards] = useState([]);
    const [banner, setBanner] = useState(null);

    const [selectedLineKey, setSelectedLineKey] = useState(urlLine || '1040:1a');

    // Inline CPA edit state (both single-year table and Line History)
    const [editingCell, setEditingCell] = useState(null); // { year, formCode, lineNo }
    const [cpaInput, setCpaInput] = useState('');
    const [cpaNote, setCpaNote] = useState('');
    const [savingCell, setSavingCell] = useState(false);

    // Inline Carryforward form
    const [cfForm, setCfForm] = useState({
        kind: CARRYFORWARD_KINDS[0].id,
        fromYear: 2021,
        toYear: 2022,
        amount: '',
        notes: '',
    });
    const [savingCf, setSavingCf] = useState(false);

    // Load entries and saved CPA lines for all years we might reference (selected + year-1 for YoY)
    const yearsToFetch = useMemo(() => {
        const set = new Set(selectedYears);
        for (const yr of selectedYears) {
            if (yr - 1 >= 1990) set.add(yr - 1);
        }
        return Array.from(set).sort((a, b) => b - a);
    }, [selectedYears]);

    const loadData = useCallback(async () => {
        setLoading(true);
        try {
            const [accs, ents, cfs, perYearLines] = await Promise.all([
                getChartOfAccounts().catch(() => []),
                getTaxEntries().catch(() => []),
                getTaxCarryforwards().catch(() => []),
                Promise.all(
                    yearsToFetch.map(async (yr) => {
                        const map = await getTaxLines(yr).catch(() => ({}));
                        return [yr, map];
                    })
                ),
            ]);
            setAccounts(Array.isArray(accs) ? accs : []);
            setAllEntries(Array.isArray(ents) ? ents : []);
            setCarryforwards(Array.isArray(cfs) ? cfs : []);
            const linesByYr = {};
            for (const [yr, map] of perYearLines) {
                linesByYr[yr] = map || {};
            }
            setTaxLinesByYear(linesByYr);
        } finally {
            setLoading(false);
        }
    }, [yearsToFetch]);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    const perYearData = useMemo(() => {
        const out = {};
        for (const yr of yearsToFetch) {
            const yrEntries = allEntries.filter((e) => Number(e.year) === yr);
            const yrCfs = carryforwards.filter((c) => Number(c.to_year) === yr || Number(c.from_year) === yr);
            const amounts = calculateForm1040ForYear({
                year: yr,
                entries: yrEntries,
                accounts,
                carryforwards: yrCfs,
            });
            const forms = build1040FormsForYear(yr, amounts);
            const byKey = {};
            for (const f of forms) {
                for (const l of f.lines) {
                    const key = l.keyLine === 'CAP_GAIN' ? '1040:CAP_GAIN' : `${f.formCode}:${l.lineNo}`;
                    const actualKey = `${f.formCode}:${l.lineNo}`;
                    const saved = taxLinesByYear[yr]?.[actualKey] || null;
                    byKey[key] = {
                        actualFormCode: f.formCode,
                        actualLineNo: l.lineNo,
                        draft: Number(l.value || 0),
                        cpa: saved?.amount_cpa != null ? Number(saved.amount_cpa) : null,
                        notes: saved?.notes || '',
                        status: saved?.status || 'pending',
                    };
                }
            }
            out[yr] = { amounts, forms, byKey };
        }
        return out;
    }, [yearsToFetch, allEntries, carryforwards, accounts, taxLinesByYear]);

    const catalog = useMemo(() => getCanonicalMultiYearLineCatalog(), []);

    const filteredCatalog = useMemo(() => {
        if (activeSection === 'all' || activeSection === 'carryforwards') return catalog;
        return catalog.filter((row) => row.section === activeSection);
    }, [catalog, activeSection]);

    useEffect(() => {
        if (urlLine && catalog.some((c) => c.key === urlLine)) {
            setSelectedLineKey(urlLine);
        } else if (filteredCatalog.length > 0 && !filteredCatalog.some((c) => c.key === selectedLineKey)) {
            setSelectedLineKey(filteredCatalog[0].key);
        }
    }, [urlLine, catalog, filteredCatalog, selectedLineKey]);

    const setSection = (secId) => {
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.delete('tab');
            next.set('section', secId);
            return next;
        });
    };

    const setMode = (modeId, lineKey = null) => {
        setEditingCell(null);
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.set('mode', modeId);
            if (lineKey) next.set('line', lineKey);
            return next;
        });
    };

    const selectedLineDef = useMemo(
        () => catalog.find((c) => c.key === selectedLineKey) || filteredCatalog[0] || catalog[0],
        [catalog, filteredCatalog, selectedLineKey]
    );

    // Single-year forms filtered by activeSection
    const singleYear = selectedYears.length === 1 ? selectedYears[0] : null;
    const singleYearForms = useMemo(() => {
        if (!singleYear || !perYearData[singleYear]) return [];
        const forms = perYearData[singleYear].forms || [];
        if (activeSection === 'all' || activeSection === 'carryforwards') return forms;
        return forms
            .map((f) => ({
                ...f,
                lines: f.lines.filter((l) => l.section === activeSection),
            }))
            .filter((f) => f.lines.length > 0);
    }, [singleYear, perYearData, activeSection]);

    const handleSaveCpaCell = async (yr, formCode, lineNo, label, draftVal) => {
        const trimmed = String(cpaInput ?? '').trim();
        const parsedCpa = trimmed === '' ? null : Number(trimmed);
        if (trimmed !== '' && !Number.isFinite(parsedCpa)) {
            setBanner({ type: 'error', text: 'Enter a valid numeric CPA amount or leave blank.' });
            return;
        }
        setSavingCell(true);
        setBanner(null);
        try {
            const res = await saveTaxLine(yr, formCode, lineNo, {
                label,
                amount_draft: Math.round((Number(draftVal) || 0) * 100) / 100,
                amount_cpa: parsedCpa,
                notes: cpaNote,
                status: parsedCpa != null ? 'reconciled' : 'pending',
            });
            if (res?.entity) {
                const actualKey = `${formCode}:${lineNo}`;
                setTaxLinesByYear((prev) => ({
                    ...prev,
                    [yr]: {
                        ...(prev[yr] || {}),
                        [actualKey]: {
                            id: res.entity.id,
                            tax_year: yr,
                            form_code: formCode,
                            line_no: lineNo,
                            amount_draft: res.entity.amount_draft,
                            amount_cpa: res.entity.amount_cpa,
                            notes: res.entity.notes,
                            status: res.entity.status,
                        },
                    },
                }));
            }
            setEditingCell(null);
            setBanner({
                type: 'ok',
                text: `Saved CPA amount for ${yr} ${formCode} Line ${lineNo}.`,
            });
        } catch (err) {
            setBanner({ type: 'error', text: err?.message || 'Failed to save CPA value.' });
        } finally {
            setSavingCell(false);
        }
    };

    const handleAddCarryforward = async (e) => {
        e.preventDefault();
        const amt = Number(cfForm.amount);
        if (!Number.isFinite(amt)) return;
        setSavingCf(true);
        try {
            await saveTaxCarryforward({
                kind: cfForm.kind,
                fromYear: cfForm.fromYear,
                toYear: cfForm.toYear,
                amount: amt,
                notes: cfForm.notes,
            });
            setCfForm((p) => ({ ...p, amount: '', notes: '' }));
            await loadData();
        } finally {
            setSavingCf(false);
        }
    };

    // Peak absolute draft value in Line History for normalized visual magnitude bar
    const historyMaxAbs = useMemo(() => {
        if (!selectedLineDef || selectedYears.length === 0) return 1;
        let maxVal = 0;
        for (const yr of selectedYears) {
            const val = Math.abs(perYearData[yr]?.byKey?.[selectedLineDef.key]?.draft ?? 0);
            if (val > maxVal) maxVal = val;
        }
        return maxVal > 0 ? maxVal : 1;
    }, [selectedLineDef, selectedYears, perYearData]);

    const primaryYearForFiling = selectedYears[0] || availableYears[0] || 2025;
    const filingSectionTarget = activeSection === 'carryforwards' ? 'income' : activeSection;

    return (
        <div className="flex-1 min-h-0 h-full w-full flex flex-col bg-[#050811] text-white overflow-hidden">
            {/* Header + Selected Year Chips */}
            <div className="px-4 py-2 border-b border-white/10 bg-[#0b1120] shrink-0 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3 flex-wrap">
                    <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-lg border bg-purple-500/20 text-purple-300 border-purple-500/40">
                            <CalendarRange className="size-4" />
                        </div>
                        <div>
                            <h1 className="text-sm font-bold text-white">View &amp; Analyze</h1>
                            <p className="text-[11px] text-white/50">
                                Check one or more years in the left list to inspect a return or compare side-by-side
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                        {selectedYears.map((yr) => (
                            <span
                                key={yr}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-500/20 border border-blue-400/40 text-xs font-mono font-bold text-blue-200"
                            >
                                <span>{yr}</span>
                                <button
                                    type="button"
                                    onClick={() => applySelectedYears(selectedYears.filter((y) => y !== yr))}
                                    title={`Uncheck ${yr}`}
                                    className="text-blue-200/70 hover:text-white cursor-pointer"
                                >
                                    <X className="size-3" />
                                </button>
                            </span>
                        ))}
                        {selectedYears.length < availableYears.length && (
                            <button
                                type="button"
                                onClick={() => applySelectedYears(availableYears)}
                                className="px-2 py-0.5 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 text-[11px] text-white/75 cursor-pointer"
                            >
                                All ({availableYears.length})
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={handleAddYear}
                            disabled={isAddingYear}
                            title="Add next tax year"
                            className="p-1 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 text-white/70 hover:text-white cursor-pointer"
                        >
                            <Plus className="size-3" />
                        </button>
                    </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center bg-[#070b14] p-0.5 rounded-lg border border-white/10 text-[11px]">
                        <button
                            type="button"
                            onClick={() => setMode('matrix')}
                            className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 transition cursor-pointer ${
                                activeMode === 'matrix'
                                    ? 'bg-purple-600/40 text-white'
                                    : 'text-white/60 hover:text-white'
                            }`}
                        >
                            <Table className="size-3" />
                            <span>Year Matrix</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setMode('history', selectedLineKey)}
                            className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 transition cursor-pointer ${
                                activeMode === 'history'
                                    ? 'bg-purple-600/40 text-white'
                                    : 'text-white/60 hover:text-white'
                            }`}
                        >
                            <History className="size-3" />
                            <span>Line History</span>
                        </button>
                    </div>

                    <div className="flex items-center gap-1 bg-[#070b14] p-0.5 rounded-lg border border-white/10 text-[11px]">
                        <button
                            type="button"
                            onClick={() => navigate(`${financeBasePath}/taxes/checklist?year=${primaryYearForFiling}`)}
                            className="px-2.5 py-1 rounded-md font-semibold text-blue-300 hover:text-white hover:bg-blue-500/20 flex items-center gap-1 transition cursor-pointer"
                        >
                            <ListChecks className="size-3" />
                            <span>Checklist</span>
                        </button>
                        <button
                            type="button"
                            onClick={() =>
                                navigate(
                                    `${financeBasePath}/taxes/filing?year=${primaryYearForFiling}&section=${filingSectionTarget}`
                                )
                            }
                            className="px-2.5 py-1 rounded-md font-semibold text-violet-300 hover:text-white hover:bg-violet-500/20 flex items-center gap-1 transition cursor-pointer"
                        >
                            <FileSpreadsheet className="size-3" />
                            <span>File {primaryYearForFiling}</span>
                        </button>
                    </div>
                </div>
            </div>

            {/* Form 1040 Section Tabs + Draft/CPA/Variance Toggle */}
            <div className="px-4 py-1.5 border-b border-white/10 bg-[#080d1a] shrink-0 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 overflow-x-auto">
                    {FORM_1040_SECTIONS.map((sec) => {
                        const active = activeSection === sec.id;
                        return (
                            <button
                                key={sec.id}
                                type="button"
                                onClick={() => setSection(sec.id)}
                                className={`px-2.5 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                                    active
                                        ? 'bg-blue-600/30 border-blue-400 text-white shadow-sm'
                                        : 'bg-white/[0.03] border-white/10 text-white/65 hover:text-white hover:bg-white/[0.07]'
                                }`}
                            >
                                {sec.label}
                            </button>
                        );
                    })}
                </div>

                {activeMode === 'matrix' && selectedYears.length >= 2 && activeSection !== 'carryforwards' && (
                    <div className="flex items-center bg-[#070b14] p-0.5 rounded border border-white/10 text-[10px] shrink-0">
                        {[
                            { id: 'draft', label: 'Draft' },
                            { id: 'cpa', label: 'CPA (David)' },
                            { id: 'variance', label: 'Variance' },
                        ].map((m) => (
                            <button
                                key={m.id}
                                type="button"
                                onClick={() => setValueMode(m.id)}
                                className={`px-2 py-0.5 rounded font-semibold transition cursor-pointer ${
                                    valueMode === m.id ? 'bg-blue-600 text-white' : 'text-white/55 hover:text-white'
                                }`}
                            >
                                {m.label}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* Body */}
            <div className="flex-1 min-h-0 overflow-auto p-4 text-xs space-y-4">
                {banner && (
                    <div
                        className={`px-3 py-2 rounded-lg border flex items-center justify-between text-xs ${
                            banner.type === 'error'
                                ? 'bg-red-950/40 border-red-500/40 text-red-200'
                                : 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                        }`}
                    >
                        <span>{banner.text}</span>
                        <button
                            type="button"
                            onClick={() => setBanner(null)}
                            className="text-white/60 hover:text-white cursor-pointer"
                        >
                            <X className="size-3.5" />
                        </button>
                    </div>
                )}

                {activeSection === 'carryforwards' ? (
                    <div className="space-y-4">
                        <div className="rounded-xl border border-white/10 bg-[#0b1120] overflow-hidden">
                            <div className="px-4 py-2.5 bg-[#11192e] border-b border-white/10 font-bold text-xs">
                                Cross-Year Carryforward Chain (2017 → 2026)
                            </div>
                            <table className="w-full text-left border-collapse">
                                <thead className="bg-[#080d18] text-[10px] uppercase text-white/50 border-b border-white/10">
                                    <tr>
                                        <th className="py-2 px-3">Carryforward Kind</th>
                                        <th className="py-2 px-3">From → To</th>
                                        <th className="py-2 px-3 text-right">Amount</th>
                                        <th className="py-2 px-3">Notes</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-white/5">
                                    {carryforwards.length === 0 ? (
                                        <tr>
                                            <td colSpan={4} className="py-6 text-center text-white/40">
                                                No carryforward records saved yet. Add one below to link prior-year balances forward.
                                            </td>
                                        </tr>
                                    ) : (
                                        carryforwards.map((cf) => (
                                            <tr key={cf.id} className="hover:bg-white/[0.02]">
                                                <td className="py-2 px-3 font-medium text-white">
                                                    {CARRYFORWARD_KINDS.find((k) => k.id === cf.kind)?.label || cf.kind}
                                                </td>
                                                <td className="py-2 px-3 font-mono text-purple-300">
                                                    {cf.from_year} <ArrowRight className="inline size-3 mx-1" /> {cf.to_year}
                                                </td>
                                                <td className="py-2 px-3 text-right font-mono font-bold text-emerald-300">
                                                    {formatUsd(cf.amount)}
                                                </td>
                                                <td className="py-2 px-3 text-white/60">{cf.notes || '—'}</td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>

                        <form
                            onSubmit={handleAddCarryforward}
                            className="p-3 rounded-xl border border-white/10 bg-[#0b1120] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end"
                        >
                            <label className="space-y-1 lg:col-span-2">
                                <span className="text-[10px] text-white/50">Carryforward Type</span>
                                <select
                                    value={cfForm.kind}
                                    onChange={(e) => setCfForm((p) => ({ ...p, kind: e.target.value }))}
                                    className="w-full h-8 px-2 rounded bg-[#070b14] border border-white/15 text-xs text-white"
                                >
                                    {CARRYFORWARD_KINDS.map((k) => (
                                        <option key={k.id} value={k.id}>
                                            {k.label}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="space-y-1">
                                <span className="text-[10px] text-white/50">From Year</span>
                                <input
                                    type="number"
                                    value={cfForm.fromYear}
                                    onChange={(e) => setCfForm((p) => ({ ...p, fromYear: Number(e.target.value) }))}
                                    className="w-full h-8 px-2 rounded bg-[#070b14] border border-white/15 text-xs font-mono text-white"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="text-[10px] text-white/50">To Year</span>
                                <input
                                    type="number"
                                    value={cfForm.toYear}
                                    onChange={(e) => setCfForm((p) => ({ ...p, toYear: Number(e.target.value) }))}
                                    className="w-full h-8 px-2 rounded bg-[#070b14] border border-white/15 text-xs font-mono text-white"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="text-[10px] text-white/50">Amount ($)</span>
                                <input
                                    type="number"
                                    step="0.01"
                                    required
                                    value={cfForm.amount}
                                    onChange={(e) => setCfForm((p) => ({ ...p, amount: e.target.value }))}
                                    placeholder="0.00"
                                    className="w-full h-8 px-2 rounded bg-[#070b14] border border-white/15 text-xs font-mono text-white"
                                />
                            </label>
                            <button
                                type="submit"
                                disabled={savingCf}
                                className="h-8 px-3 rounded bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                            >
                                <Plus className="size-3.5" />
                                <span>{savingCf ? 'Saving...' : 'Save Carryover'}</span>
                            </button>
                        </form>
                    </div>
                ) : selectedYears.length === 0 ? (
                    <div className="py-16 flex flex-col items-center justify-center text-center space-y-3 rounded-xl border border-dashed border-white/15 bg-[#0b1120]">
                        <CalendarRange className="size-8 text-blue-300/60" />
                        <div className="text-sm font-semibold text-white">No tax years selected</div>
                        <p className="text-xs text-white/55 max-w-md">
                            Check one or more years in the left list to view a single year or compare multiple years side-by-side.
                        </p>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => applySelectedYears(availableYears.slice(0, 3))}
                                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                            >
                                Select Latest 3 Years
                            </button>
                            <button
                                type="button"
                                onClick={() => applySelectedYears(availableYears)}
                                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer"
                            >
                                Select All ({availableYears.length})
                            </button>
                        </div>
                    </div>
                ) : loading ? (
                    <div className="py-12 flex items-center justify-center gap-2 text-white/60">
                        <Loader2 className="size-4 animate-spin text-purple-400" />
                        <span>Computing Form 1040 values across selected years…</span>
                    </div>
                ) : activeMode === 'history' ? (
                    /* SINGLE LINE YEAR-BY-YEAR HISTORY ACROSS CHECKED YEARS */
                    <div className="space-y-4">
                        <div className="p-3 rounded-xl border border-white/10 bg-[#0b1120] flex items-center justify-between gap-3 flex-wrap">
                            <div className="flex items-center gap-2 flex-wrap flex-1 min-w-[260px]">
                                <span className="text-[11px] font-semibold text-white/60">Line Item:</span>
                                <select
                                    value={selectedLineDef?.key || ''}
                                    onChange={(e) => {
                                        const k = e.target.value;
                                        setSelectedLineKey(k);
                                        setMode('history', k);
                                    }}
                                    className="flex-1 max-w-[540px] bg-[#070b14] border border-purple-500/40 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white outline-none cursor-pointer"
                                >
                                    {filteredCatalog.map((row) => (
                                        <option key={row.key} value={row.key}>
                                            [{row.formNumber} · Line {row.lineNo}] {row.label}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <span className="text-[11px] text-white/50 font-mono">
                                {selectedYears.length} selected year{selectedYears.length === 1 ? '' : 's'}
                            </span>
                        </div>

                        {selectedLineDef && (
                            <div className="rounded-xl border border-white/10 bg-[#0b1120] overflow-hidden">
                                <table className="w-full text-left border-collapse">
                                    <thead className="bg-[#11192e] text-[10px] uppercase text-white/60 border-b border-white/10">
                                        <tr>
                                            <th className="py-2.5 px-3 w-20">Year</th>
                                            <th className="py-2.5 px-3 text-right w-32">Draft</th>
                                            <th className="py-2.5 px-3 w-36">Relative Scale</th>
                                            <th className="py-2.5 px-3 text-right w-36">CPA (David)</th>
                                            <th className="py-2.5 px-3 text-right w-28">Variance</th>
                                            <th className="py-2.5 px-3 text-right w-32">YoY Change</th>
                                            <th className="py-2.5 px-3">Notes</th>
                                            <th className="py-2.5 px-3 text-right w-40">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/5">
                                        {selectedYears.map((yr) => {
                                            const cell = perYearData[yr]?.byKey?.[selectedLineDef.key];
                                            const prevCell = perYearData[yr - 1]?.byKey?.[selectedLineDef.key];
                                            const draftVal = cell?.draft ?? 0;
                                            const prevDraft = prevCell?.draft ?? null;
                                            const yoy = prevDraft != null ? draftVal - prevDraft : null;
                                            const cpaVal = cell?.cpa ?? null;
                                            const variance = cpaVal != null ? cpaVal - draftVal : null;
                                            const barPct = Math.min(100, Math.round((Math.abs(draftVal) / historyMaxAbs) * 100));
                                            const isEditing =
                                                editingCell &&
                                                editingCell.year === yr &&
                                                editingCell.formCode === cell?.actualFormCode &&
                                                editingCell.lineNo === cell?.actualLineNo;

                                            return (
                                                <tr key={yr} className="hover:bg-white/[0.02]">
                                                    <td className="py-2.5 px-3 font-mono font-bold text-blue-300">{yr}</td>
                                                    <td className="py-2.5 px-3 text-right font-mono text-white">
                                                        {formatUsd(draftVal)}
                                                    </td>
                                                    <td className="py-2.5 px-3">
                                                        <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                                                            <div
                                                                className={`h-full rounded-full ${
                                                                    draftVal < 0 ? 'bg-amber-400' : 'bg-violet-400'
                                                                }`}
                                                                style={{ width: `${barPct}%` }}
                                                            />
                                                        </div>
                                                    </td>
                                                    <td className="py-2.5 px-3 text-right font-mono">
                                                        {isEditing ? (
                                                            <input
                                                                type="number"
                                                                step="0.01"
                                                                value={cpaInput}
                                                                onChange={(e) => setCpaInput(e.target.value)}
                                                                className="w-28 bg-slate-950 border border-purple-400 rounded px-1.5 py-0.5 text-right text-xs font-mono text-white outline-none"
                                                                autoFocus
                                                            />
                                                        ) : cpaVal != null ? (
                                                            <span className="text-purple-200 font-semibold">
                                                                {formatUsd(cpaVal)}
                                                            </span>
                                                        ) : (
                                                            <span className="text-white/30">—</span>
                                                        )}
                                                    </td>
                                                    <td className="py-2.5 px-3 text-right font-mono">
                                                        {variance == null ? (
                                                            <span className="text-white/30">—</span>
                                                        ) : Math.abs(variance) < 0.01 ? (
                                                            <span className="text-emerald-400">$0.00</span>
                                                        ) : (
                                                            <span className="text-amber-300 font-semibold">
                                                                {formatUsd(variance)}
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="py-2.5 px-3 text-right font-mono">
                                                        {yoy == null ? (
                                                            <span className="text-white/30">—</span>
                                                        ) : (
                                                            <span
                                                                className={
                                                                    yoy > 0
                                                                        ? 'text-emerald-300'
                                                                        : yoy < 0
                                                                        ? 'text-red-300'
                                                                        : 'text-white/40'
                                                                }
                                                            >
                                                                {yoy > 0 ? `+${formatUsd(yoy)}` : formatUsd(yoy)}
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="py-2.5 px-3 text-white/70">
                                                        {isEditing ? (
                                                            <input
                                                                type="text"
                                                                value={cpaNote}
                                                                onChange={(e) => setCpaNote(e.target.value)}
                                                                placeholder="CPA note..."
                                                                className="w-full bg-slate-950 border border-white/20 rounded px-2 py-0.5 text-xs text-white outline-none"
                                                            />
                                                        ) : (
                                                            cell?.notes || <span className="text-white/25">—</span>
                                                        )}
                                                    </td>
                                                    <td className="py-2.5 px-3 text-right">
                                                        <div className="inline-flex items-center gap-1 justify-end">
                                                            {isEditing ? (
                                                                <>
                                                                    <button
                                                                        type="button"
                                                                        disabled={savingCell}
                                                                        onClick={() =>
                                                                            handleSaveCpaCell(
                                                                                yr,
                                                                                cell.actualFormCode,
                                                                                cell.actualLineNo,
                                                                                selectedLineDef.label,
                                                                                cell.draft
                                                                            )
                                                                        }
                                                                        className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                                                                    >
                                                                        <Check className="size-3" />
                                                                        <span>Save</span>
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setEditingCell(null)}
                                                                        className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white text-[10px] cursor-pointer"
                                                                    >
                                                                        Cancel
                                                                    </button>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            if (!cell) return;
                                                                            setEditingCell({
                                                                                year: yr,
                                                                                formCode: cell.actualFormCode,
                                                                                lineNo: cell.actualLineNo,
                                                                            });
                                                                            setCpaInput(
                                                                                cell.cpa != null ? String(cell.cpa) : ''
                                                                            );
                                                                            setCpaNote(cell.notes || '');
                                                                        }}
                                                                        className="px-2 py-0.5 rounded bg-purple-500/15 hover:bg-purple-500/30 text-purple-200 border border-purple-500/30 text-[10px] font-medium flex items-center gap-1 cursor-pointer"
                                                                    >
                                                                        <Pencil className="size-2.5" />
                                                                        <span>CPA</span>
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            navigate(
                                                                                `${financeBasePath}/taxes/filing?year=${yr}&section=${selectedLineDef.section}`
                                                                            )
                                                                        }
                                                                        className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/15 text-violet-300 border border-white/10 text-[10px] font-medium cursor-pointer"
                                                                    >
                                                                        File {yr}
                                                                    </button>
                                                                </>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                ) : singleYear != null ? (
                    /* SINGLE CHECKED YEAR VIEW: GROUPED BY FORM/SCHEDULE */
                    <div className="space-y-4">
                        {singleYearForms.map((form) => (
                            <div
                                key={form.id}
                                className="rounded-xl border border-white/10 bg-[#0b1120] overflow-hidden"
                            >
                                <div className="px-4 py-2.5 bg-[#11192e] border-b border-white/10 flex items-center justify-between gap-2 flex-wrap">
                                    <div className="flex items-center gap-2">
                                        <span className="font-bold text-white text-xs">{form.number}</span>
                                        <span className="text-[11px] text-white/60">{form.title}</span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            navigate(
                                                `${financeBasePath}/taxes/filing?year=${singleYear}&section=${filingSectionTarget}&form=${form.id}`
                                            )
                                        }
                                        className="px-2 py-0.5 rounded bg-violet-500/15 hover:bg-violet-500/30 border border-violet-500/30 text-[11px] font-semibold text-violet-300 cursor-pointer"
                                    >
                                        Open in {singleYear} Filing →
                                    </button>
                                </div>

                                <div className="overflow-x-auto">
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="border-b border-white/10 bg-[#090e1b] text-[10px] uppercase tracking-wider text-white/50">
                                                <th className="py-2 px-3 w-16">Line</th>
                                                <th className="py-2 px-3">Description</th>
                                                <th className="py-2 px-3 text-right w-28">Draft</th>
                                                <th className="py-2 px-3 text-right w-36">CPA (David)</th>
                                                <th className="py-2 px-3 text-right w-28">Variance</th>
                                                <th className="py-2 px-3 text-right w-24">History</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-white/5">
                                            {form.lines.map((line) => {
                                                const actualKey = `${form.formCode}:${line.lineNo}`;
                                                const lineKey =
                                                    line.keyLine === 'CAP_GAIN' ? '1040:CAP_GAIN' : actualKey;
                                                const saved = taxLinesByYear[singleYear]?.[actualKey];
                                                const draftNum = Number(line.value) || 0;
                                                const cpaNum =
                                                    saved?.amount_cpa != null ? Number(saved.amount_cpa) : null;
                                                const diff = cpaNum != null ? cpaNum - draftNum : null;
                                                const isEditing =
                                                    editingCell &&
                                                    editingCell.year === singleYear &&
                                                    editingCell.formCode === form.formCode &&
                                                    editingCell.lineNo === line.lineNo;

                                                return (
                                                    <tr
                                                        key={actualKey}
                                                        className={`hover:bg-white/[0.03] ${
                                                            line.isHighlight
                                                                ? 'bg-blue-950/20 font-semibold'
                                                                : line.isTotal
                                                                ? 'bg-white/[0.02] font-semibold'
                                                                : ''
                                                        }`}
                                                    >
                                                        <td className="py-2 px-3 font-mono text-[11px] text-violet-300 align-top">
                                                            {line.lineNo}
                                                        </td>
                                                        <td className="py-2 px-3 text-white/85 align-top">
                                                            <div>{line.label}</div>
                                                            {saved?.notes && !isEditing && (
                                                                <div className="text-[10px] text-amber-300/80 mt-0.5">
                                                                    Note: {saved.notes}
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td
                                                            className={`py-2 px-3 text-right font-mono align-top ${
                                                                line.isRefund
                                                                    ? 'text-emerald-300'
                                                                    : line.isOwed
                                                                    ? 'text-red-300'
                                                                    : 'text-white/90'
                                                            }`}
                                                        >
                                                            {formatUsd(draftNum)}
                                                        </td>
                                                        <td className="py-2 px-3 text-right font-mono align-top">
                                                            {isEditing ? (
                                                                <div className="flex flex-col items-end gap-1">
                                                                    <input
                                                                        type="text"
                                                                        value={cpaInput}
                                                                        onChange={(e) => setCpaInput(e.target.value)}
                                                                        placeholder="CPA $"
                                                                        className="w-28 px-2 py-0.5 rounded bg-[#050811] border border-blue-400 text-right text-xs text-white outline-none"
                                                                        autoFocus
                                                                    />
                                                                    <input
                                                                        type="text"
                                                                        value={cpaNote}
                                                                        onChange={(e) => setCpaNote(e.target.value)}
                                                                        placeholder="Note"
                                                                        className="w-36 px-2 py-0.5 rounded bg-[#050811] border border-white/20 text-right text-[10px] text-white/80 outline-none"
                                                                    />
                                                                    <div className="flex items-center gap-1">
                                                                        <button
                                                                            type="button"
                                                                            disabled={savingCell}
                                                                            onClick={() =>
                                                                                handleSaveCpaCell(
                                                                                    singleYear,
                                                                                    form.formCode,
                                                                                    line.lineNo,
                                                                                    line.label,
                                                                                    draftNum
                                                                                )
                                                                            }
                                                                            className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                                                                        >
                                                                            <Check className="size-3" />
                                                                            Save
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setEditingCell(null)}
                                                                            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white/75 text-[10px] cursor-pointer"
                                                                        >
                                                                            Cancel
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setEditingCell({
                                                                            year: singleYear,
                                                                            formCode: form.formCode,
                                                                            lineNo: line.lineNo,
                                                                        });
                                                                        setCpaInput(
                                                                            saved?.amount_cpa != null
                                                                                ? String(saved.amount_cpa)
                                                                                : ''
                                                                        );
                                                                        setCpaNote(saved?.notes || '');
                                                                    }}
                                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-xs cursor-pointer"
                                                                >
                                                                    <span
                                                                        className={
                                                                            cpaNum != null
                                                                                ? 'text-purple-200'
                                                                                : 'text-white/40'
                                                                        }
                                                                    >
                                                                        {cpaNum != null ? formatUsd(cpaNum) : 'Enter'}
                                                                    </span>
                                                                    <Pencil className="size-2.5 text-white/45" />
                                                                </button>
                                                            )}
                                                        </td>
                                                        <td className="py-2 px-3 text-right font-mono align-top">
                                                            {diff == null ? (
                                                                <span className="text-white/30">—</span>
                                                            ) : Math.abs(diff) < 0.01 ? (
                                                                <span className="inline-flex items-center gap-1 text-emerald-300 text-[11px]">
                                                                    <CheckCircle2 className="size-3" /> $0
                                                                </span>
                                                            ) : (
                                                                <span className="text-amber-300">{formatUsd(diff)}</span>
                                                            )}
                                                        </td>
                                                        <td className="py-2 px-3 text-right align-top">
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setSelectedLineKey(lineKey);
                                                                    setMode('history', lineKey);
                                                                }}
                                                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-white/10 bg-white/5 hover:bg-purple-500/20 text-[10px] text-purple-200 cursor-pointer"
                                                            >
                                                                <History className="size-2.5" />
                                                                <span>YoY</span>
                                                            </button>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    /* MULTI-YEAR SIDE-BY-SIDE COMPARISON MATRIX */
                    <div className="rounded-xl border border-white/10 bg-[#0b1120] overflow-auto">
                        <table className="w-full text-left border-collapse">
                            <thead className="bg-[#11192e] text-[10px] uppercase text-white/60 sticky top-0 z-10 border-b border-white/10">
                                <tr>
                                    <th className="py-2.5 px-3 sticky left-0 bg-[#11192e] z-20 min-w-[280px] border-r border-white/10">
                                        Form / Line Item (click to view YoY History)
                                    </th>
                                    {selectedYears.map((yr) => (
                                        <th key={yr} className="py-2 px-3 text-right font-mono min-w-[115px]">
                                            <div className="flex flex-col items-end gap-0.5">
                                                <span className="text-xs font-bold text-white">{yr}</span>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        navigate(
                                                            `${financeBasePath}/taxes/filing?year=${yr}&section=${filingSectionTarget}`
                                                        )
                                                    }
                                                    className="text-[10px] font-sans font-semibold text-violet-300 hover:text-white hover:underline cursor-pointer"
                                                >
                                                    File {yr} →
                                                </button>
                                            </div>
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                                {filteredCatalog.map((row) => (
                                    <tr
                                        key={row.key}
                                        className={`${
                                            row.isTotal || row.isHighlight
                                                ? 'bg-white/[0.04] font-semibold'
                                                : 'hover:bg-white/[0.02]'
                                        }`}
                                    >
                                        <td className="py-2 px-3 sticky left-0 bg-[#0b1120] z-10 border-r border-white/10">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setSelectedLineKey(row.key);
                                                    setMode('history', row.key);
                                                }}
                                                className="text-left hover:text-violet-300 transition flex items-center gap-2 cursor-pointer w-full"
                                                title="Open Single Line Year-by-Year History"
                                            >
                                                <span className="px-1.5 py-0.2 rounded bg-white/10 text-blue-200 font-mono text-[10px] shrink-0">
                                                    {row.formCode} {row.lineNo}
                                                </span>
                                                <span className="truncate">{row.label}</span>
                                            </button>
                                        </td>
                                        {selectedYears.map((yr) => {
                                            const cell = perYearData[yr]?.byKey?.[row.key];
                                            let val = null;
                                            if (cell) {
                                                if (valueMode === 'draft') val = cell.draft;
                                                else if (valueMode === 'cpa') val = cell.cpa;
                                                else val = cell.cpa != null ? cell.cpa - cell.draft : null;
                                            }
                                            return (
                                                <td
                                                    key={yr}
                                                    onClick={() =>
                                                        navigate(
                                                            `${financeBasePath}/taxes/filing?year=${yr}&section=${row.section}`
                                                        )
                                                    }
                                                    className={`py-2 px-3 text-right font-mono cursor-pointer hover:bg-blue-500/10 ${
                                                        valueMode === 'variance' && val != null && Math.abs(val) >= 0.01
                                                            ? 'text-amber-300 font-bold'
                                                            : valueMode === 'cpa' && val != null
                                                            ? 'text-purple-200'
                                                            : val === 0
                                                            ? 'text-white/30'
                                                            : 'text-white/90'
                                                    }`}
                                                    title={`Open ${yr} ${row.section} in Filing editor`}
                                                >
                                                    {formatUsd(val, { blankZero: valueMode === 'draft' })}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
