import React, { useState, useRef, useEffect } from 'react';
import {
  CheckCircle2, Clock, ChevronDown,
  FileText, Search, FilePen, Shield, MessageSquareMore, ClipboardCheck,
  Send, BadgeCheck, CalendarClock, Users, X, Eye, Check
} from 'lucide-react';
import { useViewAs } from '../ViewAsContext';
import { DEFAULT_TAX_YEARS } from '../api/taxYearsService';
import { getTaxYearLifecycle, saveTaxYearLifecycle } from '../api/taxService';

// ─────────────────────────────────────────────────────────────────────────────
// WORKFLOW STAGES — 8 Steps of the Tax Filing Lifecycle
// ─────────────────────────────────────────────────────────────────────────────
const STAGES = [
  {
    id: 'collection',
    label: 'Doc Collection',
    shortLabel: 'Collect',
    icon: FileText,
    deadline: 'Feb 1',
    owner: 'Jishnu + Deepika',
    checklist: [
      { id: 'w2', label: 'W-2 from all employers uploaded', done: false },
      { id: '1099b', label: '1099-B Fidelity ••9414 uploaded', done: false },
      { id: '1099div', label: '1099-DIV uploaded', done: false },
      { id: 'schc', label: 'Schedule C business expense ledger', done: false },
      { id: '1098', label: '1098 Mortgage Interest', done: false },
      { id: 'proptax', label: 'Property tax statements (all 4 properties)', done: false },
    ]
  },
  {
    id: 'extraction',
    label: 'Data Extraction',
    shortLabel: 'Extract',
    icon: Search,
    deadline: 'Feb 15',
    owner: 'CloudBot / AI',
    checklist: [
      { id: 'parse_w2', label: 'W-2 Box 1 & Box 2 parsed', done: false },
      { id: 'parse_1099b', label: '1099-B cost basis extracted', done: false },
      { id: 'parse_schc', label: 'Schedule C totals auto-populated', done: false },
      { id: 'parse_mort', label: 'Mortgage interest auto-populated', done: false },
    ]
  },
  {
    id: 'forms',
    label: 'Forms Populated',
    shortLabel: 'Forms',
    icon: FilePen,
    deadline: 'Mar 1',
    owner: 'Jishnu',
    checklist: [
      { id: 'f1040_1a', label: '1040 Line 1a – W2 wages verified', done: false },
      { id: 'f1040_7', label: '1040 Line 7 – Cap gains confirmed', done: false },
      { id: 'fschc_net', label: 'Sched C net profit/loss confirmed', done: false },
      { id: 'fschd', label: 'Schedule D reconciled with 1099-B', done: false },
    ]
  },
  {
    id: 'cpa_audit',
    label: 'CPA Audit',
    shortLabel: 'Audit',
    icon: Shield,
    deadline: 'Mar 15',
    owner: 'David Ramsey CPA',
    checklist: [
      { id: 'qbi', label: 'Section 199A QBI deduction reviewed', done: false },
      { id: 'sep', label: 'SEP-IRA contribution verified', done: false },
      { id: 'homeoff', label: 'Home office deduction substantiated', done: false },
      { id: 'matpart', label: 'Comfort Foods material participation confirmed', done: false },
    ]
  },
  {
    id: 'qa',
    label: 'Q&A / Responses',
    shortLabel: 'Q&A',
    icon: MessageSquareMore,
    deadline: 'Mar 22',
    owner: 'Jishnu + Deepika',
    checklist: [
      { id: 'qa_comfort', label: 'Comfort Foods loss documentation responded', done: false },
      { id: 'qa_cb', label: 'CloudBaud LLC wages paid clarified', done: false },
      { id: 'qa_estpay', label: 'Estimated payment history confirmed', done: false },
    ]
  },
  {
    id: 'audit_complete',
    label: 'Audit Complete',
    shortLabel: 'Signed Off',
    icon: ClipboardCheck,
    deadline: 'Apr 1',
    owner: 'David Ramsey CPA',
    checklist: [
      { id: 'sign_jishnu', label: 'Jishnu signature obtained', done: false },
      { id: 'sign_deepika', label: 'Deepika signature obtained', done: false },
      { id: 'cpa_final', label: 'CPA final review sign-off', done: false },
    ]
  },
  {
    id: 'filing',
    label: 'IRS Filing',
    shortLabel: 'E-File',
    icon: Send,
    deadline: 'Apr 15',
    owner: 'David Ramsey CPA',
    checklist: [
      { id: 'efile', label: '1040 e-filed via IRS MeF', done: false },
      { id: 'state', label: 'State return filed', done: false },
      { id: 'payment', label: 'Balance due / refund initiated', done: false },
    ]
  },
  {
    id: 'accepted',
    label: 'IRS Accepted',
    shortLabel: 'Accepted',
    icon: BadgeCheck,
    deadline: 'Apr 21',
    owner: 'System',
    checklist: [
      { id: 'irs_ack', label: 'IRS acknowledgement received', done: false },
      { id: 'state_ack', label: 'State acknowledgement received', done: false },
      { id: 'archive', label: 'Return archived in document vault', done: false },
    ]
  },
];

function getStageStatus(index, activeStage) {
  if (index < activeStage) return 'done';
  if (index === activeStage) return 'active';
  return 'upcoming';
}

// ─────────────────────────────────────────────────────────────────────────────
// COMPONENT
// ─────────────────────────────────────────────────────────────────────────────
export default function TaxWorkflowProgressBar({ year = 2020, years = DEFAULT_TAX_YEARS, onYearChange, onOpenDocCollection }) {
  const [openStageId, setOpenStageId] = useState(null);
  const [showPeopleDropdown, setShowPeopleDropdown] = useState(false);
  const [activeStage, setActiveStage] = useState(0);
  const [checklistState, setChecklistState] = useState({});
  const flyoutRef = useRef(null);

  const { personas, activePersona, setViewAs } = useViewAs();
  const overallPct = Math.round((activeStage / (STAGES.length - 1)) * 100);

  // Hydrate per-year lifecycle stage & checklist from localStorage cache + Spoke saas.entities
  useEffect(() => {
    let cancelled = false;
    const cacheKey = `cloudbaud_tax_lifecycle_${year}`;
    let cached = null;
    try {
      const raw = localStorage.getItem(cacheKey);
      if (raw) cached = JSON.parse(raw);
    } catch {
      cached = null;
    }
    setActiveStage(Number.isFinite(Number(cached?.activeStage)) ? Number(cached.activeStage) : 0);
    setChecklistState(cached?.checklist && typeof cached.checklist === 'object' ? cached.checklist : {});

    getTaxYearLifecycle(year).then((remote) => {
      if (cancelled || !remote) return;
      const nextStage = Number.isFinite(Number(remote.activeStage)) ? Number(remote.activeStage) : 0;
      const nextChecklist = remote.checklist && typeof remote.checklist === 'object' ? remote.checklist : {};
      setActiveStage(nextStage);
      setChecklistState(nextChecklist);
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ activeStage: nextStage, checklist: nextChecklist }));
      } catch {
        // Ignore storage quota errors
      }
    });

    return () => {
      cancelled = true;
    };
  }, [year]);

  const persistLifecycle = (nextStage, nextChecklist) => {
    const cacheKey = `cloudbaud_tax_lifecycle_${year}`;
    try {
      localStorage.setItem(cacheKey, JSON.stringify({ activeStage: nextStage, checklist: nextChecklist }));
    } catch {
      // Ignore storage quota errors
    }
    saveTaxYearLifecycle(year, { activeStage: nextStage, checklist: nextChecklist }).catch((err) => {
      console.debug('Spoke lifecycle sync skipped:', err);
    });
  };

  const handleToggleChecklistItem = (itemId) => {
    setChecklistState((prev) => {
      const nextChecklist = { ...prev, [itemId]: !prev[itemId] };
      persistLifecycle(activeStage, nextChecklist);
      return nextChecklist;
    });
  };

  const handleSetActiveStage = (stageIndex) => {
    setActiveStage(stageIndex);
    persistLifecycle(stageIndex, checklistState);
  };

  // Close flyouts on outside click
  useEffect(() => {
    const handleOutside = (e) => {
      if (flyoutRef.current && !flyoutRef.current.contains(e.target)) {
        setOpenStageId(null);
        setShowPeopleDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  return (
    <div className="relative shrink-0 bg-[#0c1220] border-b border-white/10" ref={flyoutRef}>
      {/* ── BAR ── */}
      <div className="flex items-stretch min-h-[58px] px-3 gap-1 overflow-x-auto bg-[#0a101d]">

        {/* Left label & Year Selector */}
        <div className="flex items-center gap-2.5 pr-4 border-r border-white/15 shrink-0 mr-1">
          <div className="p-1.5 rounded-lg bg-blue-600/20 text-blue-400 border border-blue-500/30">
            <CalendarClock className="size-4.5 text-blue-400 shrink-0" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-white whitespace-nowrap">Tax Return</span>
              <select
                value={year}
                onChange={(e) => onYearChange?.(Number(e.target.value))}
                className="bg-[#152238] border border-blue-500/40 rounded-md px-2 py-0.5 text-xs font-bold text-emerald-300 focus:outline-none focus:ring-2 focus:ring-blue-400 cursor-pointer shadow-sm"
                title="Switch Tax Year"
              >
                {(years && years.length > 0 ? years : DEFAULT_TAX_YEARS).map(y => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
            <div className="text-[11px] font-semibold text-blue-300 whitespace-nowrap mt-0.5">{overallPct}% complete</div>
          </div>
        </div>

        {/* Stages */}
        {STAGES.map((stage, i) => {
          const status = getStageStatus(i, activeStage);
          const Icon = stage.icon;
          const isOpen = openStageId === stage.id;
          const checkDone = stage.checklist.filter(c => Boolean(checklistState[c.id])).length;
          const checkTotal = stage.checklist.length;
          const isDue = status === 'active';
          const isPast = status === 'done';

          return (
            <button
              key={stage.id}
              onClick={() => {
                setShowPeopleDropdown(false);
                setOpenStageId(isOpen ? null : stage.id);
              }}
              className={`relative flex items-center gap-2 px-3.5 py-2 shrink-0 transition rounded-lg my-1 select-none border group
                ${isPast
                  ? 'text-emerald-200 bg-emerald-950/40 border-emerald-500/40 hover:bg-emerald-900/40 hover:border-emerald-400'
                  : isDue
                  ? 'text-white bg-blue-600/30 border-blue-400 shadow-[0_0_12px_rgba(59,130,246,0.35)] ring-1 ring-blue-400/50'
                  : 'text-slate-200 bg-slate-900/60 border-white/10 hover:bg-slate-800 hover:text-white hover:border-white/25'}
              `}
              title={`${stage.label} — Due: ${stage.deadline} — Owner: ${stage.owner}`}
            >
              {/* Step number badge */}
              <span className={`size-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 border ${
                isPast
                  ? 'bg-emerald-500 text-slate-950 border-emerald-300 font-extrabold'
                  : isDue
                  ? 'bg-blue-500 text-white border-blue-300 animate-pulse font-extrabold'
                  : 'bg-slate-800 text-slate-300 border-white/20'
              }`}>
                {isPast ? '✓' : (i + 1)}
              </span>

              {/* Status icon */}
              {isPast ? (
                <CheckCircle2 className="size-4 text-emerald-400 shrink-0" />
              ) : isDue ? (
                <Clock className="size-4 text-blue-300 animate-pulse shrink-0" />
              ) : (
                <Icon className="size-4 text-slate-300 shrink-0" />
              )}

              {/* Label + deadline */}
              <div className="text-left leading-tight">
                <div className={`text-xs font-bold whitespace-nowrap ${isDue ? 'text-white' : isPast ? 'text-emerald-100' : 'text-slate-100'}`}>
                  {stage.shortLabel}
                </div>
                <div className={`text-[11px] font-medium whitespace-nowrap ${
                  isDue ? 'text-blue-200 font-semibold' : isPast ? 'text-emerald-400' : 'text-slate-300'
                }`}>
                  {isDue ? `Due ${stage.deadline}` : isPast ? `✓ ${stage.deadline}` : stage.deadline}
                </div>
              </div>

              {/* Mini checklist progress badge (active stage only) */}
              {isDue && (
                <span className="ml-1 text-[10px] bg-blue-500/30 border border-blue-400/60 text-blue-200 px-1.5 py-0.5 rounded font-mono font-bold">
                  {checkDone}/{checkTotal}
                </span>
              )}

              {/* Chevron hint */}
              <ChevronDown className={`size-3.5 ml-0.5 shrink-0 opacity-60 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>
          );
        })}

        {/* Right: Real Authorized Participants Section */}
        <div className="ml-auto pl-3 flex items-center gap-2 shrink-0 relative">
          <button
            onClick={() => {
              setOpenStageId(null);
              setShowPeopleDropdown(!showPeopleDropdown);
            }}
            className="flex items-center gap-1.5 p-1 px-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition text-left"
            title="View Authorized Filing Team (Click to switch persona or view permissions)"
          >
            <Users className="size-3.5 text-blue-400" />
            <div className="hidden lg:flex flex-col">
              <span className="text-[10px] text-white/50 leading-none">Authorized Team</span>
              <span className="text-[11px] font-semibold text-white leading-tight truncate max-w-[90px]">
                {activePersona?.name || 'Authorized'}
              </span>
            </div>
            <div className="flex -space-x-1.5 ml-1">
              {personas.filter(p => p.id !== '').map((p) => (
                <div
                  key={p.id || p.name}
                  title={`${p.name} (${p.role})`}
                  className={`size-6 rounded-full border-2 border-[#0c1220] flex items-center justify-center text-[10px] font-bold shadow-sm ${p.color} text-white`}
                >
                  {p.initials}
                </div>
              ))}
            </div>
            <ChevronDown className={`size-3 text-white/40 transition-transform ${showPeopleDropdown ? 'rotate-180' : ''}`} />
          </button>

          {/* People Dropdown Flyout */}
          {showPeopleDropdown && (
            <div className="absolute right-0 top-full mt-1 w-72 bg-[#0d1525] border border-white/15 rounded-xl shadow-2xl z-50 p-3 text-white">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/10">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <Users className="size-3.5 text-blue-400" />
                  <span>Authorized Tax Team</span>
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-medium">
                  {personas.length} Members
                </span>
              </div>

              <div className="space-y-1.5">
                {personas.map((p) => {
                  const isSelected = activePersona?.id === p.id;
                  return (
                    <div
                      key={p.id || p.name}
                      onClick={() => {
                        setViewAs(p.id);
                        setShowPeopleDropdown(false);
                      }}
                      className={`flex items-center justify-between p-2 rounded-lg cursor-pointer transition ${
                        isSelected ? 'bg-blue-600/20 border border-blue-500/40 text-white' : 'hover:bg-white/5 text-white/80'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div className={`size-7 rounded-full flex items-center justify-center text-[10px] font-bold text-white shadow-sm ${p.color}`}>
                          {p.initials}
                        </div>
                        <div>
                          <div className="text-xs font-semibold flex items-center gap-1.5">
                            <span>{p.name}</span>
                            {isSelected && <span className="text-[10px] bg-blue-500 text-white px-1 rounded font-normal">Active</span>}
                          </div>
                          <div className="text-[10px] text-white/50">{p.role}</div>
                        </div>
                      </div>
                      <button
                        className="text-[10px] px-2 py-1 rounded bg-white/5 hover:bg-white/15 text-white/70 hover:text-white flex items-center gap-1 border border-white/10"
                        title={`View As ${p.name}`}
                      >
                        <Eye className="size-2.5 text-blue-400" />
                        <span>View</span>
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="mt-3 pt-2 border-t border-white/10 text-[10px] text-white/40 text-center">
                Access Level: <b>Full Joint Filing & Review Permissions</b>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── HIGH VISIBILITY PROGRESS FILL LINE ── */}
      <div className="h-1.5 bg-slate-950/80 border-t border-b border-white/15 w-full overflow-hidden relative">
        <div
          className="h-full bg-gradient-to-r from-blue-500 via-indigo-400 to-emerald-400 shadow-[0_0_8px_rgba(59,130,246,0.8)] transition-all duration-700 rounded-r"
          style={{ width: `${overallPct}%` }}
        />
      </div>

      {/* ── HOVER-DOWN AUDIT CHECKLIST FLYOUT ── */}
      {openStageId && (() => {
        const stage = STAGES.find(s => s.id === openStageId);
        if (!stage) return null;
        const stageIndex = STAGES.indexOf(stage);
        const status = getStageStatus(stageIndex, activeStage);
        const doneCount = stage.checklist.filter(c => Boolean(checklistState[c.id])).length;

        return (
          <div className="absolute top-full left-0 right-0 z-50 bg-[#0d1525] border border-white/15 shadow-2xl shadow-black/60">
            {/* Flyout Header */}
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10 bg-[#0b101c]">
              <div className="flex items-center gap-2">
                <stage.icon className={`size-4 ${
                  status === 'done' ? 'text-emerald-400' :
                  status === 'active' ? 'text-blue-400' :
                  'text-white/40'
                }`} />
                <span className="text-sm font-bold text-white">{stage.label}</span>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                  status === 'done' ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' :
                  status === 'active' ? 'bg-blue-500/15 text-blue-300 border border-blue-500/30' :
                  'bg-white/5 text-white/30 border border-white/10'
                }`}>
                  {status === 'done' ? 'Completed' : status === 'active' ? 'In Progress' : 'Upcoming'}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-[11px] text-white/50">
                  <span className="text-white/80 font-semibold">Owner:</span> {stage.owner}
                </div>
                <div className={`text-[11px] font-semibold flex items-center gap-1 ${
                  status === 'active' ? 'text-amber-400' : status === 'done' ? 'text-emerald-400' : 'text-white/30'
                }`}>
                  <CalendarClock className="size-3.5" />
                  Deadline: {stage.deadline}
                </div>
                <div className="text-[11px] text-white/50">
                  {doneCount}/{stage.checklist.length} done
                </div>
                {stageIndex !== activeStage && (
                  <button
                    type="button"
                    onClick={() => handleSetActiveStage(stageIndex)}
                    className="px-2.5 py-1 rounded bg-blue-600/30 hover:bg-blue-600 text-blue-200 hover:text-white border border-blue-500/40 text-[11px] font-semibold transition cursor-pointer"
                  >
                    Set as Active Stage
                  </button>
                )}
                <button
                  onClick={() => setOpenStageId(null)}
                  className="p-1 rounded hover:bg-white/10 text-white/40 hover:text-white transition"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            </div>

            {/* Checklist Items */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-0 divide-x divide-y divide-white/5">
              {stage.checklist.map((item) => {
                const isChecked = Boolean(checklistState[item.id]);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleToggleChecklistItem(item.id)}
                    className={`flex items-start gap-2.5 px-4 py-3 text-left transition cursor-pointer ${
                      isChecked ? 'opacity-65' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className={`mt-0.5 size-4 rounded border flex items-center justify-center shrink-0 ${
                      isChecked
                        ? 'bg-emerald-500/20 border-emerald-500/50'
                        : 'border-white/20 bg-white/5'
                    }`}>
                      {isChecked && <CheckCircle2 className="size-3 text-emerald-400" />}
                    </div>
                    <span className={`text-[12px] leading-snug ${
                      isChecked ? 'line-through text-white/30' : 'text-white/80'
                    }`}>
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Mini progress bar & action button in flyout */}
            <div className="px-4 py-2 border-t border-white/10 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3 flex-1 min-w-[200px]">
                <div className="flex-1 h-1.5 bg-white/5 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-blue-500 to-emerald-400 rounded-full transition-all"
                    style={{ width: `${Math.round((doneCount / stage.checklist.length) * 100)}%` }}
                  />
                </div>
                <span className="text-[10px] text-white/40 shrink-0">
                  {Math.round((doneCount / stage.checklist.length) * 100)}% of this step
                </span>
              </div>

              {stage.id === 'collection' && (
                <button
                  onClick={() => {
                    setOpenStageId(null);
                    onOpenDocCollection?.();
                  }}
                  className="px-3 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded text-xs font-semibold flex items-center gap-1.5 shadow-sm transition"
                  title="Open Master Doc Collection Checklist in Worksheet"
                >
                  <FileText className="size-3" />
                  <span>Open Master Doc Checklist (65 Items) →</span>
                </button>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
