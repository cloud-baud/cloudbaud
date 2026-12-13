import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  Bold,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Printer,
  Quote,
  Redo2,
  RemoveFormatting,
  Save,
  Underline,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  exportDocumentAsHtml,
  exportDocumentAsMarkdown,
  exportDocumentAsPdfPrint,
  exportDocumentAsText,
  exportDocumentAsWord,
  htmlToMarkdown,
  htmlToPlainText,
  markdownToHtml,
  plainTextToHtml,
  sanitizeDocumentHtml,
} from '@/shared/lib/jdDocumentUtils';
import { extractRichDocxFromArrayBuffer } from '@/shared/lib/jdFileExtractor';

const FORMAT_MODES = [
  { id: 'word', label: 'Word', icon: FileText },
  { id: 'markdown', label: 'Markdown', icon: FileCode2 },
  { id: 'html', label: 'HTML', icon: Code2 },
  { id: 'text', label: 'Text', icon: FileText },
  { id: 'pdf', label: 'PDF', icon: Printer },
];

export default function RichDocumentEditorPane({
  title = 'Job Description',
  company = '',
  department = '',
  sourceUrl = '',
  fileUrl = '',
  filename = '',
  mimeType = '',
  uploadedAtLabel = '',
  headline = '',
  fontFamily = '',
  textValue = '',
  htmlValue = '',
  editable = false,
  autoSave = true,
  onToggleAutoSave,
  saving = false,
  dirty = false,
  savedStatusText = '',
  errorText = '',
  onContentChange,
  onSave,
  onUploadClick,
  leftRibbonSlot = null,
  defaultMode = 'word',
  dragging = false,
}) {
  const isPdfFile = Boolean(
    fileUrl && (String(mimeType || '').includes('pdf') || /\.pdf$/i.test(String(filename || '')))
  );
  const isImageFile = Boolean(
    fileUrl &&
      (String(mimeType || '').startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(String(filename || '')))
  );
  const isDocxFile = Boolean(
    fileUrl &&
      (String(mimeType || '').includes('wordprocessingml') || /\.docx$/i.test(String(filename || '')))
  );
  const isWordFile = Boolean(
    fileUrl && (isDocxFile || String(mimeType || '').includes('msword') || /\.doc$/i.test(String(filename || '')))
  );
  const canUseOfficeWordViewer = Boolean(isWordFile && /^https:\/\//i.test(String(fileUrl)));
  const officeWordEmbedUrl = canUseOfficeWordViewer
    ? `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(fileUrl)}`
    : '';

  const [mode, setMode] = useState(defaultMode || 'word');
  const [wordSubView, setWordSubView] = useState(() => (canUseOfficeWordViewer ? 'viewer' : 'editor'));
  const [mdSubView, setMdSubView] = useState('write'); // 'write' | 'preview'
  const [htmlSubView, setHtmlSubView] = useState('code'); // 'code' | 'rendered'
  const [zoom, setZoom] = useState(100);
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfFitMode, setPdfFitMode] = useState('FitH');
  const [copied, setCopied] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [detectedFontFamily, setDetectedFontFamily] = useState('');

  const effectiveFontFamily = String(fontFamily || detectedFontFamily || '').replace(/[^a-zA-Z0-9 -]/g, '').trim();
  const docFontStack = effectiveFontFamily ? `'${effectiveFontFamily}', Arial, sans-serif` : undefined;

  const [htmlState, setHtmlState] = useState(() =>
    sanitizeDocumentHtml(htmlValue || plainTextToHtml(textValue || ''))
  );
  const [mdState, setMdState] = useState(() =>
    htmlValue ? htmlToMarkdown(htmlValue) : String(textValue || '')
  );
  const [textState, setTextState] = useState(() => String(textValue || ''));

  const wordEditorRef = useRef(null);
  const exportMenuRef = useRef(null);
  const lastEmittedHtmlRef = useRef(htmlState);
  const lastEmittedTextRef = useRef(textState);
  const hydratedDocxUrlRef = useRef('');

  const showingWordViewer = mode === 'word' && canUseOfficeWordViewer && wordSubView === 'viewer';

  // Sync preferred default mode and Word Viewer sub-view when switching files or role records
  useEffect(() => {
    setMode(defaultMode || 'word');
  }, [defaultMode, fileUrl]);

  useEffect(() => {
    setWordSubView(canUseOfficeWordViewer ? 'viewer' : 'editor');
  }, [canUseOfficeWordViewer, fileUrl]);

  // One-time rich DOCX hydration for previously-uploaded .docx files lacking saved jobDescriptionHtml
  useEffect(() => {
    if (!isDocxFile || !fileUrl || htmlValue || hydratedDocxUrlRef.current === fileUrl) return undefined;
    hydratedDocxUrlRef.current = fileUrl;
    let alive = true;
    fetch(fileUrl, { credentials: 'omit' })
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((ab) => (ab ? extractRichDocxFromArrayBuffer(ab) : null))
      .then((rich) => {
        if (!alive || !rich) return;
        if (rich.fontFamily) setDetectedFontFamily(rich.fontFamily);
        if (!rich.html) return;
        const safeHtml = sanitizeDocumentHtml(rich.html);
        lastEmittedHtmlRef.current = safeHtml;
        if (rich.text) lastEmittedTextRef.current = rich.text;
        setHtmlState(safeHtml);
        if (rich.markdown) setMdState(rich.markdown);
        if (rich.text) setTextState(rich.text);
        if (wordEditorRef.current && wordEditorRef.current.innerHTML !== safeHtml) {
          wordEditorRef.current.innerHTML = safeHtml;
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isDocxFile, fileUrl, htmlValue]);

  // Hydrate internal buffers when external props change (file upload, role switch, save)
  useEffect(() => {
    const incomingText = String(textValue || '');
    const incomingHtml = sanitizeDocumentHtml(htmlValue || plainTextToHtml(incomingText));
    if (incomingHtml === lastEmittedHtmlRef.current && incomingText === lastEmittedTextRef.current) {
      return;
    }
    lastEmittedHtmlRef.current = incomingHtml;
    lastEmittedTextRef.current = incomingText;
    setHtmlState(incomingHtml);
    setTextState(incomingText);
    setMdState(htmlValue ? htmlToMarkdown(incomingHtml) : incomingText);
    if (wordEditorRef.current && wordEditorRef.current.innerHTML !== incomingHtml) {
      wordEditorRef.current.innerHTML = incomingHtml;
    }
  }, [textValue, htmlValue]);

  // Hydrate contentEditable DOM whenever entering Word Editor mode
  useEffect(() => {
    if (mode !== 'word' || showingWordViewer || !editable || !wordEditorRef.current) return;
    if (wordEditorRef.current.innerHTML !== htmlState) {
      wordEditorRef.current.innerHTML = htmlState;
    }
  }, [mode, showingWordViewer, editable, htmlState]);

  // Non-sticky dismissal for Export dropdown
  useEffect(() => {
    if (!exportMenuOpen) return undefined;
    const onPointerDown = (e) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target)) {
        setExportMenuOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    const onBlur = () => setExportMenuOpen(false);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onBlur);
    };
  }, [exportMenuOpen]);

  const emitAll = useCallback(
    ({ nextText, nextHtml, nextMarkdown }) => {
      const safeHtml = sanitizeDocumentHtml(nextHtml);
      lastEmittedHtmlRef.current = safeHtml;
      lastEmittedTextRef.current = nextText;
      setHtmlState(safeHtml);
      setTextState(nextText);
      setMdState(nextMarkdown);
      onContentChange?.({ text: nextText, html: safeHtml, markdown: nextMarkdown });
    },
    [onContentChange]
  );

  const handleWordInput = useCallback(() => {
    if (!wordEditorRef.current) return;
    const rawHtml = wordEditorRef.current.innerHTML || '';
    const safeHtml = sanitizeDocumentHtml(rawHtml);
    const nextText = htmlToPlainText(safeHtml);
    const nextMarkdown = htmlToMarkdown(safeHtml);
    lastEmittedHtmlRef.current = safeHtml;
    lastEmittedTextRef.current = nextText;
    setHtmlState(safeHtml);
    setTextState(nextText);
    setMdState(nextMarkdown);
    onContentChange?.({ text: nextText, html: safeHtml, markdown: nextMarkdown });
  }, [onContentChange]);

  const runWordCommand = useCallback(
    (cmd, val = null) => {
      if (!editable || !wordEditorRef.current) return;
      wordEditorRef.current.focus();
      try {
        document.execCommand(cmd, false, val);
      } catch {}
      handleWordInput();
    },
    [editable, handleWordInput]
  );

  const handleMarkdownChange = useCallback(
    (nextMd) => {
      const nextHtml = markdownToHtml(nextMd);
      const nextText = htmlToPlainText(nextHtml) || nextMd;
      emitAll({ nextText, nextHtml, nextMarkdown: nextMd });
    },
    [emitAll]
  );

  const handleHtmlChange = useCallback(
    (nextRawHtml) => {
      const safeHtml = sanitizeDocumentHtml(nextRawHtml);
      const nextText = htmlToPlainText(safeHtml);
      const nextMarkdown = htmlToMarkdown(safeHtml);
      lastEmittedHtmlRef.current = nextRawHtml;
      lastEmittedTextRef.current = nextText;
      setHtmlState(nextRawHtml);
      setTextState(nextText);
      setMdState(nextMarkdown);
      onContentChange?.({ text: nextText, html: safeHtml, markdown: nextMarkdown });
    },
    [onContentChange]
  );

  const handlePlainTextChange = useCallback(
    (nextPlain) => {
      const nextHtml = plainTextToHtml(nextPlain);
      emitAll({ nextText: nextPlain, nextHtml, nextMarkdown: nextPlain });
    },
    [emitAll]
  );

  const stats = useMemo(() => {
    const clean = String(textState || '').trim();
    const words = clean ? clean.split(/\s+/).filter(Boolean).length : 0;
    return { words, chars: String(textState || '').length };
  }, [textState]);

  const exportBaseName = `${company || 'client'}-${title || 'job-description'}`;

  const handleCopyActive = async () => {
    const payload =
      mode === 'html'
        ? htmlState
        : mode === 'markdown'
          ? mdState
          : textState || '';
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden" style={{ background: 'var(--bg-primary)' }}>
      <style>{`
      .jd-rich-doc { ${docFontStack ? `font-family: ${docFontStack};` : ''} }
      .jd-rich-doc h1 { font-size: 1.35rem; font-weight: 700; margin: 1rem 0 0.45rem; color: var(--text-primary); line-height: 1.25; }
        .jd-rich-doc h2 { font-size: 1.125rem; font-weight: 700; margin: 0.9rem 0 0.4rem; color: var(--text-primary); line-height: 1.3; }
        .jd-rich-doc h3 { font-size: 0.98rem; font-weight: 600; margin: 0.75rem 0 0.3rem; color: var(--text-primary); }
        .jd-rich-doc p { margin: 0 0 0.6rem; color: var(--text-primary); line-height: 1.6; }
        .jd-rich-doc ul { list-style: disc; padding-left: 1.35rem; margin: 0.35rem 0 0.75rem; }
        .jd-rich-doc ol { list-style: decimal; padding-left: 1.35rem; margin: 0.35rem 0 0.75rem; }
        .jd-rich-doc li { margin-bottom: 0.28rem; line-height: 1.55; }
        .jd-rich-doc blockquote { border-left: 3px solid var(--accent); padding: 0.25rem 0.75rem; margin: 0.5rem 0; color: var(--text-muted); }
        .jd-rich-doc a { color: var(--accent); text-decoration: underline; }
        .jd-rich-doc code { font-family: var(--font-mono, monospace); font-size: 0.85em; padding: 0.1rem 0.3rem; border-radius: 0.25rem; background: var(--bg-secondary); }
        .jd-rich-doc pre { font-family: var(--font-mono, monospace); font-size: 0.82rem; padding: 0.75rem; border-radius: 0.5rem; background: var(--bg-secondary); overflow-x: auto; }
      `}</style>

      {/* TOP MODE & ACTION RIBBON */}
      <div
        className="px-3 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs"
        style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
      >
        <div className="flex items-center gap-1.5 flex-wrap">
          {leftRibbonSlot}

          {/* 5 Format Mode Tabs: Word | Markdown | HTML | Text | PDF */}
          <div
            className="inline-flex items-center rounded-md border overflow-hidden"
            style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}
          >
            {FORMAT_MODES.map((m) => {
              const Icon = m.icon;
              const isActive = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className="px-2 py-1 font-medium flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                  style={
                    isActive
                      ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  <Icon className="w-3 h-3 shrink-0" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {mode === 'word' && canUseOfficeWordViewer && (
            <div
              className="inline-flex items-center rounded-md border overflow-hidden"
              style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}
            >
              {[
                { id: 'viewer', label: 'Word Viewer' },
                { id: 'editor', label: 'Word Editor' },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setWordSubView(s.id)}
                  className="px-2 py-1 font-medium cursor-pointer whitespace-nowrap"
                  style={
                    wordSubView === s.id
                      ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}

          {mode === 'markdown' && editable && (
            <div
              className="inline-flex items-center rounded-md border overflow-hidden"
              style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}
            >
              {[
                { id: 'write', label: 'Write' },
                { id: 'preview', label: 'Preview' },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setMdSubView(s.id)}
                  className="px-2 py-1 font-medium cursor-pointer"
                  style={
                    mdSubView === s.id
                      ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}

          {mode === 'html' && editable && (
            <div
              className="inline-flex items-center rounded-md border overflow-hidden"
              style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}
            >
              {[
                { id: 'code', label: 'Code' },
                { id: 'rendered', label: 'Rendered' },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setHtmlSubView(s.id)}
                  className="px-2 py-1 font-medium cursor-pointer"
                  style={
                    htmlSubView === s.id
                      ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}

          {mode === 'pdf' && isPdfFile ? (
            <>
              <div
                className="inline-flex items-center rounded-md border overflow-hidden"
                style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}
              >
                {[1, 2].map((pg) => (
                  <button
                    key={pg}
                    type="button"
                    onClick={() => setPdfPage(pg)}
                    className="px-2 py-1 font-medium cursor-pointer"
                    style={
                      pdfPage === pg
                        ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
                        : { color: 'var(--text-muted)' }
                    }
                  >
                    Page {pg}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setPdfFitMode('FitH');
                  setZoom(100);
                }}
                className="px-2 py-1 rounded-md border font-medium cursor-pointer"
                style={
                  pdfFitMode === 'FitH'
                    ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)', color: 'var(--accent)' }
                    : { borderColor: 'var(--border)', background: 'var(--bg-surface)', color: 'var(--text-muted)' }
                }
              >
                Fit Width
              </button>
            </>
          ) : !showingWordViewer ? (
            <div
              className="inline-flex items-center rounded-md border overflow-hidden"
              style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}
            >
              <button
                type="button"
                onClick={() => {
                  setPdfFitMode('custom');
                  setZoom((z) => Math.max(70, z - 10));
                }}
                title="Zoom out"
                className="px-1.5 py-1 cursor-pointer hover:opacity-80"
                style={{ color: 'var(--text-primary)' }}
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span
                className="px-2 py-1 font-mono border-x min-w-11 text-center"
                style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                {zoom}%
              </span>
              <button
                type="button"
                onClick={() => {
                  setPdfFitMode('custom');
                  setZoom((z) => Math.min(140, z + 10));
                }}
                title="Zoom in"
                className="px-1.5 py-1 cursor-pointer hover:opacity-80"
                style={{ color: 'var(--text-primary)' }}
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : null}
        </div>

        {/* Right Action Controls: Copy, Export Dropdown, Auto-save toggle, Manual Save (only if autoSave off) */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => void handleCopyActive()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border cursor-pointer hover:opacity-85"
            style={{
              borderColor: 'var(--border)',
              background: 'var(--bg-surface)',
              color: 'var(--text-primary)',
            }}
            title={`Copy ${mode} content`}
          >
            {copied ? <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} /> : <Copy className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              onClick={() => setExportMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border cursor-pointer hover:opacity-85"
              style={{
                borderColor: exportMenuOpen ? 'var(--accent)' : 'var(--border)',
                background: exportMenuOpen ? 'var(--accent-soft)' : 'var(--bg-surface)',
                color: exportMenuOpen ? 'var(--accent)' : 'var(--text-primary)',
              }}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
              <ChevronDown className="w-3 h-3" />
            </button>

            {exportMenuOpen && (
              <div
                className="absolute right-0 top-8 z-50 w-52 rounded-lg border py-1 text-xs"
                style={{
                  background: 'var(--bg-surface)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportDocumentAsWord({
                      baseName: exportBaseName,
                      title,
                      company,
                      department,
                      filename,
                      uploadedAtLabel,
                      bodyHtml: htmlState,
                      fontFamily: effectiveFontFamily,
                    });
                  }}
                  className="w-full text-left px-3 py-1.5 flex items-center gap-2 cursor-pointer hover:opacity-80"
                >
                  <FileText className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  <span>Export Word (.doc)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportDocumentAsPdfPrint({
                      title,
                      company,
                      department,
                      filename,
                      uploadedAtLabel,
                      bodyHtml: htmlState,
                      fontFamily: effectiveFontFamily,
                    });
                  }}
                  className="w-full text-left px-3 py-1.5 flex items-center gap-2 cursor-pointer hover:opacity-80"
                >
                  <Printer className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  <span>Export / Print PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportDocumentAsMarkdown(exportBaseName, mdState);
                  }}
                  className="w-full text-left px-3 py-1.5 flex items-center gap-2 cursor-pointer hover:opacity-80"
                >
                  <FileCode2 className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  <span>Export Markdown (.md)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportDocumentAsHtml(exportBaseName, title, htmlState, effectiveFontFamily);
                  }}
                  className="w-full text-left px-3 py-1.5 flex items-center gap-2 cursor-pointer hover:opacity-80"
                >
                  <Code2 className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  <span>Export HTML (.html)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportDocumentAsText(exportBaseName, textState);
                  }}
                  className="w-full text-left px-3 py-1.5 flex items-center gap-2 cursor-pointer hover:opacity-80"
                >
                  <FileText className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                  <span>Export Plain Text (.txt)</span>
                </button>
                {fileUrl && (
                  <a
                    href={fileUrl}
                    download={filename || 'job-description'}
                    onClick={() => setExportMenuOpen(false)}
                    className="w-full text-left px-3 py-1.5 border-t flex items-center gap-2 hover:opacity-80"
                    style={{ borderColor: 'var(--border)', color: 'var(--accent)' }}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span className="truncate">Download Original File</span>
                  </a>
                )}
              </div>
            )}
          </div>

          {editable && (
            <>
              <button
                type="button"
                onClick={() => onToggleAutoSave?.(!autoSave)}
                className="px-2 py-1 rounded-md border font-medium cursor-pointer"
                style={{
                  borderColor: 'var(--border)',
                  background: autoSave ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  color: autoSave ? 'var(--accent)' : 'var(--text-muted)',
                }}
                title="Toggle automatic saving to Supabase"
              >
                Auto-save: {autoSave ? 'On' : 'Off'}
              </button>
              {!autoSave && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => onSave?.({ text: textState, html: sanitizeDocumentHtml(htmlState), markdown: mdState })}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold cursor-pointer disabled:opacity-60"
                  style={{
                    background: 'var(--accent)',
                    color: 'var(--accent-fg, #ffffff)',
                  }}
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* WORD FORMATTING TOOLBAR (only in Word Editor sub-view when editable) */}
      {mode === 'word' && !showingWordViewer && editable && (
        <div
          className="px-3 py-1 border-b flex flex-wrap items-center gap-1 shrink-0 text-xs"
          style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
        >
          {[
            { label: 'H1', icon: Heading1, action: () => runWordCommand('formatBlock', 'H1'), title: 'Heading 1' },
            { label: 'H2', icon: Heading2, action: () => runWordCommand('formatBlock', 'H2'), title: 'Heading 2' },
            { label: 'H3', icon: Heading3, action: () => runWordCommand('formatBlock', 'H3'), title: 'Heading 3' },
            { label: 'P', icon: null, action: () => runWordCommand('formatBlock', 'P'), title: 'Paragraph' },
          ].map((btn) => {
            const Icon = btn.icon;
            return (
              <button
                key={btn.label}
                type="button"
                title={btn.title}
                onMouseDown={(e) => {
                  e.preventDefault();
                  btn.action();
                }}
                className="px-1.5 py-1 rounded border cursor-pointer hover:opacity-80 flex items-center"
                style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
              >
                {Icon ? <Icon className="w-3.5 h-3.5" /> : <span className="font-semibold px-0.5">{btn.label}</span>}
              </button>
            );
          })}

          <span className="h-4 w-px mx-1" style={{ background: 'var(--border)' }} />

          {[
            { icon: Bold, action: () => runWordCommand('bold'), title: 'Bold (Ctrl+B)' },
            { icon: Italic, action: () => runWordCommand('italic'), title: 'Italic (Ctrl+I)' },
            { icon: Underline, action: () => runWordCommand('underline'), title: 'Underline (Ctrl+U)' },
            { icon: List, action: () => runWordCommand('insertUnorderedList'), title: 'Bullet list' },
            { icon: ListOrdered, action: () => runWordCommand('insertOrderedList'), title: 'Numbered list' },
            { icon: Quote, action: () => runWordCommand('formatBlock', 'BLOCKQUOTE'), title: 'Blockquote' },
          ].map((btn) => {
            const Icon = btn.icon;
            return (
              <button
                key={btn.title}
                type="button"
                title={btn.title}
                onMouseDown={(e) => {
                  e.preventDefault();
                  btn.action();
                }}
                className="p-1.5 rounded border cursor-pointer hover:opacity-80"
                style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            );
          })}

          <span className="h-4 w-px mx-1" style={{ background: 'var(--border)' }} />

          {[
            { icon: Undo2, action: () => runWordCommand('undo'), title: 'Undo' },
            { icon: Redo2, action: () => runWordCommand('redo'), title: 'Redo' },
            { icon: RemoveFormatting, action: () => runWordCommand('removeFormat'), title: 'Clear formatting' },
          ].map((btn) => {
            const Icon = btn.icon;
            return (
              <button
                key={btn.title}
                type="button"
                title={btn.title}
                onMouseDown={(e) => {
                  e.preventDefault();
                  btn.action();
                }}
                className="p-1.5 rounded border cursor-pointer hover:opacity-80"
                style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            );
          })}
        </div>
      )}

      {/* MAIN EDITOR CANVAS */}
      {showingWordViewer ? (
        <div className="relative flex-1 min-h-0" style={{ background: 'var(--bg-primary)' }}>
          <iframe
            key={officeWordEmbedUrl}
            title={filename || title}
            src={officeWordEmbedUrl}
            className={`w-full h-full border-0 ${dragging ? 'pointer-events-none' : ''}`}
          />
        </div>
      ) : mode === 'pdf' && isPdfFile ? (
        <div className="relative flex-1 min-h-0" style={{ background: 'var(--bg-primary)' }}>
          <iframe
            key={`${fileUrl}-${pdfPage}-${pdfFitMode}-${zoom}`}
            title={filename || `${company} Client Job Description`}
            src={`${fileUrl}#page=${pdfPage}&${pdfFitMode === 'FitH' ? 'view=FitH' : `zoom=${zoom}`}`}
            className={`w-full h-full border-0 ${dragging ? 'pointer-events-none' : ''}`}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-auto p-4 sm:p-6" style={{ background: 'var(--bg-primary)' }}>
          <div
            className="mx-auto transition-transform origin-top"
            style={{
              maxWidth: '800px',
              transform: `scale(${zoom / 100})`,
              transformOrigin: 'top center',
            }}
          >
            {/* PDF Mode without an uploaded PDF file: US-Letter Print / Save PDF Sheet */}
            {mode === 'pdf' && (
              <div
                className="rounded-xl border p-6 sm:p-8 space-y-5"
                style={{
                  background: 'var(--bg-surface)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                  fontFamily: docFontStack,
                }}
              >
                <div
                  className="pb-4 border-b flex flex-wrap items-start justify-between gap-3"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                      {company} &bull; {department || 'Client Job Description'}
                    </div>
                    <h2 className="text-xl font-bold tracking-tight">{title}</h2>
                    {filename && (
                      <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        Source file: {filename}
                        {uploadedAtLabel ? ` • ${uploadedAtLabel}` : ''}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      exportDocumentAsPdfPrint({
                        title,
                        company,
                        department,
                        filename,
                        uploadedAtLabel,
                        bodyHtml: htmlState,
                        fontFamily: effectiveFontFamily,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    style={{
                      background: 'var(--accent)',
                      color: 'var(--accent-fg, #ffffff)',
                    }}
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print / Save as PDF</span>
                  </button>
                </div>

                {isImageFile ? (
                  <img
                    src={fileUrl}
                    alt={filename || title}
                    className="w-full h-auto rounded-lg border object-contain"
                    style={{ borderColor: 'var(--border)' }}
                  />
                ) : htmlState ? (
                  <div
                    className="jd-rich-doc text-sm"
                    dangerouslySetInnerHTML={{ __html: sanitizeDocumentHtml(htmlState) }}
                  />
                ) : (
                  <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                    {headline || 'No job description content yet. Switch to Word, Markdown, HTML, or Text to write or upload a file.'}
                  </p>
                )}
              </div>
            )}

            {/* WORD MODE */}
            {mode === 'word' && (
              <div
                className="rounded-xl border p-6 sm:p-8 space-y-4"
                style={{
                  background: 'var(--bg-surface)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                  fontFamily: docFontStack,
                }}
              >
                <div
                  className="pb-4 border-b flex flex-wrap items-start justify-between gap-3"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                      {company} &bull; {department || 'Client Job Description'}
                    </div>
                    <h2 className="text-xl font-bold tracking-tight">{title}</h2>
                    {filename && (
                      <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        Source file: {filename}
                        {uploadedAtLabel ? ` • ${uploadedAtLabel}` : ''}
                      </div>
                    )}
                  </div>
                  {sourceUrl && (
                    <a
                      href={sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium hover:opacity-85 shrink-0"
                      style={{
                        borderColor: 'var(--border)',
                        background: 'var(--bg-secondary)',
                        color: 'var(--accent)',
                      }}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Source Posting</span>
                    </a>
                  )}
                </div>

                {editable ? (
                  <div
                    ref={wordEditorRef}
                    contentEditable
                    suppressContentEditableWarning
                    onInput={handleWordInput}
                    data-placeholder="Type or paste formatted job description content here, or click Upload JD..."
                    className="jd-rich-doc text-sm focus:outline-none empty:before:content-[attr(data-placeholder)] empty:before:opacity-50"
                    style={{ minHeight: '460px' }}
                  />
                ) : htmlState ? (
                  <div
                    className="jd-rich-doc text-sm"
                    dangerouslySetInnerHTML={{ __html: sanitizeDocumentHtml(htmlState) }}
                  />
                ) : (
                  <div className="space-y-3 py-4">
                    <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                      {headline || 'No job description has been added yet.'}
                    </p>
                    {editable && onUploadClick && (
                      <button
                        type="button"
                        onClick={onUploadClick}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
                        style={{
                          borderColor: 'var(--border)',
                          background: 'var(--bg-secondary)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Client JD</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* MARKDOWN MODE */}
            {mode === 'markdown' && (
              <div
                className="rounded-xl border p-4 sm:p-6 space-y-3"
                style={{
                  background: 'var(--bg-surface)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              >
                {editable && mdSubView === 'write' ? (
                  <textarea
                    value={mdState}
                    onChange={(e) => handleMarkdownChange(e.target.value)}
                    placeholder="# Role Title&#10;&#10;## Responsibilities&#10;- Design enterprise AI architectures..."
                    className="w-full rounded-lg border p-4 font-mono text-xs leading-relaxed focus:outline-none resize-y"
                    style={{
                      minHeight: '520px',
                      background: 'var(--bg-secondary)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  />
                ) : (
                  <div className="jd-rich-doc text-sm">
                    <ReactMarkdown>{mdState || '_No Markdown content yet._'}</ReactMarkdown>
                  </div>
                )}
              </div>
            )}

            {/* HTML MODE */}
            {mode === 'html' && (
              <div
                className="rounded-xl border p-4 sm:p-6 space-y-3"
                style={{
                  background: 'var(--bg-surface)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              >
                {editable && htmlSubView === 'code' ? (
                  <textarea
                    value={htmlState}
                    onChange={(e) => handleHtmlChange(e.target.value)}
                    placeholder="<h1>Role Title</h1>&#10;<p>Paste or edit sanitized HTML...</p>"
                    className="w-full rounded-lg border p-4 font-mono text-xs leading-relaxed focus:outline-none resize-y"
                    style={{
                      minHeight: '520px',
                      background: 'var(--bg-secondary)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  />
                ) : (
                  <div
                    className="jd-rich-doc text-sm"
                    dangerouslySetInnerHTML={{
                      __html: sanitizeDocumentHtml(htmlState) || '<p>No HTML content yet.</p>',
                    }}
                  />
                )}
              </div>
            )}

            {/* PLAIN TEXT MODE */}
            {mode === 'text' && (
              <div
                className="rounded-xl border p-4 sm:p-6"
                style={{
                  background: 'var(--bg-surface)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              >
                {editable ? (
                  <textarea
                    value={textState}
                    onChange={(e) => handlePlainTextChange(e.target.value)}
                    placeholder="Paste or edit plain text job description..."
                    className="w-full rounded-lg border p-4 font-mono text-xs leading-relaxed focus:outline-none resize-y"
                    style={{
                      minHeight: '520px',
                      background: 'var(--bg-secondary)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  />
                ) : (
                  <pre
                    className="font-mono text-xs leading-relaxed whitespace-pre-wrap select-text"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {textState || 'No plain text job description available.'}
                  </pre>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* COMPACT EDITOR STATUS FOOTER */}
      <div
        className="px-3 py-1 border-t flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs"
        style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-muted)' }}
      >
        <div className="flex items-center gap-3">
          <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
            {showingWordViewer
              ? 'Word Viewer'
              : `${FORMAT_MODES.find((m) => m.id === mode)?.label || 'Word'} Editor`}
          </span>
          {effectiveFontFamily && <span>Font: {effectiveFontFamily}</span>}
          <span>{stats.words.toLocaleString()} words</span>
          <span>{stats.chars.toLocaleString()} chars</span>
        </div>
        <div className="flex items-center gap-2 min-w-0">
          {errorText ? (
            <span className="truncate font-medium" style={{ color: 'var(--status-err, #ef4444)' }}>
              {errorText}
            </span>
          ) : saving ? (
            <span className="inline-flex items-center gap-1" style={{ color: 'var(--accent)' }}>
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Saving to Supabase...</span>
            </span>
          ) : dirty ? (
            <span>Unsaved changes</span>
          ) : savedStatusText ? (
            <span className="truncate" style={{ color: 'var(--accent)' }}>
              {savedStatusText}
            </span>
          ) : (
            <span>{editable ? 'Ready' : 'Read-only'}</span>
          )}
        </div>
      </div>
    </div>
  );
}
