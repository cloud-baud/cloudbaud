import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  Mail,
  Send,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import CoverLetterDocument from '@/portal/components/CoverLetterDocument';
import {
  buildCoverLetterEmailHtml,
  buildCoverLetterParagraphs,
  buildCoverLetterPlainText,
  buildCoverLetterSubject,
  buildInlineCoverLetterAttachments,
  buildPersonalizedWorkspaceUrl,
  formatCoverLetterDate,
  formatCoverLetterSalutation,
  getTodayIsoDate,
} from '@/portal/lib/coverLetterTemplate';
import { buildExecutiveResumePdf, createPdfBlobUrl } from './resumePdfBuilder';

function parseBareEmail(raw = '') {
  const s = String(raw || '').trim();
  const match = s.match(/<([^>]+)>/);
  return (match ? match[1] : s).trim().toLowerCase();
}

function parseSenderName(raw = '') {
  const s = String(raw || '').trim();
  const match = s.match(/^([^<]+)</);
  if (match) return match[1].replace(/^["']|["']$/g, '').trim();
  return '';
}

function guessCompanyFromEmail(rawFrom = '', subject = '') {
  const addr = parseBareEmail(rawFrom);
  const domain = addr.split('@')[1] || '';
  if (domain && !/^(gmail|yahoo|outlook|hotmail|icloud|protonmail|aol)\.com$/i.test(domain)) {
    const base = domain.split('.')[0];
    if (base && base.length >= 2) return base.charAt(0).toUpperCase() + base.slice(1);
  }
  const subjPart = String(subject || '').split(/[-–|•]/)[0]?.trim();
  if (subjPart && subjPart.length >= 2 && subjPart.length <= 50 && !/^(re|fwd):/i.test(subjPart)) {
    return subjPart;
  }
  return '';
}

function guessRoleFromSubject(subject = '') {
  return String(subject || '')
    .replace(/^(re|fwd|fw)\s*:\s*/gi, '')
    .trim()
    .slice(0, 120);
}

function safePdfFilename(raw = '') {
  const cleaned = String(raw || 'Executive_Resume.pdf')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_');
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
}

function normalizeSpokeRow(row) {
  if (!row || typeof row !== 'object') return null;
  const d = row.data && typeof row.data === 'object' ? row.data : {};
  return { ...d, id: row.id, slug: row.slug, name: row.name };
}

function createInitialResumeDraft(profile = {}, roleTitle = '') {
  return {
    headline: String(profile?.headline_title || profile?.headline || roleTitle || 'Principal Enterprise, Data & AI Architect').trim(),
    executive_summary: String(
      profile?.summary ||
        profile?.executive_summary ||
        profile?.bio ||
        'Senior technology leader specializing in Enterprise Architecture, AI/GenAI Platforms, Data & Cloud Modernization, and Governance-first Delivery.'
    ).trim(),
    core_competencies: [
      'Enterprise Architecture',
      'AI & GenAI Platforms',
      'Agentic AI',
      'Azure OpenAI',
      'Microsoft Fabric',
      'Databricks',
      'Data Governance',
      'Zero-Trust Security',
      'DevSecOps & CI/CD',
      'API & Microservices',
    ],
    key_highlights: [
      'Architected and delivered multi-tenant cloud, data, and AI platforms with strict RBAC and auditability.',
      'Guided enterprise and regulated-sector teams from architecture blueprint to production-grade delivery.',
      'Built production RAG assistants and human-in-the-loop agentic workflows across enterprise domains.',
    ],
    experience: [
      {
        company: 'CloudBaud',
        title: String(profile?.headline_title || 'Principal Enterprise, Data & AI Architect').trim(),
        period: '2023 - Present',
        location: 'Seattle, WA (Remote)',
        bullets: [
          'Led enterprise architecture, AI platform design, and cloud/data modernization engagements.',
          'Implemented secure multi-tenant SaaS foundations and production agentic workflows.',
        ],
      },
    ],
    education_and_certs: [],
  };
}

function engineBadgeText(engine, model, fallbackUsed) {
  if (engine === 'gemini') return `Gemini (${model || 'flash'})`;
  if (engine === 'ollama') return `Local Ollama (${model || 'qwen'})`;
  return fallbackUsed ? 'Rules Fallback' : 'Rules Draft';
}

export function QualifyingEmailModal({
  open,
  onClose,
  message,
  provider: defaultProvider = 'hostinger',
  mailbox: defaultMailbox = '',
  activeAccount = 'all',
  api,
  onSent,
}) {
  const [profile, setProfile] = useState(null);
  const [workspaces, setWorkspaces] = useState([]);
  const [loadingContext, setLoadingContext] = useState(false);

  const [recruiterName, setRecruiterName] = useState('');
  const [recruiterEmail, setRecruiterEmail] = useState('');
  const [ccEmail, setCcEmail] = useState('jish.nath@cloudbaud.com');
  const [company, setCompany] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [letterDate, setLetterDate] = useState(() => getTodayIsoDate());
  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [selectedWorkspaceSlug, setSelectedWorkspaceSlug] = useState('');

  // Resume attachment state
  const [resumeMode, setResumeMode] = useState('generated'); // 'generated' | 'workspace' | 'upload' | 'none'
  const [resumeDraft, setResumeDraft] = useState(() => createInitialResumeDraft({}, ''));
  const [resumeFilename, setResumeFilename] = useState('Executive_Resume.pdf');
  const [showResumeEditor, setShowResumeEditor] = useState(false);
  const [generatedPdf, setGeneratedPdf] = useState(null); // { filename, base64, bytes, pageCount, byteSize }
  const [generatedPreviewUrl, setGeneratedPreviewUrl] = useState('');
  const [selectedWorkspaceResumeUrl, setSelectedWorkspaceResumeUrl] = useState('');
  const [uploadedPdf, setUploadedPdf] = useState(null); // { filename, base64, size, previewUrl }

  // HITL AI Draft state
  const [drafting, setDrafting] = useState(false);
  const [draftMeta, setDraftMeta] = useState(null); // { engine, model, fallbackUsed }
  const [draftError, setDraftError] = useState('');

  // HITL Post-send toggles
  const [replyInThread, setReplyInThread] = useState(true);
  const [moveToQualify, setMoveToQualify] = useState(true);
  const [upsertCrm, setUpsertCrm] = useState(true);

  // Preview & send state
  const [previewTab, setPreviewTab] = useState('cover'); // 'cover' | 'resume'
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [sentSummary, setSentSummary] = useState(null);

  const generatedUrlRef = useRef('');
  const uploadedUrlRef = useRef('');
  const initMessageKeyRef = useRef('');

  const revokeUrl = (ref) => {
    if (ref.current) {
      try {
        URL.revokeObjectURL(ref.current);
      } catch {
        /* ignore */
      }
      ref.current = '';
    }
  };

  useEffect(() => () => {
    revokeUrl(generatedUrlRef);
    revokeUrl(uploadedUrlRef);
  }, []);

  const effectiveProvider = message?.provider || defaultProvider || 'hostinger';
  const effectiveMailbox =
    effectiveProvider === 'hostinger'
      ? message?.account || message?.mailbox || defaultMailbox || ''
      : '';
  const effectiveResendFrom =
    effectiveProvider === 'resend'
      ? (activeAccount && activeAccount !== 'all' ? activeAccount : profile?.default_from || profile?.email || undefined)
      : undefined;

  // Load candidate_profile and existing job_application workspaces on open
  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setLoadingContext(true);
    Promise.all([
      api('/api/entities?entity_type=candidate_profile&limit=10').catch(() => ({ items: [] })),
      api('/api/entities?entity_type=job_application&limit=25').catch(() => ({ items: [] })),
    ])
      .then(([profRes, appRes]) => {
        if (!active) return;
        const profs = (profRes?.items || []).map(normalizeSpokeRow).filter(Boolean);
        const apps = (appRes?.items || []).map(normalizeSpokeRow).filter(Boolean);
        const firstProfile = profs[0] || null;
        setProfile(firstProfile);
        setWorkspaces(apps);

        const wsWithPdf = apps.find((w) => w.resumeUrl);
        if (wsWithPdf?.resumeUrl) {
          setSelectedWorkspaceResumeUrl((prev) => prev || wsWithPdf.resumeUrl);
        }
        setResumeDraft((prev) => {
          if (prev?.headline && prev.headline !== 'Principal Enterprise, Data & AI Architect') return prev;
          return firstProfile ? createInitialResumeDraft(firstProfile, roleTitle) : prev;
        });
      })
      .finally(() => {
        if (active) setLoadingContext(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, api]);

  // Pre-populate fields whenever a new message opens in the modal
  useEffect(() => {
    if (!open || !message) {
      initMessageKeyRef.current = '';
      return;
    }
    const msgKey = String(message.id || message.rawId || '');
    if (initMessageKeyRef.current === msgKey) return;
    initMessageKeyRef.current = msgKey;

    const rEmail = parseBareEmail(message.reply_to?.[0] || message.from || '');
    const rName = parseSenderName(message.from || '');
    const comp = message.company || guessCompanyFromEmail(message.from || '', message.subject || '');
    const rTitle = guessRoleFromSubject(message.subject || '');
    const replySubj = message.subject
      ? /^re:/i.test(message.subject)
        ? message.subject
        : `Re: ${message.subject}`
      : buildCoverLetterSubject({ profile, roleTitle: rTitle, company: comp });

    setRecruiterName(rName);
    setRecruiterEmail(rEmail);
    setCcEmail(rEmail === 'jish.nath@cloudbaud.com' ? '' : 'jish.nath@cloudbaud.com');
    setCompany(comp);
    setRoleTitle(rTitle);
    setLetterDate(getTodayIsoDate());
    setSubject(replySubj);
    setSelectedWorkspaceSlug('');
    setBodyText(
      buildCoverLetterParagraphs({
        roleTitle: rTitle,
        company: comp,
        role: null,
        includeWorkspaceIntro: false,
      }).join('\n\n')
    );
    setResumeFilename(
      safePdfFilename(
        [
          profile?.full_name || 'Candidate',
          rTitle || 'Executive_Architect',
          comp || '',
        ]
          .filter(Boolean)
          .join('_')
          .slice(0, 62)
      )
    );
    setResumeMode('generated');
    setResumeDraft(createInitialResumeDraft(profile || {}, rTitle));
    setShowResumeEditor(false);
    setDraftMeta(null);
    setDraftError('');
    setSendError('');
    setSentSummary(null);
    setReplyInThread(Boolean(message.message_id));
    setMoveToQualify(true);
    setUpsertCrm(true);
    setPreviewTab('cover');
  }, [open, message, profile]);

  const regeneratePdf = useCallback(
    (draftOverride = null, filenameOverride = null) => {
      try {
        const result = buildExecutiveResumePdf({
          profile: profile || {},
          resumeDraft: draftOverride || resumeDraft,
          filename: safePdfFilename(filenameOverride || resumeFilename),
        });
        revokeUrl(generatedUrlRef);
        const url = createPdfBlobUrl(result.bytes);
        generatedUrlRef.current = url;
        setGeneratedPdf(result);
        setGeneratedPreviewUrl(url);
        return result;
      } catch (err) {
        setDraftError(`PDF generation failed: ${err?.message || 'unknown error'}`);
        return null;
      }
    },
    [profile, resumeDraft, resumeFilename]
  );

  // Build initial PDF preview whenever opening or when profile loads in generated mode
  useEffect(() => {
    if (!open || resumeMode !== 'generated') return;
    if (!generatedPdf) {
      regeneratePdf();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, resumeMode, profile?.full_name]);

  const handleDraftWithAi = async () => {
    if (!message || drafting) return;
    setDrafting(true);
    setDraftError('');
    try {
      const res = await api('/api/job-agent', {
        method: 'POST',
        body: JSON.stringify({
          action: 'draft_qualifying',
          email: {
            id: message.rawId || message.id,
            from: message.from,
            reply_to: message.reply_to || [],
            subject: message.subject,
            text: message.body || message.preview || '',
            company,
            role: roleTitle,
          },
          profile: profile || undefined,
        }),
      });
      const d = res?.draft;
      if (!d) throw new Error('Draft response was empty.');

      if (d.recruiter_name) setRecruiterName(d.recruiter_name);
      if (d.company) setCompany(d.company);
      if (d.role_title) setRoleTitle(d.role_title);
      if (d.subject) setSubject(d.subject);
      if (d.cover_letter_body) setBodyText(d.cover_letter_body);
      const nextFilename = d.suggested_resume_filename || resumeFilename;
      setResumeFilename(nextFilename);
      if (d.resume_draft) {
        setResumeDraft(d.resume_draft);
        regeneratePdf(d.resume_draft, nextFilename);
      }
      setDraftMeta({
        engine: res.engine,
        model: res.model,
        fallbackUsed: Boolean(res.fallbackUsed),
      });
      setResumeMode('generated');
    } catch (err) {
      setDraftError(err?.message || 'Failed to draft qualifying email.');
    } finally {
      setDrafting(false);
    }
  };

  const handleUploadPdf = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || ''));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const comma = dataUrl.indexOf(',');
      const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
      revokeUrl(uploadedUrlRef);
      const previewUrl = URL.createObjectURL(file);
      uploadedUrlRef.current = previewUrl;
      setUploadedPdf({
        filename: safePdfFilename(file.name),
        base64,
        size: file.size,
        previewUrl,
      });
      setResumeMode('upload');
      setPreviewTab('resume');
    } catch (err) {
      setSendError(`Could not read PDF file: ${err?.message || 'unknown error'}`);
    }
  };

  const selectedWorkspaceRole = useMemo(
    () => workspaces.find((w) => w.slug === selectedWorkspaceSlug) || null,
    [workspaces, selectedWorkspaceSlug]
  );

  const canonicalOrigin =
    profile?.canonical_origin || (typeof window !== 'undefined' ? window.location?.origin : '');

  const workspaceUrl = useMemo(() => {
    if (!selectedWorkspaceRole?.slug) return '';
    return buildPersonalizedWorkspaceUrl({
      origin: canonicalOrigin,
      roleSlug: selectedWorkspaceRole.slug,
      role: selectedWorkspaceRole,
      profile,
      recruiterName,
      recruiterEmail,
      roleTitle,
      company,
      date: letterDate && letterDate !== getTodayIsoDate() ? letterDate : '',
      tab: 'alignment',
      section: 'cover-letter',
    });
  }, [selectedWorkspaceRole, canonicalOrigin, profile, recruiterName, recruiterEmail, roleTitle, company, letterDate]);

  const dateLabel = useMemo(() => formatCoverLetterDate(letterDate), [letterDate]);
  const salutationName = useMemo(() => formatCoverLetterSalutation(recruiterName), [recruiterName]);
  const roleReLine = useMemo(
    () => (company ? `${roleTitle || ''} · ${company}` : roleTitle || '').replace(/^\s*·\s*/, ''),
    [roleTitle, company]
  );
  const previewParagraphs = useMemo(
    () =>
      String(bodyText || '')
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean),
    [bodyText]
  );

  const workspaceResumeOptions = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const w of workspaces) {
      if (!w.resumeUrl || seen.has(w.resumeUrl)) continue;
      seen.add(w.resumeUrl);
      out.push({
        url: w.resumeUrl,
        label: `${w.company || w.slug} — ${w.resumeFilename || w.resumeUrl.split('/').pop()}`,
        filename: w.resumeFilename || w.resumeUrl.split('/').pop() || 'Resume.pdf',
      });
    }
    if (!seen.has('/resumes/Jishnu_Nath_AI_Architect_WTW.pdf')) {
      out.push({
        url: '/resumes/Jishnu_Nath_AI_Architect_WTW.pdf',
        label: 'WTW — Jishnu_Nath_AI_Architect_WTW.pdf',
        filename: 'Jishnu_Nath_AI_Architect_WTW.pdf',
      });
    }
    return out;
  }, [workspaces]);

  const activeResumePreviewUrl = useMemo(() => {
    if (resumeMode === 'generated') return generatedPreviewUrl;
    if (resumeMode === 'workspace') return selectedWorkspaceResumeUrl;
    if (resumeMode === 'upload') return uploadedPdf?.previewUrl || '';
    return '';
  }, [resumeMode, generatedPreviewUrl, selectedWorkspaceResumeUrl, uploadedPdf]);

  const activeResumeLabel = useMemo(() => {
    if (resumeMode === 'generated') return generatedPdf?.filename || safePdfFilename(resumeFilename);
    if (resumeMode === 'workspace') {
      const opt = workspaceResumeOptions.find((o) => o.url === selectedWorkspaceResumeUrl);
      return opt?.filename || 'Resume.pdf';
    }
    if (resumeMode === 'upload') return uploadedPdf?.filename || 'No PDF uploaded';
    return 'No resume attachment';
  }, [resumeMode, generatedPdf, resumeFilename, workspaceResumeOptions, selectedWorkspaceResumeUrl, uploadedPdf]);

  const handleDownloadGenerated = () => {
    const pdf = generatedPdf || regeneratePdf();
    if (!pdf) return;
    const blob = new Blob([pdf.bytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = pdf.filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const resolveResumeAttachment = async () => {
    if (resumeMode === 'none') return null;
    if (resumeMode === 'generated') {
      const pdf = generatedPdf || regeneratePdf();
      if (!pdf?.base64) return null;
      return {
        filename: pdf.filename,
        content: pdf.base64,
        content_type: 'application/pdf',
      };
    }
    if (resumeMode === 'upload') {
      if (!uploadedPdf?.base64) throw new Error('Please upload a PDF file or choose another resume option.');
      return {
        filename: uploadedPdf.filename,
        content: uploadedPdf.base64,
        content_type: 'application/pdf',
      };
    }
    if (resumeMode === 'workspace' && selectedWorkspaceResumeUrl) {
      const res = await fetch(selectedWorkspaceResumeUrl);
      if (!res.ok) throw new Error(`Could not fetch workspace PDF (HTTP ${res.status}).`);
      const blob = await res.blob();
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || ''));
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      const comma = dataUrl.indexOf(',');
      const opt = workspaceResumeOptions.find((o) => o.url === selectedWorkspaceResumeUrl);
      return {
        filename: opt?.filename || 'Resume.pdf',
        content: comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl,
        content_type: 'application/pdf',
      };
    }
    return null;
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const to = recruiterEmail.trim();
    if (!to || !to.includes('@')) {
      setSendError('Please enter a valid recruiter email address.');
      return;
    }
    if (!bodyText.trim()) {
      setSendError('Cover letter body cannot be empty.');
      return;
    }

    setSending(true);
    setSendError('');
    setSentSummary(null);

    try {
      const { attachments: inlineAttachments, headshotSrc, qrSrc, curveSrc } =
        await buildInlineCoverLetterAttachments(profile || {}, null);
      const resumeAttachment = await resolveResumeAttachment();
      const allAttachments = resumeAttachment
        ? [...inlineAttachments, resumeAttachment]
        : inlineAttachments;

      const html = buildCoverLetterEmailHtml({
        role: selectedWorkspaceRole,
        profile: profile || {},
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
      const text = buildCoverLetterPlainText({
        profile: profile || {},
        roleTitle,
        company,
        recruiterName,
        bodyText,
        workspaceUrl,
        dateLabel,
      });

      const ccList = ccEmail
        .split(/[,\s;]+/)
        .map((s) => s.trim())
        .filter((s) => s && s.includes('@'));

      const finalSubject =
        subject.trim() || buildCoverLetterSubject({ profile, roleTitle, company });

      const sendRes = await api('/api/emails', {
        method: 'POST',
        body: JSON.stringify({
          provider: effectiveProvider,
          ...(effectiveProvider === 'hostinger'
            ? { mailbox: effectiveMailbox }
            : effectiveResendFrom
              ? { from: effectiveResendFrom }
              : {}),
          action: 'send',
          to: [to],
          ...(ccList.length ? { cc: ccList } : {}),
          subject: finalSubject,
          text,
          html,
          ...(replyInThread && message?.message_id ? { inReplyTo: message.message_id } : {}),
          ...(allAttachments.length ? { attachments: allAttachments } : {}),
        }),
      });

      let movedToQualify = false;
      let moveError = '';
      if (moveToQualify && message) {
        try {
          await api('/api/job-agent', {
            method: 'POST',
            body: JSON.stringify({
              action: 'apply',
              agent_id: 'qualifier',
              provider: effectiveProvider,
              ...(effectiveProvider === 'hostinger' ? { mailbox: effectiveMailbox } : {}),
              decisions: [
                {
                  id: message.rawId || message.id,
                  folder: message.folder || 'INBOX',
                  from: message.from,
                  subject: message.subject,
                  snippet: (message.body || message.preview || '').slice(0, 280),
                  message_id: message.message_id || null,
                  agent_id: 'qualifier',
                  agent_slug: 'cbdc-agent-qualifier',
                  target_stage: 'Qualify',
                  company,
                  role: roleTitle,
                  reason: `Qualifying email sent with ${resumeAttachment ? resumeAttachment.filename : 'cover letter'}.`,
                  move_imap_folder: effectiveProvider === 'hostinger',
                  create_job_prospect: true,
                },
              ],
            }),
          });
          movedToQualify = true;
        } catch (err) {
          moveError = err?.message || 'Move to Qualify failed';
        }
      }

      if (upsertCrm) {
        await api('/api/entities', {
          method: 'POST',
          body: JSON.stringify({
            kind: 'upsert_recruiter_contact',
            workspace_slug: selectedWorkspaceSlug || 'cloudbaud',
            full_name: recruiterName.trim(),
            email: to,
            company: company.trim(),
            source: 'Qualifying Email',
          }),
        }).catch(() => {});
      }

      setSentSummary({
        to,
        cc: ccList,
        subject: finalSubject,
        attachmentName: resumeAttachment?.filename || null,
        provider: effectiveProvider,
        messageId: sendRes?.id || null,
        movedToQualify,
        moveError,
      });

      if (typeof onSent === 'function') {
        await onSent();
      }
    } catch (err) {
      setSendError(err?.message || 'Failed to send qualifying email.');
    } finally {
      setSending(false);
    }
  };

  if (!open || !message) return null;

  const updateExperienceField = (idx, field, value) => {
    setResumeDraft((prev) => ({
      ...prev,
      experience: (prev.experience || []).map((exp, i) => (i === idx ? { ...exp, [field]: value } : exp)),
    }));
  };

  const modalContent = (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-label="Send Qualifying Email"
        className="w-full max-w-[1320px] h-[92dvh] rounded-xl border shadow-2xl flex flex-col overflow-hidden text-xs"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
      >
        {/* Header */}
        <header
          className="px-4 py-3 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-sm flex items-center gap-2 flex-wrap">
                <span>Qualifying Email Composer</span>
                <span
                  className="text-[10px] px-2 py-0.5 rounded-full font-medium"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  Human-in-the-Loop
                </span>
                {draftMeta && (
                  <span
                    className="text-[10px] px-2 py-0.5 rounded-full font-medium border"
                    style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                  >
                    {engineBadgeText(draftMeta.engine, draftMeta.model, draftMeta.fallbackUsed)}
                  </span>
                )}
              </div>
              <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                Replying via {effectiveProvider === 'hostinger' ? effectiveMailbox || 'Hostinger SMTP' : effectiveResendFrom || 'Resend'} • Branded Cover Letter + 2-page PDF Resume
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded hover:opacity-75 cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Close Qualifying Email Composer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Main Split Body */}
        <form onSubmit={handleSend} className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* LEFT: Form & Controls */}
          <div
            className="w-full lg:w-[46%] xl:w-[44%] border-b lg:border-b-0 lg:border-r overflow-y-auto p-4 space-y-3.5"
            style={{ borderColor: 'var(--border)' }}
          >
            {sentSummary && (
              <div
                className="p-3 rounded-lg border space-y-1"
                style={{
                  background: 'color-mix(in srgb, var(--status-ok, #10b981) 12%, var(--bg-surface))',
                  borderColor: 'color-mix(in srgb, var(--status-ok, #10b981) 40%, transparent)',
                }}
              >
                <div className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--status-ok, #10b981)' }}>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Qualifying Email Sent</span>
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  To: <strong>{sentSummary.to}</strong>
                  {sentSummary.cc?.length > 0 && <> · CC: {sentSummary.cc.join(', ')}</>}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Attachment: <strong>{sentSummary.attachmentName || 'None'}</strong>
                  {sentSummary.movedToQualify && <> · Moved to <strong>Qualify</strong></>}
                </div>
                {sentSummary.moveError && (
                  <div className="text-[11px]" style={{ color: 'var(--status-warn, #f59e0b)' }}>
                    Note: Email sent, but moving to Qualify reported: {sentSummary.moveError}
                  </div>
                )}
              </div>
            )}

            {(sendError || draftError) && (
              <div
                role="alert"
                className="p-2.5 rounded-lg border flex items-start gap-2"
                style={{
                  background: 'color-mix(in srgb, #ef4444 10%, var(--bg-surface))',
                  borderColor: 'color-mix(in srgb, #ef4444 40%, transparent)',
                  color: '#f87171',
                }}
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{sendError || draftError}</span>
              </div>
            )}

            {/* AI Draft Bar */}
            <div
              className="p-3 rounded-lg border flex flex-wrap items-center justify-between gap-2"
              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
            >
              <div className="min-w-0">
                <div className="font-medium text-xs">Qualifier Agent Assistant</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Drafts cover letter + 2-page resume from this email for your review.
                </div>
              </div>
              <button
                type="button"
                onClick={handleDraftWithAi}
                disabled={drafting || sending || loadingContext}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-medium cursor-pointer disabled:opacity-50 hover:opacity-90"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg, #ffffff)' }}
              >
                {drafting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>{drafting ? 'Drafting…' : 'Draft Cover Letter & Resume with AI'}</span>
              </button>
            </div>

            {/* Recipient & Role metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span style={{ color: 'var(--text-secondary)' }}>Recruiter Name</span>
                <input
                  value={recruiterName}
                  onChange={(e) => setRecruiterName(e.target.value)}
                  placeholder="Hiring Manager"
                  className="w-full px-2.5 py-1.5 rounded border text-xs"
                  style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span style={{ color: 'var(--text-secondary)' }}>Recruiter Email *</span>
                <input
                  type="email"
                  required
                  value={recruiterEmail}
                  onChange={(e) => setRecruiterEmail(e.target.value)}
                  placeholder="recruiter@company.com"
                  className="w-full px-2.5 py-1.5 rounded border text-xs"
                  style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span style={{ color: 'var(--text-secondary)' }}>Company</span>
                <input
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="Company name"
                  className="w-full px-2.5 py-1.5 rounded border text-xs"
                  style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span style={{ color: 'var(--text-secondary)' }}>Role Title</span>
                <input
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  placeholder="Principal Architect"
                  className="w-full px-2.5 py-1.5 rounded border text-xs"
                  style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span style={{ color: 'var(--text-secondary)' }}>CC</span>
                <input
                  value={ccEmail}
                  onChange={(e) => setCcEmail(e.target.value)}
                  placeholder="jish.nath@cloudbaud.com"
                  className="w-full px-2.5 py-1.5 rounded border text-xs"
                  style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span style={{ color: 'var(--text-secondary)' }}>Letter Date</span>
                <input
                  type="date"
                  value={letterDate}
                  onChange={(e) => setLetterDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border text-xs"
                  style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span style={{ color: 'var(--text-secondary)' }}>Subject</span>
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded border text-xs"
                style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </label>

            <label className="block space-y-1">
              <span style={{ color: 'var(--text-secondary)' }}>Optional Workspace Link</span>
              <select
                value={selectedWorkspaceSlug}
                onChange={(e) => setSelectedWorkspaceSlug(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded border text-xs"
                style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                <option value="">None — Cover Letter + PDF Resume only</option>
                {workspaces.map((w) => (
                  <option key={w.slug} value={w.slug}>
                    /apply/{w.slug} ({w.company || w.roleTitle || w.name})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span style={{ color: 'var(--text-secondary)' }}>Cover Letter Body (greeting & sign-off added automatically)</span>
              <textarea
                rows={7}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                className="w-full px-2.5 py-2 rounded border text-xs leading-relaxed"
                style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </label>

            {/* Resume Attachment Panel */}
            <div
              className="p-3 rounded-lg border space-y-2.5"
              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 font-semibold">
                  <FileText className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  <span>2-Page Resume PDF Attachment</span>
                </div>
                <span className="text-[11px] truncate max-w-[200px]" style={{ color: 'var(--text-muted)' }}>
                  {activeResumeLabel}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'generated', label: 'Generated 2-Page PDF' },
                  { id: 'workspace', label: 'Existing PDF' },
                  { id: 'upload', label: 'Upload PDF' },
                  { id: 'none', label: 'No Attachment' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setResumeMode(opt.id)}
                    className="px-2.5 py-1 rounded border text-[11px] font-medium cursor-pointer"
                    style={
                      resumeMode === opt.id
                        ? { background: 'var(--accent)', borderColor: 'var(--accent)', color: 'var(--accent-fg, #ffffff)' }
                        : { background: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }
                    }
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {resumeMode === 'generated' && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      value={resumeFilename}
                      onChange={(e) => setResumeFilename(e.target.value)}
                      className="flex-1 min-w-[160px] px-2 py-1 rounded border text-[11px] font-mono"
                      style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      aria-label="Resume PDF filename"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        regeneratePdf();
                        setPreviewTab('resume');
                      }}
                      className="px-2.5 py-1 rounded border text-[11px] font-medium cursor-pointer hover:opacity-85"
                      style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)' }}
                    >
                      Regenerate PDF
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadGenerated}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] cursor-pointer hover:opacity-85"
                      style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)' }}
                    >
                      <Download className="w-3 h-3" />
                      <span>Download</span>
                    </button>
                  </div>
                  {generatedPdf && (
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {generatedPdf.pageCount} page{generatedPdf.pageCount === 1 ? '' : 's'} · {(generatedPdf.byteSize / 1024).toFixed(1)} KB · Selectable vector PDF
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowResumeEditor((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    {showResumeEditor ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    <span>Edit Resume Content</span>
                  </button>

                  {showResumeEditor && (
                    <div className="space-y-2 pt-1">
                      <label className="block space-y-0.5">
                        <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Headline</span>
                        <input
                          value={resumeDraft.headline || ''}
                          onChange={(e) => setResumeDraft((p) => ({ ...p, headline: e.target.value }))}
                          className="w-full px-2 py-1 rounded border text-[11px]"
                          style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                        />
                      </label>
                      <label className="block space-y-0.5">
                        <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Executive Summary</span>
                        <textarea
                          rows={3}
                          value={resumeDraft.executive_summary || ''}
                          onChange={(e) => setResumeDraft((p) => ({ ...p, executive_summary: e.target.value }))}
                          className="w-full px-2 py-1 rounded border text-[11px]"
                          style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                        />
                      </label>
                      <label className="block space-y-0.5">
                        <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Core Competencies (comma-separated)</span>
                        <textarea
                          rows={2}
                          value={(resumeDraft.core_competencies || []).join(', ')}
                          onChange={(e) =>
                            setResumeDraft((p) => ({
                              ...p,
                              core_competencies: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                            }))
                          }
                          className="w-full px-2 py-1 rounded border text-[11px]"
                          style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                        />
                      </label>
                      <label className="block space-y-0.5">
                        <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Key Impact Highlights (one per line)</span>
                        <textarea
                          rows={3}
                          value={(resumeDraft.key_highlights || []).join('\n')}
                          onChange={(e) =>
                            setResumeDraft((p) => ({
                              ...p,
                              key_highlights: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean),
                            }))
                          }
                          className="w-full px-2 py-1 rounded border text-[11px]"
                          style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                        />
                      </label>
                      {(resumeDraft.experience || []).map((exp, idx) => (
                        <div key={idx} className="p-2 rounded border space-y-1.5" style={{ borderColor: 'var(--border)' }}>
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              value={exp.company || ''}
                              onChange={(e) => updateExperienceField(idx, 'company', e.target.value)}
                              placeholder="Company"
                              className="px-2 py-1 rounded border text-[11px]"
                              style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)' }}
                            />
                            <input
                              value={exp.title || ''}
                              onChange={(e) => updateExperienceField(idx, 'title', e.target.value)}
                              placeholder="Title"
                              className="px-2 py-1 rounded border text-[11px]"
                              style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)' }}
                            />
                            <input
                              value={exp.period || ''}
                              onChange={(e) => updateExperienceField(idx, 'period', e.target.value)}
                              placeholder="Period"
                              className="px-2 py-1 rounded border text-[11px]"
                              style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)' }}
                            />
                            <input
                              value={exp.location || ''}
                              onChange={(e) => updateExperienceField(idx, 'location', e.target.value)}
                              placeholder="Location"
                              className="px-2 py-1 rounded border text-[11px]"
                              style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)' }}
                            />
                          </div>
                          <textarea
                            rows={2}
                            value={(exp.bullets || []).join('\n')}
                            onChange={(e) =>
                              updateExperienceField(
                                idx,
                                'bullets',
                                e.target.value.split('\n').map((s) => s.trim()).filter(Boolean)
                              )
                            }
                            placeholder="Bullets (one per line)"
                            className="w-full px-2 py-1 rounded border text-[11px]"
                            style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)' }}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {resumeMode === 'workspace' && (
                <select
                  value={selectedWorkspaceResumeUrl}
                  onChange={(e) => {
                    setSelectedWorkspaceResumeUrl(e.target.value);
                    setPreviewTab('resume');
                  }}
                  className="w-full px-2 py-1.5 rounded border text-xs"
                  style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  {workspaceResumeOptions.map((opt) => (
                    <option key={opt.url} value={opt.url}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}

              {resumeMode === 'upload' && (
                <label
                  className="flex items-center justify-center gap-2 px-3 py-2.5 rounded border border-dashed cursor-pointer hover:opacity-85"
                  style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }}
                >
                  <Upload className="w-4 h-4" />
                  <span>{uploadedPdf ? `${uploadedPdf.filename} (${(uploadedPdf.size / 1024).toFixed(1)} KB)` : 'Choose a PDF resume from disk'}</span>
                  <input type="file" accept="application/pdf" className="hidden" onChange={handleUploadPdf} />
                </label>
              )}
            </div>

            {/* HITL Checkboxes */}
            <div className="space-y-1.5 pt-1 text-[11px]">
              {message.message_id && (
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={replyInThread}
                    onChange={(e) => setReplyInThread(e.target.checked)}
                  />
                  <span>Reply in existing email thread (In-Reply-To)</span>
                </label>
              )}
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={moveToQualify}
                  onChange={(e) => setMoveToQualify(e.target.checked)}
                />
                <span>Move email to <strong>Qualify</strong> folder after send (IMAP + Spoke)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={upsertCrm}
                  onChange={(e) => setUpsertCrm(e.target.checked)}
                />
                <span>Upsert recruiter contact in CRM</span>
              </label>
            </div>
          </div>

          {/* RIGHT: Live Preview */}
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden" style={{ background: 'var(--bg-primary)' }}>
            <div
              className="px-4 py-2 border-b flex items-center justify-between gap-2 shrink-0"
              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
            >
              <div className="inline-flex rounded border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
                <button
                  type="button"
                  onClick={() => setPreviewTab('cover')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium cursor-pointer"
                  style={
                    previewTab === 'cover'
                      ? { background: 'var(--accent)', color: 'var(--accent-fg, #ffffff)' }
                      : { background: 'var(--bg-primary)', color: 'var(--text-secondary)' }
                  }
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Cover Letter Preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('resume')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium cursor-pointer border-l"
                  style={{
                    borderColor: 'var(--border)',
                    ...(previewTab === 'resume'
                      ? { background: 'var(--accent)', color: 'var(--accent-fg, #ffffff)' }
                      : { background: 'var(--bg-primary)', color: 'var(--text-secondary)' }),
                  }}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Resume PDF Preview</span>
                </button>
              </div>
              <span className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                {previewTab === 'cover' ? 'Matches WTW branded email layout' : activeResumeLabel}
              </span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4">
              {previewTab === 'cover' ? (
                <div className="max-w-[780px] mx-auto">
                  <CoverLetterDocument
                    profile={profile || { full_name: 'Candidate' }}
                    role={selectedWorkspaceRole}
                    dateLabel={dateLabel}
                    roleReLine={roleReLine}
                    salutationName={salutationName}
                    paragraphs={previewParagraphs}
                    workspaceUrl={workspaceUrl}
                    showWorkspaceCta={Boolean(workspaceUrl)}
                    compact
                  />
                </div>
              ) : activeResumePreviewUrl ? (
                <iframe
                  title="Resume PDF Preview"
                  src={activeResumePreviewUrl}
                  className="w-full h-full min-h-[540px] rounded-lg border bg-white"
                  style={{ borderColor: 'var(--border)' }}
                />
              ) : (
                <div className="h-full flex flex-col items-center justify-center gap-2" style={{ color: 'var(--text-muted)' }}>
                  <FileText className="w-8 h-8 opacity-40" />
                  <p className="text-xs">No resume PDF selected. Switch to Generated 2-Page PDF, Existing PDF, or Upload PDF.</p>
                </div>
              )}
            </div>
          </div>
        </form>

        {/* Footer */}
        <footer
          className="px-4 py-3 border-t flex items-center justify-between gap-3 flex-wrap shrink-0"
          style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
        >
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Nothing is sent until you explicitly click <strong>Send Qualifying Email</strong>.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={sending}
              className="px-3 py-1.5 rounded border text-xs cursor-pointer hover:opacity-85"
              style={{ background: 'var(--bg-primary)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSend}
              disabled={sending || !recruiterEmail.trim() || !bodyText.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded text-xs font-semibold cursor-pointer disabled:opacity-50 hover:opacity-90"
              style={{ background: 'var(--accent)', color: 'var(--accent-fg, #ffffff)' }}
            >
              {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>{sending ? 'Sending…' : 'Send Qualifying Email'}</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}

export default QualifyingEmailModal;
