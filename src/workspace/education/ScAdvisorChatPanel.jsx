import React, { useCallback, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  AlertTriangle,
  Bot,
  Check,
  FileText,
  Loader2,
  MessageSquare,
  Paperclip,
  RotateCcw,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Upload,
  User,
  X,
} from 'lucide-react';
import { formatTimeWithZone } from 'synolic.core/blueprints';
import { getSpokeEntity } from '@/shared/lib/spokeEntitiesClient';
import { sendMessage } from '@/workspace/services/workspaceService';

const DEFAULT_WELCOME =
  "Hi! I'm Advisor, your Seattle Colleges Continuing Education AI assistant. Ask me about the 4 BYOC boot camp tracks, schedules, tuition & WIOA/ETPL eligibility, Contract C6951 milestones, or IT/FERPA architecture.";

const DEFAULT_QUICK_PROMPTS = [
  'Compare the 4 BYOC boot camp tracks',
  'Tuition, schedule & WIOA / ETPL funding',
  'Contract C6951 milestones & status',
  'How does the student AI advisor protect FERPA data?',
];

function formatProviderLabel(provider, configured) {
  if (!configured) return 'API Key Needed';
  if (provider === 'gemini') return 'Gemini Flash';
  if (provider === 'ollama_colab') return 'Colab GPU';
  if (provider === 'ollama_cloud') return 'Ollama Cloud';
  if (provider === 'ollama_local') return 'Laptop Dev';
  return provider || 'AI';
}

function getPrecedingQuestion(messages, index) {
  for (let i = index - 1; i >= 0; i -= 1) {
    if (messages[i]?.role === 'user' && messages[i]?.content) {
      return String(messages[i].content).trim();
    }
  }
  return '';
}

async function extractTextFromFile(file) {
  const name = String(file?.name || '');
  const lower = name.toLowerCase();
  if (lower.endsWith('.pdf')) {
    const pdfjs = await import('pdfjs-dist');
    const buffer = await file.arrayBuffer();
    const doc = await pdfjs.getDocument({ data: buffer, disableWorker: true }).promise;
    const pages = [];
    const maxPages = Math.min(doc.numPages || 0, 40);
    for (let p = 1; p <= maxPages; p += 1) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const text = (tc.items || []).map((item) => item?.str || '').join(' ').replace(/\s+/g, ' ').trim();
      if (text) pages.push(text);
    }
    return pages.join('\n\n');
  }
  if (lower.endsWith('.docx')) {
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const xmlFile = zip.file('word/document.xml');
    if (!xmlFile) throw new Error('Could not find document text inside this DOCX file.');
    const xml = await xmlFile.async('string');
    return xml
      .replace(/<\/w:p>/g, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  if (lower.endsWith('.pptx')) {
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const slideNames = Object.keys(zip.files)
      .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
      .sort((a, b) => {
        const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
        const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
        return na - nb;
      });
    if (slideNames.length === 0) {
      throw new Error('Could not find slides inside this PPTX file.');
    }
    const slides = [];
    for (const slideName of slideNames) {
      const slideNum = slideName.match(/slide(\d+)\.xml/i)?.[1] || '?';
      const xml = await zip.file(slideName).async('string');
      const parts = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/gi))
        .map((m) =>
          m[1]
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'")
            .trim()
        )
        .filter(Boolean);

      // Include speaker notes when present
      const noteName = `ppt/notesSlides/notesSlide${slideNum}.xml`;
      if (zip.files[noteName]) {
        const noteXml = await zip.file(noteName).async('string');
        const noteParts = Array.from(noteXml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/gi))
          .map((m) =>
            m[1]
              .replace(/&amp;/g, '&')
              .replace(/&lt;/g, '<')
              .replace(/&gt;/g, '>')
              .replace(/&quot;/g, '"')
              .replace(/&apos;/g, "'")
              .trim()
          )
          .filter(Boolean);
        if (noteParts.length > 0) {
          parts.push(`Notes: ${noteParts.join(' ')}`);
        }
      }

      if (parts.length > 0) {
        slides.push(`Slide ${slideNum}:\n${parts.join(' ')}`);
      }
    }
    return slides.join('\n\n').trim();
  }
  const raw = await file.text();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) {
    return raw.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return raw.trim();
}

export default function ScAdvisorChatPanel({
  workspaceSlug = 'sc-cont-education',
  title = 'Advisor',
  contextLabel = 'SC Cont Education',
  getAuthToken,
  onBotNameChange,
  onOpenTeamChat,
  className = '',
}) {
  const normalizedTitle =
    String(title || '').trim().toLowerCase() === 'advirsor'
      ? 'Advisor'
      : String(title || '').trim() || 'Advisor';

  const [runtime, setRuntime] = useState({
    botName: normalizedTitle,
    model: 'gemini-flash-latest',
    provider: 'gemini',
    enabled: true,
    configured: true,
  });
  const [workspaceRecord, setWorkspaceRecord] = useState(null);
  const [quickPrompts, setQuickPrompts] = useState(DEFAULT_QUICK_PROMPTS);
  const [kbStats, setKbStats] = useState(null);
  const [messages, setMessages] = useState(() => [
    {
      id: 'welcome',
      role: 'assistant',
      content: DEFAULT_WELCOME,
      model: 'gemini-flash-latest',
      provider: 'gemini',
      timestamp: formatTimeWithZone(),
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  // Zero-friction inline feedback / Team Chat handoff state
  const [feedbackDraft, setFeedbackDraft] = useState(null); // { messageId, rating: 'up' | 'down' | null, note: '' }
  const [sharingMessageId, setSharingMessageId] = useState(null);
  const [sharedMessageIds, setSharedMessageIds] = useState({}); // { [msgId]: 'up' | 'down' | 'shared' }

  // Inline self-service RAG document upload state (available to all authenticated users)
  const [ragOpen, setRagOpen] = useState(false);
  const [ragTitle, setRagTitle] = useState('');
  const [ragContent, setRagContent] = useState('');
  const [ragFileName, setRagFileName] = useState('');
  const [ragSourceUrl, setRagSourceUrl] = useState('');
  const [ragAudience, setRagAudience] = useState('staff_leadership');
  const [ragBusy, setRagBusy] = useState(false);
  const [ragExtracting, setRagExtracting] = useState(false);
  const [ragError, setRagError] = useState('');
  const [isDragOverComposer, setIsDragOverComposer] = useState(false);
  const fileInputRef = useRef(null);

  const scrollEndRef = useRef(null);

  const activeBotName = runtime.botName || normalizedTitle;
  const endpoint = `/api/ai/chat?workspace=${encodeURIComponent(workspaceSlug || 'sc-cont-education')}`;

  useEffect(() => {
    onBotNameChange?.(activeBotName);
  }, [activeBotName, onBotNameChange]);

  useEffect(() => {
    let active = true;
    getSpokeEntity('workspace', { slug: workspaceSlug })
      .then((ws) => {
        if (active && ws?.id) setWorkspaceRecord(ws);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [workspaceSlug]);

  const buildHeaders = useCallback(async () => {
    const headers = { 'Content-Type': 'application/json' };
    if (getAuthToken) {
      try {
        const token = await getAuthToken();
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
      } catch {
        // Proceed without token; server enforces auth
      }
    }
    return headers;
  }, [getAuthToken]);

  useEffect(() => {
    let active = true;
    async function hydrateRuntime() {
      try {
        const headers = await buildHeaders();
        const res = await fetch(endpoint, { headers, credentials: 'omit', cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json().catch(() => null);
        if (!active || !json) return;

        const nextBotName =
          typeof json.botName === 'string' && json.botName.trim()
            ? json.botName.trim()
            : normalizedTitle;
        const nextModel = json.model ? String(json.model) : 'gemini-flash-latest';
        const nextProvider = String(json.provider || 'gemini');
        const nextConfigured = json.configured !== false;

        setRuntime({
          botName: nextBotName,
          model: nextModel,
          provider: nextProvider,
          enabled: json.enabled !== false,
          configured: nextConfigured,
        });

        if (Array.isArray(json.quickPrompts) && json.quickPrompts.length > 0) {
          setQuickPrompts(json.quickPrompts);
        }

        if (json.kbStats && typeof json.kbStats === 'object') {
          setKbStats(json.kbStats);
        }

        if (typeof json.welcomeMessage === 'string' && json.welcomeMessage.trim()) {
          setMessages((prev) =>
            prev.length === 1 && prev[0]?.id === 'welcome'
              ? [
                  {
                    ...prev[0],
                    content: json.welcomeMessage.trim(),
                    model: nextModel,
                    provider: nextProvider,
                  },
                ]
              : prev
          );
        }
      } catch {
        // Keep defaults on transient network error
      }
    }
    void hydrateRuntime();
    return () => {
      active = false;
    };
  }, [buildHeaders, endpoint, normalizedTitle]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending, feedbackDraft?.messageId]);

  const handleClear = () => {
    setError(null);
    setFeedbackDraft(null);
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        content: DEFAULT_WELCOME,
        model: runtime.model,
        provider: runtime.provider,
        timestamp: formatTimeWithZone(),
      },
    ]);
  };

  const sendPrompt = async (rawPrompt) => {
    const trimmed = String(rawPrompt || '').trim();
    if (!trimmed || sending) return;

    setError(null);
    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: formatTimeWithZone(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (rawPrompt === input) {
      setInput('');
    }
    setSending(true);

    try {
      const headers = await buildHeaders();
      const payloadMessages = nextHistory
        .filter((m) => m.id !== 'welcome' && !String(m.id).startsWith('welcome-'))
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'omit',
        headers,
        body: JSON.stringify({
          appSlug: 'cloudbaud',
          workspaceSlug,
          contextLabel,
          messages: payloadMessages,
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.ok === false) {
        if (res.status === 503) {
          setRuntime((prev) => ({ ...prev, configured: false }));
        }
        throw new Error(json?.error || `Advisor request failed (HTTP ${res.status})`);
      }

      const usedModel = String(json.model || runtime.model);
      const usedProvider = String(json.provider || runtime.provider);
      const usedBotName =
        typeof json.botName === 'string' && json.botName.trim()
          ? json.botName.trim()
          : activeBotName;

      setRuntime((prev) => ({
        ...prev,
        botName: usedBotName,
        model: usedModel,
        provider: usedProvider,
        configured: true,
      }));

      const replyText = String(json.reply || '').trim() || '(No reply content returned)';
      const sources = Array.isArray(json.sources) ? json.sources : [];
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: replyText,
          sources,
          model: usedModel,
          provider: usedProvider,
          timestamp: formatTimeWithZone(),
        },
      ]);
    } catch (err) {
      setError(err?.message || 'Unable to reach Advisor endpoint.');
    } finally {
      setSending(false);
    }
  };

  const openFeedbackComposer = (messageId, rating) => {
    setFeedbackDraft((prev) =>
      prev && prev.messageId === messageId && prev.rating === rating
        ? null
        : {
            messageId,
            rating, // 'up' | 'down' | null
            note: prev?.messageId === messageId ? prev.note : '',
          }
    );
  };

  const submitFeedbackToTeamChat = async (msg, msgIndex) => {
    if (!feedbackDraft || feedbackDraft.messageId !== msg.id || sharingMessageId) return;
    setSharingMessageId(msg.id);
    setError(null);

    try {
      let ws = workspaceRecord;
      if (!ws?.id) {
        ws = await getSpokeEntity('workspace', { slug: workspaceSlug }).catch(() => null);
        if (ws?.id) setWorkspaceRecord(ws);
      }
      const wsId = ws?.id || workspaceSlug;
      const question = getPrecedingQuestion(messages, msgIndex);
      const answerExcerpt = String(msg.content || '').slice(0, 500);
      const note = String(feedbackDraft.note || '').trim();
      const rating = feedbackDraft.rating;

      const label =
        rating === 'up'
          ? 'Helpful'
          : rating === 'down'
          ? 'Needs tweak'
          : 'Shared from Advisor';

      const formattedContent = [
        `[${label}]`,
        note || (question ? `Sharing Advisor reply on: "${question.slice(0, 120)}"` : 'Shared Advisor reply for team discussion.'),
      ].join(' ');

      await sendMessage(wsId, formattedContent, 'advisor_feedback', {
        workspaceSlug,
        meta: {
          rating: rating || null,
          question: question || null,
          answerExcerpt,
          note: note || null,
          model: msg.model || runtime.model,
        },
      });

      setSharedMessageIds((prev) => ({
        ...prev,
        [msg.id]: rating || 'shared',
      }));
      setFeedbackDraft(null);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('synolic:workspace-chat-updated', { detail: { workspaceSlug } })
        );
      }
    } catch (err) {
      setError(err?.message || 'Unable to post feedback to Team Chat.');
    } finally {
      setSharingMessageId(null);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendPrompt(input);
    }
  };

  const resetRagForm = () => {
    setRagTitle('');
    setRagContent('');
    setRagFileName('');
    setRagSourceUrl('');
    setRagAudience('staff_leadership');
    setRagError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRagFile = async (file) => {
    if (!file) return;
    setRagError('');
    setRagOpen(true);
    setRagExtracting(true);
    try {
      const extracted = await extractTextFromFile(file);
      if (!extracted || extracted.trim().length < 10) {
        throw new Error('Could not extract readable text from this file. Try pasting the text directly below.');
      }
      const cleanName = String(file.name || 'Document').trim();
      setRagFileName(cleanName);
      setRagTitle((prev) => prev.trim() || cleanName.replace(/\.[^.]+$/, ''));
      setRagContent(extracted.slice(0, 120000));
    } catch (err) {
      setRagError(err?.message || 'Failed to read file.');
    } finally {
      setRagExtracting(false);
    }
  };

  const handleIngestDocument = async (e) => {
    e?.preventDefault?.();
    if (ragBusy || ragExtracting) return;
    const title = ragTitle.trim();
    const content = ragContent.trim();
    if (!title) {
      setRagError('Please enter a document title.');
      return;
    }
    if (content.length < 10) {
      setRagError('Please upload a file or paste at least 10 characters of text.');
      return;
    }
    setRagError('');
    setRagBusy(true);
    try {
      const headers = await buildHeaders();
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'omit',
        headers,
        body: JSON.stringify({
          action: 'ingest_doc',
          appSlug: 'cloudbaud',
          workspaceSlug,
          title,
          content,
          fileName: ragFileName || undefined,
          sourceUrl: ragSourceUrl.trim() || undefined,
          audience: ragAudience,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.ok === false) {
        throw new Error(json?.error || `Upload failed (HTTP ${res.status})`);
      }
      if (json.kbStats && typeof json.kbStats === 'object') {
        setKbStats(json.kbStats);
      }
      const audLabel =
        ragAudience === 'public_student'
          ? 'Public / Student'
          : ragAudience === 'internal_c6951'
            ? 'Internal C6951'
            : 'Staff / Leadership';
      setMessages((prev) => [
        ...prev,
        {
          id: `kb-${Date.now()}`,
          role: 'assistant',
          content: `Added **${json.docTitle || title}** (${Number(json.chunksCreated || 1).toLocaleString()} chunk${json.chunksCreated === 1 ? '' : 's'}, audience: \`${audLabel}\`) to the live Knowledge Base. Ask me anything about it now!`,
          model: runtime.model,
          provider: runtime.provider,
          timestamp: formatTimeWithZone(),
        },
      ]);
      resetRagForm();
      setRagOpen(false);
    } catch (err) {
      setRagError(err?.message || 'Failed to add document to Knowledge Base.');
    } finally {
      setRagBusy(false);
    }
  };

  return (
    <div
      className={`h-full flex flex-col min-h-0 ${className}`}
      style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
    >
      {/* Header */}
      <div
        className="px-2.5 py-2 border-b flex items-center justify-between gap-1.5 shrink-0"
        style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <Bot className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
          <span className="text-xs font-bold truncate">{activeBotName}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span
            className="px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold truncate max-w-[140px]"
            title={`${runtime.model} · ${formatProviderLabel(runtime.provider, runtime.configured)}`}
            style={
              runtime.configured
                ? {
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
                    color: 'var(--accent)',
                  }
                : {
                    backgroundColor: 'rgba(245, 158, 11, 0.14)',
                    borderColor: 'rgba(245, 158, 11, 0.4)',
                    color: '#f59e0b',
                  }
            }
          >
            {runtime.configured
              ? `${runtime.model} · ${formatProviderLabel(runtime.provider, true)}`
              : 'API Key Needed'}
          </span>
          {onOpenTeamChat && (
            <button
              type="button"
              onClick={onOpenTeamChat}
              title="Jump to Team Chat"
              className="px-1.5 py-0.5 rounded border text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer hover:opacity-85"
              style={{
                borderColor: 'var(--border)',
                background: 'var(--bg-surface)',
                color: 'var(--text-muted)',
              }}
            >
              <MessageSquare className="w-2.5 h-2.5" />
              <span>Team Chat →</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleClear}
            title="Clear conversation"
            aria-label="Clear conversation"
            className="p-1 rounded hover:opacity-80 cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Sub-bar */}
      <div
        className="px-2.5 py-1 border-b text-[11px] font-mono flex items-center justify-between gap-1.5 shrink-0"
        style={{
          borderColor: 'var(--border)',
          background: 'var(--bg-surface)',
          color: 'var(--text-muted)',
        }}
      >
        <div className="flex items-center gap-1.5 min-w-0 truncate">
          <Sparkles className="w-3 h-3 shrink-0" style={{ color: 'var(--accent)' }} />
          <span className="truncate">Seattle Colleges · Continuing Education (C6951)</span>
        </div>
        {kbStats && (kbStats.qaCount > 0 || kbStats.docCount > 0) && (
          <span
            className="px-1.5 py-0.5 rounded border text-[10px] font-mono shrink-0"
            title={`Grounded KB domains: ${(kbStats.domains || []).join(', ')}`}
            style={{
              borderColor: 'var(--border)',
              background: 'var(--bg-secondary)',
              color: 'var(--text-muted)',
            }}
          >
            KB: {kbStats.qaCount} Q&amp;A · {kbStats.docCount} docs
          </span>
        )}
      </div>

      {!runtime.configured && (
        <div
          className="mx-2.5 mt-2 p-2 rounded-lg border text-[11px] leading-snug flex items-start gap-1.5 shrink-0"
          style={{
            backgroundColor: 'rgba(245, 158, 11, 0.1)',
            borderColor: 'rgba(245, 158, 11, 0.35)',
            color: 'var(--text-primary)',
          }}
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
          <span>
            Add <code className="font-mono font-semibold">GEMINI_API_KEY</code> in Netlify Environment Variables to activate live replies.
          </span>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5 custom-scrollbar">
        {messages.map((msg, msgIndex) => {
          const isUser = msg.role === 'user';
          const isWelcome = msg.id === 'welcome' || String(msg.id).startsWith('welcome-');
          const draftOpen = feedbackDraft?.messageId === msg.id;
          const sharedState = sharedMessageIds[msg.id];
          const isSharing = sharingMessageId === msg.id;

          return (
            <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
              <div
                className="max-w-[94%] rounded-lg px-2.5 py-2 text-xs leading-relaxed border"
                style={
                  isUser
                    ? {
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
                        color: 'var(--text-primary)',
                      }
                    : {
                        backgroundColor: 'var(--bg-secondary)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)',
                      }
                }
              >
                <div
                  className="flex items-center gap-1.5 mb-1 text-[10px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {isUser ? (
                    <User className="w-3 h-3 shrink-0" />
                  ) : (
                    <Bot className="w-3 h-3 shrink-0" style={{ color: 'var(--accent)' }} />
                  )}
                  <span className="font-mono">
                    {isUser ? 'You' : `${activeBotName} · ${msg.model || runtime.model}`}
                  </span>
                  <span>·</span>
                  <span className="font-mono">{msg.timestamp}</span>
                </div>
                {isUser ? (
                  <div className="whitespace-pre-wrap">{msg.content}</div>
                ) : (
                  <div className="space-y-1.5 [&_h1]:text-xs [&_h1]:font-bold [&_h2]:text-xs [&_h2]:font-bold [&_h3]:text-xs [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:pl-4 [&_ul]:space-y-0.5 [&_ol]:list-decimal [&_ol]:pl-4 [&_ol]:space-y-0.5 [&_strong]:font-semibold [&_code]:font-mono [&_code]:text-[11px] [&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded [&_code]:bg-black/10 dark:[&_code]:bg-white/10">
                    <ReactMarkdown
                      components={{
                        a: ({ href, children, ...props }) => (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline font-medium hover:opacity-80"
                            style={{ color: 'var(--accent)' }}
                            {...props}
                          >
                            {children}
                          </a>
                        ),
                      }}
                    >
                      {msg.content}
                    </ReactMarkdown>
                    {Array.isArray(msg.sources) && msg.sources.length > 0 && (
                      <div
                        className="pt-1.5 mt-1.5 border-t flex flex-wrap items-center gap-1 min-w-0"
                        style={{ borderColor: 'var(--border)' }}
                      >
                        <span className="text-[10px] font-mono mr-0.5 shrink-0" style={{ color: 'var(--text-muted)' }}>
                          Sources:
                        </span>
                        {msg.sources.map((src, idx) => {
                          const safeUrl =
                            typeof src?.sourceUrl === 'string' && src.sourceUrl.startsWith('https://')
                              ? src.sourceUrl
                              : '';
                          const label = src?.title || src?.sourceDomain || 'Source';
                          const pillContent = (
                            <>
                              <span className="opacity-70 shrink-0">{src?.sourceDomain || 'kb'}</span>
                              <span className="shrink-0">·</span>
                              <span className="truncate min-w-0">{label}</span>
                            </>
                          );
                          return safeUrl ? (
                            <a
                              key={`${safeUrl}-${idx}`}
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] hover:opacity-90 max-w-full min-w-0"
                              style={{
                                borderColor: 'var(--border)',
                                background: 'var(--bg-surface)',
                                color: 'var(--text-primary)',
                              }}
                              title={`${src?.sourceDomain || ''} — ${src?.title || ''} (${safeUrl})`}
                            >
                              {pillContent}
                            </a>
                          ) : (
                            <span
                              key={`${label}-${idx}`}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] max-w-full min-w-0"
                              style={{
                                borderColor: 'var(--border)',
                                background: 'var(--bg-surface)',
                                color: 'var(--text-muted)',
                              }}
                              title={`${src?.sourceDomain || ''} — ${src?.title || ''}`}
                            >
                              {pillContent}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Zero-friction Feedback & Team Chat Handoff */}
                {!isUser && !isWelcome && (
                  <div
                    className="mt-2 pt-1.5 border-t space-y-1.5"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <div className="flex items-center gap-1 flex-wrap">
                      <button
                        type="button"
                        onClick={() => openFeedbackComposer(msg.id, 'up')}
                        className="px-1.5 py-0.5 rounded border text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer hover:opacity-90"
                        style={
                          draftOpen && feedbackDraft.rating === 'up'
                            ? {
                                backgroundColor: 'rgba(16, 185, 129, 0.14)',
                                borderColor: 'rgba(16, 185, 129, 0.45)',
                                color: '#10b981',
                              }
                            : {
                                backgroundColor: 'var(--bg-surface)',
                                borderColor: 'var(--border)',
                                color: 'var(--text-muted)',
                              }
                        }
                        title="Mark helpful & share note to Team Chat"
                      >
                        <ThumbsUp className="w-2.5 h-2.5" />
                        <span>Helpful</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openFeedbackComposer(msg.id, 'down')}
                        className="px-1.5 py-0.5 rounded border text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer hover:opacity-90"
                        style={
                          draftOpen && feedbackDraft.rating === 'down'
                            ? {
                                backgroundColor: 'rgba(245, 158, 11, 0.14)',
                                borderColor: 'rgba(245, 158, 11, 0.45)',
                                color: '#f59e0b',
                              }
                            : {
                                backgroundColor: 'var(--bg-surface)',
                                borderColor: 'var(--border)',
                                color: 'var(--text-muted)',
                              }
                        }
                        title="Flag needs tweak & share note to Team Chat"
                      >
                        <ThumbsDown className="w-2.5 h-2.5" />
                        <span>Needs tweak</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openFeedbackComposer(msg.id, null)}
                        className="px-1.5 py-0.5 rounded border text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer hover:opacity-90"
                        style={
                          draftOpen && feedbackDraft.rating === null
                            ? {
                                backgroundColor: 'var(--accent-soft)',
                                borderColor: 'var(--accent)',
                                color: 'var(--accent)',
                              }
                            : {
                                backgroundColor: 'var(--bg-surface)',
                                borderColor: 'var(--border)',
                                color: 'var(--text-muted)',
                              }
                        }
                        title="Discuss this answer in Team Chat"
                      >
                        <MessageSquare className="w-2.5 h-2.5" />
                        <span>Discuss in Team Chat</span>
                      </button>

                      {sharedState && !draftOpen && (
                        <span
                          className="ml-auto inline-flex items-center gap-1 text-[10px] font-medium"
                          style={{ color: '#10b981' }}
                        >
                          <Check className="w-2.5 h-2.5" />
                          <span>Shared</span>
                          {onOpenTeamChat && (
                            <button
                              type="button"
                              onClick={onOpenTeamChat}
                              className="underline cursor-pointer ml-0.5"
                              style={{ color: 'var(--accent)' }}
                            >
                              View →
                            </button>
                          )}
                        </span>
                      )}
                    </div>

                    {draftOpen && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void submitFeedbackToTeamChat(msg, msgIndex);
                        }}
                        className="flex items-center gap-1.5 flex-wrap pt-1"
                      >
                        <span
                          className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
                          style={
                            feedbackDraft.rating === 'up'
                              ? { backgroundColor: 'rgba(16, 185, 129, 0.14)', color: '#10b981' }
                              : feedbackDraft.rating === 'down'
                              ? { backgroundColor: 'rgba(245, 158, 11, 0.14)', color: '#f59e0b' }
                              : { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                          }
                        >
                          {feedbackDraft.rating === 'up'
                            ? 'Helpful'
                            : feedbackDraft.rating === 'down'
                            ? 'Needs tweak'
                            : 'Share to Team Chat'}
                        </span>
                        <input
                          type="text"
                          value={feedbackDraft.note}
                          onChange={(e) =>
                            setFeedbackDraft((prev) =>
                              prev ? { ...prev, note: e.target.value } : prev
                            )
                          }
                          placeholder="Add a quick note for the team (optional)..."
                          className="flex-1 min-w-[140px] h-7 px-2 rounded border text-[11px] focus:outline-none"
                          style={{
                            borderColor: 'var(--border)',
                            background: 'var(--bg-surface)',
                            color: 'var(--text-primary)',
                          }}
                          autoFocus
                        />
                        <button
                          type="submit"
                          disabled={isSharing}
                          className="h-7 px-2 rounded border text-[10px] font-semibold cursor-pointer disabled:opacity-50 shrink-0"
                          style={{
                            backgroundColor: 'var(--accent)',
                            borderColor: 'var(--accent)',
                            color: 'var(--accent-fg, #ffffff)',
                          }}
                        >
                          {isSharing ? 'Posting...' : 'Post to Team Chat'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setFeedbackDraft(null)}
                          title="Cancel"
                          aria-label="Cancel feedback"
                          className="p-1 rounded hover:opacity-80 cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {sending && (
          <div className="flex items-start">
            <div
              className="px-2.5 py-1.5 rounded-lg border text-xs"
              style={{
                borderColor: 'var(--border)',
                background: 'var(--bg-secondary)',
                color: 'var(--text-muted)',
              }}
            >
              {activeBotName} is thinking with{' '}
              <span className="font-mono" style={{ color: 'var(--text-primary)' }}>
                {runtime.model}
              </span>
              ...
            </div>
          </div>
        )}

        {error && (
          <div
            className="p-2 rounded-lg border text-xs"
            style={{
              color: 'var(--status-error)',
              backgroundColor: 'color-mix(in srgb, var(--status-error) 12%, transparent)',
              borderColor: 'color-mix(in srgb, var(--status-error) 35%, transparent)',
            }}
          >
            {error}
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Starter Prompt Chips */}
      <div
        className={`px-2.5 py-1.5 border-t flex gap-1 shrink-0 ${
          messages.length > 1
            ? 'flex-nowrap overflow-x-auto no-scrollbar'
            : 'flex-wrap'
        }`}
        style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
      >
        {quickPrompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={sending || !runtime.enabled}
            onClick={() => void sendPrompt(prompt)}
            className={`px-2 py-0.5 rounded-full border text-[11px] cursor-pointer disabled:opacity-45 hover:opacity-90 transition-opacity ${
              messages.length > 1 ? 'whitespace-nowrap shrink-0' : 'truncate max-w-full'
            }`}
            style={{
              borderColor: 'var(--border)',
              background: 'var(--bg-surface)',
              color: 'var(--text-primary)',
            }}
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Composer (with inline RAG document upload available to all users) */}
      <div
        className="p-2 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))] border-t shrink-0 relative"
        style={{
          borderColor: isDragOverComposer ? 'var(--accent)' : 'var(--border)',
          background: isDragOverComposer ? 'var(--accent-soft)' : 'var(--bg-secondary)',
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!isDragOverComposer) setIsDragOverComposer(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) {
            setIsDragOverComposer(false);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOverComposer(false);
          const dropped = e.dataTransfer?.files?.[0];
          if (dropped) void handleRagFile(dropped);
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.pptx,.txt,.md,.csv,.json,.html,.htm"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleRagFile(f);
          }}
        />

        {ragOpen && (
          <form
            onSubmit={handleIngestDocument}
            className="mb-2 rounded-md border p-2 space-y-1.5"
            style={{
              borderColor: 'var(--border)',
              background: 'var(--bg-surface)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold min-w-0">
                <Upload className="w-3 h-3 shrink-0" style={{ color: 'var(--accent)' }} />
                <span className="truncate">Add Document to Knowledge Base (RAG)</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRagOpen(false);
                  setRagError('');
                }}
                aria-label="Close document uploader"
                title="Close"
                className="p-0.5 rounded hover:opacity-80 cursor-pointer shrink-0"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={ragExtracting || ragBusy}
                onClick={() => fileInputRef.current?.click()}
                className="px-2 py-1 rounded border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer hover:opacity-90 disabled:opacity-50 shrink-0"
                style={{
                  borderColor: 'var(--border)',
                  background: 'var(--bg-secondary)',
                  color: 'var(--text-primary)',
                }}
              >
                {ragExtracting ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <FileText className="w-3 h-3" />
                )}
                <span>{ragExtracting ? 'Reading...' : 'Choose file'}</span>
              </button>
              <span className="text-[10px] truncate" style={{ color: 'var(--text-muted)' }}>
                {ragFileName || 'PDF, DOCX, PPTX, TXT, MD, CSV, HTML — or drop/paste'}
              </span>
            </div>

            <input
              type="text"
              value={ragTitle}
              onChange={(e) => setRagTitle(e.target.value)}
              placeholder="Document title"
              className="w-full rounded border px-2 py-1 text-[11px] focus:outline-none"
              style={{
                borderColor: 'var(--border)',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)',
              }}
            />

            <textarea
              rows={3}
              value={ragContent}
              onChange={(e) => setRagContent(e.target.value)}
              placeholder="Paste document text or upload a file above..."
              className="w-full resize-none rounded border px-2 py-1 text-[11px] focus:outline-none"
              style={{
                borderColor: 'var(--border)',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)',
              }}
            />

            <div className="flex items-center gap-1.5 flex-wrap">
              <select
                value={ragAudience}
                onChange={(e) => setRagAudience(e.target.value)}
                aria-label="Document audience visibility"
                className="rounded border px-1.5 py-1 text-[11px] focus:outline-none"
                style={{
                  borderColor: 'var(--border)',
                  background: 'var(--bg-secondary)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="staff_leadership">Staff / Leadership</option>
                <option value="public_student">Public / Student</option>
                <option value="internal_c6951">Internal C6951</option>
              </select>
              <input
                type="url"
                value={ragSourceUrl}
                onChange={(e) => setRagSourceUrl(e.target.value)}
                placeholder="Optional https:// source link"
                className="flex-1 min-w-[120px] rounded border px-2 py-1 text-[11px] focus:outline-none"
                style={{
                  borderColor: 'var(--border)',
                  background: 'var(--bg-secondary)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="submit"
                disabled={ragBusy || ragExtracting || !ragTitle.trim() || ragContent.trim().length < 10}
                className="px-2.5 py-1 rounded border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 shrink-0"
                style={{
                  backgroundColor: 'var(--accent)',
                  borderColor: 'var(--accent)',
                  color: 'var(--accent-fg, #ffffff)',
                }}
              >
                {ragBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                <span>{ragBusy ? 'Adding...' : 'Add to KB'}</span>
              </button>
            </div>

            {ragError && (
              <div className="text-[11px]" style={{ color: 'var(--status-error)' }}>
                {ragError}
              </div>
            )}
          </form>
        )}

        <div className="flex items-end gap-1.5">
          <button
            type="button"
            onClick={() => setRagOpen((v) => !v)}
            disabled={sending || !runtime.enabled}
            aria-label="Add document to Knowledge Base"
            title="Attach or paste a document to RAG into the Knowledge Base"
            className="h-8 w-8 rounded-md border inline-flex items-center justify-center cursor-pointer disabled:opacity-45 shrink-0 hover:opacity-85"
            style={
              ragOpen
                ? {
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent)',
                    color: 'var(--accent)',
                  }
                : {
                    borderColor: 'var(--border)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-muted)',
                  }
            }
          >
            <Paperclip className="w-3.5 h-3.5" />
          </button>
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={sending || !runtime.enabled}
            placeholder={`Ask ${activeBotName} about SC boot camps, WIOA, or C6951...`}
            className="flex-1 resize-none rounded-md border px-2.5 py-1.5 text-xs focus:outline-none"
            style={{
              borderColor: 'var(--border)',
              background: 'var(--bg-surface)',
              color: 'var(--text-primary)',
            }}
          />
          <button
            type="button"
            onClick={() => void sendPrompt(input)}
            disabled={sending || !input.trim() || !runtime.enabled}
            aria-label="Send message"
            title="Send"
            className="h-8 px-2.5 rounded-md border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 shrink-0"
            style={{
              backgroundColor: 'var(--accent)',
              borderColor: 'var(--accent)',
              color: 'var(--accent-fg, #ffffff)',
            }}
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
