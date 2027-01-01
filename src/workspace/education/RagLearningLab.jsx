import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Cpu,
  Database,
  FilePlus2,
  FileText,
  Layers,
  Pin,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';
import { supabaseHub } from '@/shared/lib/supabase';

const STAGES = [
  { id: 'library', step: 1, label: 'Document Library', short: 'Upload', icon: BookOpen },
  { id: 'chunking', step: 2, label: 'Chunking', short: 'Split', icon: Layers },
  { id: 'embeddings', step: 3, label: 'Transformers & Embeddings', short: 'Vectors', icon: Cpu },
  { id: 'pgvector', step: 4, label: 'Supabase pgvector', short: 'Store', icon: Database },
  { id: 'retrieval', step: 5, label: 'Retrieve · Augment · Generate', short: 'R·A·G', icon: Search },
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
  const location = useLocation();
  const navigate = useNavigate();
  const validStageIds = useMemo(() => new Set(STAGES.map((s) => s.id)), []);
  const [stage, setStageState] = useState(() => {
    try {
      const sp = new URLSearchParams(window.location.search || '');
      const requested = String(sp.get('step') || '').trim().toLowerCase();
      return ['library', 'chunking', 'embeddings', 'pgvector', 'retrieval'].includes(requested)
        ? requested
        : 'library';
    } catch {
      return 'library';
    }
  });
  const setStage = useCallback(
    (next) => {
      if (!validStageIds.has(next)) return;
      setStageState(next);
      const sp = new URLSearchParams(location.search || '');
      sp.set('step', next);
      navigate({ pathname: location.pathname, search: sp.toString() }, { replace: true });
    },
    [location.pathname, location.search, navigate, validStageIds]
  );
  useEffect(() => {
    const sp = new URLSearchParams(location.search || '');
    const requested = String(sp.get('step') || '').trim().toLowerCase();
    if (validStageIds.has(requested) && requested !== stage) {
      setStageState(requested);
    }
  }, [location.search, stage, validStageIds]);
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
  const [selectedGenModel, setSelectedGenModel] = useState('Gemini');
  const [promptCopied, setPromptCopied] = useState(false);
  const favStorageKey = `synolic:favorites:${String(workspaceSlug || 'home').toLowerCase()}`;
  const favHref = `/collaboration/${workspaceSlug}/rag-lab`;
  const [isPinned, setIsPinned] = useState(() => {
    try {
      const raw = window.localStorage.getItem(favStorageKey);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) && list.some((i) => i?.href === favHref);
    } catch {
      return false;
    }
  });

  const togglePinFavorite = () => {
    try {
      const raw = window.localStorage.getItem(favStorageKey);
      const list = Array.isArray(raw ? JSON.parse(raw) : []) ? JSON.parse(raw || '[]') : [];
      const exists = list.some((i) => i?.href === favHref);
      const next = exists
        ? list.filter((i) => i?.href !== favHref)
        : [...list, { label: 'AI & RAG Lab', href: favHref }];
      window.localStorage.setItem(favStorageKey, JSON.stringify(next));
      setIsPinned(!exists);
      window.dispatchEvent(new CustomEvent('synolic:favorites-updated'));
    } catch {
      // Ignore storage quota errors
    }
  };
  const animTimerRef = useRef(null);

  // Inline publish & New Document state (no modals)
  const [publishNotice, setPublishNotice] = useState('');
  const [showPublishConfirm, setShowPublishConfirm] = useState(false);
  const [showNewDocForm, setShowNewDocForm] = useState(false);
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocCategory, setNewDocCategory] = useState('Workspace Doc');
  const [newDocContent, setNewDocContent] = useState('');
  const uploadInputRef = useRef(null);
  // Presenter / classroom callout annotations with directional arrows
  const [showCallouts, setShowCallouts] = useState(true);
  // Scoped Library (left) & File Viewer (right) menu state
  const [libraryFilter, setLibraryFilter] = useState('all'); // all | dev_test | published
  const [openLeftMenu, setOpenLeftMenu] = useState(null);
  const [openRightMenu, setOpenRightMenu] = useState(null);
  const [viewerHighlightOn, setViewerHighlightOn] = useState(false);
  const [viewerTextSize, setViewerTextSize] = useState('xs'); // xs | sm
  const [viewerReadableWidth, setViewerReadableWidth] = useState(false);
  const [viewerWrap, setViewerWrap] = useState(true);
  // Pagination for both Step 1 panes (keeps panes compact without nested scrollbars)
  const [libPage, setLibPage] = useState(1);
  const [libPageSize, setLibPageSize] = useState(() => {
    try {
      const saved = Number(window.localStorage.getItem('rag-lab-lib-page-size'));
      return Number.isFinite(saved) && saved >= 1 ? Math.min(9999, Math.round(saved)) : 10;
    } catch {
      return 10;
    }
  });
  const [viewerPage, setViewerPage] = useState(1);
  const VIEWER_PAGE_CHARS = 1800;
  // Core Synolic manually resizable split ratio (persisted per browser)
  const [leftSplitPct, setLeftSplitPct] = useState(() => {
    try {
      const saved = Number(window.localStorage.getItem('rag-lab-step1-split-pct'));
      return Number.isFinite(saved) && saved >= 25 && saved <= 75 ? saved : 56;
    } catch {
      return 56;
    }
  });
  const splitContainerRef = useRef(null);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);

  const startSplitDrag = (e) => {
    e.preventDefault();
    setIsDraggingSplit(true);
    const onMove = (ev) => {
      const el = splitContainerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width) return;
      const next = Math.max(25, Math.min(75, ((ev.clientX - rect.left) / rect.width) * 100));
      setLeftSplitPct(next);
    };
    const onUp = () => {
      setIsDraggingSplit(false);
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      try {
        setLeftSplitPct((curr) => {
          window.localStorage.setItem('rag-lab-step1-split-pct', String(Math.round(curr)));
          return curr;
        });
      } catch {
        // Ignore storage quota errors
      }
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const loadWorkspaceDocs = useCallback(async () => {
    setLoadingDocs(true);
    try {
      const rows = await listSpokeEntities('advisor_doc', {
        filters: { workspace_slug: workspaceSlug },
        limit: 120,
      });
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

  const filteredLibraryDocs = useMemo(
    () => docs.filter((doc) => libraryFilter === 'all' || doc.stage === libraryFilter),
    [docs, libraryFilter]
  );

  const libTotalPages = Math.max(1, Math.ceil(filteredLibraryDocs.length / libPageSize));
  const safeLibPage = Math.min(libPage, libTotalPages);
  const pagedLibraryDocs = useMemo(() => {
    const start = (safeLibPage - 1) * libPageSize;
    return filteredLibraryDocs.slice(start, start + libPageSize);
  }, [filteredLibraryDocs, safeLibPage, libPageSize]);

  const viewerPages = useMemo(() => {
    const text = String(activeDoc?.content || '');
    if (text.length <= VIEWER_PAGE_CHARS) return [text];
    const pages = [];
    let cursor = 0;
    while (cursor < text.length) {
      let end = Math.min(text.length, cursor + VIEWER_PAGE_CHARS);
      if (end < text.length) {
        const paraBreak = text.lastIndexOf('\n\n', end);
        const spaceBreak = text.lastIndexOf(' ', end);
        if (paraBreak > cursor + 400) end = paraBreak;
        else if (spaceBreak > cursor + 400) end = spaceBreak;
      }
      pages.push(text.slice(cursor, end).trim());
      cursor = end;
    }
    return pages.length > 0 ? pages : [''];
  }, [activeDoc?.content]);

  const viewerTotalPages = viewerPages.length;
  const safeViewerPage = Math.min(viewerPage, viewerTotalPages);

  useEffect(() => {
    setLibPage(1);
  }, [libraryFilter]);

  useEffect(() => {
    setViewerPage(1);
  }, [selectedDocId]);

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

  const handlePublishPreview = async () => {
    setShowPublishConfirm(false);
    if (activeDoc.isSample) {
      setDocs((prev) =>
        prev.map((d) => (d.id === activeDoc.id ? { ...d, stage: 'published' } : d))
      );
      setPublishNotice(
        `Sample catalog "${activeDoc.title}" marked Published locally (demo only). Real uploads promote directly in ${authoritySpoke}.`
      );
      return;
    }

    try {
      const { data: sessionData } = await supabaseHub.auth.getSession();
      const token = sessionData?.session?.access_token || '';
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        credentials: 'omit',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          action: 'publish_doc',
          workspaceSlug,
          baseTitle: activeDoc.title,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.ok === false) {
        setPublishNotice(json?.error || `Publish failed (HTTP ${res.status}).`);
        return;
      }
      setDocs((prev) =>
        prev.map((d) => (d.id === activeDoc.id ? { ...d, stage: 'published' } : d))
      );
      setPublishNotice(
        `Published "${activeDoc.title}" (${json.chunksPublished ?? 1} chunk(s)) — students on seattle-technical.com now read it from ${authoritySpoke}.`
      );
    } catch (err) {
      setPublishNotice(`Could not reach publish endpoint: ${err?.message || 'Network error'}`);
    }
  };

  const handleUploadFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const lower = String(file.name || '').toLowerCase();
      let text = '';
      if (lower.endsWith('.pdf')) {
        const pdfjs = await import('pdfjs-dist');
        const buf = await file.arrayBuffer();
        const pdf = await pdfjs.getDocument({ data: buf, disableWorker: true }).promise;
        const pages = [];
        for (let p = 1; p <= Math.min(pdf.numPages || 0, 30); p += 1) {
          const page = await pdf.getPage(p);
          const tc = await page.getTextContent();
          const line = (tc.items || []).map((i) => i?.str || '').join(' ').replace(/\s+/g, ' ').trim();
          if (line) pages.push(line);
        }
        text = pages.join('\n\n');
      } else if (lower.endsWith('.docx') || lower.endsWith('.pptx')) {
        const JSZip = (await import('jszip')).default;
        const zip = await JSZip.loadAsync(await file.arrayBuffer());
        const targetNames = lower.endsWith('.docx')
          ? ['word/document.xml'].filter((n) => zip.files[n])
          : Object.keys(zip.files).filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k)).sort();
        const parts = [];
        for (const nm of targetNames) {
          const xml = await zip.file(nm).async('string');
          const clean = xml.replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          if (clean) parts.push(clean);
        }
        text = parts.join('\n\n');
      } else {
        const raw = await file.text();
        text = lower.endsWith('.html') || lower.endsWith('.htm')
          ? raw.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
          : raw.trim();
      }
      if (!text) {
        setPublishNotice(`Could not extract readable text from "${file.name}".`);
        return;
      }
      const newDoc = {
        id: `local-${Date.now()}`,
        title: file.name.replace(/\.[^.]+$/, ''),
        fileName: file.name,
        category: 'Uploaded Draft',
        stage: 'dev_test',
        uploadedBy: 'You (Dev Test)',
        uploadedAt: new Date().toISOString(),
        isSample: false,
        content: text,
      };
      setDocs((prev) => [newDoc, ...prev]);
      setSelectedDocId(newDoc.id);
      setSelectedChunkIdx(1);
      setStage('library');
      setPublishNotice(`Added "${file.name}" to Step 1 in Dev Test mode. Click "Chunk →" to inspect splitting.`);
    } catch (err) {
      setPublishNotice(`Failed to read "${file.name}": ${err?.message || 'Unknown error'}`);
    }
  };

  const handleCreateNewDoc = (e) => {
    e.preventDefault();
    const cleanTitle = newDocTitle.trim();
    const cleanBody = newDocContent.trim();
    if (!cleanTitle || !cleanBody) return;
    const newDoc = {
      id: `draft-${Date.now()}`,
      title: cleanTitle,
      fileName: `${cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`,
      category: newDocCategory.trim() || 'Workspace Doc',
      stage: 'dev_test',
      uploadedBy: 'You (Dev Test)',
      uploadedAt: new Date().toISOString(),
      isSample: false,
      content: cleanBody,
    };
    setDocs((prev) => [newDoc, ...prev]);
    setSelectedDocId(newDoc.id);
    setSelectedChunkIdx(1);
    setNewDocTitle('');
    setNewDocContent('');
    setShowNewDocForm(false);
    setStage('library');
    setPublishNotice(`Added "${cleanTitle}" to Document Library in Dev Test mode.`);
  };

  const standardRibbonTabs = useMemo(
    () => [
      {
        id: 'view',
        label: 'View',
        groups: [
          {
            id: 'grp-presenter',
            label: 'Presenter Mode',
            commands: [
              {
                id: 'cmd-callouts',
                label: showCallouts ? 'Hide Presenter Callouts' : 'Show Presenter Callouts',
                icon: Sparkles,
                active: showCallouts,
                onClick: () => setShowCallouts((v) => !v),
              },
            ],
          },
        ],
      },
    ],
    [showCallouts]
  );

  const ribbonFileMenu = useMemo(
    () => [
      {
        id: 'file-new',
        label: 'New Document…',
        icon: FilePlus2,
        variant: 'primary',
        title: 'Create a new blank document in Dev Test mode',
        onClick: () => {
          setStage('library');
          setShowNewDocForm(true);
        },
      },
      {
        id: 'file-upload',
        label: 'Upload File (PDF, DOCX, PPTX, TXT)…',
        icon: UploadCloud,
        title: 'Extract text and add a local file to Document Library',
        onClick: () => uploadInputRef.current?.click(),
      },
      {
        id: 'file-refresh',
        label: 'Refresh Library',
        icon: RefreshCw,
        onClick: () => void loadWorkspaceDocs(),
      },
      {
        id: 'file-publish',
        label: `Publish “${activeDoc.title}”`,
        icon: CheckCircle2,
        onClick: () => {
          setStage('library');
          setShowPublishConfirm(true);
        },
      },
    ],
    [activeDoc.title, loadWorkspaceDocs]
  );

  const ribbonRightAction = (
    <div className="flex items-center gap-1.5 shrink-0">
      <select
        aria-label="Select source document"
        value={activeDoc.id}
        onChange={(e) => {
          setSelectedDocId(e.target.value);
          setSelectedChunkIdx(1);
        }}
        className="h-6 max-w-[200px] px-2 rounded border text-[11px] font-medium cursor-pointer"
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
        className="h-6 px-2 rounded border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
        style={
          showCallouts
            ? { background: 'var(--accent)', borderColor: 'var(--accent)', color: 'var(--accent-fg)' }
            : { background: 'var(--bg-background)', borderColor: 'var(--border)', color: 'var(--text-muted)' }
        }
      >
        <Sparkles className="w-3 h-3" />
        <span>{showCallouts ? 'Callouts On' : 'Callouts'}</span>
      </button>
    </div>
  );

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
      <input
        ref={uploadInputRef}
        type="file"
        accept=".pdf,.docx,.pptx,.txt,.md,.html,.htm"
        onChange={handleUploadFile}
        className="sr-only"
      />

      {/* Compact Inline New Document Composer (zero modals) */}
      {showNewDocForm && (
        <form
          onSubmit={handleCreateNewDoc}
          className="px-4 py-3 border-b space-y-2"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--accent)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold inline-flex items-center gap-1.5" style={{ color: 'var(--accent)' }}>
              <FilePlus2 className="w-3.5 h-3.5" />
              Add New Document (Dev Test)
            </span>
            <button
              type="button"
              onClick={() => setShowNewDocForm(false)}
              className="text-[11px] cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-[1.5fr_1fr] gap-2">
            <input
              type="text"
              required
              value={newDocTitle}
              onChange={(e) => setNewDocTitle(e.target.value)}
              placeholder="Document title (e.g. Spring Cohort FAQ)"
              className="h-8 px-2.5 rounded border text-xs"
              style={{ background: 'var(--bg-background)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            />
            <input
              type="text"
              value={newDocCategory}
              onChange={(e) => setNewDocCategory(e.target.value)}
              placeholder="Category"
              className="h-8 px-2.5 rounded border text-xs"
              style={{ background: 'var(--bg-background)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            />
          </div>
          <textarea
            rows={3}
            required
            value={newDocContent}
            onChange={(e) => setNewDocContent(e.target.value)}
            placeholder="Paste document text here..."
            className="w-full px-2.5 py-1.5 rounded border text-xs resize-none"
            style={{ background: 'var(--bg-background)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="h-7 px-2.5 rounded border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
              style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              <UploadCloud className="w-3 h-3" />
              Or upload file
            </button>
            <button
              type="submit"
              className="h-7 px-3 rounded text-[11px] font-semibold cursor-pointer"
              style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              Add to Library
            </button>
          </div>
        </form>
      )}

      {/* Compact Header Bar */}
      <div
        className="px-3 py-1.5 border-b flex items-center justify-between gap-2 shrink-0"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
          <h1 className="text-sm font-bold leading-tight truncate" style={{ color: 'var(--text-primary)' }}>
            How “The Counselor” Reads Your Documents &amp; Answers Students
          </h1>
        </div>
        <button
          type="button"
          onClick={togglePinFavorite}
          title={isPinned ? 'Unpin from L3 Favorites' : 'Pin to L3 Favorites'}
          aria-pressed={isPinned}
          className="h-6 px-2 rounded border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
          style={
            isPinned
              ? { background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }
              : { background: 'transparent', borderColor: 'var(--border)', color: 'var(--text-muted)' }
          }
        >
          <Pin className="w-3 h-3" />
          <span>{isPinned ? 'Pinned' : 'Pin'}</span>
        </button>
      </div>

      {/* 5-Step Pipeline Chevron Stepper (balanced typography & crisp SVG arrows) */}
      <nav
        aria-label="RAG pipeline steps"
        className="flex flex-col sm:flex-row w-full gap-1 sm:gap-0 px-2 py-1 border-b shrink-0"
        style={{ background: 'var(--bg-background)', borderColor: 'var(--border)' }}
      >
        {STAGES.map((st, idx) => {
          const Icon = st.icon;
          const active = st.id === stage;
          const done = idx < activeStageIndex;
          const isFirst = idx === 0;
          const isLast = idx === STAGES.length - 1;
          const points = isFirst
            ? '0,2 91,2 99,50 91,98 0,98'
            : isLast
              ? '0,2 99,2 99,98 0,98 8,50'
              : '0,2 91,2 99,50 91,98 0,98 8,50';
          const fill = active
            ? 'var(--accent)'
            : done
              ? 'var(--accent-soft)'
              : 'var(--bg-surface)';
          const stroke = active
            ? 'var(--accent)'
            : done
              ? 'var(--accent)'
              : 'var(--border)';
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => setStage(st.id)}
              aria-current={active ? 'step' : undefined}
              className={`relative flex-1 min-w-0 h-10 flex flex-col items-center justify-center text-center cursor-pointer transition-opacity hover:opacity-95 ${
                isFirst ? 'pl-3 pr-6' : isLast ? 'pl-6 pr-3 sm:-ml-2' : 'pl-6 pr-6 sm:-ml-2'
              }`}
              style={{
                background: 'transparent',
                color: active
                  ? 'var(--accent-fg)'
                  : done
                    ? 'var(--accent)'
                    : 'var(--text-primary)',
                zIndex: active ? 2 : 1,
              }}
            >
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none"
                aria-hidden="true"
              >
                <polygon
                  points={points}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={active ? 1.8 : 1.2}
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              <div className="relative z-10 inline-flex items-center gap-1.5 text-[11px] font-medium opacity-85 leading-none">
                <Icon className="w-3 h-3 shrink-0" />
                <span>Step {st.step}</span>
              </div>
              <div className="relative z-10 text-xs font-semibold leading-tight truncate max-w-full mt-1">
                {st.label}
              </div>
            </button>
          );
        })}
      </nav>

      {/* Single Editor Canvas (shell owns the single vertical scrollbar) */}
      <div className="w-full p-2 space-y-2">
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

      {/* STAGE 1: RESIZABLE SHAREPOINT LIBRARY + RIGHT-HAND FILE VIEWER */}
      {stage === 'library' && (
        <div className="space-y-3">
          <div
            ref={splitContainerRef}
            className="flex flex-col xl:flex-row items-stretch gap-3 xl:gap-0"
          >
          {/* Left: Compact SharePoint-Style Document Table */}
          <div
            className="rounded-xl border overflow-hidden min-w-0 xl:flex-none"
            style={{
              background: 'var(--bg-surface)',
              borderColor: 'var(--border)',
              flexBasis: `${leftSplitPct}%`,
              width: '100%',
            }}
          >
            {/* Row 1 (Topmost): Cohesive Library Menu Bar */}
            <div
              className="px-2.5 h-9 border-b flex items-center gap-1 relative"
              style={{
                background: 'var(--accent-soft)',
                borderTop: '2px solid var(--accent)',
                borderColor: 'var(--border)',
                borderTopColor: 'var(--accent)',
              }}
            >
              <button
                type="button"
                onClick={() => setShowNewDocForm(true)}
                className="h-6 px-2 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <FilePlus2 className="w-3 h-3" />
                New
              </button>
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                className="h-6 px-2 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0 hover:opacity-80"
                style={{ color: 'var(--text-primary)' }}
              >
                <UploadCloud className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                Upload
              </button>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenLeftMenu((m) => (m === 'review' ? null : 'review'))}
                  className="h-6 px-2 rounded text-[11px] font-medium cursor-pointer shrink-0"
                  style={{
                    background: openLeftMenu === 'review' ? 'var(--accent-soft)' : 'transparent',
                    color: openLeftMenu === 'review' ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  Review ▾
                </button>
                {openLeftMenu === 'review' && (
                  <div
                    className="absolute left-0 top-7 z-30 w-48 rounded-lg border p-1 shadow-lg space-y-0.5 text-[11px]"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  >
                    {[
                      { id: 'all', label: 'Show All Documents' },
                      { id: 'dev_test', label: 'Filter: Dev Test Only' },
                      { id: 'published', label: 'Filter: Published Only' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setLibraryFilter(opt.id);
                          setOpenLeftMenu(null);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded cursor-pointer hover:opacity-90"
                        style={{
                          background: libraryFilter === opt.id ? 'var(--accent-soft)' : 'transparent',
                          color: libraryFilter === opt.id ? 'var(--accent)' : 'var(--text-primary)',
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                    <div className="h-px my-1" style={{ background: 'var(--border)' }} />
                    <button
                      type="button"
                      onClick={() => {
                        setOpenLeftMenu(null);
                        setShowPublishConfirm(true);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded cursor-pointer font-medium"
                      style={{ color: 'var(--accent)' }}
                    >
                      Approve &amp; Publish Active…
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={loadWorkspaceDocs}
                disabled={loadingDocs}
                title="Refresh Library"
                className="ml-auto h-6 w-6 rounded inline-flex items-center justify-center cursor-pointer shrink-0 hover:opacity-80"
                style={{ color: 'var(--text-muted)' }}
              >
                <RefreshCw className={`w-3 h-3 ${loadingDocs ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Row 2: Library Title Bar (below menu) */}
            <div
              className="px-3 py-1.5 border-b flex items-center justify-between gap-2"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
            >
              <h2 className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                Document Library ({docs.length})
              </h2>
              {libraryFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setLibraryFilter('all')}
                  className="text-[11px] font-medium cursor-pointer shrink-0"
                  style={{ color: 'var(--accent)' }}
                >
                  Filter: {libraryFilter === 'published' ? 'Published' : 'Dev Test'} ×
                </button>
              )}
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
                  {pagedLibraryDocs.map((doc) => {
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
                        <td className="px-2 py-1 max-w-[240px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <FileText className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                            <span className="font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                              {doc.title}
                            </span>
                          </div>
                        </td>
                        <td className="px-1.5 py-1 font-mono whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                          {fileType}
                        </td>
                        <td className="px-1.5 py-1 font-mono whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                          {uploadedDate}
                        </td>
                        <td className="px-1.5 py-1 max-w-[120px] truncate" style={{ color: 'var(--text-primary)' }}>
                          {doc.uploadedBy || '—'}
                        </td>
                        <td className="px-1.5 py-1 whitespace-nowrap">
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

            {filteredLibraryDocs.length > 0 && (
              <div
                className="px-3 py-1.5 border-t flex flex-wrap items-center justify-between gap-2 text-[11px]"
                style={{ background: 'var(--bg-background)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
              >
                <div className="flex items-center gap-2">
                  <span>
                    Page <strong className="font-mono" style={{ color: 'var(--text-primary)' }}>{safeLibPage}</strong> of{' '}
                    <strong className="font-mono" style={{ color: 'var(--text-primary)' }}>{libTotalPages}</strong>{' '}
                    ({filteredLibraryDocs.length} docs)
                  </span>
                  <label className="inline-flex items-center gap-1">
                    <span>Show</span>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      aria-label="Records per page"
                      value={libPageSize >= 9999 ? '' : libPageSize}
                      placeholder="All"
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        if (!raw) {
                          setLibPageSize(9999);
                          setLibPage(1);
                          try {
                            window.localStorage.setItem('rag-lab-lib-page-size', '9999');
                          } catch {
                            // Ignore storage quota errors
                          }
                          return;
                        }
                        const parsed = Math.max(1, Math.min(500, Math.round(Number(raw) || 10)));
                        setLibPageSize(parsed);
                        setLibPage(1);
                        try {
                          window.localStorage.setItem('rag-lab-lib-page-size', String(parsed));
                        } catch {
                          // Ignore storage quota errors
                        }
                      }}
                      className="w-14 h-6 px-1.5 rounded border text-[11px] font-mono text-center"
                      style={{
                        background: 'var(--bg-surface)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setLibPageSize(9999);
                        setLibPage(1);
                        try {
                          window.localStorage.setItem('rag-lab-lib-page-size', '9999');
                        } catch {
                          // Ignore
                        }
                      }}
                      className="h-6 px-1.5 rounded border text-[10px] cursor-pointer"
                      style={{
                        background: libPageSize >= 9999 ? 'var(--accent-soft)' : 'var(--bg-surface)',
                        borderColor: libPageSize >= 9999 ? 'var(--accent)' : 'var(--border)',
                        color: libPageSize >= 9999 ? 'var(--accent)' : 'var(--text-muted)',
                      }}
                    >
                      All
                    </button>
                  </label>
                </div>
                {libTotalPages > 1 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safeLibPage <= 1}
                      onClick={() => setLibPage((p) => Math.max(1, p - 1))}
                      className="h-6 px-2 rounded border cursor-pointer disabled:opacity-40"
                      style={{ borderColor: 'var(--border)', color: 'var(--text-primary)', background: 'var(--bg-surface)' }}
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={safeLibPage >= libTotalPages}
                      onClick={() => setLibPage((p) => Math.min(libTotalPages, p + 1))}
                      className="h-6 px-2 rounded border cursor-pointer disabled:opacity-40"
                      style={{ borderColor: 'var(--border)', color: 'var(--text-primary)', background: 'var(--bg-surface)' }}
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Core Synolic Runtime Drag Splitter (double-click to reset) */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Document Library and File Viewer panes"
            title="Drag to resize panes (double-click to reset)"
            onMouseDown={startSplitDrag}
            onDoubleClick={() => {
              setLeftSplitPct(56);
              try {
                window.localStorage.setItem('rag-lab-step1-split-pct', '56');
              } catch {
                // Ignore
              }
            }}
            className="hidden xl:flex w-3 shrink-0 items-center justify-center cursor-col-resize select-none group"
          >
            <div
              className="w-1 h-16 rounded-full transition-colors"
              style={{
                background: isDraggingSplit ? 'var(--accent)' : 'var(--border)',
              }}
            />
          </div>

          {/* Right: Integrated File Viewer Pane (Menu strictly topmost) */}
          <div
            className="rounded-xl border overflow-hidden min-w-0 flex-1"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
          >
            {/* Row 1 (Topmost): File-Level Menu Bar */}
            <div
              className="px-2.5 h-9 border-b flex items-center gap-1 text-[11px] relative"
              style={{
                background: 'var(--accent-soft)',
                borderTop: '2px solid var(--accent)',
                borderColor: 'var(--border)',
                borderTopColor: 'var(--accent)',
              }}
            >
              {[
                {
                  id: 'insert',
                  label: 'Insert',
                  items: [
                    { label: 'New Document…', onClick: () => setShowNewDocForm(true) },
                    { label: 'Upload Attachment…', onClick: () => uploadInputRef.current?.click() },
                  ],
                },
                {
                  id: 'draw',
                  label: 'Draw',
                  items: [
                    {
                      label: viewerHighlightOn ? 'Disable Highlight Accent' : 'Highlight Key Text',
                      onClick: () => setViewerHighlightOn((v) => !v),
                    },
                  ],
                },
                {
                  id: 'design',
                  label: 'Design',
                  items: [
                    { label: 'Text Size: Compact', onClick: () => setViewerTextSize('xs') },
                    { label: 'Text Size: Reading', onClick: () => setViewerTextSize('sm') },
                  ],
                },
                {
                  id: 'layout',
                  label: 'Layout',
                  items: [
                    {
                      label: viewerReadableWidth ? 'Full Width' : 'Readable Column Width',
                      onClick: () => setViewerReadableWidth((v) => !v),
                    },
                  ],
                },
                {
                  id: 'view',
                  label: 'View',
                  items: [
                    { label: viewerWrap ? 'Disable Word Wrap' : 'Enable Word Wrap', onClick: () => setViewerWrap((v) => !v) },
                  ],
                },
              ].map((menu) => (
                <div key={menu.id} className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenRightMenu((m) => (m === menu.id ? null : menu.id))}
                    className="h-6 px-2 rounded cursor-pointer font-medium"
                    style={{
                      background: openRightMenu === menu.id ? 'var(--accent-soft)' : 'transparent',
                      color: openRightMenu === menu.id ? 'var(--accent)' : 'var(--text-primary)',
                    }}
                  >
                    {menu.label} ▾
                  </button>
                  {openRightMenu === menu.id && (
                    <div
                      className="absolute left-0 top-7 z-30 w-48 rounded-lg border p-1 shadow-lg space-y-0.5 text-[11px]"
                      style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                    >
                      {menu.items.map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => {
                            setOpenRightMenu(null);
                            item.onClick();
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded cursor-pointer hover:opacity-90"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {activeDoc.stage !== 'published' && (
                <div className="ml-auto flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowPublishConfirm(true)}
                    className="h-6 px-2 rounded border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    style={{ borderColor: 'var(--accent)', color: 'var(--accent)', background: 'var(--accent-soft)' }}
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    Publish
                  </button>
                </div>
              )}
            </div>

            {/* Row 2: Document Title & Metadata (below menu) */}
            <div
              className="px-3 py-1.5 border-b flex flex-wrap items-center justify-between gap-2"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <FileText className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                <span className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                  {activeDoc.title}
                </span>
              </div>
              <span className="text-[11px] font-mono shrink-0" style={{ color: 'var(--text-muted)' }}>
                {activeDoc.content.trim().split(/\s+/).filter(Boolean).length.toLocaleString()} words
              </span>
            </div>
            <div
              className="px-3 py-1 border-b flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px]"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
            >
              <span className="truncate">{activeDoc.fileName}</span>
              <span>·</span>
              <span>{activeDoc.category}</span>
              <span>·</span>
              <span>By {activeDoc.uploadedBy || '—'}</span>
            </div>
            <div
              className={`p-2.5 leading-snug ${viewerTextSize === 'sm' ? 'text-sm' : 'text-xs'} ${
                viewerWrap ? 'whitespace-pre-wrap' : 'whitespace-pre overflow-x-auto'
              } ${viewerReadableWidth ? 'max-w-xl mx-auto' : ''}`}
              style={{
                color: 'var(--text-primary)',
                background: viewerHighlightOn ? 'var(--accent-soft)' : 'transparent',
              }}
            >
              {viewerPages[safeViewerPage - 1] || ''}
            </div>

            {viewerTotalPages > 1 && (
              <div
                className="px-3 py-1.5 border-t flex items-center justify-between gap-2 text-[11px]"
                style={{ background: 'var(--bg-background)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
              >
                <span>
                  Page <strong className="font-mono" style={{ color: 'var(--text-primary)' }}>{safeViewerPage}</strong> of{' '}
                  <strong className="font-mono" style={{ color: 'var(--text-primary)' }}>{viewerTotalPages}</strong>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safeViewerPage <= 1}
                    onClick={() => setViewerPage((p) => Math.max(1, p - 1))}
                    className="h-6 px-2 rounded border cursor-pointer disabled:opacity-40"
                    style={{ borderColor: 'var(--border)', color: 'var(--text-primary)', background: 'var(--bg-surface)' }}
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={safeViewerPage >= viewerTotalPages}
                    onClick={() => setViewerPage((p) => Math.min(viewerTotalPages, p + 1))}
                    className="h-6 px-2 rounded border cursor-pointer disabled:opacity-40"
                    style={{ borderColor: 'var(--border)', color: 'var(--text-primary)', background: 'var(--bg-surface)' }}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
          </div>

          <div className="sticky bottom-3 z-20 flex justify-end pointer-events-none pt-1">
            <button
              type="button"
              onClick={() => setStage('chunking')}
              className="pointer-events-auto h-9 px-4 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-lg border"
              style={{
                background: 'var(--accent)',
                color: 'var(--accent-fg)',
                borderColor: 'color-mix(in srgb, var(--accent-fg) 20%, transparent)',
              }}
            >
              Next: Step 2 · Chunking <ArrowRight className="w-3.5 h-3.5" />
            </button>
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
        <div className="space-y-3">
          <div
            className="rounded-xl border p-3.5 space-y-3"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                  Step 4 · Supabase pgvector Storage
                </h2>
                <p className="text-xs max-w-2xl leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  Each chunk is stored alongside its <strong>768-number embedding vector</strong> inside Postgres (<code>pgvector 0.8.0</code>). When a question arrives, Postgres compares cosine distance across vectors to find the closest meaning matches in milliseconds.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStage('retrieval')}
                className="h-7 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                Next: Retrieval Demo <ArrowRight className="w-3.5 h-3.5" />
              </button>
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

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {/* R — RETRIEVE */}
            <div
              className="rounded-xl border p-3.5 space-y-2.5"
              style={{ background: 'var(--bg-surface)', borderColor: animStep >= 2 ? 'var(--accent)' : 'var(--border)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold" style={{ color: 'var(--accent)' }}>
                  R · Retrieve (Top 3 from pgvector)
                </span>
              </div>
              {rankedChunks.slice(0, 3).map((c, idx) => {
                const pct = Math.round(c.score * 100);
                return (
                  <div
                    key={c.index}
                    className="rounded-lg border p-2.5 space-y-1.5"
                    style={{
                      background: 'var(--bg-background)',
                      borderColor: idx === 0 && animStep >= 3 ? 'var(--accent)' : 'var(--border)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        #{idx + 1} · Chunk {c.index}
                      </span>
                      <span className="font-mono font-bold" style={{ color: 'var(--accent)' }}>
                        {pct}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--border)' }}>
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: animStep >= 2 ? `${pct}%` : '4%', background: 'var(--accent)' }}
                      />
                    </div>
                    <p className="text-[11px] leading-snug line-clamp-3" style={{ color: 'var(--text-muted)' }}>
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

            {/* A — AUGMENT (Exact Prompt Sent to LLM) */}
            <div
              className="rounded-xl border p-3.5 space-y-2.5 flex flex-col"
              style={{ background: 'var(--bg-surface)', borderColor: animStep >= 4 ? 'var(--accent)' : 'var(--border)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold" style={{ color: 'var(--accent)' }}>
                  A · Augment (Prompt Built)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const topCtx = rankedChunks
                      .slice(0, 3)
                      .map((c) => `[Chunk ${c.index}]: ${c.text}`)
                      .join('\n\n');
                    const built = `SYSTEM: Answer strictly from the context below and cite [Chunk #]. If not present, say you do not know.\n\nCONTEXT:\n${topCtx}\n\nQUESTION: ${query}`;
                    navigator.clipboard?.writeText(built).catch(() => {});
                    setPromptCopied(true);
                    setTimeout(() => setPromptCopied(false), 1800);
                  }}
                  className="h-6 px-2 rounded border text-[10px] font-medium cursor-pointer"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-primary)', background: 'var(--bg-background)' }}
                >
                  {promptCopied ? 'Copied!' : 'Copy Prompt'}
                </button>
              </div>

              {animStep >= 4 ? (
                <div className="space-y-2 text-[11px] flex-1">
                  <div className="rounded border p-2" style={{ background: 'var(--bg-background)', borderColor: 'var(--border)' }}>
                    <div className="font-mono font-bold text-[10px] mb-0.5" style={{ color: 'var(--text-muted)' }}>
                      SYSTEM INSTRUCTION
                    </div>
                    <div style={{ color: 'var(--text-primary)' }}>
                      Answer strictly using the context below and cite <code>[Chunk #]</code>.
                    </div>
                  </div>
                  <div className="rounded border p-2 space-y-1" style={{ background: 'var(--accent-soft)', borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)' }}>
                    <div className="font-mono font-bold text-[10px]" style={{ color: 'var(--accent)' }}>
                      RETRIEVED CONTEXT ({Math.min(3, rankedChunks.length)} chunks pasted in)
                    </div>
                    {rankedChunks.slice(0, 3).map((c) => (
                      <div key={c.index} className="truncate" style={{ color: 'var(--text-primary)' }}>
                        <strong>[Chunk {c.index}]</strong> {c.text}
                      </div>
                    ))}
                  </div>
                  <div className="rounded border p-2" style={{ background: 'var(--bg-background)', borderColor: 'var(--border)' }}>
                    <div className="font-mono font-bold text-[10px] mb-0.5" style={{ color: 'var(--text-muted)' }}>
                      USER QUESTION
                    </div>
                    <div style={{ color: 'var(--text-primary)' }}>{query}</div>
                  </div>
                </div>
              ) : (
                <div
                  className="rounded-lg border p-5 text-center text-xs flex-1 flex items-center justify-center"
                  style={{ background: 'var(--bg-background)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                >
                  Waiting for retrieval step…
                </div>
              )}
            </div>

            {/* G — GENERATE (Final Grounded Answer) */}
            <div
              className="rounded-xl border p-3.5 space-y-2.5 flex flex-col"
              style={{ background: 'var(--bg-surface)', borderColor: animStep >= 5 ? 'var(--accent)' : 'var(--border)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold" style={{ color: 'var(--accent)' }}>
                  G · Generate (Final Answer)
                </span>
                <select
                  aria-label="Generation model"
                  value={selectedGenModel}
                  onChange={(e) => setSelectedGenModel(e.target.value)}
                  className="h-6 px-1.5 rounded border text-[10px] font-medium cursor-pointer"
                  style={{ background: 'var(--bg-background)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  <option value="Gemini">Gemini</option>
                  <option value="Ollama">Ollama (Local)</option>
                  <option value="Claude">Claude</option>
                  <option value="Grok">Grok</option>
                </select>
              </div>
              {animStep >= 5 && rankedChunks[0] ? (
                <div
                  className="rounded-lg border p-3 space-y-2 text-xs leading-relaxed flex-1"
                  style={{ background: 'var(--accent-soft)', borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)', color: 'var(--text-primary)' }}
                >
                  <div className="text-[11px] font-mono" style={{ color: 'var(--accent)' }}>
                    Generated by {selectedGenModel} (no OpenAI)
                  </div>
                  <p>
                    According to <strong>{activeDoc.title}</strong>, {rankedChunks[0].text.slice(0, 260)}
                    {rankedChunks[0].text.length > 260 ? '…' : ''}{' '}
                    <span className="font-mono text-[10px] px-1 py-0.5 rounded" style={{ background: 'var(--bg-surface)', color: 'var(--accent)' }}>
                      [Chunk {rankedChunks[0].index}]
                    </span>
                  </p>
                  {rankedChunks[1] && (
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Related detail also available in{' '}
                      <span className="font-mono text-[10px] px-1 py-0.5 rounded" style={{ background: 'var(--bg-surface)', color: 'var(--accent)' }}>
                        [Chunk {rankedChunks[1].index}]
                      </span>.
                    </p>
                  )}
                  <div className="pt-2 border-t text-[11px]" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                    <strong>Why it’s trustworthy:</strong> {selectedGenModel} writes natural language strictly from the augmented prompt above and cites the source chunks.
                  </div>
                </div>
              ) : (
                <div
                  className="rounded-lg border p-5 text-center text-xs flex-1 flex items-center justify-center"
                  style={{ background: 'var(--bg-background)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                >
                  Click <strong>Play Retrieval Flow</strong> to animate R → A → G.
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
