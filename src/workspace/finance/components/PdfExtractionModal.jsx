import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  computeForm1040PopulationPlan,
  FORM_1040_SECTION_ORDER,
} from '../utils/taxForm1040Mapper';
import { applyExtractedPlanToForm1040 } from '../api/taxService';

function formatUsd(val) {
  const num = Number(val || 0);
  const abs = Math.abs(num).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return num < 0 ? `($${abs})` : `$${abs}`;
}

function formatDelta(val) {
  const num = Number(val || 0);
  const abs = Math.abs(num).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return num >= 0 ? `+$${abs}` : `-$${abs}`;
}

export default function PdfExtractionModal({
  isOpen,
  onClose,
  fileName = '',
  extraction = null,
  isExtracting = false,
  extractProgress = '',
  extractError = '',
  activeYear = 2022,
  onSwitchYear = null,
  entries = [],
  accounts = [],
  carryforwards = [],
  docId = null,
  remoteDocId = null,
  onSearchPdf = null,
  onApplySuccess = null,
}) {
  const [targetYear, setTargetYear] = useState(Number(activeYear) || 2022);
  const [editableFields, setEditableFields] = useState([]);
  const [userApplyMode, setUserApplyMode] = useState(null); // null => auto from plan
  const [showInfoFields, setShowInfoFields] = useState(false);
  const [markChecklistReady, setMarkChecklistReady] = useState(true);
  const [isApplying, setIsApplying] = useState(false);
  const [applyError, setApplyError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setTargetYear(Number(activeYear) || 2022);
    setUserApplyMode(null);
    setApplyError('');
    setMarkChecklistReady(true);
  }, [isOpen, activeYear, fileName]);

  useEffect(() => {
    if (extraction && Array.isArray(extraction.fields)) {
      setEditableFields(extraction.fields.map((f) => ({ ...f })));
    } else {
      setEditableFields([]);
    }
  }, [extraction]);

  const effectiveExtraction = useMemo(() => {
    if (!extraction) return null;
    return {
      ...extraction,
      fields: editableFields,
    };
  }, [extraction, editableFields]);

  const plan = useMemo(() => {
    if (!effectiveExtraction) return null;
    return computeForm1040PopulationPlan({
      extraction: effectiveExtraction,
      year: targetYear,
      entries,
      accounts,
      carryforwards,
      applyMode: userApplyMode,
      docId,
      fileName,
    });
  }, [effectiveExtraction, targetYear, entries, accounts, carryforwards, userApplyMode, docId, fileName]);

  if (!isOpen) return null;

  const mappableFields = editableFields.filter((f) => !f.informational);
  const informationalFields = editableFields.filter((f) => f.informational);
  const effectiveMode = plan?.effectiveApplyMode || 'replace';
  const totalImpactedLines = plan?.changedLineKeys?.length || 0;

  const handleFieldValueChange = (key, rawVal) => {
    const cleaned = String(rawVal).replace(/[^0-9.-]/g, '');
    const parsed = cleaned === '' || cleaned === '-' ? 0 : Number(cleaned);
    setEditableFields((prev) =>
      prev.map((f) =>
        f.key === key
          ? { ...f, value: Number.isFinite(parsed) ? parsed : 0 }
          : f
      )
    );
  };

  const handleAddBlankW2Row = () => {
    const nextIdx = editableFields.length + 1;
    setEditableFields((prev) => [
      ...prev,
      {
        key: `manual_w2_${nextIdx}`,
        box: 'Box 1',
        label: 'W-2 Taxable Wages (Manual)',
        value: 0,
        editable: true,
        targetCategoryKey: 'w2_wages',
        targetFormRef: 'Form 1040 Line 1a',
        section: 'income',
        informational: false,
      },
    ]);
  };

  const handleApply = async () => {
    if (!plan || plan.entryMutations.length === 0) {
      setApplyError('No mapped numeric fields to populate.');
      return;
    }
    setIsApplying(true);
    setApplyError('');
    try {
      const result = await applyExtractedPlanToForm1040({
        year: targetYear,
        plan,
        docMeta: {
          docId,
          remoteDocId,
          fileName,
          formType: extraction?.formType || 'TAX_DOC',
          detectedYear: extraction?.detectedYear || targetYear,
          payerName: extraction?.payerName || '',
          fieldCount: mappableFields.length,
        },
      });
      await onApplySuccess?.({
        ...result,
        markChecklistReady,
        checklistItemId: plan.checklistItemId,
        targetYear,
        formType: extraction?.formType || 'TAX_DOC',
        fileName,
      });
      onClose?.();
    } catch (err) {
      setApplyError(err?.message || 'Failed to populate Form 1040 lines.');
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Extract PDF Fields to Form 1040"
    >
      <div className="w-full max-w-6xl max-h-[92vh] flex flex-col rounded-2xl border border-white/15 bg-[#0b1120] text-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#11192e] border-b border-white/10 flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 shrink-0">
              <Sparkles className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-bold text-white truncate">
                  PDF Extraction → Populate All Form 1040 Sections
                </h2>
                {extraction?.formType && extraction.formType !== 'UNKNOWN' && (
                  <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-violet-500/20 border border-violet-400/40 text-violet-200">
                    {extraction.formType}
                  </span>
                )}
                {extraction?.extractionMethod && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/10 text-white/75">
                    {extraction.extractionMethod === 'ocr' ? 'Local OCR' : 'PDF Text Layer'}
                    {extraction.confidence ? ` · ${Math.round(extraction.confidence * 100)}%` : ''}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-white/60 truncate mt-0.5">
                <FileText className="size-3 text-blue-300 shrink-0" />
                <span className="truncate">{fileName || 'Uploaded Document'}</span>
                {extraction?.payerName && (
                  <>
                    <span>•</span>
                    <span className="truncate text-white/75">{extraction.payerName}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden md:inline-flex items-center gap-1 text-[10px] px-2 py-1 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-emerald-200 font-medium">
              <ShieldCheck className="size-3 text-emerald-400" />
              <span>PII Redacted Locally (No SSN/TIN stored)</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-white/70 hover:text-white transition cursor-pointer"
              title="Close"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {isExtracting ? (
            <div className="py-16 flex flex-col items-center justify-center text-center gap-3">
              <Loader2 className="size-8 text-emerald-400 animate-spin" />
              <div className="text-sm font-semibold text-white">
                {extractProgress || 'Extracting IRS boxes from PDF…'}
              </div>
              <p className="text-xs text-white/55 max-w-md">
                Parsing boxes locally in your browser with automatic PII redaction and Form 1040 cross-section mapping.
              </p>
            </div>
          ) : extractError ? (
            <div className="p-4 rounded-xl border border-red-500/40 bg-red-950/40 text-red-200 text-xs flex items-start gap-3">
              <AlertTriangle className="size-4 text-red-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold">Could not extract PDF automatically</div>
                <div className="text-red-200/80">{extractError}</div>
              </div>
            </div>
          ) : (
            <>
              {/* Year Mismatch Banner & Mode Controls */}
              <div className="flex items-center justify-between gap-3 flex-wrap p-3 rounded-xl bg-[#070b14] border border-white/10">
                <div className="flex items-center gap-2 flex-wrap text-xs">
                  <span className="text-white/60">Target Tax Year:</span>
                  <span className="font-mono font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded">
                    {targetYear}
                  </span>
                  {extraction?.detectedYear && extraction.detectedYear !== targetYear && (
                    <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-amber-950/60 border border-amber-500/40 text-amber-200 text-[11px]">
                      <AlertTriangle className="size-3.5 text-amber-400 shrink-0" />
                      <span>
                        Document header looks like <b>{extraction.detectedYear}</b>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setTargetYear(extraction.detectedYear);
                          onSwitchYear?.(extraction.detectedYear);
                        }}
                        className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-black font-bold transition cursor-pointer"
                      >
                        Switch to {extraction.detectedYear}
                      </button>
                    </div>
                  )}
                </div>

                {/* Replace vs Add toggle (Multi-W2 safe) */}
                <div className="flex items-center gap-2 flex-wrap text-[11px]">
                  <span className="text-white/55">Multi-Doc Mode:</span>
                  <div className="flex items-center bg-[#0b1120] p-0.5 rounded-lg border border-white/15">
                    <button
                      type="button"
                      onClick={() => setUserApplyMode('replace')}
                      className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 transition cursor-pointer ${
                        effectiveMode === 'replace'
                          ? 'bg-blue-600 text-white shadow'
                          : 'text-white/60 hover:text-white'
                      }`}
                      title="Replace the current year's category values with this document's values"
                    >
                      <RefreshCw className="size-3" />
                      <span>Replace</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setUserApplyMode('add')}
                      className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 transition cursor-pointer ${
                        effectiveMode === 'add'
                          ? 'bg-emerald-600 text-white shadow'
                          : 'text-white/60 hover:text-white'
                      }`}
                      title="Add this document's amounts to existing year entries (e.g., Spouse 2nd W-2)"
                    >
                      <Plus className="size-3" />
                      <span>Add to Existing (2nd W-2)</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Warnings */}
              {extraction?.warnings?.length > 0 && (
                <div className="p-3 rounded-xl border border-amber-500/35 bg-amber-950/30 text-amber-200 text-xs space-y-1">
                  {extraction.warnings.map((w, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <AlertTriangle className="size-3.5 text-amber-400 shrink-0" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Split Review Grid: Left = Extracted Fields, Right = Form 1040 Multi-Section Impact */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* LEFT COLUMN: EXTRACTED FIELDS */}
                <div className="lg:col-span-5 space-y-3">
                  <div className="rounded-xl border border-white/10 bg-[#070b14] overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-[#10182b] border-b border-white/10 flex items-center justify-between">
                      <span className="text-xs font-bold text-white">
                        Extracted Boxes ({mappableFields.length})
                      </span>
                      <button
                        type="button"
                        onClick={handleAddBlankW2Row}
                        className="text-[10px] text-violet-300 hover:text-white flex items-center gap-1 px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 border border-white/10 cursor-pointer"
                      >
                        <Plus className="size-2.5" />
                        <span>Add Field</span>
                      </button>
                    </div>

                    <div className="divide-y divide-white/5">
                      {mappableFields.length === 0 ? (
                        <div className="p-4 text-xs text-white/50 text-center">
                          No numeric fields detected automatically. Click &ldquo;Add Field&rdquo; above to enter an amount.
                        </div>
                      ) : (
                        mappableFields.map((field) => (
                          <div key={field.key} className="p-3 space-y-1.5 hover:bg-white/[0.02]">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-blue-500/20 border border-blue-400/30 text-blue-200 shrink-0">
                                  {field.box}
                                </span>
                                <span className="text-xs font-medium text-white truncate" title={field.label}>
                                  {field.label}
                                </span>
                              </div>
                              {onSearchPdf && Number(field.value) > 0 && (
                                <button
                                  type="button"
                                  onClick={() => onSearchPdf(Math.round(Math.abs(Number(field.value))).toLocaleString())}
                                  className="text-[10px] text-violet-300 hover:text-white flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/5 hover:bg-violet-500/20 border border-white/10 shrink-0 cursor-pointer"
                                  title="Highlight this value in the PDF viewer"
                                >
                                  <Search className="size-2.5" />
                                  <span>Find</span>
                                </button>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] text-emerald-300/85 font-mono truncate">
                                → {field.targetFormRef}
                              </span>
                              <div className="flex items-center gap-1 bg-[#0b1120] border border-white/20 focus-within:border-emerald-400 rounded px-2 py-1 shrink-0">
                                <span className="text-xs text-white/50 font-mono">$</span>
                                <input
                                  type="number"
                                  step="0.01"
                                  value={field.value ?? 0}
                                  onChange={(e) => handleFieldValueChange(field.key, e.target.value)}
                                  className="w-24 bg-transparent text-right text-xs font-mono font-bold text-white outline-none"
                                />
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Validation Notes */}
                  {extraction?.validationNotes?.length > 0 && (
                    <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3 space-y-1.5 text-[11px] text-emerald-200/90">
                      <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 className="size-3.5" />
                        <span>Cross-Box Sanity Checks</span>
                      </div>
                      {extraction.validationNotes.map((note, idx) => (
                        <div key={idx} className="leading-relaxed text-emerald-100/80">
                          • {note}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Informational Fields (Box 12 D/E/G/DD, Box 14, Box 16) */}
                  {informationalFields.length > 0 && (
                    <div className="rounded-xl border border-white/10 bg-[#070b14] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setShowInfoFields((s) => !s)}
                        className="w-full px-3.5 py-2 bg-[#10182b] flex items-center justify-between text-xs font-semibold text-white/80 hover:text-white cursor-pointer"
                      >
                        <span>Informational Boxes ({informationalFields.length} — already reflected in Box 1)</span>
                        {showInfoFields ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                      </button>
                      {showInfoFields && (
                        <div className="divide-y divide-white/5 p-2 space-y-1 text-[11px]">
                          {informationalFields.map((f) => (
                            <div key={f.key} className="flex items-center justify-between gap-2 py-1 px-1.5">
                              <div className="min-w-0">
                                <span className="font-mono text-white/60 mr-1.5">{f.box}</span>
                                <span className="text-white/85">{f.label}</span>
                              </div>
                              <span className="font-mono text-white/75 shrink-0">{formatUsd(f.value)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* RIGHT COLUMN: FORM 1040 MULTI-SECTION IMPACT */}
                <div className="lg:col-span-7 space-y-3">
                  {/* Section Summary Chips */}
                  <div className="rounded-xl border border-white/10 bg-[#070b14] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-bold text-white">
                        Form 1040 Sections Populated ({plan?.touchedSections?.length || 0} / 5 sections · {totalImpactedLines} lines)
                      </span>
                      <span className="text-[10px] text-purple-300 font-mono">
                        Draft values updated · CPA values preserved
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {FORM_1040_SECTION_ORDER.map((sec) => {
                        const count = plan?.sectionImpacts?.[sec.id]?.length || 0;
                        const active = count > 0;
                        return (
                          <span
                            key={sec.id}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                              active
                                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                                : 'bg-white/[0.03] border-white/10 text-white/40'
                            }`}
                          >
                            {active && <CheckCircle2 className="size-3 text-emerald-400" />}
                            <span>{sec.label}</span>
                            <span className="font-mono text-[10px] px-1 rounded bg-black/30">
                              {count}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {/* Detailed Section-by-Section Diff Table */}
                  <div className="rounded-xl border border-white/10 bg-[#070b14] overflow-hidden max-h-[420px] overflow-y-auto">
                    {totalImpactedLines === 0 ? (
                      <div className="p-6 text-center text-xs text-white/50">
                        No changes vs current {targetYear} Form 1040 values (either amounts already match or extracted values are $0).
                      </div>
                    ) : (
                      FORM_1040_SECTION_ORDER.map((sec) => {
                        const items = plan?.sectionImpacts?.[sec.id] || [];
                        if (items.length === 0) return null;
                        return (
                          <div key={sec.id} className="border-b border-white/10 last:border-b-0">
                            <div className="px-3.5 py-2 bg-[#10182b] text-[11px] font-bold uppercase tracking-wider text-violet-300 flex items-center justify-between">
                              <span>{sec.label}</span>
                              <span className="font-mono text-white/60">{items.length} line(s)</span>
                            </div>
                            <table className="w-full text-left border-collapse text-[11px]">
                              <thead className="bg-[#090e1b] text-[10px] text-white/45 border-b border-white/5">
                                <tr>
                                  <th className="py-1.5 px-3">Form &amp; Line</th>
                                  <th className="py-1.5 px-2 text-right w-24">Before</th>
                                  <th className="py-1.5 px-2 text-right w-24">After</th>
                                  <th className="py-1.5 px-3 text-right w-24">Change</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-white/5">
                                {items.map((row) => (
                                  <tr
                                    key={row.key}
                                    className={
                                      row.isHighlight
                                        ? 'bg-blue-950/25 font-semibold'
                                        : row.isTotal
                                        ? 'bg-white/[0.02] font-semibold'
                                        : ''
                                    }
                                  >
                                    <td className="py-1.5 px-3">
                                      <div className="flex items-center gap-1.5">
                                        <span className="font-mono text-[10px] px-1 rounded bg-white/10 text-violet-200 shrink-0">
                                          {row.formNumber} · {row.lineNo}
                                        </span>
                                        <span className="text-white/85 truncate max-w-[260px]" title={row.label}>
                                          {row.label}
                                        </span>
                                      </div>
                                    </td>
                                    <td className="py-1.5 px-2 text-right font-mono text-white/55">
                                      {formatUsd(row.before)}
                                    </td>
                                    <td className="py-1.5 px-2 text-right font-mono text-white font-semibold">
                                      {formatUsd(row.after)}
                                    </td>
                                    <td
                                      className={`py-1.5 px-3 text-right font-mono font-semibold ${
                                        row.delta >= 0 ? 'text-emerald-300' : 'text-amber-300'
                                      }`}
                                    >
                                      {formatDelta(row.delta)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              {applyError && (
                <div className="p-3 rounded-xl border border-red-500/40 bg-red-950/40 text-red-200 text-xs">
                  {applyError}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#11192e] border-t border-white/10 flex items-center justify-between gap-3 flex-wrap shrink-0">
          <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={markChecklistReady}
              onChange={(e) => setMarkChecklistReady(e.target.checked)}
              disabled={!plan?.checklistItemId}
              className="rounded border-white/30 bg-[#070b14]"
            />
            <span>
              Mark checklist item as <b>Ready for CPA</b>
              {!plan?.checklistItemId && <span className="text-white/40 ml-1">(no direct checklist mapping)</span>}
            </span>
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isApplying}
              className="px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white/85 cursor-pointer"
            >
              Keep PDF Only
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={isExtracting || isApplying || !plan || plan.entryMutations.length === 0}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-xs font-bold text-white flex items-center gap-1.5 shadow-lg cursor-pointer transition"
            >
              {isApplying ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Check className="size-3.5" />
              )}
              <span>
                {isApplying
                  ? 'Populating Form 1040…'
                  : `Populate All Form 1040 Sections (${totalImpactedLines} lines)`}
              </span>
              {!isApplying && <ArrowRight className="size-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
