import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import {
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  GitBranch,
  ListChecks,
  Loader2,
  Lock,
  Paperclip,
  Pencil,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  listSpokeEntities,
  updateSpokeEntity,
} from '@/shared/lib/spokeEntitiesClient';

const SECTION_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'program', label: 'Program' },
  { key: 'mentorship', label: 'Mentorship' },
  { key: 'portfolio', label: 'Portfolio' },
];

const STATUS_CYCLE = {
  todo: 'in_progress',
  in_progress: 'done',
  done: 'todo',
};

const STATUS_LABEL = {
  todo: 'To Do',
  in_progress: 'In Progress',
  done: 'Done',
};

function formatFileSize(bytes) {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${(n / 1024).toFixed(1)} KB`;
}

function formatExtLabel(ext, mimeType) {
  if (ext) return String(ext).toUpperCase();
  const m = String(mimeType || '').toLowerCase();
  if (m.includes('pdf')) return 'PDF';
  if (m.includes('wordprocessingml')) return 'DOCX';
  if (m.includes('presentationml')) return 'PPTX';
  return 'DOC';
}

function formatUnitCount(count, ext) {
  const n = Number(count || 0);
  if (!n) return '';
  const lower = String(ext || '').toLowerCase();
  if (lower === 'pptx') return `${n} slide${n === 1 ? '' : 's'}`;
  return `${n} page${n === 1 ? '' : 's'}`;
}

export default function WorkspaceDocumentsHub({ workspaceSlug }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = String(searchParams.get('tab') || 'docs').trim().toLowerCase();
  const activeTab = rawTab === 'qa' || rawTab === 'checklist' ? rawTab : 'docs';
  const rawSection = String(searchParams.get('section') || 'all').trim().toLowerCase();
  const activeSection = SECTION_FILTERS.some((s) => s.key === rawSection) ? rawSection : 'all';
  const requestedDocSlug = String(searchParams.get('doc') || '').trim();

  const [workspace, setWorkspace] = useState(null);
  const [docs, setDocs] = useState([]);
  const [qas, setQas] = useState([]);
  const [workItems, setWorkItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [docQuery, setDocQuery] = useState('');
  const [selectedDocSlug, setSelectedDocSlug] = useState(requestedDocSlug);
  const [copiedId, setCopiedId] = useState('');
  const [editingDoc, setEditingDoc] = useState(false);
  const [draftContent, setDraftContent] = useState('');
  const [savingDoc, setSavingDoc] = useState(false);
  const [viewerMode, setViewerMode] = useState('original');

  const [qaQuery, setQaQuery] = useState('');
  const [qaCategory, setQaCategory] = useState('all');
  const [expandedQaSlugs, setExpandedQaSlugs] = useState(() => new Set());
  const [togglingWorkId, setTogglingWorkId] = useState('');

  const updateParams = useCallback(
    (patch) => {
      const next = new URLSearchParams(searchParams);
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === undefined || v === '' || (k === 'section' && v === 'all')) {
          next.delete(k);
        } else {
          next.set(k, String(v));
        }
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const loadAll = useCallback(async () => {
    if (!workspaceSlug) return;
    setLoading(true);
    setError('');
    try {
      const filters = { workspace_slug: workspaceSlug };
      const [wsRes, docRes, qaRes, wiRes] = await Promise.allSettled([
        listSpokeEntities('workspace', { slug: workspaceSlug, limit: 1 }),
        listSpokeEntities('workspace_document', { filters, limit: 100 }),
        listSpokeEntities('advisor_qa', { filters, limit: 100 }),
        listSpokeEntities('work_item', { filters, limit: 100 }),
      ]);
      const errors = [];
      if (wsRes.status === 'fulfilled') {
        setWorkspace(Array.isArray(wsRes.value) && wsRes.value[0] ? wsRes.value[0] : null);
      } else {
        errors.push(`workspace: ${wsRes.reason?.message || 'load failed'}`);
      }
      if (docRes.status === 'fulfilled') {
        const sortedDocs = (Array.isArray(docRes.value) ? docRes.value : []).sort((a, b) =>
          String(a.title || a.name || a.slug).localeCompare(String(b.title || b.name || b.slug))
        );
        setDocs(sortedDocs);
      } else {
        errors.push(`documents: ${docRes.reason?.message || 'load failed'}`);
      }
      if (qaRes.status === 'fulfilled') {
        const sortedQa = (Array.isArray(qaRes.value) ? qaRes.value : []).sort(
          (a, b) => Number(b.priority || 0) - Number(a.priority || 0)
        );
        setQas(sortedQa);
        setExpandedQaSlugs((prev) => {
          if (prev.size > 0) return prev;
          return new Set(sortedQa.slice(0, 3).map((q) => q.slug));
        });
      } else {
        errors.push(`qa: ${qaRes.reason?.message || 'load failed'}`);
      }
      if (wiRes.status === 'fulfilled') {
        const sortedWi = (Array.isArray(wiRes.value) ? wiRes.value : []).sort((a, b) => {
          const sa = Number(a.stage_order ?? Number.POSITIVE_INFINITY);
          const sb = Number(b.stage_order ?? Number.POSITIVE_INFINITY);
          if (sa !== sb) return sa - sb;
          const pOrder = { high: 0, medium: 1, low: 2 };
          const pa = pOrder[String(a.priority || '').toLowerCase()] ?? 3;
          const pb = pOrder[String(b.priority || '').toLowerCase()] ?? 3;
          if (pa !== pb) return pa - pb;
          return String(a.slug || '').localeCompare(String(b.slug || ''));
        });
        setWorkItems(sortedWi);
      } else {
        errors.push(`checklist: ${wiRes.reason?.message || 'load failed'}`);
      }
      if (errors.length > 0) {
        setError(errors.join(' · '));
      }
    } catch (err) {
      setError(err?.message || 'Failed to load workspace documents.');
    } finally {
      setLoading(false);
    }
  }, [workspaceSlug]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (requestedDocSlug) {
      setSelectedDocSlug(requestedDocSlug);
    }
  }, [requestedDocSlug]);

  const filteredDocs = useMemo(() => {
    const q = docQuery.trim().toLowerCase();
    return docs.filter((d) => {
      const sec = String(d.section || '').trim().toLowerCase();
      if (activeSection !== 'all' && sec !== activeSection) return false;
      if (!q) return true;
      const hay = [
        d.title,
        d.name,
        d.source_filename,
        d.summary,
        Array.isArray(d.tags) ? d.tags.join(' ') : '',
        d.content,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [docs, activeSection, docQuery]);

  const selectedDoc = useMemo(() => {
    if (filteredDocs.length === 0) return null;
    const match = filteredDocs.find((d) => d.slug === selectedDocSlug);
    return match || filteredDocs[0];
  }, [filteredDocs, selectedDocSlug]);

  useEffect(() => {
    setEditingDoc(false);
    setDraftContent(String(selectedDoc?.content || ''));
    const isPdf = String(selectedDoc?.file_ext || '').toLowerCase() === 'pdf' && Boolean(selectedDoc?.file_url);
    setViewerMode(isPdf ? 'original' : 'text');
  }, [selectedDoc?.id, selectedDoc?.content, selectedDoc?.file_ext, selectedDoc?.file_url]);

  const qaCategories = useMemo(() => {
    const set = new Set();
    for (const q of qas) {
      if (q.category) set.add(String(q.category));
    }
    return ['all', ...Array.from(set).sort()];
  }, [qas]);

  const filteredQas = useMemo(() => {
    const q = qaQuery.trim().toLowerCase();
    return qas.filter((item) => {
      if (qaCategory !== 'all' && String(item.category || '') !== qaCategory) return false;
      if (!q) return true;
      const hay = [
        item.question,
        item.name,
        item.answer,
        item.category,
        Array.isArray(item.keywords) ? item.keywords.join(' ') : '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [qas, qaCategory, qaQuery]);

  const doneCount = useMemo(
    () => workItems.filter((w) => String(w.status || '').toLowerCase() === 'done').length,
    [workItems]
  );

  const workItemBySlug = useMemo(() => {
    const map = new Map();
    for (const w of workItems) {
      if (w.slug) map.set(w.slug, w);
    }
    return map;
  }, [workItems]);

  const handleCopy = async (key, text) => {
    try {
      await navigator.clipboard.writeText(String(text || ''));
      setCopiedId(key);
      window.setTimeout(() => setCopiedId((cur) => (cur === key ? '' : cur)), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleSaveDoc = async () => {
    if (!selectedDoc?.id || savingDoc) return;
    setSavingDoc(true);
    setError('');
    try {
      const updatedContent = draftContent;
      await updateSpokeEntity(selectedDoc.id, 'workspace_document', {
        content: updatedContent,
        workspace_slug: workspaceSlug,
        updated_at: new Date().toISOString(),
      });
      setDocs((prev) =>
        prev.map((d) => (d.id === selectedDoc.id ? { ...d, content: updatedContent } : d))
      );
      setEditingDoc(false);
    } catch (err) {
      setError(err?.message || 'Failed to save document.');
    } finally {
      setSavingDoc(false);
    }
  };

  const handleToggleWorkItem = async (item, nextStatusOverride = null) => {
    if (!item?.id || togglingWorkId) return;
    const curStatus = String(item.status || 'todo').toLowerCase();
    const nextStatus = nextStatusOverride || STATUS_CYCLE[curStatus] || 'done';
    setTogglingWorkId(item.id);
    setError('');
    try {
      await updateSpokeEntity(item.id, 'work_item', { status: nextStatus });
      setWorkItems((prev) =>
        prev.map((w) => (w.id === item.id ? { ...w, status: nextStatus } : w))
      );
    } catch (err) {
      setError(err?.message || 'Failed to update checklist item.');
    } finally {
      setTogglingWorkId('');
    }
  };

  const toggleQa = (slug) => {
    setExpandedQaSlugs((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  };

  const workspaceTitle = workspace?.name || workspaceSlug;
  const programSubtitle =
    workspace?.program_name ||
    workspace?.description ||
    'Ingested documents, searchable knowledge base, Q&A prep, and action checklist.';

  return (
    <div
      className="flex-1 min-h-0 flex flex-col overflow-hidden"
      style={{ background: 'var(--bg-primary)', color: 'var(--text-primary)' }}
    >
      {/* Header bar */}
      <div
        className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
            style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <FolderOpen className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
              {workspaceTitle}
            </h1>
            <p className="text-xs truncate max-w-2xl" style={{ color: 'var(--text-muted)' }}>
              {programSubtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span
            className="px-2 py-0.5 rounded text-xs font-mono"
            style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            {docs.length} Attachments
          </span>
          <span
            className="px-2 py-0.5 rounded text-xs font-mono border"
            style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
          >
            {qas.length} Q&amp;As
          </span>
          <span
            className="px-2 py-0.5 rounded text-xs font-mono border"
            style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
          >
            {doneCount}/{workItems.length} Tasks
          </span>
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="px-2.5 py-1 rounded border text-xs flex items-center gap-1.5 cursor-pointer hover:opacity-85"
            style={{
              borderColor: 'var(--border)',
              background: 'var(--bg-secondary)',
              color: 'var(--text-primary)',
            }}
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Tab switcher */}
      <div
        className="px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
        style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-1">
          {[
            { id: 'docs', label: 'Attachments & Docs', icon: Paperclip, count: docs.length },
            { id: 'qa', label: 'Q&A Prep', icon: Sparkles, count: qas.length },
            { id: 'checklist', label: 'Action Items', icon: ListChecks, count: workItems.length },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => updateParams({ tab: tab.id })}
                className="px-3 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                style={
                  active
                    ? { background: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 600 }
                    : { color: 'var(--text-muted)' }
                }
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] opacity-80">({tab.count})</span>
              </button>
            );
          })}
        </div>

        <Link
          to={`/collaboration/${workspaceSlug}/home/backlog`}
          className="text-xs flex items-center gap-1 hover:underline"
          style={{ color: 'var(--accent)' }}
        >
          <span>Open Backlog</span>
          <ExternalLink className="w-3 h-3" />
        </Link>
      </div>

      {error && (
        <div
          className="px-4 py-2 border-b text-xs flex items-center justify-between gap-2 shrink-0"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
        >
          <span className="break-words">{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            className="p-0.5 rounded cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {loading && docs.length === 0 && qas.length === 0 && workItems.length === 0 ? (
        <div className="flex-1 flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading workspace knowledge…</span>
        </div>
      ) : activeTab === 'docs' ? (
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Left document list */}
          <div
            className="w-full md:w-80 lg:w-96 shrink-0 border-b md:border-b-0 md:border-r flex flex-col min-h-0 max-h-64 md:max-h-none"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
          >
            <div className="p-3 border-b space-y-2 shrink-0" style={{ borderColor: 'var(--border)' }}>
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--text-muted)' }}
                />
                <input
                  type="text"
                  value={docQuery}
                  onChange={(e) => setDocQuery(e.target.value)}
                  placeholder="Search ingested documents…"
                  className="w-full pl-8 pr-2.5 py-1.5 rounded border text-xs outline-none"
                  style={{
                    background: 'var(--bg-secondary)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {SECTION_FILTERS.map((sec) => {
                  const isAct = activeSection === sec.key;
                  return (
                    <button
                      key={sec.key}
                      type="button"
                      onClick={() => updateParams({ section: sec.key })}
                      className="px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer"
                      style={
                        isAct
                          ? {
                              background: 'var(--accent-soft)',
                              borderColor: 'var(--accent)',
                              color: 'var(--accent)',
                            }
                          : {
                              background: 'var(--bg-secondary)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-muted)',
                            }
                      }
                    >
                      {sec.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto divide-y" style={{ borderColor: 'var(--border)' }}>
              {filteredDocs.length === 0 ? (
                <div className="p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
                  No documents match this filter.
                </div>
              ) : (
                filteredDocs.map((doc) => {
                  const isSelected = selectedDoc?.slug === doc.slug;
                  const extLabel = formatExtLabel(doc.file_ext, doc.mime_type);
                  const unitLabel = formatUnitCount(doc.page_or_slide_count, doc.file_ext);
                  return (
                    <button
                      key={doc.id || doc.slug}
                      type="button"
                      onClick={() => {
                        setSelectedDocSlug(doc.slug);
                        updateParams({ doc: doc.slug });
                      }}
                      className="w-full text-left p-3 transition-colors cursor-pointer space-y-1"
                      style={{
                        background: isSelected ? 'var(--accent-soft)' : 'transparent',
                        borderColor: 'var(--border)',
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className="text-xs font-semibold leading-snug"
                          style={{ color: isSelected ? 'var(--accent)' : 'var(--text-primary)' }}
                        >
                          {doc.title || doc.name || doc.slug}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {doc.file_url && (
                            <a
                              href={doc.file_url}
                              target="_blank"
                              rel="noreferrer"
                              download={doc.source_filename || undefined}
                              onClick={(e) => e.stopPropagation()}
                              title={`Download ${doc.source_filename || doc.title || 'original file'}`}
                              className="p-0.5 rounded border hover:opacity-80"
                              style={{
                                borderColor: isSelected ? 'var(--accent)' : 'var(--border)',
                                color: isSelected ? 'var(--accent)' : 'var(--text-muted)',
                                background: 'var(--bg-surface)',
                              }}
                            >
                              <Download className="w-3 h-3" />
                            </a>
                          )}
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-mono border"
                            style={{
                              borderColor: isSelected ? 'var(--accent)' : 'var(--border)',
                              color: isSelected ? 'var(--accent)' : 'var(--text-muted)',
                              background: 'var(--bg-surface)',
                            }}
                          >
                            {extLabel}
                          </span>
                        </div>
                      </div>
                      {doc.source_filename && (
                        <div
                          className="flex items-center gap-1 text-[10px] font-mono truncate"
                          style={{ color: 'var(--text-muted)' }}
                          title={doc.source_filename}
                        >
                          <Paperclip className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">{doc.source_filename}</span>
                        </div>
                      )}
                      {doc.summary && (
                        <p className="text-[11px] line-clamp-2 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                          {doc.summary}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono pt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {doc.section && <span className="capitalize">{doc.section}</span>}
                        {unitLabel && <span>· {unitLabel}</span>}
                        {doc.file_size_bytes ? <span>· {formatFileSize(doc.file_size_bytes)}</span> : null}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right document reader */}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
            {!selectedDoc ? (
              <div className="flex-1 flex items-center justify-center p-6 text-xs" style={{ color: 'var(--text-muted)' }}>
                Select a document to preview its extracted content and download the original file.
              </div>
            ) : (
              <>
                <div
                  className="px-5 py-3 border-b shrink-0 space-y-2"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {selectedDoc.title || selectedDoc.name || selectedDoc.slug}
                      </h2>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                        {selectedDoc.source_filename && <span>{selectedDoc.source_filename}</span>}
                        {selectedDoc.source_archive && <span>· {selectedDoc.source_archive}</span>}
                        {selectedDoc.page_or_slide_count ? (
                          <span>· {formatUnitCount(selectedDoc.page_or_slide_count, selectedDoc.file_ext)}</span>
                        ) : null}
                        {selectedDoc.file_size_bytes ? (
                          <span>· {formatFileSize(selectedDoc.file_size_bytes)}</span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {selectedDoc.file_url && (
                        <div
                          className="flex items-center rounded border p-0.5"
                          style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDoc(false);
                              setViewerMode('original');
                            }}
                            className="px-2 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                            style={
                              viewerMode === 'original' && !editingDoc
                                ? { background: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 600 }
                                : { color: 'var(--text-muted)' }
                            }
                          >
                            <Eye className="w-3 h-3" />
                            <span>Original File</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewerMode('text')}
                            className="px-2 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                            style={
                              viewerMode === 'text' || editingDoc
                                ? { background: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 600 }
                                : { color: 'var(--text-muted)' }
                            }
                          >
                            <FileText className="w-3 h-3" />
                            <span>Extracted Text</span>
                          </button>
                        </div>
                      )}
                      {selectedDoc.file_url && (
                        <a
                          href={selectedDoc.file_url}
                          target="_blank"
                          rel="noreferrer"
                          download={selectedDoc.source_filename || undefined}
                          className="px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1.5"
                          style={{ background: 'var(--accent)', color: 'var(--bg-primary)' }}
                        >
                          <Download className="w-3 h-3" />
                          <span>Download Original</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopy(selectedDoc.slug, selectedDoc.content || '')}
                        className="px-2.5 py-1 rounded border text-xs flex items-center gap-1.5 cursor-pointer hover:opacity-85"
                        style={{
                          borderColor: 'var(--border)',
                          background: 'var(--bg-secondary)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {copiedId === selectedDoc.slug ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedId === selectedDoc.slug ? 'Copied' : 'Copy Markdown'}</span>
                      </button>
                      {editingDoc ? (
                        <>
                          <button
                            type="button"
                            onClick={handleSaveDoc}
                            disabled={savingDoc}
                            className="px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                            style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                          >
                            {savingDoc ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                            <span>{savingDoc ? 'Saving…' : 'Save'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDoc(false);
                              setDraftContent(String(selectedDoc.content || ''));
                            }}
                            className="px-2 py-1 rounded border text-xs cursor-pointer"
                            style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEditingDoc(true)}
                          className="px-2.5 py-1 rounded border text-xs flex items-center gap-1.5 cursor-pointer hover:opacity-85"
                          style={{
                            borderColor: 'var(--border)',
                            background: 'var(--bg-secondary)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {selectedDoc.summary && (
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {selectedDoc.summary}
                    </p>
                  )}
                  {Array.isArray(selectedDoc.tags) && selectedDoc.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {selectedDoc.tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-1.5 py-0.5 rounded text-[10px] font-mono border"
                          style={{
                            background: 'var(--bg-secondary)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-5 flex flex-col gap-4">
                  {editingDoc ? (
                    <textarea
                      value={draftContent}
                      onChange={(e) => setDraftContent(e.target.value)}
                      className="w-full h-full min-h-[360px] p-3 rounded border font-mono text-xs outline-none resize-none"
                      style={{
                        background: 'var(--bg-surface)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  ) : viewerMode === 'original' && selectedDoc.file_url ? (
                    String(selectedDoc.file_ext || '').toLowerCase() === 'pdf' ? (
                      <div className="flex-1 min-h-[560px] flex flex-col gap-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          <span className="flex items-center gap-1.5 font-mono truncate">
                            <Paperclip className="w-3 h-3 shrink-0" />
                            <span className="truncate">{selectedDoc.source_filename || selectedDoc.title}</span>
                          </span>
                          <a
                            href={selectedDoc.file_url}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1 hover:underline shrink-0"
                            style={{ color: 'var(--accent)' }}
                          >
                            <span>Open PDF in new tab</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                        <iframe
                          src={selectedDoc.file_url}
                          title={selectedDoc.source_filename || selectedDoc.title}
                          className="w-full flex-1 min-h-[560px] rounded border"
                          style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}
                        />
                      </div>
                    ) : (
                      <div className="space-y-4 max-w-4xl">
                        <div
                          className="p-5 rounded-lg border flex flex-wrap items-center justify-between gap-4"
                          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div
                              className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border"
                              style={{
                                background: 'var(--accent-soft)',
                                borderColor: 'var(--accent)',
                                color: 'var(--accent)',
                              }}
                            >
                              <Paperclip className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 space-y-1">
                              <div className="text-xs font-semibold break-all" style={{ color: 'var(--text-primary)' }}>
                                {selectedDoc.source_filename || selectedDoc.title}
                              </div>
                              <div className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                                {formatExtLabel(selectedDoc.file_ext, selectedDoc.mime_type)}
                                {selectedDoc.page_or_slide_count
                                  ? ` · ${formatUnitCount(selectedDoc.page_or_slide_count, selectedDoc.file_ext)}`
                                  : ''}
                                {selectedDoc.file_size_bytes ? ` · ${formatFileSize(selectedDoc.file_size_bytes)}` : ''}
                              </div>
                              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                Browser inline preview is not available for {formatExtLabel(selectedDoc.file_ext, selectedDoc.mime_type)} files. Download the original file or browse the extracted text below.
                              </div>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <a
                              href={selectedDoc.file_url}
                              target="_blank"
                              rel="noreferrer"
                              download={selectedDoc.source_filename || undefined}
                              className="px-3 py-1.5 rounded text-xs font-medium flex items-center gap-1.5"
                              style={{ background: 'var(--accent)', color: 'var(--bg-primary)' }}
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Download Original</span>
                            </a>
                            <a
                              href={selectedDoc.file_url}
                              target="_blank"
                              rel="noreferrer"
                              className="px-3 py-1.5 rounded border text-xs flex items-center gap-1.5"
                              style={{
                                borderColor: 'var(--border)',
                                background: 'var(--bg-secondary)',
                                color: 'var(--text-primary)',
                              }}
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Open File</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => setViewerMode('text')}
                              className="px-3 py-1.5 rounded border text-xs flex items-center gap-1.5 cursor-pointer"
                              style={{
                                borderColor: 'var(--border)',
                                background: 'var(--bg-secondary)',
                                color: 'var(--accent)',
                              }}
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>Extracted Text</span>
                            </button>
                          </div>
                        </div>
                        <div className="prose prose-sm max-w-4xl space-y-2 text-xs leading-relaxed [&_h1]:text-base [&_h1]:font-semibold [&_h2]:text-sm [&_h2]:font-semibold [&_h2]:pt-3 [&_h2]:border-b [&_h2]:pb-1 [&_h3]:text-xs [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_code]:font-mono [&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded [&_p]:whitespace-pre-wrap">
                          <ReactMarkdown>{selectedDoc.content || '_No content extracted._'}</ReactMarkdown>
                        </div>
                      </div>
                    )
                  ) : (
                    <>
                      {selectedDoc.file_url && String(selectedDoc.file_ext || '').toLowerCase() !== 'pdf' && (
                        <div
                          className="p-3.5 rounded-lg border flex flex-wrap items-center justify-between gap-3 max-w-4xl"
                          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Paperclip className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                                {selectedDoc.source_filename || selectedDoc.title}
                              </div>
                              <div className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                                {formatExtLabel(selectedDoc.file_ext, selectedDoc.mime_type)}
                                {selectedDoc.page_or_slide_count
                                  ? ` · ${formatUnitCount(selectedDoc.page_or_slide_count, selectedDoc.file_ext)}`
                                  : ''}
                                {selectedDoc.file_size_bytes ? ` · ${formatFileSize(selectedDoc.file_size_bytes)}` : ''}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <a
                              href={selectedDoc.file_url}
                              target="_blank"
                              rel="noreferrer"
                              download={selectedDoc.source_filename || undefined}
                              className="px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1.5"
                              style={{ background: 'var(--accent)', color: 'var(--bg-primary)' }}
                            >
                              <Download className="w-3 h-3" />
                              <span>Download Original</span>
                            </a>
                            <a
                              href={selectedDoc.file_url}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2.5 py-1 rounded border text-xs flex items-center gap-1"
                              style={{
                                borderColor: 'var(--border)',
                                background: 'var(--bg-secondary)',
                                color: 'var(--text-primary)',
                              }}
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Open File</span>
                            </a>
                          </div>
                        </div>
                      )}
                      <div className="prose prose-sm max-w-4xl space-y-2 text-xs leading-relaxed [&_h1]:text-base [&_h1]:font-semibold [&_h2]:text-sm [&_h2]:font-semibold [&_h2]:pt-3 [&_h2]:border-b [&_h2]:pb-1 [&_h3]:text-xs [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_code]:font-mono [&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded [&_p]:whitespace-pre-wrap">
                        <ReactMarkdown>{selectedDoc.content || '_No content extracted._'}</ReactMarkdown>
                      </div>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      ) : activeTab === 'qa' ? (
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2 max-w-5xl">
            <div className="relative flex-1 min-w-[220px]">
              <Search
                className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                type="text"
                value={qaQuery}
                onChange={(e) => setQaQuery(e.target.value)}
                placeholder="Search Q&A prep cards (Azure, AWS, demo timing, RAG, MLflow…)"
                className="w-full pl-8 pr-2.5 py-1.5 rounded border text-xs outline-none"
                style={{
                  background: 'var(--bg-surface)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {qaCategories.map((cat) => {
                const isAct = qaCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setQaCategory(cat)}
                    className="px-2.5 py-1 rounded border text-[11px] font-medium cursor-pointer"
                    style={
                      isAct
                        ? {
                            background: 'var(--accent-soft)',
                            borderColor: 'var(--accent)',
                            color: 'var(--accent)',
                          }
                        : {
                            background: 'var(--bg-surface)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-muted)',
                          }
                    }
                  >
                    {cat === 'all' ? 'All Categories' : cat}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5 max-w-5xl">
            {filteredQas.length === 0 ? (
              <div
                className="p-4 rounded border text-xs"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
              >
                No Q&amp;A prep cards match this search.
              </div>
            ) : (
              filteredQas.map((qa) => {
                const expanded = expandedQaSlugs.has(qa.slug);
                return (
                  <div
                    key={qa.id || qa.slug}
                    className="rounded-lg border overflow-hidden"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  >
                    <button
                      type="button"
                      onClick={() => toggleQa(qa.slug)}
                      className="w-full text-left px-4 py-3 flex items-start justify-between gap-3 cursor-pointer hover:opacity-90"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {qa.question || qa.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                          {qa.category && <span>{qa.category}</span>}
                          {Array.isArray(qa.keywords) && qa.keywords.length > 0 && (
                            <span>· {qa.keywords.slice(0, 5).join(', ')}</span>
                          )}
                        </div>
                      </div>
                      <span
                        className="px-2 py-0.5 rounded text-[10px] font-mono shrink-0"
                        style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        {expanded ? 'Hide' : 'Show'}
                      </span>
                    </button>
                    {expanded && (
                      <div
                        className="px-4 py-3 border-t text-xs leading-relaxed space-y-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_code]:font-mono [&_strong]:font-semibold"
                        style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
                      >
                        <ReactMarkdown>{qa.answer || ''}</ReactMarkdown>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
          <div className="max-w-4xl flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                Mentor Demo &amp; Onboarding Checklist
              </h2>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Click an item&apos;s status icon to cycle between To Do, In Progress, and Done (saved to CBDC Spoke).
              </p>
            </div>
            <span
              className="px-2 py-0.5 rounded text-xs font-mono shrink-0"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              {doneCount} / {workItems.length} complete
            </span>
          </div>

          <div className="space-y-2 max-w-4xl">
            {workItems.length === 0 ? (
              <div
                className="p-4 rounded border text-xs"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
              >
                No action items yet for this workspace.
              </div>
            ) : (
              workItems.map((item) => {
                const status = String(item.status || 'todo').toLowerCase();
                const isDone = status === 'done';
                const isInProgress = status === 'in_progress';
                const isBusy = togglingWorkId === item.id;
                const deps = Array.isArray(item.depends_on) ? item.depends_on : [];
                const unmetDeps = deps.filter((slug) => {
                  const depItem = workItemBySlug.get(slug);
                  return depItem && String(depItem.status || '').toLowerCase() !== 'done';
                });
                const isBlocked = !isDone && unmetDeps.length > 0;
                const blocks = Array.isArray(item.blocks) ? item.blocks : [];
                return (
                  <div
                    key={item.id || item.slug}
                    className={`p-3.5 rounded-lg border flex items-start gap-3 ${isBlocked ? 'opacity-80' : ''}`}
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleWorkItem(item)}
                      disabled={isBusy}
                      className="mt-0.5 shrink-0 cursor-pointer hover:opacity-80"
                      title={
                        isBlocked
                          ? `Blocked by ${unmetDeps.length} prerequisite task${unmetDeps.length === 1 ? '' : 's'} (click to override status)`
                          : `Status: ${STATUS_LABEL[status] || status} (click to cycle)`
                      }
                      aria-label={`Toggle status for ${item.name}`}
                    >
                      {isBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--accent)' }} />
                      ) : isDone ? (
                        <CheckCircle2 className="w-4 h-4" style={{ color: 'var(--status-ok, var(--accent))' }} />
                      ) : isInProgress ? (
                        <Clock className="w-4 h-4" style={{ color: 'var(--status-warn, var(--accent))' }} />
                      ) : isBlocked ? (
                        <Lock className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
                      ) : (
                        <Circle className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
                      )}
                    </button>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          {item.stage_label && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold shrink-0"
                              style={{
                                background: 'var(--accent-soft)',
                                color: 'var(--accent)',
                              }}
                            >
                              {item.stage_order ? `${item.stage_order}. ` : ''}
                              {item.stage_label}
                            </span>
                          )}
                          <span
                            className={`text-xs font-semibold ${isDone ? 'line-through opacity-70' : ''}`}
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {item.name || item.slug}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isBlocked && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] font-mono border inline-flex items-center gap-1"
                              style={{
                                borderColor: 'var(--border)',
                                background: 'var(--bg-secondary)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              <Lock className="w-2.5 h-2.5" />
                              <span>Blocked ({unmetDeps.length})</span>
                            </span>
                          )}
                          {item.priority && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] font-mono border uppercase"
                              style={{
                                borderColor: 'var(--border)',
                                background: 'var(--bg-secondary)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              {item.priority}
                            </span>
                          )}
                          <select
                            value={status}
                            disabled={isBusy}
                            onChange={(e) => handleToggleWorkItem(item, e.target.value)}
                            className="px-1.5 py-0.5 rounded border text-[11px] font-mono cursor-pointer outline-none"
                            style={{
                              borderColor: 'var(--border)',
                              background: isDone ? 'var(--accent-soft)' : 'var(--bg-secondary)',
                              color: isDone ? 'var(--accent)' : 'var(--text-primary)',
                            }}
                          >
                            <option value="todo">To Do</option>
                            <option value="in_progress">In Progress</option>
                            <option value="done">Done</option>
                          </select>
                        </div>
                      </div>
                      {item.description && (
                        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                          {item.description}
                        </p>
                      )}
                      {(deps.length > 0 || blocks.length > 0) && (
                        <div
                          className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {deps.length > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <GitBranch className="w-3 h-3 shrink-0" />
                              <span>
                                Depends on:{' '}
                                {deps.map((slug, idx) => {
                                  const depItem = workItemBySlug.get(slug);
                                  const depDone =
                                    depItem && String(depItem.status || '').toLowerCase() === 'done';
                                  const label = depItem?.name || slug;
                                  return (
                                    <span
                                      key={slug}
                                      className={depDone ? 'line-through opacity-75' : 'font-medium'}
                                      style={depDone ? { color: 'var(--accent)' } : undefined}
                                    >
                                      {label}
                                      {idx < deps.length - 1 ? '; ' : ''}
                                    </span>
                                  );
                                })}
                              </span>
                            </span>
                          )}
                          {blocks.length > 0 && (
                            <span>
                              Unlocks:{' '}
                              {blocks
                                .map((slug) => workItemBySlug.get(slug)?.name || slug)
                                .join('; ')}
                            </span>
                          )}
                        </div>
                      )}
                      {item.source_doc_slug && (
                        <button
                          type="button"
                          onClick={() => updateParams({ tab: 'docs', doc: item.source_doc_slug })}
                          className="text-[11px] hover:underline cursor-pointer"
                          style={{ color: 'var(--accent)' }}
                        >
                          View source document →
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
