import React, { useMemo, useState } from 'react';
import {
  X,
  Send,
  Copy,
  Check,
  Printer,
  Mail,
  User,
  FileText,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import { supabaseHub } from '@/shared/lib/supabase';

const PRODUCTION_ORIGIN = 'https://cloudbaud.com';

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTodayDate() {
  return new Date().toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function buildDefaultCoverLetterParagraphs(role) {
  const roleTitle = role?.roleTitle || 'Cloud & AI Platform Architect';
  const company = role?.company || 'your organization';
  const headline = String(role?.headline || '').trim();
  const topHighlights = Array.isArray(role?.highlights)
    ? role.highlights
        .slice(0, 2)
        .map((h) => `${h.area}: ${h.detail}`)
        .join(' ')
    : '';

  const p1 = `I am writing to express my interest in the ${roleTitle} opportunity at ${company}. I have put together a dedicated interactive candidate workspace for you with my tailored 2-page ATS resume, role alignment notes, GitHub/LinkedIn profiles, and direct interview scheduling.`;

  const p2 =
    headline ||
    `I bring 15+ years of Azure infrastructure and 25+ years of enterprise architecture experience across regulated Fortune 500 and public-sector environments — including Costco, Providence Health, Chevron, T-Mobile, and Microsoft Consulting (State & Federal agencies).`;

  const p3 = topHighlights
    ? `Key areas aligned to this role include ${topHighlights}`
    : `I enjoy partnering with platform, security, and application teams to translate complex requirements into practical, well-governed cloud and AI solutions, and I am confident I can contribute immediately.`;

  return `${p1}\n\n${p2}\n\n${p3}`;
}

export function buildCoverLetterEmailHtml({
  role,
  recruiterName,
  bodyText,
  workspaceUrl,
  assetOrigin = PRODUCTION_ORIGIN,
  dateLabel = formatTodayDate(),
}) {
  const safeName = escapeHtml(recruiterName?.trim() || 'Hiring Manager');
  const safeDate = escapeHtml(dateLabel);
  const safeWorkspaceUrl = escapeHtml(workspaceUrl);
  const headshotUrl = `${assetOrigin.replace(/\/$/, '')}/jishnu-nath-headshot.jpg`;
  const qrUrl = `${assetOrigin.replace(/\/$/, '')}/jishnu-nath-qr.png`;
  const resumeUrl = role?.resumeUrl
    ? `${assetOrigin.replace(/\/$/, '')}${role.resumeUrl.startsWith('/') ? role.resumeUrl : `/${role.resumeUrl}`}`
    : '';

  const paragraphsHtml = String(bodyText || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(
      (p) =>
        `<p style="margin:0 0 16px 0;color:#4b5563;font-size:14px;line-height:1.65;">${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Jishnu Nath — Cover Letter &amp; Candidate Workspace</title>
</head>
<body style="margin:0;padding:16px;background-color:#f3f4f6;font-family:'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:740px;margin:0 auto;background-color:#381850;border-radius:14px;overflow:hidden;box-shadow:0 10px 30px rgba(15,23,42,0.16);">
    <tr>
      <!-- LEFT PURPLE SIDEBAR -->
      <td valign="top" width="245" style="width:245px;background-color:#381850;color:#ffffff;padding:34px 22px 30px 24px;">
        <div style="text-align:center;margin-bottom:18px;">
          <img
            src="${escapeHtml(headshotUrl)}"
            alt="Jishnu Nath"
            width="136"
            height="136"
            style="width:136px;height:136px;border-radius:50%;object-fit:cover;object-position:center 18%;border:4px solid #6b2d8b;display:block;margin:0 auto;"
          />
        </div>
        <div style="text-align:center;margin-bottom:24px;">
          <div style="font-size:19px;font-weight:800;letter-spacing:1.4px;color:#ffffff;line-height:1.2;">JISHNU NATH</div>
          <div style="font-size:10px;font-weight:600;letter-spacing:1.8px;color:#d8c4e8;margin-top:4px;text-transform:uppercase;">PLATFORM ARCHITECT</div>
        </div>

        <div style="font-size:10px;font-weight:800;letter-spacing:1.2px;color:#ffffff;text-transform:uppercase;padding-bottom:6px;border-bottom:1px solid rgba(255,255,255,0.2);margin-bottom:14px;">
          CONTACT DETAILS
        </div>

        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="font-size:11.5px;line-height:1.45;color:#e9dff2;">
          <tr>
            <td style="padding-bottom:10px;">
              <div style="font-weight:700;color:#ffffff;font-size:10px;letter-spacing:0.5px;">ADDRESS:</div>
              <div>14255 Lake Hills Blvd<br/>Bellevue, WA 98007</div>
            </td>
          </tr>
          <tr>
            <td style="padding-bottom:10px;">
              <div style="font-weight:700;color:#ffffff;font-size:10px;letter-spacing:0.5px;">PHONE/WHATSAPP/TELEGRAM:</div>
              <div><a href="tel:+14257492101" style="color:#e9dff2;text-decoration:none;">+1 (425) 749-2101</a></div>
            </td>
          </tr>
          <tr>
            <td style="padding-bottom:8px;">
              <span style="font-weight:700;color:#ffffff;font-size:10px;">EMAIL:</span>
              <a href="mailto:jish.nath@cloudbaud.com" style="color:#e9dff2;text-decoration:underline;">jish.nath@cloudbaud.com</a>
            </td>
          </tr>
          <tr>
            <td style="padding-bottom:8px;">
              <span style="font-weight:700;color:#ffffff;font-size:10px;">LINKEDIN:</span>
              <a href="https://www.linkedin.com/in/jishnunath" style="color:#e9dff2;text-decoration:underline;">jishnunath</a>
            </td>
          </tr>
          <tr>
            <td style="padding-bottom:8px;">
              <span style="font-weight:700;color:#ffffff;font-size:10px;">WEBSITE:</span>
              <a href="https://jishnunath.com" style="color:#e9dff2;text-decoration:underline;">jishnunath.com</a>
            </td>
          </tr>
          <tr>
            <td style="padding-bottom:8px;">
              <span style="font-weight:700;color:#ffffff;font-size:10px;">GITHUB:</span>
              <a href="https://github.com/jishnunath" style="color:#e9dff2;text-decoration:underline;">jishnunath</a>
            </td>
          </tr>
          <tr>
            <td>
              <span style="font-weight:700;color:#ffffff;font-size:10px;">CITIZENSHIP:</span>
              <span>USA</span>
            </td>
          </tr>
        </table>
      </td>

      <!-- RIGHT WHITE COVER LETTER BODY -->
      <td valign="top" style="background-color:#381850;padding-top:18px;">
        <div style="background-color:#ffffff;border-top-left-radius:36px;padding:36px 34px 34px 36px;min-height:540px;">
          <div style="color:#6b7280;font-size:13px;margin-bottom:22px;">${safeDate}</div>
          <div style="color:#374151;font-size:14.5px;font-weight:500;margin-bottom:18px;">Dear ${safeName},</div>

          ${paragraphsHtml}

          <!-- INTERACTIVE WORKSPACE CTA -->
          <div style="margin:24px 0 26px 0;padding:16px 18px;background-color:#f8f5fc;border:1px solid #e5d8f3;border-radius:10px;">
            <div style="font-size:11px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:#381850;margin-bottom:6px;">
              Interactive Candidate Workspace
            </div>
            <div style="font-size:12.5px;color:#4b5563;line-height:1.5;margin-bottom:12px;">
              View my tailored 2-page ATS resume, role alignment snapshot, live GitHub &amp; LinkedIn profiles, and book an interview slot directly:
            </div>
            <div>
              <a
                href="${safeWorkspaceUrl}"
                style="display:inline-block;background-color:#381850;color:#ffffff;font-weight:700;font-size:13px;text-decoration:none;padding:10px 18px;border-radius:8px;"
              >
                Open Candidate Workspace &rarr;
              </a>
              ${
                resumeUrl
                  ? `<a href="${escapeHtml(resumeUrl)}" style="display:inline-block;margin-left:10px;color:#381850;font-weight:600;font-size:12.5px;text-decoration:underline;">Download 2-Page Resume PDF</a>`
                  : ''
              }
            </div>
          </div>

          <div style="color:#4b5563;font-size:14px;margin-bottom:14px;">Warm regards,</div>
          <div style="color:#111827;font-size:15px;font-weight:700;margin-bottom:18px;">Jishnu Nath</div>

          <table role="presentation" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td valign="middle" style="padding-right:12px;">
                <img
                  src="${escapeHtml(qrUrl)}"
                  alt="Jishnu Nath QR Code"
                  width="64"
                  height="64"
                  style="width:64px;height:64px;display:block;"
                />
              </td>
              <td valign="middle" style="font-size:11px;color:#6b7280;line-height:1.45;">
                <strong style="color:#381850;">Direct Workspace Link</strong><br/>
                <a href="${safeWorkspaceUrl}" style="color:#4b5563;text-decoration:underline;word-break:break-all;">${safeWorkspaceUrl}</a>
              </td>
            </tr>
          </table>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildCoverLetterPlainText({
  role,
  recruiterName,
  bodyText,
  workspaceUrl,
  dateLabel = formatTodayDate(),
}) {
  const name = recruiterName?.trim() || 'Hiring Manager';
  return [
    dateLabel,
    '',
    `Dear ${name},`,
    '',
    String(bodyText || '').trim(),
    '',
    `Interactive Candidate Workspace (${role?.company || ''} — ${role?.roleTitle || ''}):`,
    workspaceUrl,
    '',
    'Warm regards,',
    'Jishnu Nath',
    'Platform Architect | +1 (425) 749-2101 | jish.nath@cloudbaud.com',
    'LinkedIn: https://www.linkedin.com/in/jishnunath | GitHub: https://github.com/jishnunath',
  ].join('\n');
}

export default function RecruiterInviteModal({ isOpen, onClose, role, onInviteSent }) {
  const [recruiterName, setRecruiterName] = useState('');
  const [recruiterEmail, setRecruiterEmail] = useState('');
  const [subject, setSubject] = useState(
    () => `Jishnu Nath — ${role?.roleTitle || 'Candidate Workspace'} (${role?.company || 'CloudBaud'})`
  );
  const [bodyText, setBodyText] = useState(() => buildDefaultCoverLetterParagraphs(role));
  const [sending, setSending] = useState(false);
  const [sentResult, setSentResult] = useState(null);
  const [sendError, setSendError] = useState('');
  const [copiedRich, setCopiedRich] = useState(false);

  const dateLabel = useMemo(() => formatTodayDate(), []);
  const workspaceUrl = useMemo(() => {
    const slug = role?.slug || '';
    return `${PRODUCTION_ORIGIN}/apply/${slug}`;
  }, [role?.slug]);

  const previewAssetOrigin =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : PRODUCTION_ORIGIN;

  const emailHtml = useMemo(
    () =>
      buildCoverLetterEmailHtml({
        role,
        recruiterName,
        bodyText,
        workspaceUrl,
        assetOrigin: PRODUCTION_ORIGIN,
        dateLabel,
      }),
    [role, recruiterName, bodyText, workspaceUrl, dateLabel]
  );

  const previewHtml = useMemo(
    () =>
      buildCoverLetterEmailHtml({
        role,
        recruiterName,
        bodyText,
        workspaceUrl,
        assetOrigin: previewAssetOrigin,
        dateLabel,
      }),
    [role, recruiterName, bodyText, workspaceUrl, previewAssetOrigin, dateLabel]
  );

  const plainText = useMemo(
    () =>
      buildCoverLetterPlainText({
        role,
        recruiterName,
        bodyText,
        workspaceUrl,
        dateLabel,
      }),
    [role, recruiterName, bodyText, workspaceUrl, dateLabel]
  );

  if (!isOpen || !role) return null;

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

      const res = await fetch('/api/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'send',
          from: 'Jishnu Nath <jish.nath@cloudbaud.com>',
          to: [to],
          subject: subject.trim() || `Jishnu Nath — ${role.roleTitle} (${role.company})`,
          text: plainText,
          html: emailHtml,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        throw new Error(json.error || `Failed to send invitation (HTTP ${res.status})`);
      }

      setSentResult({ to, id: json.id });
      if (typeof onInviteSent === 'function') {
        await onInviteSent({ to, recruiterName: recruiterName.trim() });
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
        const htmlBlob = new Blob([emailHtml], { type: 'text/html' });
        const textBlob = new Blob([plainText], { type: 'text/plain' });
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': htmlBlob,
            'text/plain': textBlob,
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Invite Recruiter with Cover Letter"
    >
      <div className="w-full max-w-6xl max-h-[92vh] rounded-2xl border border-white/15 bg-[#0b1120] text-slate-100 shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 bg-[#0f172a]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#381850] border border-purple-400/40 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-purple-200" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                Invite Recruiter — Cover Letter Email
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Uses your branded Page-1 Cover Letter (headshot, contact details, QR code) + direct link to{' '}
                <span className="font-mono text-cyan-300">/apply/{role.slug}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href="/resumes/Jishnu_Nath_Cover_Letter.pdf"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-xs text-slate-200 transition"
              title="Open extracted 1-page Cover Letter PDF"
            >
              <FileText className="w-3.5 h-3.5 text-purple-300" />
              Base Cover Letter PDF
              <ExternalLink className="w-3 h-3 opacity-70" />
            </a>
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
          {/* Left Column: Form */}
          <form
            onSubmit={handleSendEmail}
            className="lg:col-span-5 p-5 border-b lg:border-b-0 lg:border-r border-white/10 flex flex-col gap-4 lg:overflow-y-auto"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Recruiter Email *
                </label>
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
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Recruiter Name
                </label>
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

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Email Subject</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-lg bg-slate-900/90 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div className="flex-1 flex flex-col min-h-[200px]">
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-300">Cover Letter Message</label>
                <span className="text-[10px] text-slate-500">Separate paragraphs with a blank line</span>
              </div>
              <textarea
                rows={10}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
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

            {/* Action Buttons */}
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
                title="Copy formatted HTML cover letter to paste into Gmail, Outlook, or LinkedIn"
              >
                {copiedRich ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedRich ? 'Copied HTML' : 'Copy HTML'}
              </button>

              <button
                type="button"
                onClick={handlePrintCoverLetter}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 transition cursor-pointer"
                title="Print or Save this tailored cover letter as a 1-page PDF"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / PDF
              </button>
            </div>
          </form>

          {/* Right Column: Live Email Preview */}
          <div className="lg:col-span-7 bg-slate-950/80 flex flex-col min-h-[480px] lg:min-h-0">
            <div className="px-4 py-2 border-b border-white/10 flex items-center justify-between text-[11px] text-slate-400 bg-slate-900/70">
              <span>Live Cover Letter Preview (Page 1 Layout)</span>
              <span className="font-mono text-slate-500">From: jish.nath@cloudbaud.com</span>
            </div>
            <iframe
              title="Cover Letter Email Preview"
              srcDoc={previewHtml}
              className="w-full flex-1 border-0 bg-[#f3f4f6]"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
