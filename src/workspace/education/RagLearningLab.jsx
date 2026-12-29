import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Cpu,
  Database,
  FileText,
  Layers,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';

const STAGES = [
  { id: 'library', step: 1, label: 'Document Library', short: 'Upload', icon: BookOpen },
  { id: 'chunking', step: 2, label: 'Chunking', short: 'Split', icon: Layers },
  { id: 'embeddings', step: 3, label: 'Transformers & Embeddings', short: 'Vectors', icon: Cpu },
  { id: 'pgvector', step: 4, label: 'Supabase pgvector', short: 'Store', icon: Database },
  { id: 'retrieval', step: 5, label: 'Live Retrieval Demo', short: 'Answer', icon: Search },
];

const SHORTLISTED_MODELS = [
  { name: 'Gemini', role: 'Embeddings + Chat', badge: '768-dim' },
  { name: 'Ollama', role: 'Embeddings + Chat (Local / Colab GPU)', badge: '768-dim' },
  { name: 'Claude', role: 'Grounded Answer Generation', badge: 'LLM' },
  { name: 'Grok', role: 'Grounded Answer Generation', badge: 'LLM' },
];

const SAMPLE_DOC = {
  id: 'sample-sc-catalog',
  title: 'Seattle Central CE — Sample Boot Camp Catalog',
  fileName: 'seattle-central-ce-sample.txt',
  category: 'Sample Demo',
  stage: 'published',
  uploadedBy: 'Demo Catalog (Built-in)',
  uploadedAt: '2026-12-01T17:00:00Z',
  isSample: true,
  content: `Seattle Colleges Continuing Education offers four hands-on, industry-aligned BYOC (Bring Your Own Cloud) boot camp tracks designed for career changers and working professionals. No prior coding degree is required; Module 0 provides a guided onboarding ramp.

Tuition and Funding Options: Students may qualify for WIOA (Workforce Innovation and Opportunity Act) funding through WorkSource centers and the Eligible Training Provider List (ETPL). Payment plans and employer tuition sponsorship documentation are available upon request. Please note the standard 10-day ITA approval window when planning cohort start dates.

Schedules and Hands-On Labs: Classes run on evening and weekend cohorts to support working adults. Every track includes live cloud lab exercises, portfolio-ready capstone deliverables, and exam-prep milestones mapped directly to industry certifications.

Student Privacy and Architecture: The Counselor assistant answers questions strictly from approved, published Continuing Education documents stored in the authoritative seattle-technical data spoke. Student drafts and internal admin notes stay isolated in dev test mode until explicitly published.`,
};

const DEMO_QUESTIONS = [
  'Can I get WIOA or ETPL funding to help pay for tuition?',
  'Do I need coding experience before starting?',
  'When do classes meet and what are the labs like?',
  'How is student data kept private until publishing?',
];

/** Semantic token palette for color-coding each overlap bridge between adjacent chunks (no hardcoded hex). */
const OVERLAP_BRIDGE_COLORS = [
  'var(--status-info)',
  'var(--status-ok)',
  'var(--status-warn)',
  'var(--accent)',
  'var(--status-error)',
];

function getBridgeColor(bridgeIdx) {
  return OVERLAP_BRIDGE_COLORS[Math.abs(bridgeIdx) % OVERLAP_BRIDGE_COLORS.length];
}

function computeChunks(text, size, overlap) {
  const clean = String(text || '').trim();
  if (!clean) return [];
  const safeSize = Math.max(200, size);
  const safeOverlap = Math.min(Math.max(0, overlap), Math.floor(safeSize * 0.45));
  const step = Math.max(50, safeSize - safeOverlap);
  const raw = [];
  for (let i = 0; i < clean.length && raw.length < 16; i += step) {
    const start = i;
    const end = Math.min(clean.length, i + safeSize);
    raw.push({ index: raw.length + 1, start, end, text: clean.slice(start, end) });
    if (end >= clean.length) break;
  }
  return raw.map((c, idx) => {
    const prev = idx > 0 ? raw[idx - 1] : null;
    const next = idx < raw.length - 1 ? raw[idx + 1] : null;
    const prefixEnd = prev ? Math.min(c.end, prev.end) : c.start;
    const suffixStart = next ? Math.max(prefixEnd, next.start) : c.end;
    return {
      ...c,
      overlapPrefix: prefixEnd > c.start ? clean.slice(c.start, prefixEnd) : '',
      core: clean.slice(prefixEnd, suffixStart),
      overlapSuffix: c.end > suffixStart ? clean.slice(suffixStart, c.end) : '',
      prevBridgeIdx: prev ? idx - 1 : null,
      nextBridgeIdx: next ? idx : null,
    };
  });
}

function tokenizePreview(text) {
  return String(text || '')
    .split(/(\s+|[.,;:!?()])/)
    .filter((t) => t && !/^\s+$/.test(t))
    .slice(0, 26);
}

/** Deterministic pseudo-vector for educational visualization (clearly labeled as preview when not live). */
function pseudoVector(text, dims = 24) {
  const s = String(text || '').toLowerCase();
  const vals = [];
  for (let d = 0; d < dims; d += 1) {
    let acc = (d + 1) * 17;
    for (let i = 0; i < Math.min(s.length, 400); i += 1) {
      acc = (acc * 31 + s.charCodeAt(i) * (d + 3)) % 10007;
    }
    vals.push(Number(((acc / 10007) * 2 - 1).toFixed(2)));
  }
  return vals;
}

const TOPIC_CLUSTERS = [
  { key: 'funding', label: 'Funding & Tuition', words: ['wioa', 'etpl', 'tuition', 'pay', 'funding', 'ita', 'sponsorship', 'cost'], cx: 74, cy: 28 },
  { key: 'labs', label: 'Labs & Schedule', words: ['schedule', 'evening', 'weekend', 'labs', 'cloud', 'capstone', 'cohort', 'meet'], cx: 28, cy: 32 },
  { key: 'prereq', label: 'Admissions & Prep', words: ['coding', 'experience', 'degree', 'beginner', 'module', 'onboarding', 'start'], cx: 34, cy: 74 },
  { key: 'privacy', label: 'Privacy & Publishing', words: ['privacy', 'ferpa', 'spoke', 'published', 'dev', 'isolated', 'counselor'], cx: 76, cy: 74 },
];

function projectToMeaningMap(text, seedOffset = 0) {
  const lower = String(text || '').toLowerCase();
  let best = TOPIC_CLUSTERS[0];
  let bestHits = -1;
  for (const c of TOPIC_CLUSTERS) {
    const hits = c.words.reduce((acc, w) => acc + (lower.includes(w) ? 1 : 0), 0);
    if (hits > bestHits) {
      bestHits = hits;
      best = c;
    }
  }
  const jitterX = (((seedOffset * 19 + lower.length * 7) % 16) - 8) * 1.1;
  const jitterY = (((seedOffset * 23 + lower.length * 5) % 14) - 7) * 1.1;
  return {
    x: Math.max(12, Math.min(88, best.cx + jitterX)),
    y: Math.max(12, Math.min(88, best.cy + jitterY)),
    cluster: best.label,
  };
}

function scoreChunkAgainstQuery(chunkText, query) {
  const qWords = (String(query || '').toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter(
    (w) => !['the', 'and', 'for', 'with', 'are', 'can', 'how', 'what', 'does', 'get', 'help', 'like', 'about'].includes(w)
  );
  const cLower = String(chunkText || '').toLowerCase();
  if (qWords.length === 0) return { score: 0.18, matched: [] };
  const matched = [];
  for (const w of new Set(qWords)) {
    if (cLower.includes(w)) matched.push(w);
  }
  const lexical = matched.length / Math.max(1, new Set(qWords).size);
  const qPos = projectToMeaningMap(query, 1);
  const cPos = projectToMeaningMap(chunkText, 2);
  const dist = Math.hypot(qPos.x - cPos.x, qPos.y - cPos.y) / 100;
  const semantic = Math.max(0.08, 1 - dist);
  const score = Math.min(0.98, Math.max(0.12, lexical * 0.52 + semantic * 0.48));
  return { score, matched };
}

export default function RagLearningLab({
  workspaceSlug = 'sc-cont-education',
  authoritySpoke = 'seattle-technical',
}) {
  const [stage, setStage] = useState('library');
  const [docs, setDocs] = useState([SAMPLE_DOC]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState(SAMPLE_DOC.id);

  // Chunking controls
  const [chunkSize, setChunkSize] = useState(420);
  const [chunkOverlap, setChunkOverlap] = useState(80);
  const [selectedChunkIdx, setSelectedChunkIdx] = useState(1);

  // Retrieval animation controls
  const [query, setQuery] = useState(DEMO_QUESTIONS[0]);
  const [animStep, setAnimStep] = useState(5); // 0 = idle, 1..5 animated stages
  const [attentionExample, setAttentionExample] = useState('funding');
  const animTimerRef = useRef(null);

  // Inline publish state (no modals)
  const [publishNotice, setPublishNotice] = useState('');
  const [showPublishConfirm, setShowPublishConfirm] = useState(false);
  // Presenter / classroom callout annotations with directional arrows
  const [showCallouts, setShowCallouts] = useState(true);

  const loadWorkspaceDocs = useCallback(async () => {
    setLoadingDocs(true);
    try {
      const rows = await listSpokeEntities('advisor_doc', { limit: 120 });
      if (Array.isArray(rows) && rows.length > 0) {
        const grouped = new Map();
        for (const row of rows) {
          const d = row?.data || row || {};
          const ws = String(d.workspace_slug || '').toLowerCase();
          if (ws && ws !== workspaceSlug.toLowerCase()) continue;
          const rawTitle = d.base_title || d.title || row.name || row.slug;
          const baseTitle = String(rawTitle || '')
            .replace(/\s*\(Part\s+\d+\s*\/\s*\d+\)\s*$/i, '')
            .trim();
          const key = `${baseTitle.toLowerCase()}|${String(d.file_name || '').toLowerCase()}`;
          if (!grouped.has(key)) {
            grouped.set(key, {
              id: row.slug || row.id,
              title: baseTitle,
              fileName: d.file_name || 'uploaded-doc',
              category: d.category || 'Workspace Doc',
              stage: d.publish_stage === 'published' ? 'published' : 'dev_test',
              uploadedBy:
                d.uploaded_by ||
                d.updated_by ||
                d.created_by ||
                d.author ||
                row.created_by ||
                (d.source_domain === 'user_upload' ? 'Uploaded (author not recorded)' : d.source_domain || 'Seeded doc'),
              uploadedAt: d.uploaded_at || row.updated_at || row.created_at || '',
              isSample: false,
              parts: [],
            });
          }
          grouped.get(key).parts.push({
            idx: Number(d.chunk_index || 1),
            content: String(d.content || ''),
          });
        }
        const realDocs = Array.from(grouped.values()).map((g) => ({
          ...g,
          content: g.parts
            .sort((a, b) => a.idx - b.idx)
            .map((p) => p.content)
            .join('\n\n'),
        }));
        if (realDocs.length > 0) {
          setDocs([SAMPLE_DOC, ...realDocs]);
        }
      }
    } catch {
      // Keep sample demo doc visible if offline
    } finally {
      setLoadingDocs(false);
    }
  }, [workspaceSlug]);

  useEffect(() => {
    void loadWorkspaceDocs();
  }, [loadWorkspaceDocs]);

  useEffect(() => () => {
    if (animTimerRef.current) clearInterval(animTimerRef.current);
  }, []);

  const activeDoc = useMemo(
    () => docs.find((d) => d.id === selectedDocId) || docs[0] || SAMPLE_DOC,
    [docs, selectedDocId]
  );

  const chunks = useMemo(
    () => computeChunks(activeDoc.content, chunkSize, chunkOverlap),
    [activeDoc.content, chunkSize, chunkOverlap]
  );

  const activeChunk = useMemo(
    () => chunks.find((c) => c.index === selectedChunkIdx) || chunks[0] || null,
    [chunks, selectedChunkIdx]
  );

  const vectorPreview = useMemo(
    () => (activeChunk ? pseudoVector(activeChunk.text, 24) : []),
    [activeChunk]
  );

  const rankedChunks = useMemo(() => {
    return chunks
      .map((c) => {
        const res = scoreChunkAgainstQuery(c.text, query);
        return { ...c, score: res.score, matched: res.matched };
      })
      .sort((a, b) => b.score - a.score);
  }, [chunks, query]);

  const mapPoints = useMemo(() => {
    const pts = chunks.map((c, idx) => ({
      id: `chunk-${c.index}`,
      label: `C${c.index}`,
      kind: 'chunk',
      ...projectToMeaningMap(c.text, idx + 1),
    }));
    const qp = projectToMeaningMap(query, 9);
    pts.push({ id: 'query', label: 'Q', kind: 'query', x: qp.x, y: qp.y, cluster: qp.cluster });
    return pts;
  }, [chunks, query]);

  const playRetrievalFlow = () => {
    if (animTimerRef.current) clearInterval(animTimerRef.current);
    setAnimStep(1);
    let current = 1;
    animTimerRef.current = setInterval(() => {
      current += 1;
      if (current >= 5) {
        setAnimStep(5);
        clearInterval(animTimerRef.current);
        animTimerRef.current = null;
      } else {
        setAnimStep(current);
      }
    }, 650);
  };

  const handlePublishPreview = () => {
    setShowPublishConfirm(false);
    setDocs((prev) =>
      prev.map((d) => (d.id === activeDoc.id ? { ...d, stage: 'published' } : d))
    );
    setPublishNotice(
      `"${activeDoc.title}" marked Published in this demo view. Authoritative spoke: ${authoritySpoke} → students on seattle-technical.com read published records only.`
    );
  };

  const activeStageIndex = STAGES.findIndex((s) => s.id === stage);

  const stageCallout = {
    library: {
      arrow: '↓',
      title: 'Step 1 · Start with a real document',
      body: 'Pick any PDF, Word, PowerPoint, or HTML file Rachael uploaded below (or switch documents anytime using the selector in the top bar) before walking through each step.',
    },
    chunking: {
      arrow: '↓',
      title: 'Step 2 · Drag the sliders live',
      body: 'Slowly drag “Shared Overlap Bridge” right: matching color bands appear at the end of one card and the start of the next so learners see why context never gets cut in half.',
    },
    embeddings: {
      arrow: '↓',
      title: 'Step 3 · Click Sentence A vs. Sentence B',
      body: 'Remind the room: “The Transformer is the camera; the Embedding is the photo.” Watch how the exact same word (“aid”) moves to a different neighborhood based on context.',
    },
    pgvector: {
      arrow: '↓',
      title: 'Step 4 · One filing cabinet, two apps',
      body: 'Highlight the middle card: both cloudbaud.com (Rachael’s workbench) and seattle-technical.com (students) share the exact same authoritative seattle-technical spoke.',
    },
    retrieval: {
      arrow: '↓',
      title: 'Step 5 · Hit “Play Retrieval Flow”',
      body: 'Watch the chevrons light up in sequence: question → pgvector distance search → top 3 cards → grounded, cited answer. That’s how we minimize hallucinations.',
    },
  }[stage];

  return (
    <div className="w-full flex flex-col bg-brand-background text-brand-text">
      {/* Compact Header Bar */}
      <div
        className="px-4 py-3 border-b flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 shrink-0"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="space-y-0.5 min-w-0">
          <div className="inline-flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--accent)' }}>
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Interactive AI &amp; RAG Learning Lab · Non-Technical Demo</span>
          </div>
          <h1 className="text-base md:text-lg font-bold leading-tight truncate" style={{ color: 'var(--text-primary)' }}>
            How “The Counselor” Reads Your Documents &amp; Answers Students
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <select
            aria-label="Select source document"
            value={activeDoc.id}
            onChange={(e) => {
              setSelectedDocId(e.target.value);
              setSelectedChunkIdx(1);
            }}
            className="h-7 max-w-[240px] px-2 rounded-md border text-[11px] font-medium cursor-pointer"
            style={{
              background: 'var(--bg-background)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          >
            {docs.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.title} ({doc.stage === 'published' ? 'Published' : 'Dev Test'})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowCallouts((v) => !v)}
            className="h-7 px-2.5 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={
              showCallouts
                ? {
                    background: 'var(--accent)',
                    borderColor: 'var(--accent)',
                    color: 'var(--accent-fg)',
                  }
                : {
                    background: 'var(--bg-background)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-muted)',
                  }
            }
          >
            <Sparkles className="w-3 h-3" />
            <span>{showCallouts ? 'Callouts On' : 'Show Callouts'}</span>
          </button>
          {SHORTLISTED_MODELS.map((m) => (
            <span
              key={m.name}
              title={m.role}
              className="px-2 py-0.5 rounded-full border text-[11px] font-medium"
              style={{
                background: 'var(--accent-soft)',
                borderColor: 'color-mix(in srgb, var(--accent) 30%, transparent)',
                color: 'var(--accent)',
              }}
            >
              {m.name} · {m.badge}
            </span>
          ))}
        </div>
      </div>

      {/* 5-Step Pipeline Chevron Stepper */}
      <nav
        aria-label="RAG pipeline steps"
        className="flex flex-col sm:flex-row w-full gap-1 sm:gap-0.5 px-3 py-2 border-b shrink-0"
        style={{ background: 'var(--bg-background)', borderColor: 'var(--border)' }}
      >
        {STAGES.map((st, idx) => {
          const Icon = st.icon;
          const active = st.id === stage;
          const done = idx < activeStageIndex;
          const isFirst = idx === 0;
          const isLast = idx === STAGES.length - 1;
          const clipPath = isFirst
            ? 'polygon(0 0, calc(100% - 16px) 0, 100% 50%, calc(100% - 16px) 100%, 0 100%)'
            : isLast
              ? 'polygon(0 0, 100% 0, 100% 100%, 0 100%, 16px 50%)'
              : 'polygon(0 0, calc(100% - 16px) 0, 100% 50%, calc(100% - 16px) 100%, 0 100%, 16px 50%)';
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => setStage(st.id)}
              aria-current={active ? 'step' : undefined}
              className={`flex-1 min-w-0 text-left py-2 transition-all cursor-pointer ${
                isFirst ? 'pl-4 pr-6' : isLast ? 'pl-7 pr-4' : 'pl-7 pr-6'
              }`}
              style={{
                clipPath,
                background: active
                  ? 'var(--accent)'
                  : done
                    ? 'var(--accent-soft)'
                    : 'var(--bg-surface)',
                color: active
                  ? 'var(--accent-fg)'
                  : done
                    ? 'var(--accent)'
                    : 'var(--text-muted)',
              }}
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-mono mb-0.5">
                <span>Step {st.step}</span>
                <Icon className="w-3 h-3 shrink-0" />
              </div>
              <div className="text-xs font-semibold leading-snug truncate">{st.label}</div>
            </button>
          );
        })}
      </nav>

      {/* Single Editor Canvas (shell owns the single vertical scrollbar) */}
      <div className="w-full p-4 md:p-5 space-y-4">
          {showCallouts && stageCallout && (
            <div
              className="rounded-lg border px-3.5 py-2.5 flex items-start gap-2.5 text-xs"
              style={{
                background: 'var(--accent-soft)',
                borderColor: 'var(--accent)',
                color: 'var(--text-primary)',
              }}
            >
              <span
                className="w-6 h-6 rounded-full flex items-center justify-center font-bold text-sm shrink-0"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                aria-hidden="true"
              >
                {stageCallout.arrow}
              </span>
              <div className="min-w-0 leading-relaxed">
                <div className="font-bold" style={{ color: 'var(--accent)' }}>
                  On-screen note — {stageCallout.title}
                </div>
                <div style={{ color: 'var(--text-primary)' }}>{stageCallout.body}</div>
              </div>
            </div>
          )}

      {publishNotice && (
        <div
          className="rounded-lg border px-3.5 py-2.5 text-xs flex items-center justify-between gap-3"
          style={{
            background: 'var(--accent-soft)',
            borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
            color: 'var(--text-primary)',
          }}
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
            {publishNotice}
          </span>
          <button
            type="button"
            onClick={() => setPublishNotice('')}
            className="text-[11px] underline cursor-pointer shrink-0"
            style={{ color: 'var(--text-muted)' }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* STAGE 1: COMPACT SHAREPOINT LIBRARY + RIGHT-HAND FILE VIEWER */}
      {stage === 'library' && (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)] gap-3 items-start">
          {/* Left: Compact SharePoint-Style Document Table */}
          <div
            className="rounded-xl border overflow-hidden min-w-0"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
          >
            {/* Compact Toolbar */}
            <div
              className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2"
              style={{ borderColor: 'var(--border)' }}
            >
              <div className="min-w-0">
                <h2 className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                  Step 1 · Document Library ({docs.length})
                </h2>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={loadWorkspaceDocs}
                  disabled={loadingDocs}
                  className="h-6 px-2 rounded border text-[11px] inline-flex items-center gap-1 cursor-pointer"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  <RefreshCw className={`w-3 h-3 ${loadingDocs ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={() => setShowPublishConfirm(true)}
                  className="h-6 px-2 rounded border text-[11px] font-medium cursor-pointer"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  Publish
                </button>
                <button
                  type="button"
                  onClick={() => setStage('chunking')}
                  className="h-6 px-2.5 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  Chunk <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>

            {showPublishConfirm && (
              <div
                className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-[11px]"
                style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)' }}
              >
                <span style={{ color: 'var(--text-primary)' }}>
                  Publish <strong>{activeDoc.title}</strong> to <strong>seattle-technical.com</strong>?
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handlePublishPreview}
                    className="h-6 px-2 rounded text-[11px] font-semibold cursor-pointer"
                    style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPublishConfirm(false)}
                    className="h-6 px-2 rounded border text-[11px] cursor-pointer"
                    style={{ borderColor: 'var(--border)', color: 'var(--text-muted)', background: 'var(--bg-surface)' }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] border-collapse">
                <thead>
                  <tr
                    className="border-b"
                    style={{ background: 'var(--bg-background)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                  >
                    <th className="px-2.5 py-1.5 font-semibold">Name</th>
                    <th className="px-2 py-1.5 font-semibold whitespace-nowrap">Type</th>
                    <th className="px-2 py-1.5 font-semibold whitespace-nowrap">Uploaded</th>
                    <th className="px-2 py-1.5 font-semibold whitespace-nowrap">By</th>
                    <th className="px-2 py-1.5 font-semibold whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
                  {docs.map((doc) => {
                    const selected = doc.id === activeDoc.id;
                    const extMatch = String(doc.fileName || '').match(/\.([a-z0-9]{2,5})$/i);
                    const fileType = extMatch ? extMatch[1].toUpperCase() : 'TXT';
                    const uploadedDate = doc.uploadedAt
                      ? new Date(doc.uploadedAt).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: '2-digit',
                        })
                      : '—';
                    return (
                      <tr
                        key={doc.id}
                        onClick={() => {
                          setSelectedDocId(doc.id);
                          setSelectedChunkIdx(1);
                        }}
                        className="cursor-pointer transition-colors"
                        style={
                          selected
                            ? { background: 'var(--accent-soft)' }
                            : { background: 'transparent' }
                        }
                      >
                        <td className="px-2.5 py-2 max-w-[240px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <FileText className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                            <span className="font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                              {doc.title}
                            </span>
                          </div>
                        </td>
                        <td className="px-2 py-2 font-mono whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                          {fileType}
                        </td>
                        <td className="px-2 py-2 font-mono whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                          {uploadedDate}
                        </td>
                        <td className="px-2 py-2 max-w-[120px] truncate" style={{ color: 'var(--text-primary)' }}>
                          {doc.uploadedBy || '—'}
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap">
                          <span
                            className="px-1.5 py-0.5 rounded-full text-[10px] font-medium border"
                            style={
                              doc.stage === 'published'
                                ? {
                                    color: 'var(--status-ok, var(--accent))',
                                    borderColor: 'color-mix(in srgb, var(--status-ok, var(--accent)) 40%, transparent)',
                                  }
                                : {
                                    color: 'var(--text-muted)',
                                    borderColor: 'var(--border)',
                                  }
                            }
                          >
                            {doc.stage === 'published' ? 'Published' : 'Dev Test'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right: Integrated File Viewer Pane */}
          <div
            className="rounded-xl border overflow-hidden min-w-0"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
          >
            <div
              className="px-3 py-2 border-b flex items-center justify-between gap-2"
              style={{ borderColor: 'var(--border)' }}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <UploadCloud className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                <span className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                  File Viewer — {activeDoc.title}
                </span>
              </div>
              <span className="text-[11px] font-mono shrink-0" style={{ color: 'var(--text-muted)' }}>
                {activeDoc.content.trim().split(/\s+/).filter(Boolean).length.toLocaleString()} words
              </span>
            </div>
            <div
              className="px-3 py-1.5 border-b flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px]"
              style={{ background: 'var(--bg-background)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
            >
              <span className="truncate">{activeDoc.fileName}</span>
              <span>·</span>
              <span>{activeDoc.category}</span>
              <span>·</span>
              <span>By {activeDoc.uploadedBy || '—'}</span>
            </div>
            <div className="p-3 text-xs leading-relaxed whitespace-pre-wrap" style={{ color: 'var(--text-primary)' }}>
              {activeDoc.content}
            </div>
          </div>
        </div>
      )}

      {/* STAGE 2: CHUNKING VISUALIZER */}
      {stage === 'chunking' && (
        <div className="space-y-4">
          <div
            className="rounded-xl border p-4 space-y-3"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                  Step 2 · Chunking — Cutting a Textbook into Index Cards
                </h2>
                <p className="text-xs max-w-2xl leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  AI searches best on short, focused cards instead of a 40-page PDF. Drag the sliders below to see how <strong>overlap</strong> repeats a bridge of words between neighboring cards so sentences don’t lose meaning at the cut line.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStage('embeddings')}
                className="h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                Next: Embeddings <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <label className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span style={{ color: 'var(--text-primary)' }}>Card Size (characters)</span>
                  <span className="font-mono font-semibold" style={{ color: 'var(--accent)' }}>{chunkSize}</span>
                </div>
                <input
                  type="range"
                  min={220}
                  max={900}
                  step={40}
                  value={chunkSize}
                  onChange={(e) => setChunkSize(Number(e.target.value))}
                  className="w-full accent-brand-primary cursor-pointer"
                />
              </label>

              <label className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span style={{ color: 'var(--text-primary)' }}>Shared Overlap Bridge</span>
                  <span className="font-mono font-semibold" style={{ color: 'var(--accent)' }}>{chunkOverlap}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={180}
                  step={20}
                  value={chunkOverlap}
                  onChange={(e) => setChunkOverlap(Number(e.target.value))}
                  className="w-full accent-brand-primary cursor-pointer"
                />
              </label>

              <div
                className="rounded-lg border px-3 py-2 flex items-center justify-between text-xs"
                style={{ background: 'var(--bg-background)', borderColor: 'var(--border)' }}
              >
                <span style={{ color: 'var(--text-muted)' }}>Total index cards created</span>
                <span className="text-base font-mono font-bold" style={{ color: 'var(--accent)' }}>
                  {chunks.length}
                </span>
              </div>
            </div>
          </div>

          {/* Color-coded overlap bridge legend */}
          {chunkOverlap > 0 && chunks.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-semibold mr-1" style={{ color: 'var(--text-muted)' }}>
                Matching overlap bridges:
              </span>
              {chunks.slice(0, -1).map((c, idx) => {
                const color = getBridgeColor(idx);
                return (
                  <span
                    key={`bridge-${idx}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-mono"
                    style={{
                      background: `color-mix(in srgb, ${color} 16%, transparent)`,
                      borderColor: `color-mix(in srgb, ${color} 45%, transparent)`,
                      color: 'var(--text-primary)',
                    }}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ background: color }}
                    />
                    C{c.index} ↔ C{c.index + 1}
                  </span>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {chunks.map((c) => {
              const selected = activeChunk?.index === c.index;
              const prevColor = c.prevBridgeIdx !== null ? getBridgeColor(c.prevBridgeIdx) : null;
              const nextColor = c.nextBridgeIdx !== null ? getBridgeColor(c.nextBridgeIdx) : null;
              return (
                <button
                  key={c.index}
                  type="button"
                  onClick={() => setSelectedChunkIdx(c.index)}
                  className="text-left rounded-xl border p-3.5 space-y-2 transition-all cursor-pointer"
                  style={
                    selected
                      ? { background: 'var(--accent-soft)', borderColor: 'var(--accent)' }
                      : { background: 'var(--bg-surface)', borderColor: 'var(--border)' }
                  }
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="font-bold" style={{ color: 'var(--accent)' }}>
                      Chunk {c.index} of {chunks.length}
                    </span>
                    <span style={{ color: 'var(--text-muted)' }}>
                      chars {c.start}–{c.end}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                    {c.overlapPrefix && prevColor && (
                      <mark
                        className="rounded px-0.5 mr-0.5"
                        style={{
                          background: `color-mix(in srgb, ${prevColor} 26%, transparent)`,
                          borderBottom: `2px solid ${prevColor}`,
                          color: 'var(--text-primary)',
                        }}
                        title={`Shared overlap from Chunk ${c.index - 1} (matches end of C${c.index - 1})`}
                      >
                        {c.overlapPrefix}
                      </mark>
                    )}
                    {c.core}
                    {c.overlapSuffix && nextColor && (
                      <mark
                        className="rounded px-0.5 ml-0.5"
                        style={{
                          background: `color-mix(in srgb, ${nextColor} 26%, transparent)`,
                          borderBottom: `2px solid ${nextColor}`,
                          color: 'var(--text-primary)',
                        }}
                        title={`Shared overlap into Chunk ${c.index + 1} (matches start of C${c.index + 1})`}
                      >
                        {c.overlapSuffix}
                      </mark>
                    )}
                  </p>
                  {(prevColor || nextColor) && (
                    <div className="flex flex-wrap items-center justify-between gap-1 pt-1 text-[10px] font-mono">
                      {prevColor ? (
                        <span style={{ color: prevColor }}>
                          ← C{c.index - 1} overlap
                        </span>
                      ) : (
                        <span />
                      )}
                      {nextColor ? (
                        <span style={{ color: nextColor }}>
                          C{c.index + 1} overlap →
                        </span>
                      ) : (
                        <span />
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* STAGE 3: TRANSFORMERS & EMBEDDINGS */}
      {stage === 'embeddings' && (
        <div className="space-y-4">
          {/* Plain-English Contrast: Transformer vs. Embedding */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div
              className="rounded-xl border p-4 space-y-2"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
            >
              <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--accent)' }}>
                <Cpu className="w-4 h-4 shrink-0" />
                <span>Transformer = The Reader (The Engine)</span>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                The <strong>model</strong> that reads every word in a sentence <em>at the same time</em> and pays attention to context — like realizing whether a word means money, teaching, or technology.
              </p>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Think of the Transformer as the <strong>camera</strong>. (In our stack: Gemini or Ollama <code>nomic-embed-text</code> — no OpenAI.)
              </div>
            </div>

            <div
              className="rounded-xl border p-4 space-y-2"
              style={{ background: 'var(--accent-soft)', borderColor: 'color-mix(in srgb, var(--accent) 40%, transparent)' }}
            >
              <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--accent)' }}>
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Embedding = The Coordinates (The Output)</span>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                The <strong>list of 768 numbers</strong> the Transformer produces for a chunk. Similar ideas get nearly identical numbers — even when worded completely differently.
              </p>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Think of the Embedding as the <strong>photo / GPS pin</strong> saved inside Supabase <code>pgvector</code>.
              </div>
            </div>
          </div>

          {/* Interactive Self-Attention Demo: Same Word, Different Meaning */}
          <div
            className="rounded-xl border p-4 space-y-3"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                  Try it: Same word <code className="font-mono px-1 rounded" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>“aid”</code>, completely different meaning
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Toggle the sentence below to see which neighbor words the Transformer attends to — and how the resulting Embedding lands in a different neighborhood.
                </div>
              </div>
              <div className="inline-flex rounded-md border overflow-hidden shrink-0" style={{ borderColor: 'var(--border)' }}>
                <button
                  type="button"
                  onClick={() => setAttentionExample('funding')}
                  className="px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                  style={
                    attentionExample === 'funding'
                      ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
                      : { background: 'var(--bg-background)', color: 'var(--text-muted)' }
                  }
                >
                  Sentence A
                </button>
                <button
                  type="button"
                  onClick={() => setAttentionExample('teaching')}
                  className="px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                  style={
                    attentionExample === 'teaching'
                      ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
                      : { background: 'var(--bg-background)', color: 'var(--text-muted)' }
                  }
                >
                  Sentence B
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(attentionExample === 'funding'
                ? [
                    { w: 'Apply', role: 'plain' },
                    { w: 'for', role: 'plain' },
                    { w: 'financial', role: 'clue' },
                    { w: 'aid', role: 'target' },
                    { w: 'before', role: 'plain' },
                    { w: 'tuition', role: 'clue' },
                    { w: 'is', role: 'plain' },
                    { w: 'due.', role: 'plain' },
                  ]
                : [
                    { w: 'Instructors', role: 'clue' },
                    { w: 'aid', role: 'target' },
                    { w: 'students', role: 'clue' },
                    { w: 'during', role: 'plain' },
                    { w: 'evening', role: 'clue' },
                    { w: 'lab', role: 'clue' },
                    { w: 'sessions.', role: 'plain' },
                  ]
              ).map((tok, i) => (
                <span
                  key={`${attentionExample}-${i}`}
                  className="px-2 py-1 rounded border font-medium transition-all"
                  style={
                    tok.role === 'target'
                      ? {
                          background: 'var(--accent)',
                          borderColor: 'var(--accent)',
                          color: 'var(--accent-fg)',
                        }
                      : tok.role === 'clue'
                        ? {
                            background: 'color-mix(in srgb, var(--status-info) 20%, transparent)',
                            borderColor: 'var(--status-info)',
                            color: 'var(--text-primary)',
                          }
                        : {
                            background: 'var(--bg-background)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-muted)',
                          }
                  }
                >
                  {tok.w}
                </span>
              ))}
              <ArrowRight className="w-3.5 h-3.5 mx-1 shrink-0" style={{ color: 'var(--accent)' }} />
              <span
                className="px-2.5 py-1 rounded-full border text-[11px] font-semibold"
                style={{
                  background: 'var(--accent-soft)',
                  borderColor: 'var(--accent)',
                  color: 'var(--accent)',
                }}
              >
                {attentionExample === 'funding'
                  ? 'Embedding lands near: Funding & Tuition'
                  : 'Embedding lands near: Labs & Schedule'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-4">
          <div
            className="rounded-xl border p-4 space-y-4"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
          >
            <div>
              <h2 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                Step 3 · Transformers &amp; Embeddings — Turning Words into Coordinates
              </h2>
              <p className="text-xs leading-relaxed mt-0.5" style={{ color: 'var(--text-muted)' }}>
                A <strong>transformer model</strong> (Gemini or Ollama <code>nomic-embed-text</code>) reads each chunk as word pieces (<em>tokens</em>), pays attention to how words relate, and outputs a list of <strong>768 numbers</strong> (a <em>vector</em>) representing its meaning.
              </p>
            </div>

            {/* Visual Token -> Transformer -> Vector Flow */}
            <div className="space-y-3">
              <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                1. Tokens from Chunk {activeChunk?.index || 1}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {tokenizePreview(activeChunk?.text || '').map((tok, i) => (
                  <span
                    key={`${tok}-${i}`}
                    className="px-2 py-0.5 rounded border text-[11px] font-mono transition-transform hover:-translate-y-0.5"
                    style={{
                      background: i % 2 === 0 ? 'var(--accent-soft)' : 'var(--bg-background)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {tok}
                  </span>
                ))}
              </div>

              <div className="flex items-center justify-center py-1">
                <div
                  className="px-3 py-1.5 rounded-full border text-xs font-semibold inline-flex items-center gap-2 animate-pulse"
                  style={{
                    background: 'var(--accent-soft)',
                    borderColor: 'var(--accent)',
                    color: 'var(--accent)',
                  }}
                >
                  <Cpu className="w-3.5 h-3.5" />
                  Transformer Attention (Gemini / Ollama · No OpenAI)
                </div>
              </div>

              <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                2. Meaning Fingerprint (Visual 24-bar preview of a 768-dim vector)
              </div>
              <div
                className="rounded-lg border p-3 flex items-end justify-between gap-1 h-24"
                style={{ background: 'var(--bg-background)', borderColor: 'var(--border)' }}
              >
                {vectorPreview.map((v, i) => {
                  const pct = Math.max(12, Math.round(((v + 1) / 2) * 100));
                  return (
                    <div
                      key={i}
                      title={`dim[${i}] = ${v}`}
                      className="flex-1 rounded-t transition-all duration-300"
                      style={{
                        height: `${pct}%`,
                        background: v >= 0 ? 'var(--accent)' : 'color-mix(in srgb, var(--accent) 35%, var(--border))',
                      }}
                    />
                  );
                })}
              </div>
              <div className="text-[11px] font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                [{vectorPreview.slice(0, 8).join(', ')}, …] (768 numbers total)
              </div>
            </div>
          </div>

          {/* 2D Interactive Meaning Map */}
          <div
            className="rounded-xl border p-4 space-y-3 flex flex-col justify-between"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
          >
            <div>
              <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                2D Meaning Map (Why Similar Ideas Cluster)
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Chunks about similar topics land near each other — even when they use different words. Watch the <strong>Q</strong> dot (your student’s question) land right beside the closest cards!
              </p>
            </div>

            <svg
              viewBox="0 0 100 100"
              className="w-full h-64 rounded-lg border"
              style={{ background: 'var(--bg-background)', borderColor: 'var(--border)' }}
              role="img"
              aria-label="2D semantic meaning map of document chunks and student question"
            >
              {TOPIC_CLUSTERS.map((cl) => (
                <g key={cl.key}>
                  <circle
                    cx={cl.cx}
                    cy={cl.cy}
                    r="16"
                    fill="var(--accent)"
                    fillOpacity="0.06"
                    stroke="var(--accent)"
                    strokeOpacity="0.22"
                    strokeDasharray="2 2"
                    strokeWidth="0.4"
                  />
                  <text
                    x={cl.cx}
                    y={cl.cy - 17.5}
                    textAnchor="middle"
                    fontSize="3.4"
                    fill="var(--text-muted)"
                  >
                    {cl.label}
                  </text>
                </g>
              ))}

              {mapPoints.map((pt) => (
                <g key={pt.id}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={pt.kind === 'query' ? 4.4 : 3.2}
                    fill={pt.kind === 'query' ? 'var(--accent)' : 'var(--bg-surface)'}
                    stroke="var(--accent)"
                    strokeWidth={pt.kind === 'query' ? '0.9' : '0.6'}
                  />
                  <text
                    x={pt.x}
                    y={pt.y + 1.2}
                    textAnchor="middle"
                    fontSize={pt.kind === 'query' ? '3.4' : '2.8'}
                    fontWeight="bold"
                    fill={pt.kind === 'query' ? 'var(--accent-fg)' : 'var(--text-primary)'}
                  >
                    {pt.label}
                  </text>
                </g>
              ))}
            </svg>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setStage('pgvector')}
                className="h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                Next: Supabase pgvector <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
        </div>
      )}

      {/* STAGE 4: SUPABASE PGVECTOR STORAGE */}
      {stage === 'pgvector' && (
        <div className="space-y-4">
          <div
            className="rounded-xl border p-4 space-y-4"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                  Step 4 · Supabase pgvector — One Shared Filing Cabinet
                </h2>
                <p className="text-xs max-w-3xl leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  Both <strong>cloudbaud.com</strong> (where Rachael tests drafts) and <strong>seattle-technical.com</strong> (where students chat) point to the exact same authoritative <code>{authoritySpoke}</code> Spoke — zero duplicated data, zero split chat history.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStage('retrieval')}
                className="h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                Next: Retrieval Demo <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Clean Architecture Flow */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div
                className="rounded-lg border p-3.5 space-y-1"
                style={{ background: 'var(--bg-background)', borderColor: 'var(--border)' }}
              >
                <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                  1. cloudbaud.com (Dev Test)
                </div>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Reads &amp; tests <strong>dev_test + published</strong> chunks, edits <em>The Counselor</em> name/buttons, and clicks <strong>Publish</strong>.
                </p>
              </div>
              <div
                className="rounded-lg border p-3.5 space-y-1"
                style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)' }}
              >
                <div className="text-xs font-bold" style={{ color: 'var(--accent)' }}>
                  Authoritative Spoke: {authoritySpoke}
                </div>
                <p className="text-[11px]" style={{ color: 'var(--text-primary)' }}>
                  <code>saas.entities</code> + <strong>pgvector 0.8.0</strong> storing <code>advisor_doc</code> chunks, embeddings, chat threads &amp; memory.
                </p>
              </div>
              <div
                className="rounded-lg border p-3.5 space-y-1"
                style={{ background: 'var(--bg-background)', borderColor: 'var(--border)' }}
              >
                <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                  2. seattle-technical.com (Live)
                </div>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Reads <strong>published ONLY</strong> from the same spoke — students never see unreviewed drafts.
                </p>
              </div>
            </div>

            {/* Visual Vector Table */}
            <div className="overflow-x-auto rounded-lg border" style={{ borderColor: 'var(--border)' }}>
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr style={{ background: 'var(--bg-background)', color: 'var(--text-muted)' }}>
                    <th className="px-3 py-2 font-semibold">Chunk</th>
                    <th className="px-3 py-2 font-semibold">Stage</th>
                    <th className="px-3 py-2 font-semibold">Snippet</th>
                    <th className="px-3 py-2 font-semibold">embedding (vector 768)</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
                  {chunks.slice(0, 6).map((c) => {
                    const mini = pseudoVector(c.text, 10);
                    return (
                      <tr key={c.index}>
                        <td className="px-3 py-2 font-mono font-semibold" style={{ color: 'var(--accent)' }}>
                          # {c.index}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className="px-2 py-0.5 rounded-full text-[11px] border"
                            style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                          >
                            {activeDoc.stage === 'published' ? 'published' : 'dev_test'}
                          </span>
                        </td>
                        <td className="px-3 py-2 max-w-md truncate" style={{ color: 'var(--text-muted)' }}>
                          {c.text}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-end gap-0.5 h-5 w-24">
                            {mini.map((v, i) => (
                              <span
                                key={i}
                                className="flex-1 rounded-t"
                                style={{
                                  height: `${Math.max(20, Math.round(((v + 1) / 2) * 100))}%`,
                                  background: v >= 0 ? 'var(--accent)' : 'color-mix(in srgb, var(--accent) 35%, var(--border))',
                                }}
                              />
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* STAGE 5: LIVE RETRIEVAL SIMULATOR */}
      {stage === 'retrieval' && (
        <div className="space-y-4">
          <div
            className="rounded-xl border p-4 space-y-3"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
          >
            <h2 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              Step 5 · Live Retrieval — Watch How “The Counselor” Finds the Right Answer
            </h2>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask a student question..."
                className="flex-1 h-9 px-3 rounded-md border text-xs"
                style={{
                  background: 'var(--bg-background)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="button"
                onClick={playRetrievalFlow}
                className="h-9 px-4 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <Play className="w-3.5 h-3.5" />
                Play Retrieval Flow
              </button>
              <button
                type="button"
                onClick={() => setAnimStep(0)}
                className="h-9 px-3 rounded-md border text-xs inline-flex items-center justify-center gap-1 cursor-pointer shrink-0"
                style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {DEMO_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setQuery(q);
                    playRetrievalFlow();
                  }}
                  className="px-2.5 py-1 rounded-full border text-[11px] cursor-pointer hover:opacity-90"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                >
                  {q}
                </button>
              ))}
            </div>

            {/* Animated Retrieval Flow Chevrons */}
            <div className="flex flex-col sm:flex-row w-full gap-1 sm:gap-0.5 pt-2">
              {[
                '1. Embed Question',
                '2. Search pgvector',
                '3. Rank Top Matches',
                '4. Send Context to LLM',
                '5. Grounded Answer',
              ].map((lbl, i) => {
                const active = animStep >= i + 1;
                const isFirst = i === 0;
                const isLast = i === 4;
                const isCurrent = animStep === i + 1;
                const clipPath = isFirst
                  ? 'polygon(0 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 0 100%)'
                  : isLast
                    ? 'polygon(0 0, 100% 0, 100% 100%, 0 100%, 12px 50%)'
                    : 'polygon(0 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 0 100%, 12px 50%)';
                return (
                  <div
                    key={lbl}
                    className={`flex-1 min-w-0 py-1.5 text-[11px] font-medium text-center transition-all duration-300 truncate ${
                      isFirst ? 'pl-3 pr-4' : isLast ? 'pl-5 pr-3' : 'pl-5 pr-4'
                    }`}
                    style={{
                      clipPath,
                      background: isCurrent
                        ? 'var(--accent)'
                        : active
                          ? 'var(--accent-soft)'
                          : 'var(--bg-background)',
                      color: isCurrent
                        ? 'var(--accent-fg)'
                        : active
                          ? 'var(--accent)'
                          : 'var(--text-muted)',
                      opacity: active ? 1 : 0.6,
                    }}
                  >
                    {lbl}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-4">
            {/* Ranked Chunks */}
            <div
              className="rounded-xl border p-4 space-y-2.5"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
            >
              <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                Top Retrieved Cards from pgvector
              </div>
              {rankedChunks.slice(0, 3).map((c, idx) => {
                const pct = Math.round(c.score * 100);
                return (
                  <div
                    key={c.index}
                    className="rounded-lg border p-3 space-y-2"
                    style={{
                      background: 'var(--bg-background)',
                      borderColor: idx === 0 && animStep >= 3 ? 'var(--accent)' : 'var(--border)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        Rank #{idx + 1} · Chunk {c.index}
                      </span>
                      <span className="font-mono font-bold" style={{ color: 'var(--accent)' }}>
                        {pct}% match
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--border)' }}>
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: animStep >= 2 ? `${pct}%` : '4%', background: 'var(--accent)' }}
                      />
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {c.text}
                    </p>
                    {c.matched.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {c.matched.map((w) => (
                          <span
                            key={w}
                            className="px-1.5 py-0.5 rounded text-[10px] font-mono"
                            style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                          >
                            {w}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Grounded Answer Preview */}
            <div
              className="rounded-xl border p-4 space-y-3"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
            >
              <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                Grounded Answer Preview (Gemini / Ollama / Claude / Grok)
              </div>
              {animStep >= 5 && rankedChunks[0] ? (
                <div
                  className="rounded-lg border p-3.5 space-y-2 text-xs leading-relaxed"
                  style={{ background: 'var(--accent-soft)', borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)', color: 'var(--text-primary)' }}
                >
                  <p>
                    Based on <strong>{activeDoc.title}</strong> (Chunk {rankedChunks[0].index}):
                  </p>
                  <p>{rankedChunks[0].text}</p>
                  <div className="pt-2 border-t text-[11px]" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                    Why this reduces hallucination: the model only answers using the top retrieved cards above and cites the exact source chunk.
                  </div>
                </div>
              ) : (
                <div
                  className="rounded-lg border p-6 text-center text-xs"
                  style={{ background: 'var(--bg-background)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                >
                  Click <strong>Play Retrieval Flow</strong> to animate the step-by-step search &amp; answer.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
