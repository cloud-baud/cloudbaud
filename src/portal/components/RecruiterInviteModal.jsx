import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Send,
  Copy,
  Check,
  Printer,
  Mail,
  User,
  Briefcase,
  Building2,
  Calendar as CalendarIcon,
  FileText,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ExternalLink,
  RotateCcw,
} from 'lucide-react';
import { supabaseHub } from '@/shared/lib/supabase';
import CoverLetterDocument from '@/portal/components/CoverLetterDocument';
import {
  buildCoverLetterEmailHtml,
  buildCoverLetterParagraphs,
  buildCoverLetterPlainText,
  buildCoverLetterSubject,
  buildInlineCoverLetterAttachments,
  buildPersonalizedWorkspaceUrl,
  formatCoverLetterDate,
  getTodayIsoDate,
} from '@/portal/lib/coverLetterTemplate';

export default function RecruiterInviteModal({ isOpen, onClose, role, profile, initialParams = null, onInviteSent }) {
  const [recruiterName, setRecruiterName] = useState('');
  const [recruiterEmail, setRecruiterEmail] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [company, setCompany] = useState('');
  const [letterDate, setLetterDate] = useState(() => getTodayIsoDate());
  const [subject, setSubject] = useState('');
  const [subjectDirty, setSubjectDirty] = useState(false);
  const [bodyText, setBodyText] = useState('');
  const [bodyDirty, setBodyDirty] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentResult, setSentResult] = useState(null);
  const [sendError, setSendError] = useState('');
  const [copiedRich, setCopiedRich] = useState(false);

  const canonicalOrigin =
    profile?.canonical_origin || (typeof window !== 'undefined' ? window.location?.origin : '');

  useEffect(() => {
    if (!isOpen || !role) return;
    const initRole = initialParams?.roleTitle ?? role.roleTitle ?? '';
    const initCompany =
      initialParams && Object.prototype.hasOwnProperty.call(initialParams, 'company')
        ? initialParams.company
        : role.company || '';
    const initRecruiter = initialParams?.recruiterName ?? role.recruiterName ?? '';
    const initDate = initialParams?.rawDate || getTodayIsoDate();

    setRecruiterName(initRecruiter);
    setRoleTitle(initRole);
    setCompany(initCompany);
    setLetterDate(initDate);
    setSubject(buildCoverLetterSubject({ profile, roleTitle: initRole, company: initCompany }));
    setSubjectDirty(false);
    setBodyText(
      buildCoverLetterParagraphs({
        roleTitle: initRole,
        company: initCompany,
        role,
        includeWorkspaceIntro: true,
      }).join('\n\n')
    );
    setBodyDirty(false);
    setSendError('');
    setSentResult(null);
  }, [isOpen, role, profile, initialParams]);

  useEffect(() => {
    if (!isOpen || !role) return;
    if (!subjectDirty) {
      setSubject(buildCoverLetterSubject({ profile, roleTitle, company }));
    }
    if (!bodyDirty) {
      setBodyText(
        buildCoverLetterParagraphs({
          roleTitle,
          company,
          role,
          includeWorkspaceIntro: true,
        }).join('\n\n')
      );
    }
  }, [roleTitle, company, isOpen, role, profile, subjectDirty, bodyDirty]);

  const dateLabel = useMemo(() => formatCoverLetterDate(letterDate), [letterDate]);

  const workspaceUrl = useMemo(
    () =>
      buildPersonalizedWorkspaceUrl({
        origin: canonicalOrigin,
        roleSlug: role?.slug,
        role,
        profile,
        recruiterName,
        recruiterEmail,
        roleTitle,
        company,
        date: letterDate && letterDate !== getTodayIsoDate() ? letterDate : '',
        tab: 'alignment',
        section: 'cover-letter',
      }),
    [canonicalOrigin, role, profile, recruiterName, recruiterEmail, roleTitle, company, letterDate]
  );

  const previewAssetOrigin =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : canonicalOrigin;

  const emailHtml = useMemo(
    () =>
      buildCoverLetterEmailHtml({
        role,
        profile,
        roleTitle,
        company,
        recruiterName,
        bodyText,
        workspaceUrl,
        assetOrigin: canonicalOrigin,
        dateLabel,
      }),
    [role, profile, roleTitle, company, recruiterName, bodyText, workspaceUrl, canonicalOrigin, dateLabel]
  );

  const previewHtml = useMemo(
    () =>
      buildCoverLetterEmailHtml({
        role,
        profile,
        roleTitle,
        company,
        recruiterName,
        bodyText,
        workspaceUrl,
        assetOrigin: previewAssetOrigin,
        dateLabel,
      }),
    [role, profile, roleTitle, company, recruiterName, bodyText, workspaceUrl, previewAssetOrigin, dateLabel]
  );

  const plainText = useMemo(
    () =>
      buildCoverLetterPlainText({
        profile,
        roleTitle,
        company,
        recruiterName,
        bodyText,
        workspaceUrl,
        dateLabel,
      }),
    [profile, roleTitle, company, recruiterName, bodyText, workspaceUrl, dateLabel]
  );

  const previewParagraphs = useMemo(
    () =>
      String(bodyText || '')
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean),
    [bodyText]
  );

  if (!isOpen || !role) return null;

  const handleResetBody = () => {
    setBodyDirty(false);
    setSubjectDirty(false);
    setSubject(buildCoverLetterSubject({ profile, roleTitle, company }));
    setBodyText(
      buildCoverLetterParagraphs({
        roleTitle,
        company,
        role,
        includeWorkspaceIntro: true,
      }).join('\n\n')
    );
  };

  const handleSendEmail = async (e) => {
    e.preventDefault();
    const to = recruiterEmail.trim();
    if (!to || !to.includes('@')) {
      setSendError('Please enter a valid recruiter email address.');
      return;
    }

    setSending(true);
    setSendError('');
    setSentResult(null);

    try {
      const {
        data: { session },
      } = await supabaseHub.auth.getSession();
      if (!session?.access_token) {
        throw new Error('Your Hub session has expired. Please sign in again to send email.');
      }

      const { attachments, headshotSrc, qrSrc, curveSrc } = await buildInlineCoverLetterAttachments(profile, role);
      const sendHtml = buildCoverLetterEmailHtml({
        role,
        profile,
        roleTitle,
        company,
        recruiterName,
        bodyText,
        workspaceUrl,
        assetOrigin: canonicalOrigin,
        headshotSrcOverride: headshotSrc,
        qrSrcOverride: qrSrc,
        curveSrcOverride: curveSrc,
        dateLabel,
      });

      const ccList = to.toLowerCase() === 'jish.nath@cloudbaud.com' ? [] : ['jish.nath@cloudbaud.com'];
      const res = await fetch('/api/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'send',
          from: profile?.default_from || profile?.email || undefined,
          to: [to],
          ...(ccList.length ? { cc: ccList } : {}),
          subject: subject.trim() || buildCoverLetterSubject({ profile, roleTitle, company }),
          text: plainText,
          html: sendHtml,
          ...(attachments.length ? { attachments } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        throw new Error(json.error || `Failed to send invitation (HTTP ${res.status})`);
      }

      if (role?.slug) {
        await Promise.all([
          fetch('/api/entities', {
            method: 'POST',
            credentials: 'omit',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              kind: 'upsert_recruiter_contact',
              workspace_slug: role.slug,
              full_name: recruiterName.trim(),
              email: to,
              company: company || role.company || '',
              source: 'Cover Letter Email',
            }),
          }).catch(() => {}),
          fetch('/api/entities', {
            method: 'POST',
            credentials: 'omit',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              kind: 'record_workspace_activity',
              workspace_slug: role.slug,
              event_type: 'recruiter.invite_sent',
              payload: { recipient_name: recruiterName.trim() || to },
            }),
          }).catch(() => {}),
        ]);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('synolic:workspace-timeline-updated'));
        }
      }

      setSentResult({ to, id: json.id });
      if (typeof onInviteSent === 'function') {
        await onInviteSent({ to, recruiterName: recruiterName.trim(), roleTitle, company, letterDate });
      }
    } catch (err) {
      setSendError(err?.message || 'Could not send email right now.');
    } finally {
      setSending(false);
    }
  };

  const handleCopyRichCoverLetter = async () => {
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([emailHtml], { type: 'text/html' }),
            'text/plain': new Blob([plainText], { type: 'text/plain' }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(plainText);
      }
      setCopiedRich(true);
      setTimeout(() => setCopiedRich(false), 2200);
      if (typeof onInviteSent === 'function') {
        void onInviteSent({ copied: true });
      }
    } catch {
      try {
        await navigator.clipboard.writeText(plainText);
        setCopiedRich(true);
        setTimeout(() => setCopiedRich(false), 2200);
      } catch {
        // ignore clipboard errors
      }
    }
  };

  const handlePrintCoverLetter = () => {
    const win = window.open('', '_blank', 'width=860,height=1050');
    if (!win) return;
    win.document.open();
    win.document.write(previewHtml);
    win.document.close();
    win.focus();
    setTimeout(() => {
      try {
        win.print();
      } catch {
        // ignore print errors
      }
    }, 350);
  };

  const roleReLine = company.trim()
    ? `${roleTitle.trim() || role.roleTitle} · ${company.trim()}`
    : roleTitle.trim() || role.roleTitle;

  const modalContent = (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Invite Recruiter with Cover Letter"
    >
      <div className="w-full max-w-6xl h-[90vh] rounded-2xl border border-white/15 bg-[#0b1120] text-slate-100 shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 bg-[#0f172a] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-lg border border-purple-400/40 flex items-center justify-center shrink-0"
              style={{ backgroundColor: profile?.sidebar_color || '#381850' }}
            >
              <Sparkles className="w-4 h-4 text-purple-200" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                Invite Recruiter — Parameterized Cover Letter
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Hydrated from Supabase candidate profile &bull; Personalizes Role, Recruiter Name, Company, and Date
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {profile?.base_cover_letter_pdf_url && (
              <a
                href={profile.base_cover_letter_pdf_url}
                target="_blank"
                rel="noreferrer"
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-xs text-slate-200 transition"
                title="Open extracted 1-page Cover Letter PDF"
              >
                <FileText className="w-3.5 h-3.5 text-purple-300" />
                Base PDF
                <ExternalLink className="w-3 h-3 opacity-70" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body: Left Compose | Right Live Cover Letter Preview */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
          <form
            onSubmit={handleSendEmail}
            className="lg:col-span-5 p-5 border-b lg:border-b-0 lg:border-r border-white/10 flex flex-col gap-3.5 lg:overflow-y-auto"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Recruiter Email *</label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={recruiterEmail}
                    onChange={(e) => setRecruiterEmail(e.target.value)}
                    placeholder="recruiter@company.com"
                    className="w-full rounded-lg bg-slate-900/90 border border-white/15 pl-8 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Recruiter Name</label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={recruiterName}
                    onChange={(e) => setRecruiterName(e.target.value)}
                    placeholder="Hiring Manager"
                    className="w-full rounded-lg bg-slate-900/90 border border-white/15 pl-8 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Role *</label>
                <div className="relative">
                  <Briefcase className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    placeholder="Target Role Title"
                    className="w-full rounded-lg bg-slate-900/90 border border-white/15 pl-8 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Company <span className="text-slate-500 font-normal">(optional)</span>
                </label>
                <div className="relative">
                  <Building2 className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="Leave blank if confidential"
                    className="w-full rounded-lg bg-slate-900/90 border border-white/15 pl-8 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Date</label>
                <div className="relative">
                  <CalendarIcon className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    value={letterDate}
                    onChange={(e) => setLetterDate(e.target.value)}
                    className="w-full rounded-lg bg-slate-900/90 border border-white/15 pl-8 pr-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Email Subject</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => {
                    setSubjectDirty(true);
                    setSubject(e.target.value);
                  }}
                  className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div className="flex-1 flex flex-col min-h-[170px]">
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-300">Cover Letter Message</label>
                {bodyDirty && (
                  <button
                    type="button"
                    onClick={handleResetBody}
                    className="inline-flex items-center gap-1 text-[10px] text-cyan-300 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Re-sync with parameters
                  </button>
                )}
              </div>
              <textarea
                rows={8}
                value={bodyText}
                onChange={(e) => {
                  setBodyDirty(true);
                  setBodyText(e.target.value);
                }}
                className="flex-1 w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2.5 text-xs text-white leading-relaxed focus:outline-none focus:border-cyan-400 resize-y"
              />
            </div>

            {sendError && (
              <div className="rounded-lg border border-red-500/35 bg-red-500/10 p-2.5 text-xs text-red-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{sendError}</span>
              </div>
            )}

            {sentResult && (
              <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-white">Cover letter invite sent</strong> to{' '}
                  <span className="font-mono text-emerald-300">{sentResult.to}</span>.
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={sending}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 text-slate-950 font-bold text-xs transition cursor-pointer"
              >
                {sending ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    Send Cover Letter Invite
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleCopyRichCoverLetter}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 transition cursor-pointer"
                title="Copy formatted HTML cover letter"
              >
                {copiedRich ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedRich ? 'Copied HTML' : 'Copy HTML'}
              </button>

              <button
                type="button"
                onClick={handlePrintCoverLetter}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 transition cursor-pointer"
                title="Print or Save this cover letter as a 1-page PDF"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / PDF
              </button>
            </div>
          </form>

          {/* Right Column: Live Native Cover Letter Preview */}
          <div className="lg:col-span-7 bg-[#e5e7eb] flex flex-col min-h-[480px] lg:min-h-0 overflow-hidden">
            <div className="px-4 py-2 border-b border-white/10 flex items-center justify-between text-[11px] text-slate-300 bg-slate-900 shrink-0">
              <span>Live Cover Letter Preview (Page 1 Layout)</span>
              {profile?.email && <span className="font-mono text-slate-400">From: {profile.email}</span>}
            </div>
            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              <div className="max-w-[700px] mx-auto">
                <CoverLetterDocument
                  profile={profile}
                  role={role}
                  dateLabel={dateLabel}
                  roleReLine={roleReLine}
                  salutationName={recruiterName.trim() || 'Hiring Manager'}
                  paragraphs={previewParagraphs}
                  workspaceUrl={workspaceUrl}
                  showWorkspaceCta
                  compact
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}
