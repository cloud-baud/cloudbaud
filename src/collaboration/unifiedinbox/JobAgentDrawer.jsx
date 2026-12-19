import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FolderInput,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';

const STAGE_OPTIONS = [
  'Prospects',
  'Qualify',
  'Develop',
  'Solution',
  'Proof',
  'Applied',
  'Inbox',
  'Rejected',
];

const DEFAULT_AGENT_TABS = [
  { id: 'all', label: 'All Pipeline', target: null, desc: 'Run down the full list and route every email to its namesake folder.' },
  { id: 'prospector', label: 'Prospector', target: 'Prospects', desc: 'Move genuine job/recruiter/consulting opportunities into Prospects.' },
  { id: 'qualifier', label: 'Qualifier', target: 'Qualify', desc: 'Move RTR, rate/comp confirmation, and BANT emails into Qualify.' },
  { id: 'developer', label: 'Developer', target: 'Develop', desc: 'Move client submissions, HM reviews, and discovery emails into Develop.' },
  { id: 'solutioner', label: 'Solutioner', target: 'Solution', desc: 'Move scheduled interviews, technical rounds, and demo invites into Solution.' },
  { id: 'prover', label: 'Prover', target: 'Proof', desc: 'Move final-round feedback, references, offers, and SOW/MSA into Proof.' },
  { id: 'applicant', label: 'Applicant', target: 'Applied', desc: 'Move ATS receipts & "Thank you for applying" emails into Applied.' },
];

function engineLabel(engine, model, fallbackUsed) {
  if (engine === 'gemini') return `Gemini (${model || 'flash'})`;
  if (engine === 'ollama') return `Local Ollama (${model || 'qwen'})`;
  return fallbackUsed ? 'Rules Fallback' : 'Rules Engine';
}

function formatShortDate(raw) {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function agentBadgeClass(agentId) {
  switch (agentId) {
    case 'prospector':
      return 'bg-blue-500/15 text-blue-700 dark:text-blue-300';
    case 'qualifier':
      return 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300';
    case 'developer':
      return 'bg-violet-500/15 text-violet-700 dark:text-violet-300';
    case 'solutioner':
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-300';
    case 'prover':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    case 'applicant':
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-300';
    default:
      return 'bg-muted text-muted-foreground';
  }
}

export function JobAgentDrawer({
  open,
  onClose,
  provider = 'hostinger',
  mailbox = '',
  account = 'all',
  api,
  onApplied,
}) {
  const [selectedAgentId, setSelectedAgentId] = useState('all');
  const [limit, setLimit] = useState(20);
  const [includeAlreadyTriaged, setIncludeAlreadyTriaged] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const [scanResult, setScanResult] = useState(null);
  const [filterTab, setFilterTab] = useState('ready'); // 'ready' | 'all' | 'stay'
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [stageOverrides, setStageOverrides] = useState({});
  const [moveImapFolder, setMoveImapFolder] = useState(true);
  const [createJobProspect, setCreateJobProspect] = useState(true);
  const [applyReport, setApplyReport] = useState(null);

  const rowKey = (p) => `${p.folder || 'INBOX'}:${p.id}`;

  const activeAgentTab = useMemo(
    () => DEFAULT_AGENT_TABS.find((t) => t.id === selectedAgentId) || DEFAULT_AGENT_TABS[0],
    [selectedAgentId]
  );

  const runScan = useCallback(async () => {
    setScanning(true);
    setError('');
    setApplyReport(null);
    try {
      const res = await api('/api/job-agent', {
        method: 'POST',
        body: JSON.stringify({
          action: 'scan',
          agent_id: selectedAgentId,
          provider,
          ...(provider === 'hostinger' && mailbox ? { mailbox } : {}),
          ...(provider === 'resend' && account ? { account } : {}),
          limit,
          includeAlreadyTriaged,
        }),
      });
      const proposals = Array.isArray(res.proposals) ? res.proposals : [];
      setScanResult(res);

      const initialSelected = new Set();
      const initialStages = {};
      for (const p of proposals) {
        const key = `${p.folder || 'INBOX'}:${p.id}`;
        initialStages[key] = p.recommended_stage || p.current_stage || 'Inbox';
        if (p.should_move) {
          initialSelected.add(key);
        }
      }
      setSelectedIds(initialSelected);
      setStageOverrides(initialStages);
      setFilterTab(initialSelected.size > 0 ? 'ready' : 'all');
    } catch (err) {
      setError(err?.message || 'Failed to scan inbox pipeline.');
    } finally {
      setScanning(false);
    }
  }, [api, selectedAgentId, provider, mailbox, account, limit, includeAlreadyTriaged]);

  useEffect(() => {
    if (open) {
      void runScan();
    } else {
      setError('');
      setApplyReport(null);
    }
  }, [open, runScan]);

  const proposals = useMemo(() => scanResult?.proposals || [], [scanResult]);
  const readyProposals = useMemo(() => proposals.filter((p) => p.should_move), [proposals]);
  const stayProposals = useMemo(() => proposals.filter((p) => !p.should_move), [proposals]);

  const visibleProposals = useMemo(() => {
    if (filterTab === 'ready') return readyProposals;
    if (filterTab === 'stay') return stayProposals;
    return proposals;
  }, [filterTab, proposals, readyProposals, stayProposals]);

  const toggleRow = (key) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectAllReady = () => {
    setSelectedIds(new Set(readyProposals.map(rowKey)));
  };

  const deselectAll = () => {
    setSelectedIds(new Set());
  };

  const handleApply = async () => {
    const chosen = proposals.filter((p) => selectedIds.has(rowKey(p)));
    if (!chosen.length) return;
    setApplying(true);
    setError('');
    setApplyReport(null);
    try {
      const decisions = chosen.map((p) => {
        const key = rowKey(p);
        const targetStage = stageOverrides[key] || p.recommended_stage || p.current_stage || 'Inbox';
        return {
          id: p.id,
          folder: p.folder || 'INBOX',
          from: p.from,
          subject: p.subject,
          snippet: p.snippet,
          message_id: p.message_id,
          agent_id: p.agent_id,
          agent_slug: p.agent_slug,
          target_stage: targetStage,
          company: p.company,
          role: p.role,
          engagement_type: p.engagement_type,
          work_mode: p.work_mode,
          rate_or_comp: p.rate_or_comp,
          fit_score: p.fit_score,
          confidence: p.confidence,
          reason: p.reason,
          move_imap_folder: provider === 'hostinger' ? moveImapFolder : false,
          create_job_prospect: createJobProspect,
        };
      });

      const res = await api('/api/job-agent', {
        method: 'POST',
        body: JSON.stringify({
          action: 'apply',
          agent_id: selectedAgentId,
          provider,
          ...(provider === 'hostinger' && mailbox ? { mailbox } : {}),
          decisions,
        }),
      });
      setApplyReport(res);
      if (onApplied) {
        await onApplied();
      }

      const appliedIds = new Set((res.applied || []).map((a) => `${a.source_folder || 'INBOX'}:${a.id}`));
      setSelectedIds((prev) => new Set([...prev].filter((k) => !appliedIds.has(k))));
      if (scanResult) {
        setScanResult((prev) =>
          prev
            ? {
                ...prev,
                proposals: (prev.proposals || []).map((p) => {
                  const hit = (res.applied || []).find(
                    (a) => String(a.id) === String(p.id) && (a.source_folder || 'INBOX') === (p.folder || 'INBOX')
                  );
                  return hit
                    ? {
                        ...p,
                        already_triaged: true,
                        should_move: false,
                        current_stage: hit.target_stage,
                        folder: hit.effective_folder || p.folder,
                        id: hit.effective_id || p.id,
                      }
                    : p;
                }),
              }
            : prev
        );
      }
    } catch (err) {
      setError(err?.message || 'Failed to apply approved pipeline moves.');
    } finally {
      setApplying(false);
    }
  };

  if (!open) return null;

  const movedBreakdown = applyReport?.summary?.movedByStage
    ? Object.entries(applyReport.summary.movedByStage)
        .map(([stage, count]) => `${stage}: ${count}`)
        .join(' · ')
    : '';

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-label="Inbox Pipeline Agents Review"
        className="w-full max-w-3xl h-full bg-background border-l shadow-xl flex flex-col text-sm"
      >
        {/* Header */}
        <header className="px-4 py-3 border-b flex items-center justify-between gap-3 shrink-0 bg-muted/20">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-md bg-primary/15 text-primary flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-semibold text-sm truncate">Inbox Pipeline Agents</h2>
              <p className="text-[11px] text-muted-foreground truncate">
                {activeAgentTab.desc} • {provider === 'hostinger' ? mailbox || 'Hostinger' : account !== 'all' ? account : 'Resend'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded hover:bg-muted text-muted-foreground cursor-pointer"
            aria-label="Close Pipeline Agents"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Agent Selector Strip */}
        <div className="px-4 py-2 border-b bg-muted/10 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {DEFAULT_AGENT_TABS.map((agent) => {
            const active = selectedAgentId === agent.id;
            return (
              <button
                key={agent.id}
                type="button"
                disabled={applying}
                onClick={() => setSelectedAgentId(agent.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background hover:bg-muted text-muted-foreground border-border'
                }`}
              >
                <span>{agent.label}</span>
                {agent.target && (
                  <span className={active ? 'opacity-90' : 'opacity-65'}>→ {agent.target}</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Controls */}
        <div className="px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <label className="inline-flex items-center gap-1.5 text-muted-foreground">
              <span>Scan up to</span>
              <select
                value={limit}
                onChange={(e) => setLimit(Number(e.target.value))}
                disabled={scanning || applying}
                className="h-7 px-1.5 rounded border bg-background text-foreground"
              >
                <option value={10}>10</option>
                <option value={15}>15</option>
                <option value={20}>20</option>
                <option value={25}>25</option>
              </select>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeAlreadyTriaged}
                onChange={(e) => setIncludeAlreadyTriaged(e.target.checked)}
                disabled={scanning || applying}
              />
              <span>Include already triaged</span>
            </label>
            <button
              type="button"
              onClick={runScan}
              disabled={scanning || applying}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border bg-background hover:bg-muted disabled:opacity-50 font-medium cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
              <span>{scanning ? 'Scanning...' : 'Re-scan'}</span>
            </button>
          </div>

          {scanResult && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-medium">
                {engineLabel(scanResult.engine, scanResult.model, scanResult.fallbackUsed)}
              </span>
              <span className="text-muted-foreground">
                Scanned {scanResult.scannedCount} · Ready {scanResult.actionableCount ?? readyProposals.length} · Skipped {scanResult.skippedCount ?? scanResult.skippedTriagedCount ?? 0}
              </span>
            </div>
          )}
        </div>

        {/* Filter tabs & bulk controls */}
        <div className="px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
          <div className="inline-flex rounded border overflow-hidden">
            {[
              { id: 'ready', label: `Ready to Move (${readyProposals.length})` },
              { id: 'all', label: `All Scanned (${proposals.length})` },
              { id: 'stay', label: `Stay / No Move (${stayProposals.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterTab(t.id)}
                className={`px-2.5 py-1 font-medium cursor-pointer border-r last:border-r-0 ${
                  filterTab === t.id ? 'bg-primary text-primary-foreground' : 'bg-background hover:bg-muted text-muted-foreground'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={selectAllReady}
              disabled={!readyProposals.length || applying}
              className="text-primary hover:underline disabled:opacity-40 cursor-pointer"
            >
              Select All Ready
            </button>
            <span className="text-muted-foreground">·</span>
            <button
              type="button"
              onClick={deselectAll}
              disabled={!selectedIds.size || applying}
              className="text-muted-foreground hover:text-foreground disabled:opacity-40 cursor-pointer"
            >
              Deselect All
            </button>
          </div>
        </div>

        {/* Banners */}
        {error && (
          <div role="alert" className="mx-4 mt-3 p-2.5 rounded border border-destructive/40 bg-destructive/10 text-destructive text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {applyReport && (
          <div className="mx-4 mt-3 p-2.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-300 flex-wrap">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                Moved {applyReport.summary?.appliedCount || 0} emails · {applyReport.summary?.imapMovedCount || 0} IMAP moves · {applyReport.summary?.prospectsCreatedCount || 0} job_prospect updates
              </span>
              {movedBreakdown && (
                <span className="text-emerald-800/80 dark:text-emerald-200/80 font-normal">
                  ({movedBreakdown})
                </span>
              )}
            </div>
            {applyReport.errors?.length > 0 && (
              <ul className="pl-5 list-disc text-destructive space-y-0.5">
                {applyReport.errors.map((e, idx) => (
                  <li key={idx}>{e.error}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Proposal list */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {scanning ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <span className="text-xs">
                Running {activeAgentTab.label} across {(activeAgentTab.id === 'all' ? 'all pipeline folders' : 'source folders')} (read-only)…
              </span>
            </div>
          ) : visibleProposals.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground text-xs">
              {proposals.length === 0
                ? 'No new emails to scan for this agent. Try checking "Include already triaged" and clicking Re-scan.'
                : 'No emails match this filter tab.'}
            </div>
          ) : (
            visibleProposals.map((p) => {
              const key = rowKey(p);
              const checked = selectedIds.has(key);
              const targetStage = stageOverrides[key] || p.recommended_stage || p.current_stage || 'Inbox';
              const fromLabel = p.current_stage || p.folder || 'INBOX';
              const toLabel = targetStage === 'Inbox' ? 'General' : targetStage;
              const isMoving = fromLabel.toLowerCase() !== targetStage.toLowerCase();

              return (
                <div
                  key={key}
                  className={`rounded-lg border p-3 transition-colors ${
                    checked ? 'border-primary/60 bg-primary/[0.03]' : 'bg-background hover:bg-muted/20'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleRow(key)}
                      disabled={applying}
                      className="mt-1 cursor-pointer"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-medium text-xs leading-snug break-words">{p.subject}</div>
                          <div className="text-[11px] text-muted-foreground truncate">
                            {p.from} {p.created_at ? `• ${formatShortDate(p.created_at)}` : ''}
                            {p.folder ? ` • Folder: ${p.folder}` : ''}
                          </div>
                        </div>
                        <select
                          value={targetStage}
                          onChange={(e) => setStageOverrides((prev) => ({ ...prev, [key]: e.target.value }))}
                          disabled={applying}
                          aria-label={`Target stage for ${p.subject}`}
                          className="h-7 px-2 rounded border bg-background text-xs shrink-0"
                        >
                          {STAGE_OPTIONS.map((s) => (
                            <option key={s} value={s}>
                              {s === 'Inbox' ? 'General' : s}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        {p.agent_name && (
                          <span className={`px-1.5 py-0.5 rounded font-medium ${agentBadgeClass(p.agent_id)}`}>
                            {p.agent_name}
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-medium ${
                            isMoving
                              ? 'bg-primary/10 text-primary'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          <span>{fromLabel === 'Inbox' ? 'INBOX' : fromLabel}</span>
                          {isMoving && (
                            <>
                              <ArrowRight className="w-2.5 h-2.5" />
                              <span>{toLabel}</span>
                            </>
                          )}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                          {p.confidence}%
                        </span>
                        {p.fit_score > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-700 dark:text-violet-300 font-medium">
                            Fit {p.fit_score}
                          </span>
                        )}
                        {p.engagement_type && p.engagement_type !== 'Unknown' && (
                          <span className="px-1.5 py-0.5 rounded bg-muted">{p.engagement_type}</span>
                        )}
                        {p.work_mode && p.work_mode !== 'Unknown' && (
                          <span className="px-1.5 py-0.5 rounded bg-muted">{p.work_mode}</span>
                        )}
                        {p.rate_or_comp && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300">
                            {p.rate_or_comp}
                          </span>
                        )}
                        {p.company && p.company !== 'Unknown' && (
                          <span className="px-1.5 py-0.5 rounded border text-muted-foreground">{p.company}</span>
                        )}
                      </div>

                      {p.role && (p.is_prospect || targetStage === 'Rejected') && (
                        <div className="text-[11px] text-foreground/80">
                          <span className="text-muted-foreground">Role:</span> {p.role}
                        </div>
                      )}

                      {p.reason && (
                        <div className="text-[11px] text-muted-foreground italic">{p.reason}</div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <footer className="px-4 py-3 border-t bg-muted/20 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            {provider === 'hostinger' && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={moveImapFolder}
                  onChange={(e) => setMoveImapFolder(e.target.checked)}
                  disabled={applying}
                />
                <span>Move to Hostinger IMAP namesake folders</span>
              </label>
            )}
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={createJobProspect}
                onChange={(e) => setCreateJobProspect(e.target.checked)}
                disabled={applying}
              />
              <span>Upsert Spoke job_prospect records & timestamps</span>
            </label>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={applying}
              className="px-3 py-1.5 rounded border bg-background hover:bg-muted text-xs cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={applying || scanning || selectedIds.size === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 text-xs font-medium cursor-pointer"
            >
              {applying ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FolderInput className="w-3.5 h-3.5" />
              )}
              <span>
                {applying
                  ? 'Moving…'
                  : `Approve & Move Selected (${selectedIds.size})`}
              </span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

export default JobAgentDrawer;
