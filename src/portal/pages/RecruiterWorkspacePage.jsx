import React, { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  FileText,
  Download,
  MessageSquare,
  Calendar,
  CheckCircle2,
  Mail,
  Phone,
  Linkedin,
  Github,
  ShieldCheck,
  Sparkles,
  Send,
  Clock,
  MapPin,
  Copy,
  Check,
  Loader2,
  GripVertical,
  Layers,
  ZoomIn,
  ZoomOut,
  Printer,
  Maximize2,
  FileCheck2,
} from 'lucide-react';
import { listSpokeEntities, updateSpokeEntity } from '@/shared/lib/spokeEntitiesClient';
import { useAuth } from '@/shared/contexts/AuthContext';

const TOPIC_OPTIONS = [
  'Schedule Screening Call',
  'Technical / Architecture Question',
  'Compensation & Availability',
  'Share Next Steps / Feedback',
];

const DURATION_OPTIONS = ['15 min Intro Call', '30 min Deep Dive', '45 min Architecture Screen'];

export default function RecruiterWorkspacePage() {
  const { roleSlug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, viewAs } = useAuth();
  const [role, setRole] = useState(null);
  const [loadingRole, setLoadingRole] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Internal-only admin check (strictly false for recruiters, View As recruiter, or anonymous visitors)
  const realRoles = Array.isArray(user?.roles) ? user.roles.map((r) => String(r || '').toLowerCase()) : [];
  const isInternalAdmin =
    !viewAs?.role && realRoles.some((r) => ['app_admin', 'app_owner', 'sys_admin', 'sysadmin'].includes(r));
  const [linkedDeal, setLinkedDeal] = useState(null);
  const [advancingDeal, setAdvancingDeal] = useState(false);

  // Right-panel active tab synced with ?tab=resume|alignment|qa|schedule
  const tabFromUrl = searchParams.get('tab');
  const activeTab =
    tabFromUrl === 'qa' || tabFromUrl === 'schedule' || tabFromUrl === 'alignment'
      ? tabFromUrl
      : 'alignment';
  const setActiveTab = (nextTab) => {
    setSearchParams({ tab: nextTab }, { replace: true });
  };

  // Vertical 2-panel split state (left workbench width % on desktop; right is always Word/PDF viewer)
  const splitRef = useRef(null);
  const pdfFrameRef = useRef(null);
  const [leftPct, setLeftPct] = useState(45);
  const [dragging, setDragging] = useState(false);

  // Right-panel Word/PDF Ribbon state
  const [pdfZoom, setPdfZoom] = useState(100);
  const [pdfPage, setPdfPage] = useState(1);
  const [fitMode, setFitMode] = useState('FitH'); // 'FitH' | 'custom'
  const [copiedPdfUrl, setCopiedPdfUrl] = useState(false);

  const [copiedLink, setCopiedLink] = useState(false);

  // Q&A / Note form state
  const [noteForm, setNoteForm] = useState({
    name: '',
    email: '',
    company: '',
    topic: TOPIC_OPTIONS[0],
    message: '',
    website: '', // honeypot
  });
  const [noteStatus, setNoteStatus] = useState('idle');
  const [noteError, setNoteError] = useState('');

  // Schedule request form state
  const [schedForm, setSchedForm] = useState({
    name: '',
    email: '',
    duration: DURATION_OPTIONS[0],
    preferredDay: '',
    preferredWindow: 'Morning (9am–12pm PT)',
    timezone: 'PT (Pacific)',
    notes: '',
    website: '', // honeypot
  });
  const [schedStatus, setSchedStatus] = useState('idle');
  const [schedError, setSchedError] = useState('');

  // Load role configuration strictly from CBDC Spoke Supabase (saas.entities, entity_type = 'job_application')
  useEffect(() => {
    let active = true;
    setLoadingRole(true);
    setLoadError('');
    listSpokeEntities('job_application', { publicRead: true, limit: 50 })
      .then((rows) => {
        if (!active) return;
        const list = Array.isArray(rows) ? rows : [];
        const matched =
          list.find((r) => String(r.slug || '').toLowerCase() === String(roleSlug || '').toLowerCase()) || null;
        if (!matched) {
          setRole(null);
          setLoadError(`Workspace "${roleSlug}" was not found in Supabase.`);
        } else {
          setRole(matched);
          setNoteForm((prev) => ({ ...prev, company: prev.company || matched.company || '' }));
        }
      })
      .catch((err) => {
        if (!active) return;
        setRole(null);
        setLoadError(err?.message || 'Failed to load recruiter workspace from Supabase.');
      })
      .finally(() => {
        if (active) setLoadingRole(false);
      });
    return () => {
      active = false;
    };
  }, [roleSlug]);

  // Drag handler for vertical split divider
  useEffect(() => {
    if (!dragging) return;
    const onMove = (e) => {
      if (!splitRef.current) return;
      const rect = splitRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftPct(Math.max(30, Math.min(75, pct)));
    };
    const onUp = () => setDragging(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragging]);

  // Prevent search engine indexing of this unlisted recruiter room
  useEffect(() => {
    const prevTitle = document.title;
    if (role) {
      document.title = `Jishnu Nath — ${role.roleTitle} (${role.company}) | CloudBaud Workspace`;
    }

    let metaRobots = document.querySelector('meta[name="robots"]');
    let created = false;
    if (!metaRobots) {
      metaRobots = document.createElement('meta');
      metaRobots.setAttribute('name', 'robots');
      document.head.appendChild(metaRobots);
      created = true;
    }
    const prevContent = metaRobots.getAttribute('content');
    metaRobots.setAttribute('content', 'noindex, nofollow');

    return () => {
      document.title = prevTitle;
      if (created) {
        metaRobots.remove();
      } else if (prevContent !== null) {
        metaRobots.setAttribute('content', prevContent);
      } else {
        metaRobots.removeAttribute('content');
      }
    };
  }, [role]);

  // Internal admin only: load linked Sales Pipeline deal (NEVER fetched or rendered for recruiters)
  useEffect(() => {
    if (!isInternalAdmin || !roleSlug) {
      setLinkedDeal(null);
      return;
    }
    let active = true;
    listSpokeEntities('deal', { limit: 100 })
      .then((rows) => {
        if (!active || !Array.isArray(rows)) return;
        const match = rows.find(
          (d) =>
            String(d.workspace_slug || '').toLowerCase() === String(roleSlug).toLowerCase() ||
            String(d.slug || '').toLowerCase() === `deal-${String(roleSlug).toLowerCase()}`
        );
        setLinkedDeal(match || null);
      })
      .catch(() => {
        if (active) setLinkedDeal(null);
      });
    return () => {
      active = false;
    };
  }, [isInternalAdmin, roleSlug]);

  if (loadingRole) {
    return (
      <div className="w-full py-24 flex flex-col items-center justify-center gap-3 text-slate-300">
        <Loader2 className="w-6 h-6 animate-spin text-cyan-400" />
        <p className="text-sm">Loading candidate workspace from Supabase...</p>
      </div>
    );
  }

  if (!role) {
    return (
      <div className="max-w-xl mx-auto px-6 py-20 text-center space-y-3 text-slate-200">
        <h1 className="text-xl font-bold text-white">Candidate Workspace Not Found</h1>
        <p className="text-sm text-slate-400">{loadError || 'This workspace link is invalid or archived.'}</p>
      </div>
    );
  }

  const advanceDealToDevelop = async () => {
    if (!isInternalAdmin || !linkedDeal || linkedDeal.stage === 'develop' || advancingDeal) return;
    setAdvancingDeal(true);
    try {
      const updated = await updateSpokeEntity(linkedDeal.id, 'deal', {
        ...linkedDeal,
        stage: 'develop',
        stage_label: 'Develop',
        nav_path: '/sales-marketing/sales/pipeline/develop',
        invitation_sent_at: new Date().toISOString(),
      });
      setLinkedDeal((prev) => ({
        ...(prev || {}),
        ...(updated || {}),
        stage: 'develop',
        stage_label: 'Develop',
      }));
    } catch {
      // non-blocking
    } finally {
      setAdvancingDeal(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
      // When admin copies the invitation link, automatically advance Qualified Prospect -> Develop in Sales Pipeline
      if (isInternalAdmin && linkedDeal && linkedDeal.stage === 'qualify') {
        void advanceDealToDevelop();
      }
    } catch {
      // ignore clipboard errors
    }
  };

  const submitToEndpoint = async (payload) => {
    const res = await fetch('/api/recruiter-note', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  };

  const handleNoteSubmit = async (e) => {
    e.preventDefault();
    setNoteStatus('submitting');
    setNoteError('');
    try {
      await submitToEndpoint({
        roleSlug: role.slug,
        roleTitle: `${role.roleTitle} — ${role.company}`,
        name: noteForm.name,
        email: noteForm.email,
        company: noteForm.company,
        topic: noteForm.topic,
        message: noteForm.message,
        website: noteForm.website,
      });
      setNoteStatus('sent');
    } catch (err) {
      setNoteStatus('error');
      setNoteError(err.message || 'Could not send note right now.');
    }
  };

  const handleScheduleSubmit = async (e) => {
    e.preventDefault();
    setSchedStatus('submitting');
    setSchedError('');
    const preferredTime = `${schedForm.duration} · ${schedForm.preferredDay || 'Flexible date'} · ${schedForm.preferredWindow} (${schedForm.timezone})`;
    try {
      await submitToEndpoint({
        roleSlug: role.slug,
        roleTitle: `${role.roleTitle} — ${role.company}`,
        name: schedForm.name,
        email: schedForm.email,
        company: role.company,
        topic: `Interview Request: ${schedForm.duration}`,
        preferredTime,
        message: schedForm.notes || `Requested ${preferredTime}`,
        website: schedForm.website,
      });
      setSchedStatus('sent');
    } catch (err) {
      setSchedStatus('error');
      setSchedError(err.message || 'Could not send interview request right now.');
    }
  };

  const mailtoFallback = `mailto:jish.nath@cloudbaud.com?subject=${encodeURIComponent(
    `${role.company} — ${role.roleTitle} | Follow-up`
  )}`;

  return (
    <div className="flex-1 min-h-0 flex flex-col w-full text-slate-100 selection:bg-cyan-500/30">
      {/* Compact Top Workspace Strip */}
      <div
        className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
        style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-violet-500/15 border border-violet-400/30 text-violet-300 text-xs font-medium shrink-0">
            <Sparkles className="w-3 h-3" />
            Candidate Workspace
          </span>
          <span className="text-xs sm:text-sm text-slate-200 truncate">
            <strong className="text-white">Jishnu Nath</strong> &bull; Prepared for{' '}
            <strong className="text-cyan-300">{role.company}</strong> ({role.roleTitle})
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isInternalAdmin && linkedDeal && (
            <button
              type="button"
              onClick={linkedDeal.stage === 'qualify' ? advanceDealToDevelop : undefined}
              disabled={advancingDeal || linkedDeal.stage !== 'qualify'}
              title={
                linkedDeal.stage === 'qualify'
                  ? 'Internal Sales Pipeline: Click (or Copy Link) to advance Qualified Prospect → Develop'
                  : `Internal Sales Pipeline stage: ${linkedDeal.stage}`
              }
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-violet-400/30 bg-violet-500/15 text-violet-200 text-[11px] font-medium transition cursor-pointer disabled:cursor-default"
            >
              <span>
                Sales Stage:{' '}
                <strong className="uppercase">{linkedDeal.stage === 'qualify' ? 'Qualify → Develop' : linkedDeal.stage}</strong>
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/10 bg-white/5 hover:bg-white/10 text-xs text-slate-300 transition cursor-pointer"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedLink ? 'Copied' : isInternalAdmin && linkedDeal?.stage === 'qualify' ? 'Copy Invite Link' : 'Copy Link'}
          </button>
          <a
            href={role.resumeUrl}
            download={role.resumeFilename}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs transition"
          >
            <Download className="w-3.5 h-3.5" />
            Download PDF
          </a>
        </div>
      </div>

      {/* 2-Panel Vertical Split Editor: Left = Workbench | Right = Word/PDF Viewer + Ribbon */}
      <div
        ref={splitRef}
        className={`flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden ${dragging ? 'select-none cursor-col-resize' : ''}`}
      >
        {/* LEFT EDITOR PANEL: Role Alignment, Q&A & Scheduling Workbench */}
        <section
          className="relative z-10 flex flex-col min-w-0 min-h-[420px] lg:min-h-0 overflow-hidden border-b lg:border-b-0"
          style={{
            flexBasis: `${leftPct}%`,
            flexGrow: 0,
            flexShrink: 0,
            borderColor: 'var(--border)',
            background: 'var(--bg-primary)',
          }}
        >
          {/* Left Panel Tab Header */}
          <div
            className="h-10 px-2 border-b flex items-center gap-1 shrink-0 overflow-x-auto"
            style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}
          >
            {[
              { id: 'alignment', label: 'Role Alignment & Bio', icon: Layers },
              { id: 'qa', label: 'Q&A & Notes', icon: MessageSquare },
              { id: 'schedule', label: 'Schedule Call', icon: Calendar },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer shrink-0 ${
                    active
                      ? 'bg-cyan-400/15 text-cyan-300 border border-cyan-400/30'
                      : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Left Panel Scrollable Content */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-5">
            {/* TAB 1: Role Alignment & Candidate Bio */}
            {activeTab === 'alignment' && (
              <>
                <div className="rounded-xl border border-white/10 bg-gradient-to-br from-[#0f172a] via-[#0b1120] to-[#16102b] p-4 sm:p-5 space-y-3">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-cyan-300">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {role.company} &bull; {role.department}
                  </div>
                  <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                    Jishnu Nath
                    <span className="block text-sm font-medium text-violet-300 mt-0.5">
                      AI &amp; Enterprise Cloud Solutions Architect
                    </span>
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{role.headline}</p>

                  <div className="grid grid-cols-2 gap-2.5 pt-2">
                    {(role.quickMetrics || []).map((m) => (
                      <div key={m.label} className="rounded-lg bg-white/[0.03] border border-white/10 p-2.5">
                        <div className="text-[11px] text-slate-400">{m.label}</div>
                        <div className="text-sm font-bold text-white mt-0.5">{m.value}</div>
                        <div className="text-[11px] text-cyan-300/80">{m.sub}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#0b1120] p-4 sm:p-5 space-y-3.5">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-violet-300">
                    {role.company} Role Alignment Snapshot
                  </h2>
                  <div className="space-y-3">
                    {(role.highlights || []).map((h) => (
                      <div key={h.area} className="border-l-2 border-cyan-400/60 pl-3">
                        <div className="text-sm font-semibold text-white">{h.area}</div>
                        <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{h.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#0b1120] p-4 sm:p-5 space-y-3">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-cyan-300">Quick Answers</h2>
                  <div className="space-y-3">
                    {(role.faq || []).map((item) => (
                      <div key={item.q}>
                        <div className="text-xs font-semibold text-white">{item.q}</div>
                        <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{item.a}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* TAB 2: Recruiter Q&A & Notes */}
            {activeTab === 'qa' && (
              <div className="rounded-xl border border-white/10 bg-[#0b1120] p-5">
                <h2 className="text-base font-bold text-white mb-1">Send a Note or Question</h2>
                <p className="text-xs text-slate-400 mb-5">
                  Delivered straight to <span className="text-cyan-300">jish.nath@cloudbaud.com</span> — typically respond within a few hours.
                </p>

                {noteStatus === 'sent' ? (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-center space-y-2.5">
                    <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                    <h3 className="text-base font-bold text-white">Note Received — Thank You!</h3>
                    <p className="text-xs text-slate-300">
                      Your message has been sent to Jishnu. He will reply to{' '}
                      <span className="font-mono text-emerald-300">{noteForm.email}</span> shortly.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setNoteForm((f) => ({ ...f, message: '' }));
                        setNoteStatus('idle');
                      }}
                      className="mt-1 px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition cursor-pointer"
                    >
                      Send Another Note
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleNoteSubmit} className="space-y-3.5">
                    <input
                      type="text"
                      name="website"
                      value={noteForm.website}
                      onChange={(e) => setNoteForm({ ...noteForm, website: e.target.value })}
                      className="hidden"
                      tabIndex={-1}
                      autoComplete="off"
                    />

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">Topic</label>
                      <div className="flex flex-wrap gap-1.5">
                        {TOPIC_OPTIONS.map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setNoteForm({ ...noteForm, topic: t })}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium border transition cursor-pointer ${
                              noteForm.topic === t
                                ? 'bg-violet-500/25 border-violet-400 text-violet-200'
                                : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1">Your Name *</label>
                        <input
                          type="text"
                          required
                          value={noteForm.name}
                          onChange={(e) => setNoteForm({ ...noteForm, name: e.target.value })}
                          placeholder="Jane Doe"
                          className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1">Work Email *</label>
                        <input
                          type="email"
                          required
                          value={noteForm.email}
                          onChange={(e) => setNoteForm({ ...noteForm, email: e.target.value })}
                          placeholder="recruiter@wtwco.com"
                          className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Question, Feedback, or Next Steps *
                      </label>
                      <textarea
                        required
                        rows={5}
                        value={noteForm.message}
                        onChange={(e) => setNoteForm({ ...noteForm, message: e.target.value })}
                        placeholder="Ask about Azure AI Foundry / Copilot Studio / M365 experience, share interview logistics, or leave hiring manager questions..."
                        className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                      />
                    </div>

                    {noteStatus === 'error' && (
                      <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-300">
                        {noteError}{' '}
                        <a href={mailtoFallback} className="underline text-cyan-300 ml-1">
                          Email Jishnu directly instead
                        </a>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <a href={mailtoFallback} className="text-xs text-slate-400 hover:text-cyan-300 transition">
                        Or open in email client &rarr;
                      </a>
                      <button
                        type="submit"
                        disabled={noteStatus === 'submitting'}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 text-slate-950 font-bold text-xs transition cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {noteStatus === 'submitting' ? 'Sending...' : 'Send Note'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* TAB 3: Schedule Interview & Direct Contact */}
            {activeTab === 'schedule' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-white/10 bg-[#0b1120] p-5">
                  <h2 className="text-base font-bold text-white mb-1">Request an Intro or Screening Call</h2>
                  <p className="text-xs text-slate-400 mb-5">
                    Pick a preferred duration and window — I&apos;ll send a calendar invite right away.
                  </p>

                  {schedStatus === 'sent' ? (
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-center space-y-2.5">
                      <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                      <h3 className="text-base font-bold text-white">Call Request Sent!</h3>
                      <p className="text-xs text-slate-300">
                        Jishnu received your preferred time and will send a calendar invite to{' '}
                        <span className="font-mono text-emerald-300">{schedForm.email}</span>.
                      </p>
                      <button
                        type="button"
                        onClick={() => setSchedStatus('idle')}
                        className="mt-1 px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition cursor-pointer"
                      >
                        Suggest Another Time
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleScheduleSubmit} className="space-y-3.5">
                      <input
                        type="text"
                        name="website"
                        value={schedForm.website}
                        onChange={(e) => setSchedForm({ ...schedForm, website: e.target.value })}
                        className="hidden"
                        tabIndex={-1}
                        autoComplete="off"
                      />

                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1.5">Call Length</label>
                        <div className="flex flex-wrap gap-1.5">
                          {DURATION_OPTIONS.map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => setSchedForm({ ...schedForm, duration: d })}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border transition cursor-pointer ${
                                schedForm.duration === d
                                  ? 'bg-cyan-400/20 border-cyan-400 text-cyan-200'
                                  : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                              }`}
                            >
                              <Clock className="w-3 h-3" />
                              {d}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-300 mb-1">Your Name *</label>
                          <input
                            type="text"
                            required
                            value={schedForm.name}
                            onChange={(e) => setSchedForm({ ...schedForm, name: e.target.value })}
                            placeholder="Jane Doe"
                            className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-300 mb-1">Work Email *</label>
                          <input
                            type="email"
                            required
                            value={schedForm.email}
                            onChange={(e) => setSchedForm({ ...schedForm, email: e.target.value })}
                            placeholder="recruiter@wtwco.com"
                            className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-xs font-semibold text-slate-300 mb-1">Date</label>
                          <input
                            type="date"
                            value={schedForm.preferredDay}
                            onChange={(e) => setSchedForm({ ...schedForm, preferredDay: e.target.value })}
                            className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-2.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-300 mb-1">Window</label>
                          <select
                            value={schedForm.preferredWindow}
                            onChange={(e) => setSchedForm({ ...schedForm, preferredWindow: e.target.value })}
                            className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-2.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                          >
                            <option>Morning (9am–12pm PT)</option>
                            <option>Early Afternoon (12pm–3pm PT)</option>
                            <option>Late Afternoon (3pm–5:30pm PT)</option>
                            <option>Flexible</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-300 mb-1">Timezone</label>
                          <select
                            value={schedForm.timezone}
                            onChange={(e) => setSchedForm({ ...schedForm, timezone: e.target.value })}
                            className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-2.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                          >
                            <option>PT (Pacific)</option>
                            <option>MT (Mountain)</option>
                            <option>CT (Central)</option>
                            <option>ET (Eastern)</option>
                            <option>GMT / UK</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1">
                          Optional Notes / Booking Link
                        </label>
                        <textarea
                          rows={3}
                          value={schedForm.notes}
                          onChange={(e) => setSchedForm({ ...schedForm, notes: e.target.value })}
                          placeholder="Paste your Calendly/Teams link or mention anything you'd like to cover..."
                          className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                        />
                      </div>

                      {schedStatus === 'error' && (
                        <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-300">
                          {schedError}{' '}
                          <a href={mailtoFallback} className="underline text-cyan-300 ml-1">
                            Email Jishnu directly instead
                          </a>
                        </div>
                      )}

                      <div className="flex justify-end pt-1">
                        <button
                          type="submit"
                          disabled={schedStatus === 'submitting'}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 text-slate-950 font-bold text-xs transition cursor-pointer"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          {schedStatus === 'submitting' ? 'Sending...' : 'Request Call'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                <div className="rounded-xl border border-white/10 bg-[#0b1120] p-4 space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-violet-300">Direct Contact</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <a
                      href="mailto:jish.nath@cloudbaud.com"
                      className="flex items-center gap-2 p-2.5 rounded-lg bg-white/[0.03] border border-white/10 hover:border-cyan-400/40 transition"
                    >
                      <Mail className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span className="truncate">jish.nath@cloudbaud.com</span>
                    </a>
                    <a
                      href="tel:+14257492101"
                      className="flex items-center gap-2 p-2.5 rounded-lg bg-white/[0.03] border border-white/10 hover:border-cyan-400/40 transition"
                    >
                      <Phone className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span className="truncate">+1 (425) 749-2101</span>
                    </a>
                    <a
                      href="https://www.linkedin.com/in/jishnunath"
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 p-2.5 rounded-lg bg-white/[0.03] border border-white/10 hover:border-cyan-400/40 transition"
                    >
                      <Linkedin className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span className="truncate">linkedin.com/in/jishnunath</span>
                    </a>
                    <a
                      href="https://github.com/jishnunath"
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 p-2.5 rounded-lg bg-white/[0.03] border border-white/10 hover:border-cyan-400/40 transition"
                    >
                      <Github className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span className="truncate">github.com/jishnunath</span>
                    </a>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400 pt-1">
                    <MapPin className="w-3.5 h-3.5 text-cyan-400" />
                    Bellevue, WA 98007 &bull; US Citizen
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* DRAGGABLE VERTICAL SPLIT HANDLE (Desktop) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize editor panels"
          onMouseDown={() => setDragging(true)}
          onDoubleClick={() => setLeftPct(45)}
          title="Drag to resize panels (double-click to reset)"
          className="hidden lg:flex w-1.5 shrink-0 items-center justify-center cursor-col-resize group transition-colors hover:bg-cyan-400/30"
          style={{
            background: dragging ? 'var(--accent)' : 'var(--border)',
          }}
        >
          <GripVertical className="w-3 h-3 text-slate-400 group-hover:text-cyan-300 pointer-events-none" />
        </div>

        {/* RIGHT EDITOR PANEL: Always Word / PDF Document Viewer + Ribbon */}
        <section
          className="flex-1 min-w-0 min-h-[560px] lg:min-h-0 flex flex-col overflow-hidden isolate"
          style={{ background: 'var(--bg-primary)' }}
        >
          {/* Document Tab Bar */}
          <div
            className="h-10 px-3 border-b flex items-center justify-between gap-2 shrink-0"
            style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 min-w-0">
              <FileText className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="truncate">{role.resumeFilename}</span>
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/25 text-[10px] font-medium text-emerald-300 shrink-0">
                <FileCheck2 className="w-3 h-3" />
                PDF &bull; 2 Pages &bull; ATS-Ready
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <a
                href={role.resumeUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-[11px] text-slate-300 transition"
                title="Open PDF in full screen"
              >
                <Maximize2 className="w-3 h-3" />
                <span className="hidden sm:inline">Full Screen</span>
              </a>
            </div>
          </div>

          {/* Document Ribbon Bar (Zoom, Page Jump, Print, Download, Copy URL) */}
          <div
            className="px-3 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 text-[11px]"
            style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
          >
            {/* Left Ribbon Group: Page Jump & Zoom */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <div className="inline-flex items-center rounded-md border border-white/10 bg-white/[0.03] overflow-hidden">
                {[1, 2].map((pg) => (
                  <button
                    key={pg}
                    type="button"
                    onClick={() => setPdfPage(pg)}
                    className={`px-2 py-1 font-medium transition cursor-pointer ${
                      pdfPage === pg
                        ? 'bg-cyan-400/20 text-cyan-300'
                        : 'text-slate-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    Page {pg}
                  </button>
                ))}
              </div>

              <span className="h-4 w-px bg-white/10 mx-0.5 hidden sm:inline-block" />

              <div className="inline-flex items-center rounded-md border border-white/10 bg-white/[0.03] overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    setFitMode('custom');
                    setPdfZoom((z) => Math.max(60, z - 15));
                  }}
                  title="Zoom out"
                  className="px-2 py-1 text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="px-2 py-1 font-mono text-slate-200 border-x border-white/10 min-w-[46px] text-center">
                  {fitMode === 'FitH' ? 'Fit' : `${pdfZoom}%`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFitMode('custom');
                    setPdfZoom((z) => Math.min(200, z + 15));
                  }}
                  title="Zoom in"
                  className="px-2 py-1 text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setFitMode('FitH');
                  setPdfZoom(100);
                }}
                className={`px-2 py-1 rounded-md border text-[11px] font-medium transition cursor-pointer ${
                  fitMode === 'FitH'
                    ? 'border-cyan-400/40 bg-cyan-400/15 text-cyan-300'
                    : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                }`}
              >
                Fit Width
              </button>
            </div>

            {/* Right Ribbon Group: Print, Copy Link, Download */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  try {
                    pdfFrameRef.current?.contentWindow?.focus();
                    pdfFrameRef.current?.contentWindow?.print();
                  } catch {
                    window.open(role.resumeUrl, '_blank', 'noopener,noreferrer');
                  }
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-white/10 bg-white/[0.03] hover:bg-white/10 text-slate-300 transition cursor-pointer"
                title="Print resume"
              >
                <Printer className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Print</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const fullUrl = new URL(role.resumeUrl, window.location.origin).href;
                    await navigator.clipboard.writeText(fullUrl);
                    setCopiedPdfUrl(true);
                    setTimeout(() => setCopiedPdfUrl(false), 1800);
                  } catch {}
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-white/10 bg-white/[0.03] hover:bg-white/10 text-slate-300 transition cursor-pointer"
                title="Copy direct PDF URL"
              >
                {copiedPdfUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{copiedPdfUrl ? 'Copied' : 'PDF Link'}</span>
              </button>
              <a
                href={role.resumeUrl}
                download={role.resumeFilename}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </a>
            </div>
          </div>

          {/* Embedded PDF Canvas */}
          <div className="relative flex-1 min-h-0 bg-slate-950">
            <iframe
              ref={pdfFrameRef}
              key={`${role.resumeUrl}-${pdfPage}-${fitMode}-${pdfZoom}`}
              title={`${role.company} Customized Resume`}
              src={`${role.resumeUrl}#page=${pdfPage}&${fitMode === 'FitH' ? 'view=FitH' : `zoom=${pdfZoom}`}`}
              className={`w-full h-full border-0 ${dragging ? 'pointer-events-none' : ''}`}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
