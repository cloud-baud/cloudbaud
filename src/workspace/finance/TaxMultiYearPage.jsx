import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
    ArrowRight,
    CalendarRange,
    Check,
    FileSpreadsheet,
    History,
    ListChecks,
    Loader2,
    Pencil,
    Plus,
    Table,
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

export default function TaxMultiYearPage() {
    const { workspaceSlug } = useParams();
    const location = useLocation();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();

    const urlSection = searchParams.get('section');
    const urlTab = searchParams.get('tab');
    const urlLine = searchParams.get('line');

    const activeSection = VALID_SECTIONS.has(urlSection) ? urlSection : 'all';
    const activeTab = urlTab === 'history' ? 'history' : 'grid';

    const { years } = useTaxYears();
    const effectiveYears = useMemo(
        () => [...(years || [])].map(Number).filter(Number.isFinite).sort((a, b) => b - a),
        [years]
    );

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

    const [selectedLineKey, setSelectedLineKey] = useState(urlLine || '1040:1a');

    // Inline CPA edit state on Single Line History
    const [editingYear, setEditingYear] = useState(null);
    const [cpaInput, setCpaInput] = useState('');
    const [cpaNote, setCpaNote] = useState('');
    const [savingYear, setSavingYear] = useState(null);

    // Inline Carryforward form
    const [cfForm, setCfForm] = useState({
        kind: CARRYFORWARD_KINDS[0].id,
        fromYear: 2021,
        toYear: 2022,
        amount: '',
        notes: '',
    });
    const [savingCf, setSavingCf] = useState(false);

    const loadAllYears = useCallback(async () => {
        setLoading(true);
        try {
            const [accs, ents, cfs, perYearLines] = await Promise.all([
                getChartOfAccounts().catch(() => []),
                getTaxEntries().catch(() => []),
                getTaxCarryforwards().catch(() => []),
                Promise.all(
                    effectiveYears.map(async (yr) => {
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
    }, [effectiveYears]);

    useEffect(() => {
        if (effectiveYears.length > 0) {
            void loadAllYears();
        }
    }, [effectiveYears, loadAllYears]);

    // Group entries and carryforwards by year, then compute deterministic Form 1040 per year
    const perYearData = useMemo(() => {
        const out = {};
        for (const yr of effectiveYears) {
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
            out[yr] = { amounts, byKey };
        }
        return out;
    }, [effectiveYears, allEntries, carryforwards, accounts, taxLinesByYear]);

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
            next.set('section', secId);
            return next;
        });
    };

    const setTab = (tabId, lineKey = null) => {
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.set('tab', tabId);
            if (lineKey) next.set('line', lineKey);
            return next;
        });
    };

    const selectedLineDef = useMemo(
        () => catalog.find((c) => c.key === selectedLineKey) || filteredCatalog[0] || catalog[0],
        [catalog, filteredCatalog, selectedLineKey]
    );

    const handleSaveHistoryCpa = async (yr) => {
        const cell = perYearData[yr]?.byKey?.[selectedLineDef.key];
        if (!cell) return;
        const trimmed = String(cpaInput ?? '').trim();
        const parsedCpa = trimmed === '' ? null : Number(trimmed);
        if (trimmed !== '' && !Number.isFinite(parsedCpa)) return;

        setSavingYear(yr);
        try {
            const res = await saveTaxLine(yr, cell.actualFormCode, cell.actualLineNo, {
                label: selectedLineDef.label,
                amount_draft: Math.round((cell.draft || 0) * 100) / 100,
                amount_cpa: parsedCpa,
                notes: cpaNote,
                status: parsedCpa != null ? 'reconciled' : 'pending',
            });
            if (res?.entity) {
                const actualKey = `${cell.actualFormCode}:${cell.actualLineNo}`;
                setTaxLinesByYear((prev) => ({
                    ...prev,
                    [yr]: {
                        ...(prev[yr] || {}),
                        [actualKey]: {
                            id: res.entity.id,
                            tax_year: yr,
                            form_code: cell.actualFormCode,
                            line_no: cell.actualLineNo,
                            amount_draft: res.entity.amount_draft,
                            amount_cpa: res.entity.amount_cpa,
                            notes: res.entity.notes,
                            status: res.entity.status,
                        },
                    },
                }));
            }
            setEditingYear(null);
        } finally {
            setSavingYear(null);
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
            await loadAllYears();
        } finally {
            setSavingCf(false);
        }
    };

    const currentSectionMeta = FORM_1040_SECTIONS.find((s) => s.id === activeSection) || FORM_1040_SECTIONS[0];

    return (
        <div className="flex-1 min-h-0 h-full w-full flex flex-col bg-[#050811] text-white overflow-hidden">
            {/* Header */}
            <div className="px-4 py-2 border-b border-white/10 bg-[#0b1120] shrink-0 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                    <div className="p-1.5 rounded-lg border bg-purple-500/20 text-purple-300 border-purple-500/40">
                        <CalendarRange className="size-4" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2 flex-wrap">
                            <h1 className="text-sm font-bold text-white">Multi-Year Matrix &amp; Line History</h1>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-200 border border-purple-500/30 font-mono">
                                {currentSectionMeta.label}
                            </span>
                        </div>
                        <p className="text-[11px] text-white/50">{currentSectionMeta.description}</p>
                    </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-1 bg-[#070b14] p-0.5 rounded-lg border border-white/10 text-[11px]">
                        <button
                            type="button"
                            onClick={() => navigate(`${financeBasePath}/taxes/checklist`)}
                            className="px-2.5 py-1 rounded-md font-semibold text-blue-300 hover:text-white hover:bg-blue-500/20 flex items-center gap-1 transition cursor-pointer"
                        >
                            <ListChecks className="size-3" />
                            <span>Checklist</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => navigate(`${financeBasePath}/taxes/by-year`)}
                            className="px-2.5 py-1 rounded-md font-semibold text-violet-300 hover:text-white hover:bg-violet-500/20 flex items-center gap-1 transition cursor-pointer"
                        >
                            <FileSpreadsheet className="size-3" />
                            <span>By Year (1040)</span>
                        </button>
                    </div>
                </div>
            </div>

            {/* Top Tab Strip + Value Mode + Quick Section Pills */}
            <div className="px-4 py-1.5 border-b border-white/10 bg-[#080d1a] shrink-0 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => setTab('grid')}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                            activeTab === 'grid'
                                ? 'bg-purple-600/35 border-purple-400 text-white'
                                : 'bg-white/[0.03] border-white/10 text-white/65 hover:text-white'
                        }`}
                    >
                        <Table className="size-3.5" />
                        <span>Year-by-Year Grid</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab('history', selectedLineKey)}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                            activeTab === 'history'
                                ? 'bg-purple-600/35 border-purple-400 text-white'
                                : 'bg-white/[0.03] border-white/10 text-white/65 hover:text-white'
                        }`}
                    >
                        <History className="size-3.5" />
                        <span>Single Line History</span>
                    </button>
                </div>

                {/* Section Quick Filter + Draft/CPA/Variance Toggle */}
                <div className="flex items-center gap-2 flex-wrap">
                    <select
                        value={activeSection}
                        onChange={(e) => setSection(e.target.value)}
                        className="bg-[#121c33] border border-white/15 rounded px-2 py-1 text-[11px] font-semibold text-white outline-none cursor-pointer"
                        title="Filter by Form 1040 Section"
                    >
                        {FORM_1040_SECTIONS.map((s) => (
                            <option key={s.id} value={s.id}>
                                Section: {s.label}
                            </option>
                        ))}
                    </select>

                    {activeTab === 'grid' && activeSection !== 'carryforwards' && (
                        <div className="flex items-center bg-[#070b14] p-0.5 rounded border border-white/10 text-[10px]">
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
            </div>

            {/* Main Content */}
            <div className="flex-1 min-h-0 overflow-auto p-4 text-xs">
                {loading ? (
                    <div className="py-12 flex items-center justify-center gap-2 text-white/60">
                        <Loader2 className="size-4 animate-spin text-purple-400" />
                        <span>Computing multi-year Form 1040 matrix from finance schema...</span>
                    </div>
                ) : activeTab === 'grid' && activeSection === 'carryforwards' ? (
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
                ) : activeTab === 'grid' ? (
                    <div className="rounded-xl border border-white/10 bg-[#0b1120] overflow-auto">
                        <table className="w-full text-left border-collapse">
                            <thead className="bg-[#11192e] text-[10px] uppercase text-white/60 sticky top-0 z-10 border-b border-white/10">
                                <tr>
                                    <th className="py-2.5 px-3 sticky left-0 bg-[#11192e] z-20 min-w-[280px] border-r border-white/10">
                                        Form / Line Item (click to view YoY History)
                                    </th>
                                    {effectiveYears.map((yr) => (
                                        <th key={yr} className="py-2.5 px-3 text-right font-mono min-w-[110px]">
                                            <button
                                                type="button"
                                                onClick={() => navigate(`${financeBasePath}/taxes/by-year?year=${yr}`)}
                                                className="text-blue-300 hover:text-white underline-offset-2 hover:underline cursor-pointer"
                                                title={`Open ${yr} 1040 Return`}
                                            >
                                                {yr}
                                            </button>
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
                                                    setTab('history', row.key);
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
                                        {effectiveYears.map((yr) => {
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
                                                            `${financeBasePath}/taxes/by-year?year=${yr}&tab=${row.section}`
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
                                                    title={`Open ${yr} ${row.section} tab`}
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
                ) : (
                    /* TAB 2: SINGLE LINE YEAR-BY-YEAR HISTORY */
                    <div className="space-y-4">
                        <div className="p-3 rounded-xl border border-white/10 bg-[#0b1120] flex items-center justify-between gap-3 flex-wrap">
                            <div className="flex items-center gap-2 flex-wrap flex-1 min-w-[260px]">
                                <span className="text-[11px] font-semibold text-white/60">Line Item:</span>
                                <select
                                    value={selectedLineDef?.key || ''}
                                    onChange={(e) => {
                                        const k = e.target.value;
                                        setSelectedLineKey(k);
                                        setTab('history', k);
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
                                {effectiveYears.length} tax years ({effectiveYears[effectiveYears.length - 1]} →{' '}
                                {effectiveYears[0]})
                            </span>
                        </div>

                        {selectedLineDef && (
                            <div className="rounded-xl border border-white/10 bg-[#0b1120] overflow-hidden">
                                <table className="w-full text-left border-collapse">
                                    <thead className="bg-[#11192e] text-[10px] uppercase text-white/60 border-b border-white/10">
                                        <tr>
                                            <th className="py-2.5 px-3 w-20">Year</th>
                                            <th className="py-2.5 px-3 text-right w-32">Draft</th>
                                            <th className="py-2.5 px-3 text-right w-36">CPA (David)</th>
                                            <th className="py-2.5 px-3 text-right w-28">Variance</th>
                                            <th className="py-2.5 px-3 text-right w-32">YoY Change</th>
                                            <th className="py-2.5 px-3">Notes</th>
                                            <th className="py-2.5 px-3 text-right w-40">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/5">
                                        {effectiveYears.map((yr) => {
                                            const cell = perYearData[yr]?.byKey?.[selectedLineDef.key];
                                            const prevCell = perYearData[yr - 1]?.byKey?.[selectedLineDef.key];
                                            const draftVal = cell?.draft ?? 0;
                                            const prevDraft = prevCell?.draft ?? null;
                                            const yoy = prevDraft != null ? draftVal - prevDraft : null;
                                            const cpaVal = cell?.cpa ?? null;
                                            const variance = cpaVal != null ? cpaVal - draftVal : null;
                                            const isEditing = editingYear === yr;

                                            return (
                                                <tr key={yr} className="hover:bg-white/[0.02]">
                                                    <td className="py-2.5 px-3 font-mono font-bold text-blue-300">
                                                        {yr}
                                                    </td>
                                                    <td className="py-2.5 px-3 text-right font-mono text-white">
                                                        {formatUsd(draftVal)}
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
                                                                        disabled={savingYear === yr}
                                                                        onClick={() => handleSaveHistoryCpa(yr)}
                                                                        className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-semibold flex items-center gap-1"
                                                                    >
                                                                        <Check className="size-3" />
                                                                        <span>Save</span>
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setEditingYear(null)}
                                                                        className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white text-[10px]"
                                                                    >
                                                                        Cancel
                                                                    </button>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setEditingYear(yr);
                                                                            setCpaInput(
                                                                                cell?.cpa != null ? String(cell.cpa) : ''
                                                                            );
                                                                            setCpaNote(cell?.notes || '');
                                                                        }}
                                                                        className="px-2 py-0.5 rounded bg-purple-500/15 hover:bg-purple-500/30 text-purple-200 border border-purple-500/30 text-[10px] font-medium flex items-center gap-1"
                                                                    >
                                                                        <Pencil className="size-2.5" />
                                                                        <span>CPA</span>
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            navigate(
                                                                                `${financeBasePath}/taxes/by-year?year=${yr}&tab=${selectedLineDef.section}`
                                                                            )
                                                                        }
                                                                        className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/15 text-violet-300 border border-white/10 text-[10px] font-medium"
                                                                    >
                                                                        Open {yr}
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
                )}
            </div>
        </div>
    );
}
