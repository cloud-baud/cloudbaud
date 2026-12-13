import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
    AlertTriangle,
    CalendarRange,
    Check,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    ExternalLink,
    FileSpreadsheet,
    FileText,
    ListChecks,
    Loader2,
    Pencil,
    Plus,
    Search,
    Upload,
    X,
    ZoomIn,
    ZoomOut,
} from 'lucide-react';
import { L4_COUNTS_EVENT } from '@/shared/lib/synolicPrimitives';
import { TAX_DRIVE_FOLDER_URL } from '@/shared/lib/appConfig';
import HighlightablePdfViewer from './components/HighlightablePdfViewer';
import SpreadsheetPreview from './components/SpreadsheetPreview';
import { TAX_DOCUMENTS_BY_YEAR } from './components/SupportingDocsViewerPane';
import {
    getChartOfAccounts,
    getMyDocuments,
    getTaxCarryforwards,
    getTaxEntries,
    getTaxLines,
    resolveTaxDocumentUrl,
    saveTaxLine,
    uploadTaxDocument,
} from './api/taxService';
import { useTaxYears } from './hooks/useTaxYears';
import { calculateForm1040ForYear } from './utils/irsTaxCalculator';
import { build1040FormsForYear } from './data/form1040Catalog';
import { resolveDocumentUrl, saveTaxDocumentBlob } from './utils/taxDocumentStorage';

const SECTION_LABELS = {
    income: 'Income',
    deductions: 'Deductions',
    tax_credits: 'Tax & Credits',
    payments: 'Payments',
    refund_owe: 'Refund / Owe',
    all: 'All Sections',
};

const VALID_SECTIONS = new Set(Object.keys(SECTION_LABELS));

function formatUsd(val) {
    const num = Number(val || 0);
    const abs = Math.abs(num).toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
    return num < 0 ? `($${abs})` : `$${abs}`;
}

function formatSearchAmount(val) {
    const num = Math.abs(Number(val || 0));
    if (!num) return '';
    return Math.round(num).toLocaleString();
}

export default function TaxFilingPage({ defaultSection = 'income' }) {
    const { workspaceSlug } = useParams();
    const location = useLocation();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();

    const urlYear = searchParams.get('year');
    const urlSection = searchParams.get('section');
    const urlForm = searchParams.get('form');

    const activeSection = VALID_SECTIONS.has(urlSection)
        ? urlSection
        : VALID_SECTIONS.has(defaultSection)
        ? defaultSection
        : 'income';

    const { years, addYear, saving: isAddingYear } = useTaxYears();

    const [year, setYearState] = useState(() => {
        if (urlYear) {
            const parsed = parseInt(urlYear, 10);
            if (!isNaN(parsed)) return parsed;
        }
        try {
            const saved = localStorage.getItem('cloudbaud_tax_active_year');
            if (saved) {
                const parsed = parseInt(saved, 10);
                if (!isNaN(parsed)) return parsed;
            }
        } catch {
            // Ignore storage errors
        }
        return 2025;
    });

    useEffect(() => {
        if (urlYear) {
            const parsed = parseInt(urlYear, 10);
            if (!isNaN(parsed) && parsed !== year) {
                setYearState(parsed);
                try {
                    localStorage.setItem('cloudbaud_tax_active_year', String(parsed));
                } catch {
                    // Ignore storage errors
                }
            }
        }
    }, [urlYear, year]);

    const effectiveYears = useMemo(() => {
        const set = new Set(years || []);
        if (Number.isInteger(year) && year >= 1990 && year <= 2100) set.add(year);
        return Array.from(set).sort((a, b) => b - a);
    }, [years, year]);

    const setYear = useCallback(
        (nextYear) => {
            const num = Number(nextYear);
            if (!Number.isFinite(num)) return;
            setYearState(num);
            try {
                localStorage.setItem('cloudbaud_tax_active_year', String(num));
            } catch {
                // Ignore storage errors
            }
            setSearchParams((prev) => {
                const next = new URLSearchParams(prev);
                next.set('year', String(num));
                return next;
            });
        },
        [setSearchParams]
    );

    const handleAddYear = async () => {
        const nextYr = (effectiveYears.length > 0 ? Math.max(...effectiveYears) : new Date().getFullYear()) + 1;
        await addYear({ year: nextYr });
        setYear(nextYr);
    };

    const financeBasePath = useMemo(() => {
        if (workspaceSlug) return `/collaboration/${workspaceSlug}/finance`;
        if (location.pathname.startsWith('/collaboration')) return '/collaboration/finance';
        return '/finance';
    }, [workspaceSlug, location.pathname]);

    // Data state for active year
    const [loading, setLoading] = useState(true);
    const [accounts, setAccounts] = useState([]);
    const [entries, setEntries] = useState([]);
    const [taxLinesMap, setTaxLinesMap] = useState({});
    const [carryforwards, setCarryforwards] = useState([]);

    // Left Form inline edit state
    const [editingKey, setEditingKey] = useState(null);
    const [cpaInput, setCpaInput] = useState('');
    const [cpaNote, setCpaNote] = useState('');
    const [savingKey, setSavingKey] = useState(null);
    const [banner, setBanner] = useState(null);

    // Right PDF Viewer state
    const [spokeDocs, setSpokeDocs] = useState([]);
    const [customDocs, setCustomDocs] = useState([]);
    const [selectedDocId, setSelectedDocId] = useState('');
    const [activeDocUrl, setActiveDocUrl] = useState(null);
    const [isUrlLoading, setIsUrlLoading] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const [uploadMessage, setUploadMessage] = useState('');
    const [pdfSearchTerm, setPdfSearchTerm] = useState('');
    const [pdfState, setPdfState] = useState({ currentPage: 1, numPages: 0, scale: 1.3, matchCount: 0 });
    const pdfRef = useRef(null);
    const fileInputRef = useRef(null);
    const uploadTargetRef = useRef(null);
    const activeBlobUrlRef = useRef(null);

    // Resizable split divider state
    const splitContainerRef = useRef(null);
    const [splitPct, setSplitPct] = useState(() => {
        try {
            const saved = Number(localStorage.getItem('cloudbaud_tax_filing_split_pct'));
            if (Number.isFinite(saved) && saved >= 28 && saved <= 72) return saved;
        } catch {
            // Ignore storage errors
        }
        return 52;
    });
    const [isResizing, setIsResizing] = useState(false);

    useEffect(() => {
        if (!isResizing) return undefined;
        const onMove = (e) => {
            const container = splitContainerRef.current;
            if (!container) return;
            const rect = container.getBoundingClientRect();
            if (!rect.width) return;
            const pct = ((e.clientX - rect.left) / rect.width) * 100;
            const clamped = Math.max(28, Math.min(72, Math.round(pct * 10) / 10));
            setSplitPct(clamped);
            try {
                localStorage.setItem('cloudbaud_tax_filing_split_pct', String(clamped));
            } catch {
                // Ignore storage errors
            }
        };
        const onUp = () => setIsResizing(false);
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        return () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
        };
    }, [isResizing]);

    const loadSpokeDocs = useCallback(async () => {
        try {
            const list = await getMyDocuments(year);
            setSpokeDocs(Array.isArray(list) ? list : []);
        } catch {
            setSpokeDocs([]);
        }
    }, [year]);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setEditingKey(null);
        setBanner(null);

        try {
            const saved = localStorage.getItem(`cloudbaud_tax_custom_docs_${year}`);
            if (saved) {
                const parsed = JSON.parse(saved);
                setCustomDocs(
                    Array.isArray(parsed)
                        ? parsed.map((d) => {
                              const { localUrl: _localUrl, ...rest } = d;
                              return rest;
                          })
                        : []
                );
            } else {
                setCustomDocs([]);
            }
        } catch {
            setCustomDocs([]);
        }

        Promise.all([
            getChartOfAccounts().catch(() => []),
            getTaxEntries(year).catch(() => []),
            getTaxLines(year).catch(() => ({})),
            getTaxCarryforwards(year).catch(() => []),
            getMyDocuments(year).catch(() => []),
        ])
            .then(([accs, ents, lines, cfs, docs]) => {
                if (cancelled) return;
                setAccounts(Array.isArray(accs) ? accs : []);
                setEntries(Array.isArray(ents) ? ents : []);
                setTaxLinesMap(lines || {});
                setCarryforwards(Array.isArray(cfs) ? cfs : []);
                setSpokeDocs(Array.isArray(docs) ? docs : []);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [year]);

    useEffect(() => {
        return () => {
            if (activeBlobUrlRef.current && activeBlobUrlRef.current.startsWith('blob:')) {
                try {
                    URL.revokeObjectURL(activeBlobUrlRef.current);
                } catch {
                    // Ignore revoke errors
                }
            }
        };
    }, []);

    const allAvailableDocs = useMemo(() => {
        const combined = [];
        const seenIds = new Set();
        const seenNames = new Set();
        const pushDoc = (doc) => {
            if (!doc) return;
            const idKey = doc.id ? String(doc.id) : '';
            const nameKey = doc.name ? String(doc.name).trim().toLowerCase() : '';
            if ((idKey && seenIds.has(idKey)) || (nameKey && seenNames.has(nameKey))) return;
            if (idKey) seenIds.add(idKey);
            if (nameKey) seenNames.add(nameKey);
            combined.push(doc);
        };

        (spokeDocs || []).forEach((d) => {
            const name = d.file_name || d.filename || d.name || 'Tax Document';
            const lower = name.toLowerCase();
            const inferredType =
                lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')
                    ? 'XLSX'
                    : lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.webp')
                    ? 'IMAGE'
                    : 'PDF';
            const storagePath = d.storage_path || d.file_path || '';
            pushDoc({
                ...d,
                id: d.id || d.slug || name,
                name,
                category: d.category || d.doc_type || 'Supporting Document',
                type: d.type || inferredType,
                hasFile: Boolean(storagePath),
                storage_path: storagePath,
                file_path: storagePath,
                isRemote: true,
            });
        });
        (customDocs || []).forEach(pushDoc);
        (TAX_DOCUMENTS_BY_YEAR[year] || []).forEach(pushDoc);
        return combined;
    }, [spokeDocs, customDocs, year]);

    const attachedDocs = useMemo(
        () => allAvailableDocs.filter((d) => d.hasFile || d.inIndexedDb || d.storage_path || d.file_path),
        [allAvailableDocs]
    );

    // Pick default document whenever year docs load
    useEffect(() => {
        if (allAvailableDocs.length === 0) {
            setSelectedDocId('');
            return;
        }
        const stillExists = allAvailableDocs.some((d) => String(d.id) === String(selectedDocId));
        if (!stillExists) {
            const firstAttached = attachedDocs[0] || allAvailableDocs[0];
            setSelectedDocId(firstAttached ? String(firstAttached.id) : '');
        }
    }, [allAvailableDocs, attachedDocs, selectedDocId]);

    const selectedDoc = useMemo(
        () => allAvailableDocs.find((d) => String(d.id) === String(selectedDocId)) || null,
        [allAvailableDocs, selectedDocId]
    );

    // Resolve URL for active document
    useEffect(() => {
        let cancelled = false;
        async function resolveUrl() {
            if (!selectedDoc) {
                setActiveDocUrl(null);
                return;
            }
            setIsUrlLoading(true);
            try {
                let resolved = '';
                if (selectedDoc.storage_path || selectedDoc.file_path) {
                    resolved = await resolveTaxDocumentUrl(selectedDoc);
                }
                if (!resolved) {
                    resolved = await resolveDocumentUrl(year, selectedDoc);
                }
                if (cancelled) return;
                if (
                    activeBlobUrlRef.current &&
                    activeBlobUrlRef.current !== resolved &&
                    activeBlobUrlRef.current.startsWith('blob:')
                ) {
                    try {
                        URL.revokeObjectURL(activeBlobUrlRef.current);
                    } catch {
                        // Ignore revoke errors
                    }
                }
                if (resolved && resolved.startsWith('blob:')) {
                    activeBlobUrlRef.current = resolved;
                }
                setActiveDocUrl(resolved || null);
            } catch {
                if (!cancelled) setActiveDocUrl(null);
            } finally {
                if (!cancelled) setIsUrlLoading(false);
            }
        }
        void resolveUrl();
        return () => {
            cancelled = true;
        };
    }, [selectedDoc, year]);

    const triggerUpload = (targetDoc = null) => {
        uploadTargetRef.current = targetDoc;
        fileInputRef.current?.click();
    };

    const handleFileUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsUploading(true);
        try {
            const localUrl = URL.createObjectURL(file);
            const lower = file.name.toLowerCase();
            const docType =
                lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')
                    ? 'XLSX'
                    : lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.webp')
                    ? 'IMAGE'
                    : 'PDF';
            const target = uploadTargetRef.current;
            const docId = target?.id || `doc_custom_${Date.now()}`;
            const newDoc = {
                id: docId,
                name: file.name,
                category: target?.category || SECTION_LABELS[activeSection] || 'Supporting Document',
                payer: target?.payer || 'Uploaded Document',
                type: docType,
                status: 'verified',
                hasFile: true,
                inIndexedDb: true,
            };

            await saveTaxDocumentBlob(year, docId, file);
            await saveTaxDocumentBlob(year, file.name, file);

            setCustomDocs((prev) => {
                const next = [newDoc, ...prev.filter((d) => d.id !== docId && d.name !== file.name)];
                try {
                    localStorage.setItem(`cloudbaud_tax_custom_docs_${year}`, JSON.stringify(next));
                } catch {
                    // Ignore storage errors
                }
                return next;
            });

            try {
                await uploadTaxDocument(file, year, activeSection);
                await loadSpokeDocs();
            } catch {
                // Local IndexedDB cache already saved
            }

            if (activeBlobUrlRef.current && activeBlobUrlRef.current.startsWith('blob:')) {
                try {
                    URL.revokeObjectURL(activeBlobUrlRef.current);
                } catch {
                    // Ignore revoke errors
                }
            }
            activeBlobUrlRef.current = localUrl;
            setSelectedDocId(String(docId));
            setActiveDocUrl(localUrl);
            setUploadMessage(`Attached ${file.name}`);
            setTimeout(() => setUploadMessage(''), 4000);
        } catch (err) {
            setBanner({ type: 'error', text: err?.message || 'Upload failed.' });
        } finally {
            setIsUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    // Deterministic Form 1040 + Schedule tree for the active filing year
    const amounts = useMemo(
        () => calculateForm1040ForYear({ year, entries, accounts, carryforwards }),
        [year, entries, accounts, carryforwards]
    );

    const allForms = useMemo(() => build1040FormsForYear(year, amounts), [year, amounts]);

    // Forms filtered for active L4 section
    const sectionForms = useMemo(() => {
        if (activeSection === 'all') return allForms;
        return allForms
            .map((f) => ({
                ...f,
                lines: f.lines.filter((l) => l.section === activeSection),
            }))
            .filter((f) => f.lines.length > 0);
    }, [allForms, activeSection]);

    // Broadcast form counts per Filing section to L4 rail
    useEffect(() => {
        const counts = {
            l4_tax_fil_income: allForms.filter((f) => f.lines.some((l) => l.section === 'income')).length,
            l4_tax_fil_deductions: allForms.filter((f) => f.lines.some((l) => l.section === 'deductions')).length,
            l4_tax_fil_tax_credits: allForms.filter((f) => f.lines.some((l) => l.section === 'tax_credits')).length,
            l4_tax_fil_payments: allForms.filter((f) => f.lines.some((l) => l.section === 'payments')).length,
            l4_tax_fil_refund_owe: allForms.filter((f) => f.lines.some((l) => l.section === 'refund_owe')).length,
            l4_tax_fil_all: allForms.length,
        };
        window.dispatchEvent(new CustomEvent(L4_COUNTS_EVENT, { detail: { counts } }));
    }, [allForms]);

    const activeForm = useMemo(() => {
        if (sectionForms.length === 0) return null;
        return sectionForms.find((f) => f.id === urlForm) || sectionForms[0];
    }, [sectionForms, urlForm]);

    const setActiveFormId = useCallback(
        (formId) => {
            setEditingKey(null);
            setSearchParams((prev) => {
                const next = new URLSearchParams(prev);
                next.set('year', String(year));
                next.set('section', activeSection);
                next.set('form', formId);
                return next;
            });
        },
        [setSearchParams, year, activeSection]
    );

    const handleStartEdit = (formCode, line, saved) => {
        const key = `${formCode}:${line.lineNo}`;
        setEditingKey(key);
        setCpaInput(saved?.amount_cpa != null ? String(saved.amount_cpa) : '');
        setCpaNote(saved?.notes || '');
    };

    const handleSaveLine = async (formCode, line) => {
        const key = `${formCode}:${line.lineNo}`;
        const trimmed = String(cpaInput ?? '').trim();
        const parsedCpa = trimmed === '' ? null : Number(trimmed);
        if (trimmed !== '' && !Number.isFinite(parsedCpa)) {
            setBanner({ type: 'error', text: 'Enter a valid numeric CPA amount or leave blank.' });
            return;
        }
        setSavingKey(key);
        setBanner(null);
        try {
            const res = await saveTaxLine(year, formCode, line.lineNo, {
                label: line.label,
                amount_draft: Math.round((Number(line.value) || 0) * 100) / 100,
                amount_cpa: parsedCpa,
                notes: cpaNote,
                status: parsedCpa != null ? 'reconciled' : 'pending',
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
                        amount_draft:
                            res.entity.amount_draft != null ? Number(res.entity.amount_draft) : Number(line.value) || 0,
                        amount_cpa: res.entity.amount_cpa != null ? Number(res.entity.amount_cpa) : parsedCpa,
                        notes: res.entity.notes ?? cpaNote,
                        status: res.entity.status || 'reconciled',
                    },
                }));
            }
            setEditingKey(null);
            setBanner({
                type: 'ok',
                text:
                    res?.action === 'unchanged'
                        ? `${formCode} Line ${line.lineNo} unchanged.`
                        : `Saved CPA amount for ${formCode} Line ${line.lineNo}.`,
            });
        } catch (err) {
            setBanner({ type: 'error', text: err?.message || 'Failed to save line.' });
        } finally {
            setSavingKey(null);
        }
    };

    const rules = amounts.rules || {};
    const lowerUrl = String(activeDocUrl || '').toLowerCase();
    const isSpreadsheetDoc =
        selectedDoc?.type === 'XLSX' || lowerUrl.endsWith('.xlsx') || lowerUrl.endsWith('.xls') || lowerUrl.endsWith('.csv');
    const isImageDoc =
        selectedDoc?.type === 'IMAGE' ||
        lowerUrl.endsWith('.png') ||
        lowerUrl.endsWith('.jpg') ||
        lowerUrl.endsWith('.jpeg') ||
        lowerUrl.endsWith('.webp');

    return (
        <div className="flex-1 min-h-0 h-full w-full flex flex-col bg-[#050811] text-white overflow-hidden">
            <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg,.webp"
                onChange={handleFileUpload}
                className="hidden"
            />

            {/* Header */}
            <div className="px-4 py-2 border-b border-white/10 bg-[#0b1120] shrink-0 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3 flex-wrap">
                    <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-lg border bg-blue-500/20 text-blue-300 border-blue-500/40">
                            <FileSpreadsheet className="size-4" />
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                            <h1 className="text-sm font-bold text-white">
                                {year} Filing · {SECTION_LABELS[activeSection]}
                            </h1>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-white/75 font-mono">
                                MFJ · Std Ded ${Number(rules.standardDeduction || 0).toLocaleString()} · SALT{' '}
                                {rules.saltCap != null ? `$${rules.saltCap.toLocaleString()}` : 'Uncapped'} ·{' '}
                                {rules.nonemployeeCompForm || '1099-NEC'}
                            </span>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5 bg-[#070b14] border border-white/10 rounded-lg px-2 py-1">
                        <span className="text-[10px] text-white/50 font-semibold uppercase">Year</span>
                        <select
                            value={year}
                            onChange={(e) => setYear(Number(e.target.value))}
                            className="bg-[#121c33] border border-blue-500/40 rounded px-2 py-0.5 text-xs font-bold text-emerald-300 outline-none cursor-pointer"
                        >
                            {effectiveYears.map((y) => (
                                <option key={y} value={y}>
                                    {y}
                                </option>
                            ))}
                        </select>
                        <button
                            type="button"
                            onClick={handleAddYear}
                            disabled={isAddingYear}
                            title="Add next tax year"
                            className="p-1 rounded bg-white/5 hover:bg-white/15 text-white/70 hover:text-white transition cursor-pointer"
                        >
                            <Plus className="size-3" />
                        </button>
                    </div>
                </div>

                <div className="flex items-center gap-1 bg-[#070b14] p-0.5 rounded-lg border border-white/10 text-[11px]">
                    <button
                        type="button"
                        onClick={() => navigate(`${financeBasePath}/taxes/checklist?year=${year}`)}
                        className="px-2.5 py-1 rounded-md font-semibold text-blue-300 hover:text-white hover:bg-blue-500/20 flex items-center gap-1 transition cursor-pointer"
                    >
                        <ListChecks className="size-3" />
                        <span>Checklist</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => navigate(`${financeBasePath}/taxes/by-year?years=${year}`)}
                        className="px-2.5 py-1 rounded-md font-semibold text-purple-300 hover:text-white hover:bg-purple-500/20 flex items-center gap-1 transition cursor-pointer"
                    >
                        <CalendarRange className="size-3" />
                        <span>Analyze</span>
                    </button>
                </div>
            </div>

            {/* Form Tabs Bar for the Selected Section */}
            <div className="px-4 py-1.5 border-b border-white/10 bg-[#080d1a] shrink-0 flex items-center gap-1.5 overflow-x-auto">
                <span className="text-[10px] uppercase tracking-wider text-white/45 font-semibold mr-1 shrink-0">
                    Forms ({sectionForms.length})
                </span>
                {sectionForms.map((f) => {
                    const isActive = activeForm?.id === f.id;
                    const primaryLine =
                        [...f.lines].reverse().find((l) => l.isTotal || l.isHighlight) || f.lines[f.lines.length - 1];
                    const cpaFilledCount = f.lines.filter(
                        (l) => taxLinesMap[`${f.formCode}:${l.lineNo}`]?.amount_cpa != null
                    ).length;
                    return (
                        <button
                            key={f.id}
                            type="button"
                            onClick={() => setActiveFormId(f.id)}
                            className={`px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                                isActive
                                    ? 'bg-blue-600/30 border-blue-400 text-white shadow-sm'
                                    : 'bg-white/[0.03] border-white/10 text-white/65 hover:text-white hover:bg-white/[0.07]'
                            }`}
                        >
                            <span>{f.number}</span>
                            {primaryLine && (
                                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-white/10 text-white/80">
                                    {formatUsd(primaryLine.value)}
                                </span>
                            )}
                            {cpaFilledCount > 0 && (
                                <span
                                    className="text-[10px] font-mono px-1 rounded bg-emerald-500/20 text-emerald-300"
                                    title={`${cpaFilledCount} line(s) entered by CPA`}
                                >
                                    {cpaFilledCount}✓
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>

            {/* Two-Panel Split Editor: Left = Active Form, Right = PDF Viewer */}
            <div ref={splitContainerRef} className="flex-1 min-h-0 flex overflow-hidden relative">
                {/* LEFT PANEL: FORM EDITOR */}
                <section
                    className="min-w-[260px] h-full flex flex-col overflow-hidden bg-[#060a14]"
                    style={{ width: `${splitPct}%` }}
                >
                    <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 text-xs">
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

                        {loading ? (
                            <div className="py-12 flex items-center justify-center gap-2 text-white/60">
                                <Loader2 className="size-4 animate-spin" />
                                <span>Loading {year} tax form lines…</span>
                            </div>
                        ) : !activeForm ? (
                            <div className="py-12 text-center text-white/55">
                                No form lines configured for this section.
                            </div>
                        ) : (
                            <div className="rounded-xl border border-white/10 bg-[#0b1120] overflow-hidden">
                                <div className="px-4 py-2.5 bg-[#11192e] border-b border-white/10 flex items-center justify-between gap-2 flex-wrap">
                                    <div>
                                        <div className="text-sm font-bold text-white">{activeForm.number}</div>
                                        <div className="text-[11px] text-white/60">{activeForm.title}</div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/10 text-white/70">
                                            Tax Year {year}
                                        </span>
                                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 text-white/60">
                                            {activeForm.lines.length} lines
                                        </span>
                                    </div>
                                </div>

                                <div className="overflow-x-auto">
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="border-b border-white/10 bg-[#090e1b] text-[10px] uppercase tracking-wider text-white/50">
                                                <th className="py-2 px-3 w-16">Line</th>
                                                <th className="py-2 px-3">Description</th>
                                                <th className="py-2 px-3 text-right w-28">Draft (Calc)</th>
                                                <th className="py-2 px-3 text-right w-36">CPA (Filed)</th>
                                                <th className="py-2 px-3 text-right w-24">Variance</th>
                                                <th className="py-2 px-3 text-right w-20">PDF</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-white/5">
                                            {activeForm.lines.map((line) => {
                                                const key = `${activeForm.formCode}:${line.lineNo}`;
                                                const saved = taxLinesMap[key];
                                                const isEditing = editingKey === key;
                                                const draftNum = Number(line.value) || 0;
                                                const cpaNum = saved?.amount_cpa != null ? Number(saved.amount_cpa) : null;
                                                const diff = cpaNum != null ? cpaNum - draftNum : null;
                                                const searchVal = formatSearchAmount(cpaNum != null ? cpaNum : draftNum);

                                                return (
                                                    <tr
                                                        key={key}
                                                        className={`hover:bg-white/[0.03] transition ${
                                                            line.isHighlight
                                                                ? 'bg-blue-950/20 font-semibold'
                                                                : line.isTotal
                                                                ? 'bg-white/[0.02] font-semibold'
                                                                : ''
                                                        }`}
                                                    >
                                                        <td className="py-2 px-3 font-mono text-[11px] text-cyan-300 align-top">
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
                                                                        placeholder="Optional note"
                                                                        className="w-36 px-2 py-0.5 rounded bg-[#050811] border border-white/20 text-right text-[10px] text-white/80 outline-none"
                                                                    />
                                                                    <div className="flex items-center gap-1">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleSaveLine(activeForm.formCode, line)}
                                                                            disabled={savingKey === key}
                                                                            className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                                                                        >
                                                                            <Check className="size-3" />
                                                                            Save
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setEditingKey(null)}
                                                                            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white/75 text-[10px] cursor-pointer"
                                                                        >
                                                                            Cancel
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleStartEdit(activeForm.formCode, line, saved)}
                                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-xs transition cursor-pointer"
                                                                >
                                                                    <span className={cpaNum != null ? 'text-purple-200' : 'text-white/40'}>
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
                                                                onClick={() => setPdfSearchTerm(searchVal)}
                                                                disabled={!searchVal}
                                                                title={
                                                                    searchVal
                                                                        ? `Highlight ${searchVal} in attached PDF`
                                                                        : 'Amount is $0'
                                                                }
                                                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-white/10 bg-white/5 hover:bg-cyan-500/20 hover:border-cyan-400/50 text-[10px] text-cyan-300 disabled:opacity-30 cursor-pointer"
                                                            >
                                                                <Search className="size-2.5" />
                                                                <span>Find</span>
                                                            </button>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}
                    </div>
                </section>

                {/* DRAG SPLITTER */}
                <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Resize form and PDF panels"
                    title="Drag to resize (double-click to reset 50/50)"
                    onMouseDown={() => setIsResizing(true)}
                    onDoubleClick={() => {
                        setSplitPct(50);
                        try {
                            localStorage.setItem('cloudbaud_tax_filing_split_pct', '50');
                        } catch {
                            // Ignore storage errors
                        }
                    }}
                    className={`w-1.5 shrink-0 cursor-col-resize transition-colors border-x border-white/10 ${
                        isResizing ? 'bg-blue-500' : 'bg-[#0e1526] hover:bg-blue-500/50'
                    }`}
                />

                {/* RIGHT PANEL: PDF VIEWER */}
                <section className="flex-1 min-w-[260px] h-full flex flex-col overflow-hidden bg-[#070b14]">
                    {/* PDF Toolbar */}
                    <div className="px-3 py-2 border-b border-white/10 bg-[#0b1120] shrink-0 space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                                <FileText className="size-4 text-cyan-400 shrink-0" />
                                <select
                                    value={selectedDocId}
                                    onChange={(e) => setSelectedDocId(e.target.value)}
                                    className="flex-1 min-w-[160px] bg-[#050811] border border-white/15 rounded-md px-2.5 py-1 text-xs text-white outline-none cursor-pointer"
                                >
                                    {allAvailableDocs.length === 0 ? (
                                        <option value="">No documents registered for {year}</option>
                                    ) : (
                                        <>
                                            {attachedDocs.length > 0 && (
                                                <optgroup label={`Attached (${year})`}>
                                                    {attachedDocs.map((d) => (
                                                        <option key={`att_${d.id}`} value={String(d.id)}>
                                                            {d.name} ({d.type || 'PDF'})
                                                        </option>
                                                    ))}
                                                </optgroup>
                                            )}
                                            {allAvailableDocs.some(
                                                (d) => !(d.hasFile || d.inIndexedDb || d.storage_path || d.file_path)
                                            ) && (
                                                <optgroup label={`Expected Checklist Docs (${year})`}>
                                                    {allAvailableDocs
                                                        .filter((d) => !(d.hasFile || d.inIndexedDb || d.storage_path || d.file_path))
                                                        .map((d) => (
                                                            <option key={`exp_${d.id}`} value={String(d.id)}>
                                                                [Needs Upload] {d.name}
                                                            </option>
                                                        ))}
                                                </optgroup>
                                            )}
                                        </>
                                    )}
                                </select>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => triggerUpload(selectedDoc && !selectedDoc.hasFile ? selectedDoc : null)}
                                    disabled={isUploading}
                                    className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                    {isUploading ? (
                                        <Loader2 className="size-3 animate-spin" />
                                    ) : (
                                        <Upload className="size-3" />
                                    )}
                                    <span>Upload PDF</span>
                                </button>
                                <a
                                    href={TAX_DRIVE_FOLDER_URL}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Open Tax Google Drive Folder"
                                    className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/15 border border-white/10 text-[11px] text-white/75 hover:text-white flex items-center gap-1"
                                >
                                    <span>Drive</span>
                                    <ExternalLink className="size-3" />
                                </a>
                            </div>
                        </div>

                        {(activeDocUrl || uploadMessage) && (
                            <div className="flex items-center justify-between gap-2 flex-wrap text-[11px]">
                                {activeDocUrl && !isSpreadsheetDoc && !isImageDoc ? (
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        <button
                                            type="button"
                                            onClick={() => pdfRef.current?.prevPage()}
                                            disabled={pdfState.currentPage <= 1}
                                            className="p-1 rounded bg-white/5 hover:bg-white/15 text-white/80 disabled:opacity-30 cursor-pointer"
                                            title="Previous page"
                                        >
                                            <ChevronLeft className="size-3.5" />
                                        </button>
                                        <span className="font-mono text-white/75 px-1">
                                            {pdfState.currentPage}/{pdfState.numPages || '?'}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => pdfRef.current?.nextPage()}
                                            disabled={!pdfState.numPages || pdfState.currentPage >= pdfState.numPages}
                                            className="p-1 rounded bg-white/5 hover:bg-white/15 text-white/80 disabled:opacity-30 cursor-pointer"
                                            title="Next page"
                                        >
                                            <ChevronRight className="size-3.5" />
                                        </button>
                                        <span className="h-3.5 w-px bg-white/10 mx-0.5" />
                                        <button
                                            type="button"
                                            onClick={() => pdfRef.current?.zoomOut()}
                                            className="p-1 rounded bg-white/5 hover:bg-white/15 text-white/80 cursor-pointer"
                                            title="Zoom out"
                                        >
                                            <ZoomOut className="size-3.5" />
                                        </button>
                                        <span className="font-mono text-white/70">
                                            {Math.round((pdfState.scale || 1.3) * 100)}%
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => pdfRef.current?.zoomIn()}
                                            className="p-1 rounded bg-white/5 hover:bg-white/15 text-white/80 cursor-pointer"
                                            title="Zoom in"
                                        >
                                            <ZoomIn className="size-3.5" />
                                        </button>
                                    </div>
                                ) : (
                                    <div className="text-white/55 truncate">
                                        {uploadMessage || selectedDoc?.name || ''}
                                    </div>
                                )}

                                <div className="flex items-center gap-1.5">
                                    {activeDocUrl && !isSpreadsheetDoc && !isImageDoc && (
                                        <div className="flex items-center gap-1 bg-[#050811] border border-white/15 rounded px-2 py-0.5">
                                            <Search className="size-3 text-white/45" />
                                            <input
                                                type="text"
                                                value={pdfSearchTerm}
                                                onChange={(e) => setPdfSearchTerm(e.target.value)}
                                                placeholder="Find in PDF…"
                                                className="w-28 bg-transparent text-[11px] text-white outline-none"
                                            />
                                            {pdfSearchTerm && (
                                                <button
                                                    type="button"
                                                    onClick={() => setPdfSearchTerm('')}
                                                    className="text-white/45 hover:text-white cursor-pointer"
                                                >
                                                    <X className="size-3" />
                                                </button>
                                            )}
                                            {pdfSearchTerm && (
                                                <span className="text-[10px] font-mono text-cyan-300">
                                                    {pdfState.matchCount}
                                                </span>
                                            )}
                                        </div>
                                    )}
                                    {activeDocUrl && (
                                        <a
                                            href={activeDocUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-white/75 hover:text-white"
                                            title="Open document in new tab"
                                        >
                                            Open ↗
                                        </a>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* PDF Canvas Body */}
                    <div className="flex-1 min-h-0 overflow-auto bg-[#04070e]">
                        {isUrlLoading ? (
                            <div className="h-full flex items-center justify-center gap-2 text-xs text-white/60">
                                <Loader2 className="size-4 animate-spin text-blue-400" />
                                <span>Loading {selectedDoc?.name || 'document'}…</span>
                            </div>
                        ) : activeDocUrl ? (
                            isSpreadsheetDoc ? (
                                <SpreadsheetPreview url={activeDocUrl} fileName={selectedDoc?.name || 'Spreadsheet'} />
                            ) : isImageDoc ? (
                                <div className="h-full w-full flex items-center justify-center p-4 overflow-auto">
                                    <img
                                        src={activeDocUrl}
                                        alt={selectedDoc?.name || 'Tax Document'}
                                        className="max-w-full max-h-full object-contain rounded shadow-lg"
                                    />
                                </div>
                            ) : (
                                <HighlightablePdfViewer
                                    ref={pdfRef}
                                    url={activeDocUrl}
                                    searchTerm={pdfSearchTerm}
                                    onStateChange={setPdfState}
                                    className="h-full w-full"
                                />
                            )
                        ) : (
                            <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-4">
                                <div className="p-3 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300">
                                    <AlertTriangle className="size-6" />
                                </div>
                                <div className="space-y-1 max-w-sm">
                                    <div className="text-sm font-semibold text-white">
                                        {selectedDoc
                                            ? `No file attached for "${selectedDoc.name}"`
                                            : `No PDF selected for ${year}`}
                                    </div>
                                    <div className="text-xs text-white/60">
                                        Attach the {year} 1040 return PDF or a supporting W-2 / 1099 / K-1 side-by-side while editing forms.
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => triggerUpload(selectedDoc)}
                                    disabled={isUploading}
                                    className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                                >
                                    <Upload className="size-3.5" />
                                    <span>
                                        {selectedDoc ? `Upload ${selectedDoc.name}` : `Upload ${year} PDF`}
                                    </span>
                                </button>
                            </div>
                        )}
                    </div>
                </section>
            </div>
        </div>
    );
}
