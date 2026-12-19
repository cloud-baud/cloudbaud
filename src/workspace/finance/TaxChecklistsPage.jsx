import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
    AlertTriangle,
    ArrowRight,
    CalendarRange,
    CheckCircle2,
    Download,
    ExternalLink,
    FileSpreadsheet,
    FileText,
    ListChecks,
    Loader2,
    Plus,
    Sparkles,
    Upload,
    X,
} from 'lucide-react';
import TaxChecklist from './components/TaxChecklist';
import PdfExtractionModal from './components/PdfExtractionModal';
import SpreadsheetPreview from './components/SpreadsheetPreview';
import { TAX_DOCUMENTS_BY_YEAR } from './components/SupportingDocsViewerPane';
import {
    getChartOfAccounts,
    getMyDocuments,
    getTaxCarryforwards,
    getTaxEntries,
    resolveTaxDocumentUrl,
    uploadTaxDocument,
} from './api/taxService';
import { useTaxYears } from './hooks/useTaxYears';
import { useTaxChecklists } from './hooks/useTaxChecklists';
import { WORKFLOW_STATUS } from './data/taxChecklistsModel';
import { resolveDocumentUrl, saveTaxDocumentBlob } from './utils/taxDocumentStorage';
import { extractTaxDocumentFromBlobOrUrl, extractTaxDocumentFromFile } from './utils/taxPdfExtractor';
import { TAX_DRIVE_FOLDER_URL } from '@/shared/lib/appConfig';

export default function TaxChecklistsPage() {
    const { workspaceSlug } = useParams();
    const location = useLocation();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();

    const urlYear = searchParams.get('year');
    const urlFilter = searchParams.get('filter') || 'all';
    const urlItem = searchParams.get('item') || null;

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
        return 2022;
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
        if (Number.isInteger(year) && year >= 1990 && year <= 2100) {
            set.add(year);
        }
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

    const { stats, setItemStatus } = useTaxChecklists(year);

    const [spokeDocs, setSpokeDocs] = useState([]);
    const [customDocs, setCustomDocs] = useState([]);
    const [accounts, setAccounts] = useState([]);
    const [entries, setEntries] = useState([]);
    const [carryforwards, setCarryforwards] = useState([]);
    const [previewDoc, setPreviewDoc] = useState(null);
    const [previewUrl, setPreviewUrl] = useState(null);
    const [isPreviewLoading, setIsPreviewLoading] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const [uploadTargetDoc, setUploadTargetDoc] = useState(null);
    const [uploadMessage, setUploadMessage] = useState('');
    const [populatedSummary, setPopulatedSummary] = useState(null);
    const [extractModal, setExtractModal] = useState({
        isOpen: false,
        fileName: '',
        docId: null,
        remoteDocId: null,
        extraction: null,
        isExtracting: false,
        progress: '',
        error: '',
    });
    const fileInputRef = useRef(null);
    const activeBlobRef = useRef(null);

    const loadSpokeDocs = useCallback(async () => {
        try {
            const list = await getMyDocuments(year);
            setSpokeDocs(Array.isArray(list) ? list : []);
        } catch {
            setSpokeDocs([]);
        }
    }, [year]);

    const loadTaxContext = useCallback(async (targetYear = year) => {
        const [accs, ents, cfs] = await Promise.all([
            getChartOfAccounts().catch(() => []),
            getTaxEntries(targetYear).catch(() => []),
            getTaxCarryforwards(targetYear).catch(() => []),
        ]);
        setAccounts(Array.isArray(accs) ? accs : []);
        setEntries(Array.isArray(ents) ? ents : []);
        setCarryforwards(Array.isArray(cfs) ? cfs : []);
    }, [year]);

    useEffect(() => {
        void loadSpokeDocs();
        void loadTaxContext(year);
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
        setPreviewDoc(null);
        setPreviewUrl(null);
        setPopulatedSummary(null);
    }, [year, loadSpokeDocs, loadTaxContext]);

    useEffect(() => {
        return () => {
            if (activeBlobRef.current && activeBlobRef.current.startsWith('blob:')) {
                try {
                    URL.revokeObjectURL(activeBlobRef.current);
                } catch {
                    // Ignore revoke errors
                }
            }
        };
    }, []);

    const allAvailableDocs = useMemo(() => {
        const remoteNormalized = (spokeDocs || [])
            .filter((d) => d && d.doc_type !== 'RETURN')
            .map((d) => {
                const name = d.file_name || d.filename || d.name || 'Tax Document';
                const lower = name.toLowerCase();
                const inferredType =
                    lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')
                        ? 'XLSX'
                        : lower.endsWith('.docx') || lower.endsWith('.doc')
                        ? 'DOCX'
                        : 'PDF';
                const storagePath = d.storage_path || d.file_path || '';
                return {
                    ...d,
                    id: d.id || d.slug || name,
                    name,
                    category: d.category || d.doc_type || 'Supporting Document',
                    type: d.type || inferredType,
                    status: d.status || (storagePath ? 'verified' : 'needs_upload'),
                    hasFile: Boolean(storagePath),
                    storage_path: storagePath,
                    file_path: storagePath,
                    bucket: d.bucket,
                    isRemote: true,
                };
            });

        const defaultDocs = TAX_DOCUMENTS_BY_YEAR[year] || [];
        const combined = [];
        const seenIds = new Set();
        const seenNames = new Set();
        const pushDoc = (doc) => {
            const idKey = doc.id ? String(doc.id) : '';
            const nameKey = doc.name ? String(doc.name).trim().toLowerCase() : '';
            if ((idKey && seenIds.has(idKey)) || (nameKey && seenNames.has(nameKey))) return;
            if (idKey) seenIds.add(idKey);
            if (nameKey) seenNames.add(nameKey);
            combined.push(doc);
        };
        remoteNormalized.forEach(pushDoc);
        customDocs.forEach(pushDoc);
        defaultDocs.forEach(pushDoc);
        return combined;
    }, [spokeDocs, customDocs, year]);

    useEffect(() => {
        let cancelled = false;
        async function syncUrl() {
            if (!previewDoc) {
                setPreviewUrl(null);
                return;
            }
            setIsPreviewLoading(true);
            try {
                let resolved = '';
                if (previewDoc.storage_path || previewDoc.file_path) {
                    resolved = await resolveTaxDocumentUrl(previewDoc);
                }
                if (!resolved) {
                    resolved = await resolveDocumentUrl(year, previewDoc);
                }
                if (!cancelled) {
                    if (
                        activeBlobRef.current &&
                        activeBlobRef.current !== resolved &&
                        activeBlobRef.current.startsWith('blob:')
                    ) {
                        try {
                            URL.revokeObjectURL(activeBlobRef.current);
                        } catch {
                            // Ignore revoke errors
                        }
                    }
                    if (resolved && resolved.startsWith('blob:')) {
                        activeBlobRef.current = resolved;
                    }
                    setPreviewUrl(resolved || null);
                }
            } catch {
                if (!cancelled) setPreviewUrl(null);
            } finally {
                if (!cancelled) setIsPreviewLoading(false);
            }
        }
        void syncUrl();
        return () => {
            cancelled = true;
        };
    }, [previewDoc, year]);

    const triggerUpload = (targetItem = null) => {
        setUploadTargetDoc(
            targetItem
                ? { id: targetItem.id, name: `${targetItem.label}.pdf`, category: targetItem.label }
                : null
        );
        fileInputRef.current?.click();
    };

    const handleFileChange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsUploading(true);
        const docId = uploadTargetDoc?.id || `doc_custom_${Date.now()}`;
        let remoteDocId = null;
        let isExtractable = false;
        try {
            const localUrl = URL.createObjectURL(file);
            const lower = file.name.toLowerCase();
            const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
            const isImage =
                file.type.startsWith('image/') ||
                lower.endsWith('.png') ||
                lower.endsWith('.jpg') ||
                lower.endsWith('.jpeg') ||
                lower.endsWith('.webp');
            const isXlsx =
                lower.endsWith('.xlsx') ||
                lower.endsWith('.xls') ||
                lower.endsWith('.csv');
            const isDocx = lower.endsWith('.docx') || lower.endsWith('.doc');
            const docType = isPdf ? 'PDF' : isImage ? 'IMAGE' : isXlsx ? 'XLSX' : isDocx ? 'DOCX' : 'DOC';
            isExtractable = isPdf || isImage;

            const newDoc = {
                id: docId,
                name: file.name,
                category: uploadTargetDoc?.category || 'Supporting Document',
                payer: uploadTargetDoc?.payer || 'Uploaded Document',
                type: docType,
                status: 'verified',
                hasFile: true,
                pages: 1,
                inIndexedDb: true,
            };

            await saveTaxDocumentBlob(year, docId, file);
            await saveTaxDocumentBlob(year, file.name, file);

            setCustomDocs((prev) => {
                const filtered = prev.filter((d) => d.id !== newDoc.id && d.name !== newDoc.name);
                const next = [newDoc, ...filtered];
                try {
                    localStorage.setItem(`cloudbaud_tax_custom_docs_${year}`, JSON.stringify(next));
                } catch {
                    // Ignore storage errors
                }
                return next;
            });

            try {
                const uploadedRecord = await uploadTaxDocument(file, year, uploadTargetDoc?.id);
                remoteDocId = uploadedRecord?.id || null;
                await loadSpokeDocs();
            } catch (cloudErr) {
                console.warn('Cloud storage upload skipped, file cached in IndexedDB:', cloudErr);
            }

            if (activeBlobRef.current && activeBlobRef.current.startsWith('blob:')) {
                try {
                    URL.revokeObjectURL(activeBlobRef.current);
                } catch {
                    // Ignore revoke errors
                }
            }
            activeBlobRef.current = localUrl;
            setPreviewDoc(newDoc);
            setPreviewUrl(localUrl);
            setUploadMessage(`Attached & Saved ${file.name}`);
            setTimeout(() => setUploadMessage(''), 4000);
        } catch (err) {
            console.error('File upload error:', err);
            alert('Upload failed: ' + err.message);
            return;
        } finally {
            setIsUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }

        if (isExtractable) {
            setExtractModal({
                isOpen: true,
                fileName: file.name,
                docId,
                remoteDocId,
                extraction: null,
                isExtracting: true,
                progress: 'Reading PDF text layer…',
                error: '',
            });
            try {
                const extraction = await extractTaxDocumentFromFile(file, {
                    onProgress: (msg) => setExtractModal((prev) => ({ ...prev, progress: msg })),
                });
                setExtractModal((prev) => ({
                    ...prev,
                    extraction,
                    isExtracting: false,
                    progress: '',
                }));
            } catch (err) {
                setExtractModal((prev) => ({
                    ...prev,
                    isExtracting: false,
                    progress: '',
                    error: err?.message || 'Failed to parse document.',
                }));
            }
        }
    };

    const handleExtractPreviewDoc = async () => {
        if (!previewDoc || !previewUrl) return;
        setExtractModal({
            isOpen: true,
            fileName: previewDoc.name,
            docId: previewDoc.id,
            remoteDocId: previewDoc.isRemote ? previewDoc.id : null,
            extraction: null,
            isExtracting: true,
            progress: 'Loading document for extraction…',
            error: '',
        });
        try {
            const extraction = await extractTaxDocumentFromBlobOrUrl(previewUrl, previewDoc.name, {
                onProgress: (msg) => setExtractModal((prev) => ({ ...prev, progress: msg })),
            });
            setExtractModal((prev) => ({
                ...prev,
                extraction,
                isExtracting: false,
                progress: '',
            }));
        } catch (err) {
            setExtractModal((prev) => ({
                ...prev,
                isExtracting: false,
                progress: '',
                error: err?.message || 'Failed to extract fields from this document.',
            }));
        }
    };

    const handleApplyExtractionSuccess = async (result) => {
        const appliedYear = Number(result?.targetYear || year);
        if (appliedYear !== year) {
            setYear(appliedYear);
        }
        if (result?.markChecklistReady && result?.checklistItemId) {
            setItemStatus(result.checklistItemId, WORKFLOW_STATUS.READY_FOR_CPA);
        }
        await loadTaxContext(appliedYear);
        setPopulatedSummary(result);
    };

    return (
        <div className="flex-1 min-h-0 h-full w-full flex flex-col bg-[#050811] text-white overflow-hidden relative">
            <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.doc,.xlsx,.xls,.csv,.png,.jpg,.jpeg"
                onChange={handleFileChange}
                className="hidden"
            />

            {uploadMessage && (
                <div className="absolute top-14 right-4 z-50 bg-emerald-600 text-white text-xs font-semibold px-3 py-2 rounded-lg shadow-2xl flex items-center gap-2 border border-emerald-400/30">
                    <CheckCircle2 className="size-4 shrink-0" />
                    <span>{uploadMessage}</span>
                </div>
            )}

            {populatedSummary && (
                <div className="mx-4 mt-3 px-3.5 py-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-100 text-xs flex items-center justify-between gap-3 flex-wrap shrink-0">
                    <div className="flex items-center gap-2">
                        <Sparkles className="size-4 text-emerald-400 shrink-0" />
                        <span>
                            Populated <b>{populatedSummary.linesSaved}</b> Form 1040 line(s) for{' '}
                            <b>{populatedSummary.targetYear}</b> from <b>{populatedSummary.fileName}</b>.
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() =>
                                navigate(
                                    `${financeBasePath}/taxes/filing?year=${populatedSummary.targetYear}&section=all`
                                )
                            }
                            className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-bold flex items-center gap-1 cursor-pointer transition"
                        >
                            <span>Open Populated Form 1040</span>
                            <ArrowRight className="size-3.5" />
                        </button>
                        <button
                            type="button"
                            onClick={() => setPopulatedSummary(null)}
                            className="p-1 rounded hover:bg-white/10 text-emerald-200/70 hover:text-white cursor-pointer"
                        >
                            <X className="size-3.5" />
                        </button>
                    </div>
                </div>
            )}

            {/* Top Header Bar */}
            <div className="px-4 py-2.5 border-b border-white/10 bg-[#0b1120] shrink-0 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3 flex-wrap min-w-0">
                    <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-lg border bg-blue-500/20 text-blue-300 border-blue-500/40">
                            <ListChecks className="size-4" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <h1 className="text-sm font-bold text-white">Tax Preparation Checklist</h1>
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-white/75 font-mono">
                                    Jishnu &amp; Deepika Nath · CPA: David Rumsey
                                </span>
                            </div>
                            <p className="text-[11px] text-white/50">
                                Single workflow from source gathering to CPA entry &amp; Form 1040 reconciliation: Missing → Ready for CPA → Entered by CPA → Reconciled
                            </p>
                        </div>
                    </div>

                    {/* Year Picker + Add Year */}
                    <div className="flex items-center gap-1.5 bg-[#070b14] border border-white/10 rounded-lg px-2 py-1">
                        <span className="text-[10px] text-white/50 font-semibold uppercase">Tax Year</span>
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
                            className="p-1 rounded bg-white/5 hover:bg-white/15 text-white/70 hover:text-white transition"
                        >
                            <Plus className="size-3" />
                        </button>
                    </div>
                </div>

                {/* Workflow Stage Summary + Quick Links to Filing / By Year */}
                <div className="flex items-center gap-2 flex-wrap">
                    <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#070b14] border border-white/10 text-[11px]">
                        <span className="text-slate-300">Missing: {stats.missing}</span>
                        <ArrowRight className="size-3 text-white/30" />
                        <span className="text-blue-300 font-semibold">Ready: {stats.readyForCpa}</span>
                        <ArrowRight className="size-3 text-white/30" />
                        <span className="text-purple-300 font-semibold">Entered: {stats.enteredByCpa}</span>
                        <ArrowRight className="size-3 text-white/30" />
                        <span className="text-emerald-300 font-semibold">Reconciled: {stats.reconciled}</span>
                    </div>

                    <div className="flex items-center gap-1 bg-[#070b14] p-0.5 rounded-lg border border-white/10 text-[11px]">
                        <button
                            type="button"
                            onClick={() => navigate(`${financeBasePath}/taxes/filing?year=${year}`)}
                            className="px-2.5 py-1 rounded-md font-semibold text-violet-300 hover:text-white hover:bg-violet-500/20 flex items-center gap-1 transition cursor-pointer"
                        >
                            <FileSpreadsheet className="size-3" />
                            <span>Filing</span>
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
            </div>

            {/* Main Area: Unified Checklist + Optional Side Document Preview Drawer */}
            <div className="flex-1 min-h-0 flex overflow-hidden">
                <div className="flex-1 min-w-0 h-full overflow-hidden">
                    <TaxChecklist
                        year={year}
                        availableDocs={allAvailableDocs}
                        statusFilter={urlFilter}
                        focusedItemId={urlItem}
                        onViewDocument={(doc) => setPreviewDoc(doc)}
                        onTriggerUpload={(item) => triggerUpload(item)}
                    />
                </div>

                {previewDoc && (
                    <div className="w-full md:w-[44%] max-w-[640px] border-l border-white/10 bg-[#070b14] flex flex-col shrink-0">
                        <div className="px-3 py-2 bg-[#121829] border-b border-white/10 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                                <FileText className="size-4 text-blue-400 shrink-0" />
                                <span className="font-semibold text-xs text-white truncate" title={previewDoc.name}>
                                    {previewDoc.name}
                                </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                                {previewUrl &&
                                    previewDoc.type !== 'XLSX' &&
                                    !previewDoc.name?.toLowerCase().endsWith('.xlsx') && (
                                        <button
                                            type="button"
                                            onClick={handleExtractPreviewDoc}
                                            disabled={extractModal.isExtracting}
                                            className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                                            title="Extract fields and populate all Form 1040 sections"
                                        >
                                            <Sparkles className="size-3" />
                                            <span>Extract to 1040</span>
                                        </button>
                                    )}
                                {previewUrl && previewDoc.hasFile && (
                                    <a
                                        href={previewUrl}
                                        download={previewDoc.name}
                                        className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold flex items-center gap-1"
                                    >
                                        <Download className="size-3" />
                                        <span>Download</span>
                                    </a>
                                )}
                                <button
                                    type="button"
                                    onClick={() => triggerUpload(previewDoc)}
                                    disabled={isUploading}
                                    className="px-2 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold flex items-center gap-1"
                                >
                                    {isUploading ? (
                                        <Loader2 className="size-3 animate-spin" />
                                    ) : (
                                        <Upload className="size-3" />
                                    )}
                                    <span>Replace</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setPreviewDoc(null)}
                                    className="p-1 rounded hover:bg-white/10 text-white/60 hover:text-white"
                                    title="Close preview"
                                >
                                    <X className="size-4" />
                                </button>
                            </div>
                        </div>

                        <div className="flex-1 min-h-0 p-2 bg-[#03060d] flex items-center justify-center overflow-hidden">
                            {isPreviewLoading ? (
                                <div className="flex flex-col items-center gap-2 text-white/60 text-xs">
                                    <Loader2 className="size-6 text-blue-400 animate-spin" />
                                    <span>Loading document preview...</span>
                                </div>
                            ) : !previewDoc.hasFile && !previewUrl ? (
                                <div className="bg-[#0b101c] border border-amber-500/30 rounded-xl p-5 text-center max-w-[380px] space-y-3">
                                    <div className="size-10 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center mx-auto">
                                        <AlertTriangle className="size-5" />
                                    </div>
                                    <div className="text-xs font-bold text-white">Physical File Not Uploaded Yet</div>
                                    <p className="text-[11px] text-white/60">
                                        Upload <b>{previewDoc.name}</b> ({year}) to preview and share it with David Rumsey CPA.
                                    </p>
                                    <div className="flex items-center justify-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => triggerUpload(previewDoc)}
                                            disabled={isUploading}
                                            className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5"
                                        >
                                            <Upload className="size-3.5" />
                                            <span>Upload File</span>
                                        </button>
                                        {TAX_DRIVE_FOLDER_URL && (
                                            <a
                                                href={TAX_DRIVE_FOLDER_URL}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="px-3 py-1.5 rounded bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1"
                                            >
                                                <ExternalLink className="size-3" />
                                                <span>GDrive</span>
                                            </a>
                                        )}
                                    </div>
                                </div>
                            ) : previewDoc.type === 'XLSX' || previewDoc.name?.toLowerCase().endsWith('.xlsx') ? (
                                <SpreadsheetPreview url={previewUrl} name={previewDoc.name} className="w-full h-full" />
                            ) : (
                                <iframe
                                    key={previewUrl}
                                    src={previewUrl}
                                    title={previewDoc.name}
                                    className="w-full h-full border-0 rounded-lg bg-slate-900"
                                />
                            )}
                        </div>
                    </div>
                )}
            </div>

            <PdfExtractionModal
                isOpen={extractModal.isOpen}
                onClose={() => setExtractModal((prev) => ({ ...prev, isOpen: false }))}
                fileName={extractModal.fileName}
                extraction={extractModal.extraction}
                isExtracting={extractModal.isExtracting}
                extractProgress={extractModal.progress}
                extractError={extractModal.error}
                activeYear={year}
                onSwitchYear={(nextYr) => setYear(nextYr)}
                entries={entries}
                accounts={accounts}
                carryforwards={carryforwards}
                docId={extractModal.docId}
                remoteDocId={extractModal.remoteDocId}
                onApplySuccess={handleApplyExtractionSuccess}
            />
        </div>
    );
}
