import React, { useEffect, useState } from 'react';
import {
    AlertTriangle,
    ArrowUpRight,
    CheckCircle2,
    ChevronDown,
    ChevronRight,
    Eye,
    FileCheck2,
    Link2,
    Loader2,
    MessageSquare,
    ShieldCheck,
} from 'lucide-react';
import {
    CPA_ITEM_STATUS,
    CPA_LACERTE_STAGES,
    CPA_STATUS_META,
    getLinkedTaxpayerReadiness,
} from '../data/taxChecklistsModel';
import { useTaxChecklists } from '../hooks/useTaxChecklists';

export default function CpaLacerteChecklist({
    year = 2022,
    availableDocs = [],
    statusFilter: externalFilter = 'all',
    compact = false,
    focusedScreenId = null,
    onViewDocument,
    onOpenWorkbench,
    onJumpToTaxpayerItem,
    activeConnectedNode,
    setActiveConnectedNode,
    hoveredConnectedNode,
    setHoveredConnectedNode,
}) {
    const activeYear = String(year);
    const { permState, annualState, cpaState, saving, setCpaItemState, cpaStats } = useTaxChecklists(activeYear);

    const [localFilter, setLocalFilter] = useState(externalFilter || 'all');
    useEffect(() => {
        setLocalFilter(externalFilter || 'all');
    }, [externalFilter]);

    const [collapsedStages, setCollapsedStages] = useState(() => {
        try {
            const saved = localStorage.getItem('tax_cpa_lacerte_collapsed_stages');
            return saved ? JSON.parse(saved) : {};
        } catch {
            return {};
        }
    });

    const [expandedDeps, setExpandedDeps] = useState({});
    const [noteDrafts, setNoteDrafts] = useState({});

    useEffect(() => {
        try {
            localStorage.setItem('tax_cpa_lacerte_collapsed_stages', JSON.stringify(collapsedStages));
        } catch {
            // Ignore storage errors
        }
    }, [collapsedStages]);

    // Sync local note drafts when cpaState updates or year changes
    useEffect(() => {
        const next = {};
        for (const stage of CPA_LACERTE_STAGES) {
            for (const item of stage.items) {
                next[item.id] = cpaState[item.id]?.note || '';
            }
        }
        setNoteDrafts(next);
    }, [cpaState, activeYear]);

    // Auto-expand and scroll to focusedScreenId if deep-linked
    useEffect(() => {
        if (!focusedScreenId) return;
        const targetStage = CPA_LACERTE_STAGES.find((st) => st.items.some((it) => it.id === focusedScreenId));
        if (targetStage) {
            setCollapsedStages((prev) => ({ ...prev, [targetStage.id]: false }));
        }
        const timer = setTimeout(() => {
            const el = document.getElementById(`lacerte-item-${focusedScreenId}`);
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 120);
        return () => clearTimeout(timer);
    }, [focusedScreenId]);

    const getAttachedDocForTaxpayerItem = (tpItem) => {
        if (!tpItem || !availableDocs || availableDocs.length === 0) return null;
        if (tpItem.docMatch) {
            return availableDocs.find((d) => d.name?.toLowerCase().includes(tpItem.docMatch.toLowerCase())) || null;
        }
        return availableDocs.find((d) => d.name?.toLowerCase().includes(tpItem.id.toLowerCase())) || null;
    };

    const resolveEffectiveCpaStatus = (item, readiness) => {
        const explicit = cpaState[item.id]?.status;
        if (explicit && explicit !== CPA_ITEM_STATUS.PENDING) return explicit;
        if (item.linkedTaxpayerItemIds.length > 0 && readiness.allReady) {
            return CPA_ITEM_STATUS.READY_TO_KEY;
        }
        return CPA_ITEM_STATUS.PENDING;
    };

    const matchesFilter = (item, readiness, effectiveStatus) => {
        if (localFilter === 'ready_to_key') return effectiveStatus === CPA_ITEM_STATUS.READY_TO_KEY;
        if (localFilter === 'entered_lacerte') return effectiveStatus === CPA_ITEM_STATUS.ENTERED_LACERTE;
        if (localFilter === 'reconciled') return effectiveStatus === CPA_ITEM_STATUS.RECONCILED;
        if (localFilter === 'blocked') return readiness.isBlocked;
        return true;
    };

    const expandAll = () => setCollapsedStages({});
    const collapseAll = () => {
        const next = {};
        CPA_LACERTE_STAGES.forEach((s) => {
            next[s.id] = true;
        });
        setCollapsedStages(next);
    };

    const filterChips = [
        { id: 'all', label: `All (${cpaStats.total})` },
        { id: 'ready_to_key', label: `Ready to Key (${cpaStats.readyToKey})` },
        { id: 'entered_lacerte', label: `In Lacerte (${cpaStats.enteredLacerte})` },
        { id: 'reconciled', label: `Reconciled (${cpaStats.reconciled})` },
        { id: 'blocked', label: `Blocked on Docs (${cpaStats.blocked})` },
    ];

    return (
        <div className="h-full w-full flex flex-col bg-[#070b14] text-white text-xs overflow-hidden select-none">
            {/* Header Toolbar */}
            <div className="p-2 px-3 border-b border-white/10 bg-[#0b1120] shrink-0 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-white text-xs">David Rumsey CPA</span>
                        <span className="text-[10px] text-purple-200 font-mono bg-purple-500/15 px-1.5 py-0.5 rounded border border-purple-500/30">
                            Intuit Lacerte 1040
                        </span>
                        <span className="text-[10px] text-blue-300 font-mono bg-blue-500/10 px-1.5 py-0.5 rounded border border-blue-500/20">
                            {activeYear}
                        </span>
                        {saving && (
                            <span className="text-[10px] text-violet-300 flex items-center gap-1">
                                <Loader2 className="size-2.5 animate-spin" />
                                <span>Syncing</span>
                            </span>
                        )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                        <div className="flex items-center bg-[#070b14] rounded border border-white/10 p-0.5 text-[10px]">
                            <button
                                type="button"
                                onClick={expandAll}
                                className="px-1.5 py-0.5 rounded hover:bg-white/10 text-white/60 hover:text-white transition"
                            >
                                Expand All
                            </button>
                            <span className="text-white/20">|</span>
                            <button
                                type="button"
                                onClick={collapseAll}
                                className="px-1.5 py-0.5 rounded hover:bg-white/10 text-white/60 hover:text-white transition"
                            >
                                Collapse All
                            </button>
                        </div>

                        <span
                            className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                                cpaStats.percent === 100
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                    : 'bg-purple-500/15 text-purple-200 border-purple-500/30'
                            }`}
                            title={`${cpaStats.completed} of ${cpaStats.total} Lacerte screens entered or reconciled`}
                        >
                            {cpaStats.completed}/{cpaStats.total} ({cpaStats.percent}%)
                        </span>
                    </div>
                </div>

                {/* Filter Chips */}
                <div className="flex items-center gap-1 flex-wrap">
                    {filterChips.map((chip) => {
                        const active = localFilter === chip.id;
                        return (
                            <button
                                key={chip.id}
                                type="button"
                                onClick={() => setLocalFilter(chip.id)}
                                className={`px-2 py-0.5 rounded border text-[10px] font-medium transition cursor-pointer ${
                                    active
                                        ? 'bg-purple-600/35 text-purple-100 border-purple-400/60'
                                        : 'bg-white/5 text-white/60 border-white/10 hover:text-white hover:bg-white/10'
                                }`}
                            >
                                {chip.label}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Stages List */}
            <div className="flex-1 overflow-y-auto p-3 space-y-3">
                {CPA_LACERTE_STAGES.map((stage) => {
                    const visibleItems = stage.items.filter((item) => {
                        const readiness = getLinkedTaxpayerReadiness(item, permState, annualState);
                        const eff = resolveEffectiveCpaStatus(item, readiness);
                        return matchesFilter(item, readiness, eff);
                    });
                    if (visibleItems.length === 0) return null;

                    const isCollapsed = Boolean(collapsedStages[stage.id]);
                    const doneInStage = stage.items.filter((it) => {
                        const r = getLinkedTaxpayerReadiness(it, permState, annualState);
                        const eff = resolveEffectiveCpaStatus(it, r);
                        return eff === CPA_ITEM_STATUS.ENTERED_LACERTE || eff === CPA_ITEM_STATUS.RECONCILED;
                    }).length;

                    return (
                        <div
                            key={stage.id}
                            className="rounded-lg border border-purple-500/25 bg-[#0d1323] overflow-hidden shadow-sm"
                        >
                            {/* Stage Header */}
                            <div
                                onClick={() => setCollapsedStages((prev) => ({ ...prev, [stage.id]: !prev[stage.id] }))}
                                className="py-2 px-3 bg-[#141b30] hover:bg-[#1a233d] border-b border-purple-500/20 flex items-center justify-between cursor-pointer transition select-none"
                            >
                                <div className="flex items-center gap-2 min-w-0">
                                    {isCollapsed ? (
                                        <ChevronRight className="size-3.5 text-white/40 shrink-0" />
                                    ) : (
                                        <ChevronDown className="size-3.5 text-white/40 shrink-0" />
                                    )}
                                    <div className="p-1 rounded bg-purple-500/20 text-purple-300 shrink-0">
                                        <stage.icon className="size-3.5" />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="font-bold text-xs text-white">{stage.title}</span>
                                            <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-purple-500/20 text-purple-200 border border-purple-500/30">
                                                {stage.badge}
                                            </span>
                                        </div>
                                        {!compact && (
                                            <p className="text-[10px] text-white/50 truncate">{stage.description}</p>
                                        )}
                                    </div>
                                </div>

                                <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                                        doneInStage === stage.items.length
                                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                            : 'bg-white/5 text-white/60 border border-white/10'
                                    }`}
                                >
                                    {doneInStage} / {stage.items.length}
                                </span>
                            </div>

                            {/* Stage Items */}
                            {!isCollapsed && (
                                <div className="divide-y divide-white/5 bg-[#090e1b]">
                                    {visibleItems.map((item) => {
                                        const readiness = getLinkedTaxpayerReadiness(item, permState, annualState);
                                        const effectiveStatus = resolveEffectiveCpaStatus(item, readiness);
                                        const statusMeta = CPA_STATUS_META[effectiveStatus];
                                        const isExpanded = Boolean(expandedDeps[item.id]);
                                        const isNodeHighlighted =
                                            item.connectedNodeId &&
                                            (activeConnectedNode === item.connectedNodeId ||
                                                hoveredConnectedNode === item.connectedNodeId);
                                        const isFocused = focusedScreenId === item.id;
                                        const savedNote = cpaState[item.id]?.note || '';
                                        const draftNote = noteDrafts[item.id] ?? savedNote;

                                        return (
                                            <div
                                                key={item.id}
                                                id={`lacerte-item-${item.id}`}
                                                onMouseEnter={() => {
                                                    if (item.connectedNodeId && setHoveredConnectedNode) {
                                                        setHoveredConnectedNode(item.connectedNodeId);
                                                    }
                                                }}
                                                onMouseLeave={() => {
                                                    if (item.connectedNodeId && setHoveredConnectedNode) {
                                                        setHoveredConnectedNode(null);
                                                    }
                                                }}
                                                className={`p-2.5 space-y-2 transition ${
                                                    isNodeHighlighted
                                                        ? 'bg-purple-950/35 ring-1 ring-violet-400'
                                                        : isFocused
                                                        ? 'bg-purple-950/40 ring-1 ring-purple-400'
                                                        : effectiveStatus === CPA_ITEM_STATUS.RECONCILED
                                                        ? 'bg-emerald-950/15'
                                                        : 'hover:bg-white/[0.02]'
                                                }`}
                                            >
                                                {/* Row Top: Screen + Title + Status Selector */}
                                                <div className="flex items-start justify-between gap-2 flex-wrap">
                                                    <div className="space-y-1 flex-1 min-w-[200px]">
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <span className="px-1.5 py-0.5 rounded bg-purple-600/25 border border-purple-400/40 text-purple-200 font-mono font-bold text-[10px]">
                                                                {item.screen}
                                                            </span>
                                                            <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-white/70 font-mono text-[10px]">
                                                                {item.formRef}
                                                            </span>
                                                            <span
                                                                className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${statusMeta.badgeClass}`}
                                                            >
                                                                {statusMeta.label}
                                                            </span>
                                                        </div>
                                                        <div className="font-semibold text-xs text-white">
                                                            {item.label}
                                                        </div>
                                                        <p className="text-[11px] text-white/55 leading-relaxed">
                                                            {item.subtext}
                                                        </p>
                                                    </div>

                                                    {/* CPA Status Action Selector */}
                                                    <div className="flex items-center gap-1 shrink-0 flex-wrap">
                                                        {[
                                                            { id: CPA_ITEM_STATUS.PENDING, label: 'Wait' },
                                                            { id: CPA_ITEM_STATUS.READY_TO_KEY, label: 'Ready' },
                                                            { id: CPA_ITEM_STATUS.ENTERED_LACERTE, label: 'In Lacerte' },
                                                            { id: CPA_ITEM_STATUS.RECONCILED, label: 'Reconciled' },
                                                        ].map((opt) => {
                                                            const isSelected = effectiveStatus === opt.id;
                                                            return (
                                                                <button
                                                                    key={opt.id}
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setCpaItemState(item.id, { status: opt.id })
                                                                    }
                                                                    className={`px-2 py-1 rounded text-[10px] font-semibold border transition cursor-pointer ${
                                                                        isSelected
                                                                            ? opt.id === CPA_ITEM_STATUS.RECONCILED
                                                                                ? 'bg-emerald-600 text-white border-emerald-400'
                                                                                : opt.id === CPA_ITEM_STATUS.ENTERED_LACERTE
                                                                                ? 'bg-purple-600 text-white border-purple-400'
                                                                                : opt.id === CPA_ITEM_STATUS.READY_TO_KEY
                                                                                ? 'bg-amber-600 text-white border-amber-400'
                                                                                : 'bg-slate-700 text-white border-slate-500'
                                                                            : 'bg-white/5 text-white/55 border-white/10 hover:text-white hover:bg-white/10'
                                                                    }`}
                                                                >
                                                                    {opt.label}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                </div>

                                                {/* Row Middle: Linked Taxpayer Readiness + Workbench Trace */}
                                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        {readiness.total > 0 ? (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    setExpandedDeps((prev) => ({
                                                                        ...prev,
                                                                        [item.id]: !prev[item.id],
                                                                    }))
                                                                }
                                                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[10px] font-semibold transition cursor-pointer ${
                                                                    readiness.allReady
                                                                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                                                                        : 'bg-amber-500/15 text-amber-300 border-amber-500/35 hover:bg-amber-500/25'
                                                                }`}
                                                            >
                                                                {readiness.allReady ? (
                                                                    <ShieldCheck className="size-3 text-emerald-400" />
                                                                ) : (
                                                                    <AlertTriangle className="size-3 text-amber-400" />
                                                                )}
                                                                <span>
                                                                    Taxpayer Docs: {readiness.ready}/{readiness.total}{' '}
                                                                    Ready
                                                                </span>
                                                                {isExpanded ? (
                                                                    <ChevronDown className="size-3" />
                                                                ) : (
                                                                    <ChevronRight className="size-3" />
                                                                )}
                                                            </button>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/5 text-white/50 border border-white/10 text-[10px]">
                                                                <FileCheck2 className="size-3 text-purple-300" />
                                                                <span>CPA Internal Lacerte Step</span>
                                                            </span>
                                                        )}

                                                        {item.connectedNodeId && setActiveConnectedNode && (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    setActiveConnectedNode(
                                                                        activeConnectedNode === item.connectedNodeId
                                                                            ? null
                                                                            : item.connectedNodeId
                                                                    )
                                                                }
                                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-500/15 hover:bg-violet-500/25 text-violet-200 border border-violet-500/30 text-[10px] font-mono transition cursor-pointer"
                                                            >
                                                                <Link2 className="size-2.5" />
                                                                <span>3-Panel Trace</span>
                                                            </button>
                                                        )}

                                                        {onOpenWorkbench && (
                                                            <button
                                                                type="button"
                                                                onClick={() => onOpenWorkbench(item)}
                                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-500/15 hover:bg-blue-500/25 text-blue-200 border border-blue-500/30 text-[10px] font-medium transition cursor-pointer"
                                                            >
                                                                <span>Open 1040 Workbench</span>
                                                                <ArrowUpRight className="size-2.5" />
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>

                                                {/* Expandable Linked Taxpayer Items */}
                                                {isExpanded && readiness.total > 0 && (
                                                    <div className="p-2 rounded border border-white/10 bg-[#050811] space-y-1.5">
                                                        <div className="text-[10px] font-semibold text-white/60 uppercase tracking-wide">
                                                            Linked Taxpayer Prep Items ({readiness.ready}/
                                                            {readiness.total} Ready)
                                                        </div>
                                                        <div className="space-y-1">
                                                            {[...readiness.missingItems, ...readiness.readyItems].map(
                                                                (tpItem) => {
                                                                    const isReady = readiness.readyItems.some(
                                                                        (r) => r.id === tpItem.id
                                                                    );
                                                                    const doc = getAttachedDocForTaxpayerItem(tpItem);
                                                                    return (
                                                                        <div
                                                                            key={tpItem.id}
                                                                            className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white/[0.03] border border-white/5"
                                                                        >
                                                                            <div className="flex items-center gap-1.5 min-w-0">
                                                                                {isReady ? (
                                                                                    <CheckCircle2 className="size-3 text-emerald-400 shrink-0" />
                                                                                ) : (
                                                                                    <AlertTriangle className="size-3 text-amber-400 shrink-0" />
                                                                                )}
                                                                                <span className="font-mono text-blue-300 text-[10px] shrink-0">
                                                                                    [{tpItem.num}]
                                                                                </span>
                                                                                <span className="text-[11px] text-white/85 truncate">
                                                                                    {tpItem.label}
                                                                                </span>
                                                                            </div>

                                                                            <div className="flex items-center gap-1.5 shrink-0">
                                                                                {doc && onViewDocument && (
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={() => onViewDocument(doc)}
                                                                                        className="px-1.5 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 text-[10px] flex items-center gap-1"
                                                                                    >
                                                                                        <Eye className="size-2.5" />
                                                                                        <span>Doc</span>
                                                                                    </button>
                                                                                )}
                                                                                {onJumpToTaxpayerItem && (
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={() =>
                                                                                            onJumpToTaxpayerItem(tpItem.id)
                                                                                        }
                                                                                        className="px-1.5 py-0.5 rounded bg-blue-500/15 hover:bg-blue-500/25 text-blue-200 border border-blue-500/30 text-[10px] flex items-center gap-0.5"
                                                                                    >
                                                                                        <span>Taxpayer</span>
                                                                                        <ArrowUpRight className="size-2.5" />
                                                                                    </button>
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    );
                                                                }
                                                            )}
                                                        </div>
                                                    </div>
                                                )}

                                                {/* Inline CPA Lacerte Note */}
                                                <div className="flex items-center gap-1.5">
                                                    <MessageSquare className="size-3 text-white/35 shrink-0" />
                                                    <input
                                                        type="text"
                                                        value={draftNote}
                                                        onChange={(e) => {
                                                            const val = e.target.value;
                                                            setNoteDrafts((prev) => ({ ...prev, [item.id]: val }));
                                                        }}
                                                        onBlur={() => {
                                                            if (draftNote !== savedNote) {
                                                                setCpaItemState(
                                                                    item.id,
                                                                    { note: draftNote },
                                                                    { immediate: true }
                                                                );
                                                            }
                                                        }}
                                                        onKeyDown={(e) => {
                                                            if (e.key === 'Enter') {
                                                                e.currentTarget.blur();
                                                            }
                                                        }}
                                                        placeholder="David / Lacerte note (e.g. Sch C ties, waiting on 1098)..."
                                                        className="w-full bg-[#060913] border border-white/10 focus:border-purple-400 rounded px-2 py-1 text-[11px] text-white/85 placeholder:text-white/30 outline-none"
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
