import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Mail, MailOpen, Paperclip, RefreshCw, Send, Trash2, X } from 'lucide-react';

// Local replacement for the former Synolic.Core UnifiedInbox (removed in the Core restructure).
// Props: folders, messages, title, onReply(msg, text), onDelete(ids), onMoveToStage(id, stage), onRefresh(),
//        onToggleRead(msg), composeOpen, onCloseCompose(), onSendCompose({ to, cc, subject, text }), composeFromLabel

const INBOX_LEAFS = ['prospects', 'qualify', 'develop', 'solution', 'proof', 'applied', 'inbox_general'];

function matchesFolder(msg, folder, folders) {
  if (!folder || folder.id === 'all') return true;
  const fid = (msg.folderId || '').toLowerCase();
  if (folder.isGroup) {
    const children = folders.filter((f) => f.parentId === folder.id).map((f) => f.id);
    return (children.length ? children : INBOX_LEAFS).includes(fid);
  }
  return fid === folder.id;
}

function formatDate(d) {
  if (!d) return '';
  const date = new Date(d);
  if (isNaN(date)) return '';
  const today = new Date();
  return date.toDateString() === today.toDateString()
    ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString();
}

export function UnifiedInbox({
  folders = [],
  messages = [],
  title,
  activeFolderId: controlledFolderId,
  onFolderChange,
  hideFolderSidebar = false,
  onReply,
  onDelete,
  onMoveToStage,
  onRefresh,
  onSelect,
  onToggleRead,
  composeOpen = false,
  onCloseCompose,
  onSendCompose,
  composeFromLabel = '',
  composeFromOptions = [],
  defaultComposeFrom = '',
}) {
  const [internalFolderId, setInternalFolderId] = useState(folders[0]?.id || 'all');
  const activeFolderId = controlledFolderId ?? internalFolderId;
  const setActiveFolderId = (fid) => {
    setInternalFolderId(fid);
    if (onFolderChange) onFolderChange(fid);
  };
  const [selectedId, setSelectedId] = useState(null);
  const [checked, setChecked] = useState([]);
  const [search, setSearch] = useState('');
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);

  // Inline compose state
  const [composeFrom, setComposeFrom] = useState(defaultComposeFrom || composeFromOptions[0]?.value || '');
  const [composeTo, setComposeTo] = useState('');
  const [composeCc, setComposeCc] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeText, setComposeText] = useState('');
  const [composeSending, setComposeSending] = useState(false);
  const [composeError, setComposeError] = useState('');

  useEffect(() => {
    setSelectedId(null);
    setChecked([]);
  }, [activeFolderId]);

  useEffect(() => {
    if (composeOpen) {
      setComposeFrom(defaultComposeFrom || composeFromOptions[0]?.value || '');
    } else {
      setComposeError('');
    }
  }, [composeOpen, defaultComposeFrom, composeFromOptions]);

  const activeFolder = folders.find((f) => f.id === activeFolderId);
  const stageFolders = folders.filter((f) => f.stage);

  const counts = useMemo(() => {
    const c = {};
    folders.forEach((f) => { c[f.id] = messages.filter((m) => matchesFolder(m, f, folders)).length; });
    return c;
  }, [folders, messages]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return messages.filter((m) => {
      if (!matchesFolder(m, activeFolder, folders)) return false;
      if (!q) return true;
      return [m.subject, m.from, m.to, m.preview, m.company]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [messages, activeFolder, folders, search]);

  const selected = messages.find((m) => m.id === selectedId) || null;

  const selectMessage = (m) => {
    if (composeOpen && onCloseCompose) onCloseCompose();
    setSelectedId(m.id);
    setReplyText('');
    if (onSelect) onSelect(m);
  };

  const toggleCheck = (id) =>
    setChecked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const handleDelete = async (ids) => {
    if (!ids.length || !onDelete) return;
    await onDelete(ids);
    setChecked((prev) => prev.filter((id) => !ids.includes(id)));
    if (ids.includes(selectedId)) setSelectedId(null);
  };

  const handleReply = async () => {
    if (!selected || !replyText.trim() || !onReply) return;
    setSending(true);
    try {
      await onReply(selected, replyText);
      setReplyText('');
    } catch {
      // parent surfaces the error; keep the draft so it can be retried
    } finally {
      setSending(false);
    }
  };

  const handleComposeSubmit = async (e) => {
    e.preventDefault();
    if (!onSendCompose || composeSending) return;
    const to = composeTo.split(/[,\s;]+/).map((s) => s.trim()).filter(Boolean);
    const cc = composeCc.split(/[,\s;]+/).map((s) => s.trim()).filter(Boolean);
    if (!to.length || !composeText.trim()) {
      setComposeError('Recipient (To) and message body are required.');
      return;
    }
    setComposeSending(true);
    setComposeError('');
    try {
      await onSendCompose({
        ...(composeFromOptions.length > 0 && composeFrom ? { from: composeFrom } : {}),
        to,
        cc,
        subject: composeSubject.trim() || '(no subject)',
        text: composeText,
      });
      setComposeTo('');
      setComposeCc('');
      setComposeSubject('');
      setComposeText('');
      if (onCloseCompose) onCloseCompose();
    } catch (err) {
      setComposeError(err?.message || 'Failed to send email.');
    } finally {
      setComposeSending(false);
    }
  };

  const showDetailPaneOnMobile = Boolean(selected || composeOpen);

  return (
    <div
      className={
        hideFolderSidebar
          ? 'flex flex-1 min-h-0 overflow-hidden bg-background text-sm'
          : 'flex h-[calc(100dvh-8rem)] border rounded-md overflow-hidden bg-background text-sm'
      }
    >
      {/* Folders (omitted when the shell's L4 pane owns folder navigation) */}
      {!hideFolderSidebar && (
        <aside className="hidden md:block w-52 shrink-0 border-r bg-muted/20 overflow-y-auto">
          {title && <div className="px-3 py-2 font-semibold border-b truncate">{title}</div>}
          <nav className="py-1">
            {folders.map((f) => (
              <button
                key={f.id}
                onClick={() => { setActiveFolderId(f.id); setSelectedId(null); setChecked([]); }}
                className={`w-full flex items-center gap-2 py-1.5 pr-3 text-left hover:bg-muted ${
                  f.parentId ? 'pl-7' : 'pl-3'
                } ${activeFolderId === f.id ? 'bg-muted font-medium' : ''}`}
              >
                <span className="flex-1 truncate">{f.label}</span>
                <span className="text-xs text-muted-foreground">{counts[f.id] || 0}</span>
              </button>
            ))}
          </nav>
        </aside>
      )}

      {/* Message list */}
      <section className={`w-full md:w-80 lg:w-96 shrink-0 md:border-r flex-col ${showDetailPaneOnMobile ? 'hidden md:flex' : 'flex'}`}>
        <div className="flex items-center gap-2 p-2 border-b">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search..."
            className="flex-1 px-2 py-1 border rounded bg-background"
          />
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="p-1.5 border rounded hover:bg-muted text-muted-foreground cursor-pointer"
              title="Refresh"
              aria-label="Refresh"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={() => handleDelete(checked)}
              disabled={!checked.length}
              className="p-1.5 border rounded hover:bg-muted text-muted-foreground disabled:opacity-40 cursor-pointer"
              title="Delete selected"
              aria-label="Delete selected"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <ul className="flex-1 overflow-y-auto">
          {visible.length === 0 && <li className="p-4 text-muted-foreground">No messages</li>}
          {visible.map((m) => {
            const isUnread = m.seen === false;
            return (
              <li
                key={`${m.direction}-${m.folder || ''}-${m.id}`}
                onClick={() => selectMessage(m)}
                className={`flex gap-2 px-3 py-2 border-b cursor-pointer hover:bg-muted/50 ${
                  selectedId === m.id ? 'bg-muted' : ''
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked.includes(m.id)}
                  onChange={() => toggleCheck(m.id)}
                  onClick={(e) => e.stopPropagation()}
                  className="mt-1"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between gap-2 items-center">
                    <span className={`truncate flex items-center gap-1.5 ${isUnread ? 'font-bold' : 'font-medium'}`}>
                      {isUnread && <span className="inline-block w-2 h-2 rounded-full bg-sky-500 shrink-0" />}
                      <span className="truncate">{m.direction === 'outbound' ? `To: ${m.to || ''}` : m.from}</span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatDate(m.createdAt)}</span>
                  </div>
                  <div className={`truncate ${isUnread ? 'font-semibold' : ''}`}>{m.subject}</div>
                  <div className="truncate text-xs text-muted-foreground">{m.preview}</div>
                  {m.pipeline_stage && m.direction !== 'outbound' && (
                    <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-muted text-[10px]">
                      {m.pipeline_stage}{m.fit_score ? ` • fit ${m.fit_score}` : ''}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Detail or Compose */}
      <section className={`flex-1 flex-col min-w-0 ${showDetailPaneOnMobile ? 'flex' : 'hidden md:flex'}`}>
        {composeOpen ? (
          <form onSubmit={handleComposeSubmit} className="flex-1 flex flex-col min-h-0">
            <header className="px-4 py-3 border-b flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => onCloseCompose?.()}
                  className="md:hidden inline-flex items-center gap-1 text-xs font-medium text-primary cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <h2 className="text-base font-semibold truncate">New Message</h2>
              </div>
              <button
                type="button"
                onClick={() => onCloseCompose?.()}
                className="p-1 rounded hover:bg-muted text-muted-foreground cursor-pointer"
                aria-label="Close compose"
              >
                <X className="w-4 h-4" />
              </button>
            </header>

            <div className="p-4 space-y-2.5 flex-1 overflow-y-auto">
              {composeError && (
                <div role="alert" className="p-2 rounded border border-destructive/50 text-destructive text-xs">
                  {composeError}
                </div>
              )}
              {composeFromOptions.length > 0 ? (
                <label className="flex items-center gap-2 text-xs">
                  <span className="w-16 shrink-0 text-muted-foreground">From</span>
                  <select
                    value={composeFrom}
                    onChange={(e) => setComposeFrom(e.target.value)}
                    className="flex-1 px-2 py-1.5 border rounded bg-background text-sm font-mono"
                  >
                    {composeFromOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                composeFromLabel && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="w-16 shrink-0">From</span>
                    <span className="font-mono text-foreground truncate">{composeFromLabel}</span>
                  </div>
                )
              )}
              <label className="flex items-center gap-2 text-xs">
                <span className="w-16 shrink-0 text-muted-foreground">To *</span>
                <input
                  type="text"
                  required
                  value={composeTo}
                  onChange={(e) => setComposeTo(e.target.value)}
                  placeholder="recipient@example.com (comma-separated for multiple)"
                  className="flex-1 px-2 py-1.5 border rounded bg-background text-sm"
                />
              </label>
              <label className="flex items-center gap-2 text-xs">
                <span className="w-16 shrink-0 text-muted-foreground">Cc</span>
                <input
                  type="text"
                  value={composeCc}
                  onChange={(e) => setComposeCc(e.target.value)}
                  placeholder="optional@example.com"
                  className="flex-1 px-2 py-1.5 border rounded bg-background text-sm"
                />
              </label>
              <label className="flex items-center gap-2 text-xs">
                <span className="w-16 shrink-0 text-muted-foreground">Subject</span>
                <input
                  type="text"
                  value={composeSubject}
                  onChange={(e) => setComposeSubject(e.target.value)}
                  placeholder="Subject"
                  className="flex-1 px-2 py-1.5 border rounded bg-background text-sm"
                />
              </label>
              <textarea
                value={composeText}
                onChange={(e) => setComposeText(e.target.value)}
                placeholder="Write your message..."
                rows={12}
                required
                className="w-full px-2.5 py-2 border rounded bg-background text-sm"
              />
            </div>

            <footer className="px-4 py-3 border-t flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => onCloseCompose?.()}
                className="px-3 py-1.5 border rounded hover:bg-muted cursor-pointer text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={composeSending || !composeTo.trim() || !composeText.trim()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-primary text-primary-foreground disabled:opacity-50 cursor-pointer text-xs font-medium"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{composeSending ? 'Sending...' : 'Send Email'}</span>
              </button>
            </footer>
          </form>
        ) : !selected ? (
          <div className="m-auto text-muted-foreground">Select a message</div>
        ) : (
          <>
            <header className="p-4 border-b space-y-1">
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="md:hidden inline-flex items-center gap-1 text-xs font-medium text-primary mb-2 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to messages</span>
              </button>
              <h2 className="text-base font-semibold">{selected.subject}</h2>
              <div className="text-xs text-muted-foreground">
                From: {selected.from} {selected.to && <>• To: {String(selected.to)}</>} •{' '}
                {selected.createdAt && new Date(selected.createdAt).toLocaleString()}
              </div>
              {(selected.company || selected.rate || selected.contract_type) && (
                <div className="text-xs">
                  {[selected.company, selected.contract_type, selected.rate].filter(Boolean).join(' • ')}
                </div>
              )}
              <div className="flex gap-2 pt-2 flex-wrap">
                {onMoveToStage && stageFolders.length > 0 && selected.direction !== 'outbound' && (
                  <select
                    value={selected.pipeline_stage || ''}
                    onChange={(e) => e.target.value && onMoveToStage(selected.id, e.target.value)}
                    className="px-2 py-1 border rounded bg-background"
                  >
                    <option value="">Move to stage...</option>
                    {stageFolders.map((f) => (
                      <option key={f.id} value={f.stage}>{f.label}</option>
                    ))}
                  </select>
                )}
                {onToggleRead && (
                  <button
                    type="button"
                    onClick={() => onToggleRead(selected)}
                    className="inline-flex items-center gap-1 px-2 py-1 border rounded hover:bg-muted cursor-pointer"
                  >
                    {selected.seen === false ? (
                      <>
                        <MailOpen className="w-3.5 h-3.5" />
                        <span>Mark read</span>
                      </>
                    ) : (
                      <>
                        <Mail className="w-3.5 h-3.5" />
                        <span>Mark unread</span>
                      </>
                    )}
                  </button>
                )}
                {onDelete && (
                  <button onClick={() => handleDelete([selected.id])} className="px-2 py-1 border rounded hover:bg-muted cursor-pointer">
                    Delete
                  </button>
                )}
              </div>
            </header>
            {selected.attachments?.length > 0 && (
              <div className="px-4 py-2 border-b text-xs text-muted-foreground flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{selected.attachments.map((a) => a.filename).filter(Boolean).join(', ')}</span>
              </div>
            )}
            {selected.html ? (
              <iframe
                title="Email content"
                sandbox=""
                srcDoc={selected.html}
                className="flex-1 w-full bg-white border-0"
              />
            ) : (
              <div className="flex-1 overflow-y-auto p-4 whitespace-pre-wrap">
                {selected.detailLoaded === false ? 'Loading message…' : selected.body || selected.preview || '(no content)'}
              </div>
            )}
            {onReply && selected.direction !== 'outbound' && (
              <footer className="p-3 border-t space-y-2">
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`Reply to ${selected.from}...`}
                  rows={4}
                  className="w-full px-2 py-1 border rounded bg-background"
                />
                <button
                  onClick={handleReply}
                  disabled={sending || !replyText.trim()}
                  className="px-3 py-1.5 rounded bg-primary text-primary-foreground disabled:opacity-50 cursor-pointer"
                >
                  {sending ? 'Sending...' : 'Send reply'}
                </button>
              </footer>
            )}
          </>
        )}
      </section>
    </div>
  );
}

export default UnifiedInbox;
