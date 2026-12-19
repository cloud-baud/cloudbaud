import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    ExternalLink,
    AlertTriangle,
    CheckCircle2,
    RotateCcw,
    ChevronDown,
    ChevronRight,
    CheckSquare,
    Square,
    ShieldCheck,
    Calendar,
    Upload,
    Eye,
    Lock,
    Sparkles,
    Cpu,
    Send,
    Check,
    Loader2,
    ArrowRightCircle,
    Link2,
    MessageSquare,
} from 'lucide-react';
import { useViewAs } from '../ViewAsContext';
import { extractDocumentValues, getNamedCell, CONNECTED_TAX_NODES } from '../data/taxNamedRanges';
import { TAX_DRIVE_FOLDER_URL } from '@/shared/lib/appConfig';
import {
    TAXPAYER_ANNUAL_SECTIONS,
    TAXPAYER_PERMANENT_SECTION,
    WORKFLOW_STATUS,
    WORKFLOW_STATUS_META,
    WORKFLOW_STATUS_ORDER,
} from '../data/taxChecklistsModel';
import { useTaxChecklists } from '../hooks/useTaxChecklists';

export const PERMANENT_PROFILE_CHECKLIST = TAXPAYER_PERMANENT_SECTION;
export const ANNUAL_TAX_CHECKLIST = TAXPAYER_ANNUAL_SECTIONS;

const GDRIVE_URL = TAX_DRIVE_FOLDER_URL;

export default function TaxChecklist({
    year = 2022,
    onViewDocument,
    onTriggerUpload,
    onTransferValue,
    availableDocs = [],
    activeConnectedNode,
    setActiveConnectedNode,
    hoveredConnectedNode,
    setHoveredConnectedNode,
    statusFilter: externalFilter = 'all',
    focusedItemId = null,
    compact = false,
}) {
    const activeYear = String(year);
    const { activePersona, isViewingAs } = useViewAs();
    const isSecurityTrimmed = isViewingAs && activePersona?.role?.includes('CPA');
    const scrollContainerRef = useRef(null);

    const {
        notesMap,
        saving,
        getItemStatus,
        setItemStatus,
        toggleItemCheck,
        setItemNote,
        resetYearChecklists,
        stats,
    } = useTaxChecklists(activeYear);

    const [localFilter, setLocalFilter] = useState(externalFilter || 'all');
    useEffect(() => {
        setLocalFilter(externalFilter || 'all');
    }, [externalFilter]);

    const [expandedExtracts, setExpandedExtracts] = useState({});
    const [extractingMap, setExtractingMap] = useState({});
    const [openNotes, setOpenNotes] = useState({});
    const [noteDrafts, setNoteDrafts] = useState({});

    useEffect(() => {
        setNoteDrafts(notesMap || {});
    }, [notesMap, activeYear]);

    const [transferredMap, setTransferredMap] = useState(() => {
        try {
            const saved = localStorage.getItem(`tax_transferred_cells_${year}`);
            return saved ? JSON.parse(saved) : {};
        } catch {
            return {};
        }
    });

    useEffect(() => {
        try {
            const saved = localStorage.getItem(`tax_transferred_cells_${activeYear}`);
            setTransferredMap(saved ? JSON.parse(saved) : {});
        } catch {
            setTransferredMap({});
        }
    }, [activeYear]);

    const [transferToast, setTransferToast] = useState(null);
    const [customFieldValues, setCustomFieldValues] = useState({});
    const [confirmingReset, setConfirmingReset] = useState(false);

    const [collapsedSections, setCollapsedSections] = useState(() => {
        try {
            const saved = localStorage.getItem('tax_checklist_collapsed_sections');
            return saved ? JSON.parse(saved) : {};
        } catch {
            return {};
        }
    });

    useEffect(() => {
        if (activeConnectedNode) {
            const node = CONNECTED_TAX_NODES[activeConnectedNode];
            if (node?.checklistSectionId) {
                setCollapsedSections((prev) => ({
                    ...prev,
                    [node.checklistSectionId]: false,
                }));
            }
        }
    }, [activeConnectedNode]);

    useEffect(() => {
        if (!focusedItemId) return;
        const inPerm = TAXPAYER_PERMANENT_SECTION.items.some((i) => i.id === focusedItemId);
        const secId = inPerm
            ? TAXPAYER_PERMANENT_SECTION.id
            : TAXPAYER_ANNUAL_SECTIONS.find((s) => s.items.some((i) => i.id === focusedItemId))?.id;
        if (secId) {
            setCollapsedSections((prev) => ({ ...prev, [secId]: false }));
        }
        const timer = setTimeout(() => {
            const el = document.getElementById(`checklist-item-${focusedItemId}`);
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 120);
        return () => clearTimeout(timer);
    }, [focusedItemId]);

    const [lastActiveSectionId, setLastActiveSectionId] = useState(() => {
        try {
            return localStorage.getItem('tax_checklist_last_active_section') || null;
        } catch {
            return null;
        }
    });

    useEffect(() => {
        setConfirmingReset(false);
    }, [activeYear]);

    useEffect(() => {
        try {
            localStorage.setItem('tax_checklist_collapsed_sections', JSON.stringify(collapsedSections));
        } catch (err) {
            console.debug('Failed to save collapsed sections:', err);
        }
    }, [collapsedSections]);

    useEffect(() => {
        if (lastActiveSectionId && !focusedItemId) {
            const timer = setTimeout(() => {
                const el = document.getElementById(`checklist-sec-${lastActiveSectionId}`);
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }, 120);
            return () => clearTimeout(timer);
        }
    }, [lastActiveSectionId, activeYear, focusedItemId]);

    const markLastActiveSection = (sectionId) => {
        if (!sectionId) return;
        setLastActiveSectionId(sectionId);
        try {
            localStorage.setItem('tax_checklist_last_active_section', sectionId);
        } catch {
            // Ignore storage errors
        }
    };

    const toggleSectionCollapse = (sectionId) => {
        markLastActiveSection(sectionId);
        setCollapsedSections((prev) => ({ ...prev, [sectionId]: !prev[sectionId] }));
    };

    const expandAllSections = () => setCollapsedSections({});

    const collapseAllSections = () => {
        const allSecIds = [TAXPAYER_PERMANENT_SECTION.id, ...TAXPAYER_ANNUAL_SECTIONS.map((s) => s.id)];
        const next = {};
        allSecIds.forEach((id) => {
            next[id] = true;
        });
        setCollapsedSections(next);
    };

    const matchesFilter = (item, isPermanent) => {
        const status = getItemStatus(item.id, isPermanent);
        if (localFilter === 'taxpayer' || localFilter === 'missing') {
            return status === WORKFLOW_STATUS.MISSING;
        }
        if (localFilter === 'cpa' || localFilter === 'ready_for_cpa') {
            return status === WORKFLOW_STATUS.READY_FOR_CPA || status === WORKFLOW_STATUS.ENTERED_BY_CPA;
        }
        if (localFilter === 'reconciled') {
            return status === WORKFLOW_STATUS.RECONCILED;
        }
        return true;
    };

    const permItemsFiltered = useMemo(
        () => TAXPAYER_PERMANENT_SECTION.items.filter((it) => matchesFilter(it, true)),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [localFilter, getItemStatus]
    );

    const permCompletedCount = useMemo(
        () =>
            TAXPAYER_PERMANENT_SECTION.items.filter((it) => getItemStatus(it.id, true) !== WORKFLOW_STATUS.MISSING)
                .length,
        [getItemStatus]
    );
    const permTotalCount = TAXPAYER_PERMANENT_SECTION.items.length;

    const handleToggleExtract = (e, item) => {
        e?.stopPropagation();
        const itemId = item.id;
        if (expandedExtracts[itemId]) {
            setExpandedExtracts((prev) => ({ ...prev, [itemId]: false }));
            return;
        }
        setExtractingMap((prev) => ({ ...prev, [itemId]: true }));
        setTimeout(() => {
            setExtractingMap((prev) => ({ ...prev, [itemId]: false }));
            setExpandedExtracts((prev) => ({ ...prev, [itemId]: true }));
        }, 250);
    };

    const handleTransfer = (e, field, item, attachedDoc) => {
        e?.stopPropagation();
        const extraction = extractDocumentValues(item, attachedDoc, activeYear);
        const targetField = field || extraction.fields.find((f) => f.isPrimary) || extraction.fields[0];
        if (!targetField) return;

        const targetNamedCell = targetField.targetNamedCell || getNamedCell('W2_WAGES', activeYear);
        const amount = targetField.value;
        const targetAccount = targetField.targetAccount || 'W2 Wages';

        onTransferValue?.({
            namedCell: targetNamedCell,
            targetAccount,
            amount,
            year: Number(activeYear),
            docName: attachedDoc?.name || item.label,
            label: targetField.label,
        });

        if (getItemStatus(item.id, false) === WORKFLOW_STATUS.MISSING) {
            setItemStatus(item.id, WORKFLOW_STATUS.READY_FOR_CPA, { isPermanent: false });
        }

        const fieldKey = field?.key || targetField.key || 'primary';
        const formattedAmount =
            targetField.formatted || `$${amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
        const updated = {
            ...transferredMap,
            [item.id]: {
                namedCell: targetNamedCell,
                amount: formattedAmount,
                rawValue: amount,
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            },
            [`${item.id}_${fieldKey}`]: {
                namedCell: targetNamedCell,
                amount: formattedAmount,
                rawValue: amount,
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            },
        };
        setTransferredMap(updated);
        try {
            localStorage.setItem(`tax_transferred_cells_${activeYear}`, JSON.stringify(updated));
        } catch {
            // Ignore storage errors
        }

        setTransferToast(`Transferred ${formattedAmount} ➔ [${targetNamedCell}] • Ready for CPA Review`);
        setTimeout(() => setTransferToast(null), 4500);
    };

    const getAttachedDoc = (item) => {
        if (!availableDocs || availableDocs.length === 0) return null;
        if (item.docMatch) {
            return availableDocs.find((d) => d.name?.toLowerCase().includes(item.docMatch.toLowerCase())) || null;
        }
        return availableDocs.find((d) => d.name?.toLowerCase().includes(item.id.toLowerCase())) || null;
    };

    const filterChips = [
        { id: 'all', label: `All (${stats.total})` },
        { id: 'taxpayer', label: `My Action / Missing (${stats.taxpayerPending})` },
        { id: 'cpa', label: `With David / CPA (${stats.withCpa})` },
        { id: 'reconciled', label: `Reconciled (${stats.reconciled})` },
    ];

    const renderStatusSelector = (item, isPermanent) => {
        const currentStatus = getItemStatus(item.id, isPermanent);
        return (
            <div
                className="flex items-center bg-[#060a14] rounded border border-white/10 p-0.5 shrink-0"
                onClick={(e) => e.stopPropagation()}
            >
                {WORKFLOW_STATUS_ORDER.map((statusId) => {
                    const meta = WORKFLOW_STATUS_META[statusId];
                    const selected = currentStatus === statusId;
                    return (
                        <button
                            key={statusId}
                            type="button"
                            onClick={() => setItemStatus(item.id, statusId, { isPermanent })}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition cursor-pointer ${
                                selected
                                    ? statusId === WORKFLOW_STATUS.RECONCILED
                                        ? 'bg-emerald-600 text-white'
                                        : statusId === WORKFLOW_STATUS.ENTERED_BY_CPA
                                        ? 'bg-purple-600 text-white'
                                        : statusId === WORKFLOW_STATUS.READY_FOR_CPA
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-slate-700 text-white'
                                    : 'text-white/45 hover:text-white'
                            }`}
                            title={`${meta.label} (${meta.owner})`}
                        >
                            {meta.shortLabel}
                        </button>
                    );
                })}
            </div>
        );
    };

    const renderItemNote = (item) => {
        const savedNote = notesMap?.[item.id] || '';
        const isOpen = Boolean(openNotes[item.id] || savedNote);
        if (!isOpen) return null;
        const draft = noteDrafts[item.id] ?? savedNote;
        return (
            <div className="flex items-center gap-1.5 pt-1" onClick={(e) => e.stopPropagation()}>
                <MessageSquare className="size-3 text-white/35 shrink-0" />
                <input
                    type="text"
                    value={draft}
                    onChange={(e) => {
                        const val = e.target.value;
                        setNoteDrafts((prev) => ({ ...prev, [item.id]: val }));
                    }}
                    onBlur={() => {
                        if (draft !== savedNote) {
                            setItemNote(item.id, draft, { immediate: true });
                        }
                    }}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                    }}
                    placeholder="Note for David Rumsey CPA or household..."
                    className="w-full bg-[#060913] border border-white/10 focus:border-blue-400 rounded px-2 py-1 text-[11px] text-white/85 placeholder:text-white/30 outline-none"
                />
            </div>
        );
    };

    return (
        <div className="h-full w-full flex flex-col bg-[#070b14] text-white text-xs overflow-hidden select-none relative">
            {transferToast && (
                <div className="absolute top-11 left-3 right-3 z-50 bg-emerald-600/95 text-white px-3 py-2 rounded-lg shadow-2xl flex items-center justify-between gap-2 border border-emerald-400/40 text-xs font-semibold">
                    <div className="flex items-center gap-2">
                        <CheckCircle2 className="size-4 text-emerald-200 shrink-0" />
                        <span>{transferToast}</span>
                    </div>
                    <span className="text-[10px] bg-black/20 px-2 py-0.5 rounded text-white/90 font-mono">
                        Worksheet Updated
                    </span>
                </div>
            )}

            {/* Toolbar */}
            <div className="p-2 px-3 border-b border-white/10 bg-[#0b1120] shrink-0 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                        <span className="font-bold text-white text-xs">Tax Preparation Checklist</span>
                        <span className="text-[10px] text-blue-300 font-mono bg-blue-500/10 px-1.5 py-0.5 rounded border border-blue-500/20">
                            {activeYear}
                        </span>
                        {saving && (
                            <span className="text-[10px] text-violet-300 flex items-center gap-1">
                                <Loader2 className="size-2.5 animate-spin" />
                                <span>Syncing</span>
                            </span>
                        )}
                        {isSecurityTrimmed && (
                            <span
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/30 text-[10px] font-semibold"
                                title="Security Trimming Active: PII and sensitive taxpayer identifiers masked"
                            >
                                <Lock className="size-2.5" />
                                <span>Security Trimmed</span>
                            </span>
                        )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                        <div className="flex items-center bg-[#070b14] rounded border border-white/10 p-0.5 text-[10px]">
                            <button
                                type="button"
                                onClick={expandAllSections}
                                className="px-1.5 py-0.5 rounded hover:bg-white/10 text-white/60 hover:text-white transition"
                            >
                                Expand All
                            </button>
                            <span className="text-white/20">|</span>
                            <button
                                type="button"
                                onClick={collapseAllSections}
                                className="px-1.5 py-0.5 rounded hover:bg-white/10 text-white/60 hover:text-white transition"
                            >
                                Collapse All
                            </button>
                        </div>

                        {confirmingReset ? (
                            <div className="flex items-center gap-1 bg-red-950/60 border border-red-500/40 rounded px-1.5 py-0.5 text-[10px]">
                                <span className="text-red-200 whitespace-nowrap">Reset {activeYear}?</span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        resetYearChecklists();
                                        setConfirmingReset(false);
                                    }}
                                    className="px-1.5 py-0.2 rounded bg-red-600 hover:bg-red-500 text-white font-semibold transition"
                                >
                                    Confirm
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setConfirmingReset(false)}
                                    className="px-1.5 py-0.2 rounded bg-white/10 hover:bg-white/20 text-white/80 transition"
                                >
                                    Cancel
                                </button>
                            </div>
                        ) : (
                            <button
                                type="button"
                                onClick={() => setConfirmingReset(true)}
                                title={`Reset ${activeYear} checklist items`}
                                className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-white/40 hover:text-red-400 text-[10px] flex items-center gap-1 transition"
                            >
                                <RotateCcw className="size-2.5" />
                                <span className="hidden sm:inline">Reset</span>
                            </button>
                        )}

                        <span
                            className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                                stats.percent === 100
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                    : 'bg-blue-500/10 text-blue-300 border-blue-500/20'
                            }`}
                        >
                            {stats.completed}/{stats.total} ({stats.percent}%)
                        </span>

                        {GDRIVE_URL && (
                            <a
                                href={GDRIVE_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1 px-2 rounded bg-blue-600 hover:bg-blue-500 text-white transition shadow-sm flex items-center gap-1 text-[10px] font-semibold"
                                title="Open Shared CPA Google Drive Folder"
                            >
                                <ExternalLink className="size-3" />
                                <span className="hidden sm:inline">GDrive</span>
                            </a>
                        )}
                    </div>
                </div>

                {/* Filter Chips */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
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
                                            ? 'bg-blue-600/30 text-blue-200 border-blue-400/60'
                                            : 'bg-white/5 text-white/60 border-white/10 hover:text-white hover:bg-white/10'
                                    }`}
                                >
                                    {chip.label}
                                </button>
                            );
                        })}
                    </div>

                    {!compact && (
                        <div className="flex items-center gap-2 text-[10px] text-white/60">
                            <span className="text-blue-300">Ready: {stats.readyForCpa}</span>
                            <span>•</span>
                            <span className="text-purple-300">Entered: {stats.enteredByCpa}</span>
                            <span>•</span>
                            <span className="text-emerald-300">Reconciled: {stats.reconciled}</span>
                        </div>
                    )}
                </div>
            </div>

            {/* Checklist Scroll Area */}
            <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-3 space-y-3">
                {/* SECTION 1: PERMANENT HOUSEHOLD PROFILE */}
                {permItemsFiltered.length > 0 && (
                    <div
                        id={`checklist-sec-${TAXPAYER_PERMANENT_SECTION.id}`}
                        className="rounded-lg border-2 border-emerald-500/30 bg-[#0c1626] overflow-hidden shadow-sm transition scroll-mt-4"
                    >
                        <div
                            onClick={() => toggleSectionCollapse(TAXPAYER_PERMANENT_SECTION.id)}
                            className="py-2 px-3 bg-[#102038] border-b border-emerald-500/20 flex items-center justify-between cursor-pointer hover:bg-[#142848] transition select-none"
                        >
                            <div className="flex items-center gap-2">
                                {collapsedSections[TAXPAYER_PERMANENT_SECTION.id] ? (
                                    <ChevronRight className="size-3.5 text-white/40" />
                                ) : (
                                    <ChevronDown className="size-3.5 text-white/40" />
                                )}
                                <div className="p-1 rounded bg-emerald-500/20 text-emerald-400">
                                    <ShieldCheck className="size-3.5" />
                                </div>
                                <div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="font-bold text-xs text-white">
                                            {TAXPAYER_PERMANENT_SECTION.title}
                                        </span>
                                        <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold">
                                            Permanent (Collect Once)
                                        </span>
                                    </div>
                                    <span className="text-[10px] text-white/50">
                                        {TAXPAYER_PERMANENT_SECTION.description}
                                    </span>
                                </div>
                            </div>

                            <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                                    permCompletedCount === permTotalCount
                                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                        : 'bg-white/5 text-white/60 border border-white/10'
                                }`}
                            >
                                {permCompletedCount} / {permTotalCount}
                            </span>
                        </div>

                        {!collapsedSections[TAXPAYER_PERMANENT_SECTION.id] && (
                            <div className="p-1 divide-y divide-white/5 bg-[#08101e]">
                                {permItemsFiltered.map((item) => {
                                    const status = getItemStatus(item.id, true);
                                    const isChecked = status !== WORKFLOW_STATUS.MISSING;
                                    const attachedDoc = getAttachedDoc(item);
                                    const isFocused = focusedItemId === item.id;

                                    return (
                                        <div
                                            key={item.id}
                                            id={`checklist-item-${item.id}`}
                                            onClick={() => {
                                                markLastActiveSection(TAXPAYER_PERMANENT_SECTION.id);
                                                toggleItemCheck(item.id, { isPermanent: true });
                                            }}
                                            className={`flex items-start gap-2.5 p-2 rounded cursor-pointer transition ${
                                                isFocused
                                                    ? 'bg-purple-950/40 ring-1 ring-violet-400'
                                                    : isChecked
                                                    ? 'bg-emerald-950/15 text-white'
                                                    : 'hover:bg-white/5 text-white'
                                            }`}
                                        >
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    markLastActiveSection(TAXPAYER_PERMANENT_SECTION.id);
                                                    toggleItemCheck(item.id, { isPermanent: true });
                                                }}
                                                className="mt-0.5 text-slate-400 hover:text-white transition shrink-0"
                                            >
                                                {isChecked ? (
                                                    <CheckSquare className="size-4 text-emerald-400" />
                                                ) : (
                                                    <Square className="size-4 text-white/30 hover:text-white/60" />
                                                )}
                                            </button>

                                            <div className="space-y-1 flex-1 min-w-0">
                                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <span className="font-mono text-emerald-400 font-bold text-[11px]">
                                                            [{item.num}]
                                                        </span>
                                                        <span className="font-semibold text-xs text-white">
                                                            {item.label}
                                                        </span>
                                                        {item.formRef && (
                                                            <span className="px-1.5 py-0.2 rounded bg-white/5 border border-white/10 text-white/65 font-mono text-[10px]">
                                                                {item.formRef}
                                                            </span>
                                                        )}
                                                        {item.isSensitive && isSecurityTrimmed && (
                                                            <span className="inline-flex items-center gap-1 px-1 py-0.2 rounded text-[10px] bg-purple-500/20 text-purple-300 border border-purple-500/30">
                                                                <Lock className="size-2" />
                                                                <span>Masked PII</span>
                                                            </span>
                                                        )}
                                                    </div>

                                                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                                                        {renderStatusSelector(item, true)}
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setOpenNotes((prev) => ({
                                                                    ...prev,
                                                                    [item.id]: !prev[item.id],
                                                                }));
                                                            }}
                                                            className="p-1 rounded bg-white/5 hover:bg-white/10 text-white/50 hover:text-white border border-white/10"
                                                            title="Add / edit note"
                                                        >
                                                            <MessageSquare className="size-2.5" />
                                                        </button>
                                                        {attachedDoc ? (
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    markLastActiveSection(TAXPAYER_PERMANENT_SECTION.id);
                                                                    onViewDocument?.(attachedDoc);
                                                                }}
                                                                className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold flex items-center gap-1 transition"
                                                                title={`View ${attachedDoc.name}`}
                                                            >
                                                                <Eye className="size-2.5" />
                                                                <span>View Doc</span>
                                                            </button>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    markLastActiveSection(TAXPAYER_PERMANENT_SECTION.id);
                                                                    onTriggerUpload?.(item);
                                                                }}
                                                                className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-white/60 hover:text-white border border-white/10 text-[10px] flex items-center gap-1 transition"
                                                                title="Attach document"
                                                            >
                                                                <Upload className="size-2.5 text-blue-400" />
                                                                <span>Attach</span>
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>

                                                <p className="text-[11px] text-white/50 leading-relaxed">
                                                    {item.subtext}
                                                </p>
                                                {renderItemNote(item)}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}

                {/* SECTIONS 2-9: ANNUAL TAX YEAR CHECKLIST */}
                <div className="pt-1 pb-0.5 flex items-center gap-2 text-white/40">
                    <Calendar className="size-3.5 text-blue-400" />
                    <span className="text-[11px] font-bold text-blue-300">
                        Annual Tax Return Checklist for {activeYear}
                    </span>
                    <div className="h-px bg-white/10 flex-1" />
                </div>

                {TAXPAYER_ANNUAL_SECTIONS.map((section) => {
                    const filteredItems = section.items.filter((it) => matchesFilter(it, false));
                    if (filteredItems.length === 0) return null;

                    const isCollapsed = collapsedSections[section.id];
                    const secCheckedCount = section.items.filter(
                        (it) => getItemStatus(it.id, false) !== WORKFLOW_STATUS.MISSING
                    ).length;
                    const secTotal = section.items.length;
                    const secAllDone = secCheckedCount === secTotal;
                    const isRealEstate = section.id.startsWith('rentals');
                    const isAction = Boolean(section.isActionSection);

                    return (
                        <div
                            key={section.id}
                            id={`checklist-sec-${section.id}`}
                            className={`rounded-lg border overflow-hidden shadow-sm transition scroll-mt-4 ${
                                isAction
                                    ? 'border-purple-500/35 bg-[#120e24]'
                                    : isRealEstate
                                    ? 'border-blue-500/30 bg-[#0d1629]'
                                    : 'border-white/10 bg-[#0e1424]'
                            }`}
                        >
                            <div
                                onClick={() => toggleSectionCollapse(section.id)}
                                className={`py-2 px-3 border-b flex items-center justify-between cursor-pointer transition select-none ${
                                    isAction
                                        ? 'bg-[#1a1333] hover:bg-[#231945] border-purple-500/30'
                                        : isRealEstate
                                        ? 'bg-[#14223d] hover:bg-[#1a2c50] border-blue-500/30'
                                        : 'bg-[#131b2e] hover:bg-[#18233c] border-white/10'
                                }`}
                            >
                                <div className="flex items-center gap-2">
                                    {isCollapsed ? (
                                        <ChevronRight className="size-3.5 text-white/40" />
                                    ) : (
                                        <ChevronDown className="size-3.5 text-white/40" />
                                    )}
                                    <div
                                        className={`p-1 rounded ${
                                            isAction
                                                ? 'bg-purple-500/20 text-purple-300'
                                                : isRealEstate
                                                ? 'bg-blue-500/20 text-blue-300'
                                                : 'bg-white/5 text-blue-400'
                                        }`}
                                    >
                                        <section.icon className="size-3.5" />
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="font-semibold text-xs text-white">{section.title}</span>
                                            {section.badge && (
                                                <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                                                    {section.badge}
                                                </span>
                                            )}
                                        </div>
                                        <span className="text-[10px] text-white/40 font-mono">
                                            {activeYear}/{section.folder}
                                        </span>
                                    </div>
                                </div>

                                <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                                        secAllDone
                                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                            : 'bg-white/5 text-white/60 border border-white/10'
                                    }`}
                                >
                                    {secCheckedCount} / {secTotal}
                                </span>
                            </div>

                            {!isCollapsed && (
                                <div className="p-1 divide-y divide-white/5 bg-[#0a0f1c]">
                                    {filteredItems.map((item) => {
                                        const status = getItemStatus(item.id, false);
                                        const isChecked = status !== WORKFLOW_STATUS.MISSING;
                                        const attachedDoc = getAttachedDoc(item);
                                        const activeNode = CONNECTED_TAX_NODES[activeConnectedNode];
                                        const hoveredNode = CONNECTED_TAX_NODES[hoveredConnectedNode];
                                        const isItemConnected =
                                            activeNode &&
                                            (activeNode.checklistId === item.id ||
                                                (activeNode.id === 'w2_income' &&
                                                    (item.id === 'w2_jishnu_deepika' || item.num === '2.1')));
                                        const isItemHoverConnected =
                                            hoveredNode &&
                                            (hoveredNode.checklistId === item.id ||
                                                (hoveredNode.id === 'w2_income' &&
                                                    (item.id === 'w2_jishnu_deepika' || item.num === '2.1')));
                                        const isNodeHighlighted = isItemConnected || isItemHoverConnected;
                                        const nodeForBadge = activeNode || hoveredNode;
                                        const isFocused = focusedItemId === item.id;

                                        return (
                                            <div
                                                key={item.id}
                                                id={`checklist-item-${item.id}`}
                                                onClick={() => {
                                                    markLastActiveSection(section.id);
                                                    toggleItemCheck(item.id, { isPermanent: false });
                                                    const matched = Object.values(CONNECTED_TAX_NODES).find(
                                                        (n) =>
                                                            n.checklistId === item.id ||
                                                            (n.id === 'w2_income' &&
                                                                (item.id === 'w2_jishnu_deepika' || item.num === '2.1'))
                                                    );
                                                    if (matched && setActiveConnectedNode) {
                                                        setActiveConnectedNode(matched.id);
                                                    }
                                                }}
                                                onMouseEnter={() => {
                                                    const matched = Object.values(CONNECTED_TAX_NODES).find(
                                                        (n) =>
                                                            n.checklistId === item.id ||
                                                            (n.id === 'w2_income' &&
                                                                (item.id === 'w2_jishnu_deepika' || item.num === '2.1'))
                                                    );
                                                    if (matched && setHoveredConnectedNode) {
                                                        setHoveredConnectedNode(matched.id);
                                                    }
                                                }}
                                                onMouseLeave={() => {
                                                    setHoveredConnectedNode?.(null);
                                                }}
                                                className={`flex items-start gap-2.5 p-2 rounded cursor-pointer transition relative ${
                                                    isNodeHighlighted
                                                        ? 'bg-purple-950/40 ring-2 ring-violet-400 border-2 border-violet-400 text-white shadow-[0_0_20px_rgba(124,58,237,0.4)] z-10'
                                                        : isFocused
                                                        ? 'bg-purple-950/40 ring-1 ring-violet-400'
                                                        : isChecked
                                                        ? 'bg-emerald-950/15 text-white'
                                                        : 'hover:bg-white/5 text-white'
                                                }`}
                                            >
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        markLastActiveSection(section.id);
                                                        toggleItemCheck(item.id, { isPermanent: false });
                                                    }}
                                                    className="mt-0.5 text-slate-400 hover:text-white transition shrink-0"
                                                >
                                                    {isChecked ? (
                                                        <CheckSquare className="size-4 text-emerald-400" />
                                                    ) : (
                                                        <Square className="size-4 text-white/30 hover:text-white/60" />
                                                    )}
                                                </button>

                                                <div className="space-y-1.5 flex-1 min-w-0">
                                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <span className="font-mono text-blue-400 font-bold text-[11px]">
                                                                [{item.num}]
                                                            </span>
                                                            <span
                                                                className={`font-semibold text-xs ${
                                                                    isNodeHighlighted ? 'text-violet-200 font-bold' : 'text-white'
                                                                }`}
                                                            >
                                                                {item.label}
                                                            </span>
                                                            {item.formRef && (
                                                                <span className="px-1.5 py-0.2 rounded bg-white/5 border border-white/10 text-white/65 font-mono text-[10px]">
                                                                    {item.formRef}
                                                                </span>
                                                            )}

                                                            {isNodeHighlighted && nodeForBadge && (
                                                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-violet-500/20 text-violet-200 border border-violet-400/60 font-mono font-bold">
                                                                    <Link2 className="size-2.5 text-violet-300 animate-pulse" />
                                                                    <span>
                                                                        Linked: Sheet [
                                                                        {nodeForBadge.yearCoords[activeYear] ||
                                                                            nodeForBadge.cellCoord2022 ||
                                                                            'G2'}
                                                                        ] ↔ 1040 {nodeForBadge.form1040LineLabel}
                                                                    </span>
                                                                </span>
                                                            )}

                                                            {item.isSensitive && isSecurityTrimmed && (
                                                                <span className="inline-flex items-center gap-1 px-1 py-0.2 rounded text-[10px] bg-purple-500/20 text-purple-300 border border-purple-500/30 font-mono">
                                                                    <Lock className="size-2" />
                                                                    <span>PII Masked</span>
                                                                </span>
                                                            )}
                                                            {item.warning && (
                                                                <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                                                    <AlertTriangle className="size-2.5 text-amber-400" />
                                                                    {item.warning}
                                                                </span>
                                                            )}
                                                        </div>

                                                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                                                            {renderStatusSelector(item, false)}

                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    setOpenNotes((prev) => ({
                                                                        ...prev,
                                                                        [item.id]: !prev[item.id],
                                                                    }));
                                                                }}
                                                                className="p-1 rounded bg-white/5 hover:bg-white/10 text-white/50 hover:text-white border border-white/10"
                                                                title="Add / edit note"
                                                            >
                                                                <MessageSquare className="size-2.5" />
                                                            </button>

                                                            {attachedDoc ? (
                                                                <>
                                                                    <button
                                                                        type="button"
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            markLastActiveSection(section.id);
                                                                            onViewDocument?.(attachedDoc);
                                                                        }}
                                                                        className="px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold flex items-center gap-1 transition shadow-sm"
                                                                        title={`View ${attachedDoc.name}`}
                                                                    >
                                                                        <Eye className="size-3" />
                                                                        <span>View Doc</span>
                                                                    </button>

                                                                    <button
                                                                        type="button"
                                                                        onClick={(e) => handleToggleExtract(e, item)}
                                                                        className={`px-2 py-1 rounded border text-[11px] font-bold flex items-center gap-1 transition shadow-sm ${
                                                                            expandedExtracts[item.id]
                                                                                ? 'bg-purple-600 text-white border-purple-400 shadow-md'
                                                                                : 'bg-purple-500/20 hover:bg-purple-500/35 text-purple-200 border-purple-500/40'
                                                                        }`}
                                                                        title="Extract and preview key tax values"
                                                                    >
                                                                        {extractingMap[item.id] ? (
                                                                            <Loader2 className="size-3 animate-spin" />
                                                                        ) : (
                                                                            <Sparkles className="size-3 text-purple-300" />
                                                                        )}
                                                                        <span>{expandedExtracts[item.id] ? 'Hide' : 'Parse'}</span>
                                                                    </button>

                                                                    {onTransferValue && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={(e) => handleTransfer(e, null, item, attachedDoc)}
                                                                            className={`px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1 transition shadow-sm ${
                                                                                transferredMap[item.id]
                                                                                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-400/80 shadow-md'
                                                                                    : 'bg-blue-600 hover:bg-blue-500 text-white border border-blue-400/80'
                                                                            }`}
                                                                        >
                                                                            {transferredMap[item.id] ? (
                                                                                <>
                                                                                    <Check className="size-3 text-white" />
                                                                                    <span>Transferred</span>
                                                                                </>
                                                                            ) : (
                                                                                <>
                                                                                    <ArrowRightCircle className="size-3 text-white" />
                                                                                    <span>Transfer</span>
                                                                                </>
                                                                            )}
                                                                        </button>
                                                                    )}
                                                                </>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        markLastActiveSection(section.id);
                                                                        onTriggerUpload?.(item);
                                                                    }}
                                                                    className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white border border-white/20 text-[11px] font-semibold flex items-center gap-1 transition"
                                                                    title="Attach document"
                                                                >
                                                                    <Upload className="size-3 text-blue-400" />
                                                                    <span>Attach</span>
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>

                                                    <p className="text-xs text-slate-300 leading-relaxed font-normal">
                                                        {item.subtext}
                                                    </p>
                                                    {renderItemNote(item)}

                                                    {transferredMap[item.id] && (
                                                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-xs font-mono font-medium mt-1">
                                                            <CheckCircle2 className="size-3.5 text-emerald-400 shrink-0" />
                                                            <span>
                                                                Transferred {transferredMap[item.id].amount} ➔{' '}
                                                                <b className="text-white">[{transferredMap[item.id].namedCell}]</b>
                                                            </span>
                                                            <span className="text-slate-400 text-[10px]">
                                                                ({transferredMap[item.id].timestamp})
                                                            </span>
                                                        </div>
                                                    )}

                                                    {expandedExtracts[item.id] &&
                                                        (() => {
                                                            const extraction = extractDocumentValues(item, attachedDoc, activeYear);
                                                            return (
                                                                <div
                                                                    className="mt-2 p-3 rounded-lg border border-purple-500/40 bg-[#120d24] text-white space-y-2.5 shadow-xl"
                                                                    onClick={(e) => e.stopPropagation()}
                                                                >
                                                                    <div className="flex items-center justify-between border-b border-purple-500/30 pb-2 text-xs flex-wrap gap-1">
                                                                        <div className="flex items-center gap-1.5 text-purple-300 font-bold">
                                                                            <Cpu className="size-4 text-purple-400 shrink-0" />
                                                                            <span>Extracted {extraction.formType}</span>
                                                                            <span className="text-purple-200 font-mono text-xs">
                                                                                ({extraction.year})
                                                                            </span>
                                                                        </div>
                                                                        <span
                                                                            className="text-slate-300 text-xs font-medium truncate max-w-[220px]"
                                                                            title={extraction.employer}
                                                                        >
                                                                            {extraction.employer}
                                                                        </span>
                                                                    </div>

                                                                    <div className="space-y-2">
                                                                        {extraction.fields.map((field) => {
                                                                            const fieldCustomKey = `${item.id}_${field.key}`;
                                                                            const currentVal =
                                                                                customFieldValues[fieldCustomKey] !== undefined
                                                                                    ? customFieldValues[fieldCustomKey]
                                                                                    : field.value;
                                                                            const numCurrentVal = parseFloat(currentVal) || 0;
                                                                            const transferredRecord =
                                                                                transferredMap[fieldCustomKey] ||
                                                                                (field.isPrimary ? transferredMap[item.id] : null);
                                                                            const isFieldTransferred =
                                                                                transferredRecord &&
                                                                                transferredRecord.rawValue === numCurrentVal;
                                                                            const isFieldModified =
                                                                                transferredRecord &&
                                                                                transferredRecord.rawValue !== numCurrentVal;

                                                                            const isBox2 =
                                                                                field.key === 'box2' ||
                                                                                field.label.toLowerCase().includes('withheld') ||
                                                                                field.label.toLowerCase().includes('federal');
                                                                            const isBox1 = field.key === 'box1' || field.isPrimary;
                                                                            const isFieldActive =
                                                                                (isBox2 && activeConnectedNode === 'w2_tax_withheld') ||
                                                                                (isBox1 && activeConnectedNode === 'w2_income');
                                                                            const isFieldHovered =
                                                                                (isBox2 && hoveredConnectedNode === 'w2_tax_withheld') ||
                                                                                (isBox1 && hoveredConnectedNode === 'w2_income');
                                                                            const isFieldHighlighted = isFieldActive || isFieldHovered;
                                                                            const activeNodeForField = isBox2
                                                                                ? CONNECTED_TAX_NODES['w2_tax_withheld']
                                                                                : isBox1
                                                                                ? CONNECTED_TAX_NODES['w2_income']
                                                                                : null;

                                                                            return (
                                                                                <div
                                                                                    key={field.key}
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        if (isBox2 && setActiveConnectedNode) {
                                                                                            setActiveConnectedNode(
                                                                                                activeConnectedNode === 'w2_tax_withheld'
                                                                                                    ? null
                                                                                                    : 'w2_tax_withheld'
                                                                                            );
                                                                                        } else if (isBox1 && setActiveConnectedNode) {
                                                                                            setActiveConnectedNode(
                                                                                                activeConnectedNode === 'w2_income'
                                                                                                    ? null
                                                                                                    : 'w2_income'
                                                                                            );
                                                                                        }
                                                                                    }}
                                                                                    onMouseEnter={() => {
                                                                                        if (isBox2 && setHoveredConnectedNode) {
                                                                                            setHoveredConnectedNode('w2_tax_withheld');
                                                                                        } else if (isBox1 && setHoveredConnectedNode) {
                                                                                            setHoveredConnectedNode('w2_income');
                                                                                        }
                                                                                    }}
                                                                                    onMouseLeave={() => {
                                                                                        setHoveredConnectedNode?.(null);
                                                                                    }}
                                                                                    className={`flex items-center justify-between gap-2 p-2.5 rounded transition cursor-pointer relative ${
                                                                                        isFieldHighlighted
                                                                                            ? 'bg-purple-950/70 border-2 border-violet-400 ring-2 ring-violet-400/60 text-white shadow-[0_0_18px_rgba(124,58,237,0.45)] z-10'
                                                                                            : 'bg-black/50 border border-white/10 text-xs hover:border-purple-500/40'
                                                                                    }`}
                                                                                >
                                                                                    <div className="space-y-0.5 flex-1 min-w-0">
                                                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                                                            <div
                                                                                                className={`font-semibold text-xs truncate ${
                                                                                                    isFieldHighlighted
                                                                                                        ? 'text-violet-200 font-bold'
                                                                                                        : 'text-slate-200'
                                                                                                }`}
                                                                                            >
                                                                                                {field.label}
                                                                                            </div>
                                                                                            {isFieldHighlighted && activeNodeForField && (
                                                                                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-violet-500/25 text-violet-200 border border-violet-400/60 font-mono font-bold">
                                                                                                    <Link2 className="size-2.5 text-violet-300 animate-pulse" />
                                                                                                    <span>
                                                                                                        Linked: Sheet [
                                                                                                        {activeNodeForField.yearCoords[
                                                                                                            activeYear
                                                                                                        ] || activeNodeForField.cellCoord2022}
                                                                                                        ] ↔ 1040{' '}
                                                                                                        {activeNodeForField.form1040LineLabel}
                                                                                                    </span>
                                                                                                </span>
                                                                                            )}
                                                                                        </div>
                                                                                        <div className="flex items-center gap-1.5 mt-0.5">
                                                                                            <span className="text-emerald-400 font-mono text-sm font-bold">
                                                                                                $
                                                                                            </span>
                                                                                            <input
                                                                                                type="number"
                                                                                                step="0.01"
                                                                                                value={currentVal}
                                                                                                onClick={(e) => e.stopPropagation()}
                                                                                                onChange={(e) => {
                                                                                                    const nextVal = e.target.value;
                                                                                                    setCustomFieldValues((prev) => ({
                                                                                                        ...prev,
                                                                                                        [fieldCustomKey]: nextVal,
                                                                                                    }));
                                                                                                }}
                                                                                                className="bg-slate-900 border border-white/20 focus:border-purple-400 focus:ring-1 focus:ring-purple-400 rounded px-2 py-1 text-sm font-mono font-bold text-emerald-300 w-32 outline-none"
                                                                                            />
                                                                                        </div>
                                                                                    </div>

                                                                                    <div className="flex items-center gap-2 shrink-0">
                                                                                        {field.targetNamedCell && (
                                                                                            <span className="px-2 py-1 rounded bg-blue-500/20 border border-blue-500/40 text-[11px] font-mono font-bold text-blue-200">
                                                                                                [{field.targetNamedCell}]
                                                                                            </span>
                                                                                        )}
                                                                                        {field.targetNamedCell && onTransferValue && (
                                                                                            <button
                                                                                                type="button"
                                                                                                onClick={(e) =>
                                                                                                    handleTransfer(
                                                                                                        e,
                                                                                                        {
                                                                                                            ...field,
                                                                                                            key: field.key,
                                                                                                            value: numCurrentVal,
                                                                                                            formatted: `$${numCurrentVal.toLocaleString(
                                                                                                                undefined,
                                                                                                                { minimumFractionDigits: 2 }
                                                                                                            )}`,
                                                                                                        },
                                                                                                        item,
                                                                                                        attachedDoc
                                                                                                    )
                                                                                                }
                                                                                                className={`px-3 py-1 rounded font-bold text-xs flex items-center gap-1.5 transition shadow-sm ${
                                                                                                    isFieldTransferred
                                                                                                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                                                                                        : isFieldModified
                                                                                                        ? 'bg-amber-600 hover:bg-amber-500 text-white animate-pulse'
                                                                                                        : 'bg-blue-600 hover:bg-blue-500 text-white'
                                                                                                }`}
                                                                                            >
                                                                                                {isFieldTransferred ? (
                                                                                                    <>
                                                                                                        <Check className="size-3.5 text-white" />
                                                                                                        <span>Transferred</span>
                                                                                                    </>
                                                                                                ) : isFieldModified ? (
                                                                                                    <>
                                                                                                        <Send className="size-3.5" />
                                                                                                        <span>Update Transfer</span>
                                                                                                    </>
                                                                                                ) : (
                                                                                                    <>
                                                                                                        <Send className="size-3.5" />
                                                                                                        <span>Transfer</span>
                                                                                                    </>
                                                                                                )}
                                                                                            </button>
                                                                                        )}
                                                                                    </div>
                                                                                </div>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                </div>
                                                            );
                                                        })()}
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
