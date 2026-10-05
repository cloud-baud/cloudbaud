import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';

export interface FolderDef { 
  id: string; 
  label: string; 
  icon?: string; 
  count?: number; 
  color?: string; 
  stage?: string; 
  parentId?: string;  // set at runtime by consuming app - NOT in core
  isGroup?: boolean;
}

export interface InboxMessage {
  id: string; from: string; to: string | string[]; subject: string; preview?: string;
  body?: string; bodyHtml?: string; text?: string; createdAt?: string; folderId?: string;
  html?: string; direction?: string;
  pipeline_stage?: string; status?: string; reference_id?: string; fit_score?: number;
  company?: string; role?: string; contract_type?: string; rate?: string;
}

export interface UnifiedInboxProps {
  tenant: string; domain: string; folders?: FolderDef[]; messages: InboxMessage[];
  title?: string; 
  onReply?: (msg: InboxMessage, text: string) => Promise<void>;
  onDelete?: (ids: string[]) => Promise<void>;
  onMoveToStage?: (id: string, stage: string) => Promise<void>;
  onRefresh?: () => void;
}

// CORE DEFAULT: Generic only. Custom folders like Prospects/Qualify MUST be passed via props at runtime.
const CORE_FOLDERS: FolderDef[] = [
  { id: 'all', label: 'All', icon: '📧' },
  { id: 'inbox', label: 'Inbox', icon: '📥', isGroup: true },
  { id: 'inbox_general', label: 'General', icon: '📥', parentId: 'inbox' },
  { id: 'sent', label: 'Sent', icon: '📤' },
  { id: 'rejected', label: 'Rejected', icon: '❌' },
  { id: 'deleted', label: 'Deleted', icon: '🗑️' },
];

function isHtml(str: string) {
  if (!str) return false;
  return /<\/?[a-z][\s\S]*>/i.test(str) && (str.includes('<html') || str.includes('<div') || str.includes('<body') || str.includes('<!DOCTYPE') || str.includes('<table') || str.includes('<p>') || str.includes('<a '));
}

export function UnifiedInbox({ tenant, domain, folders, messages, title, onReply, onDelete, onMoveToStage, onRefresh }: UnifiedInboxProps) {
  const baseFolders = folders && folders.length ? folders : CORE_FOLDERS;
  
  // CORE is agnostic: uses only message.folderId set by consuming app at runtime.
  // No pipeline_stage interpretation here.
  const getFolderId = (m: any) => {
    if (m.folderId) return m.folderId;
    return m.direction === 'outbound' ? 'sent' : 'inbox_general';
  };

  const childMap = useMemo(() => {
    const map: Record<string, string[]> = {};
    baseFolders.forEach(f => {
      if (f.parentId) {
        if (!map[f.parentId]) map[f.parentId] = [];
        map[f.parentId].push(f.id);
      }
    });
    return map;
  }, [baseFolders]);

  const displayFolders = useMemo(() => {
    return baseFolders.map(f => {
      if (f.id === 'all') return { ...f, count: messages.length };
      if (f.isGroup) {
        const children = childMap[f.id] || [];
        const inboundCount = f.id === 'inbox' 
          ? messages.filter(m => {
              const fid = getFolderId(m);
              return fid !== 'sent' && fid !== 'rejected' && fid !== 'deleted' && (fid === 'inbox_general' || children.includes(fid) || f.id === 'inbox' && fid.startsWith('inbox') || children.length===0);
            }).length 
          : messages.filter(m => children.includes(getFolderId(m))).length;
        return { ...f, count: inboundCount };
      }
      return { ...f, count: messages.filter(m => getFolderId(m) === f.id).length };
    });
  }, [baseFolders, messages, childMap]);

  const [selectedFolder, setSelectedFolder] = useState('inbox');
  const [selectedId, setSelectedId] = useState(messages[0]?.id || '');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [replyText, setReplyText] = useState('');
  const [fullBody, setFullBody] = useState<string | null>(null);
  const [loadingBody, setLoadingBody] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set(['inbox']));

  const [foldersWidth, setFoldersWidth] = useState(() => {
    try { const saved = localStorage.getItem('inbox-folders-width'); return saved ? parseInt(saved) : 280; } catch { return 280; }
  });
  const [listWidth, setListWidth] = useState(() => {
    try { const saved = localStorage.getItem('inbox-list-width'); return saved ? parseInt(saved) : 420; } catch { return 420; }
  });

  const [dragging, setDragging] = useState<'folders' | 'list' | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => { try { localStorage.setItem('inbox-folders-width', String(foldersWidth)); } catch {} }, [foldersWidth]);
  useEffect(() => { try { localStorage.setItem('inbox-list-width', String(listWidth)); } catch {} }, [listWidth]);

  useEffect(() => {
    if (!selectedId && messages.length) setSelectedId(messages[0].id);
  }, [messages, selectedId]);

  const filtered = useMemo(() => {
    if (selectedFolder === 'all') return messages;
    if (childMap[selectedFolder]) {
      const children = childMap[selectedFolder];
      return messages.filter(m => children.includes(getFolderId(m)) || (selectedFolder==='inbox' && getFolderId(m)==='inbox_general'));
    }
    return messages.filter(m => getFolderId(m) === selectedFolder);
  }, [messages, selectedFolder, childMap]);

  useEffect(() => {
    if (filtered.length && !filtered.find(m => m.id === selectedId)) {
      setSelectedId(filtered[0].id);
    }
  }, [selectedFolder, filtered]);

  const selected = useMemo(() => messages.find(m => m.id === selectedId) || filtered[0], [messages, selectedId, filtered]);

  useEffect(() => {
    if (!selected) return;
    const currentBody = (selected as any).bodyHtml || selected.body || selected.text || '';
    const needsFetch = !currentBody || currentBody.length < 200 || (currentBody === selected.preview);
    if (needsFetch && selected.id) {
      setLoadingBody(true);
      setFullBody(null);
      const url = (import.meta as any).env?.VITE_SUPABASE_URL;
      const key = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY;
      if (url && key) {
        fetch(`${url}/functions/v1/emails/get`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify({ id: selected.id })
        })
        .then(r => r.json())
        .then(data => {
          const html = data.html || data.body || data.text || '';
          if (html) setFullBody(html);
        })
        .catch(() => {})
        .finally(() => setLoadingBody(false));
      } else {
        setLoadingBody(false);
      }
    }
  }, [selected]);

  const handleMouseDown = useCallback((type: 'folders' | 'list') => (e: React.MouseEvent) => {
    e.preventDefault();
    setDragging(type);
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!dragging || !containerRef.current) return;
      const containerRect = containerRef.current.getBoundingClientRect();
      if (dragging === 'folders') {
        const newWidth = e.clientX - containerRect.left;
        if (newWidth >= 200 && newWidth <= 400) setFoldersWidth(newWidth);
      } else if (dragging === 'list') {
        const newWidth = e.clientX - containerRect.left - foldersWidth - 8;
        if (newWidth >= 280 && newWidth <= 700) setListWidth(newWidth);
      }
    };
    const handleMouseUp = () => setDragging(null);
    if (dragging) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    }
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [dragging, foldersWidth]);

  const rawContent = fullBody || (selected as any)?.bodyHtml || selected?.body || selected?.text || selected?.preview || '';
  const showAsHtml = isHtml(rawContent);

  const handleDelete = async (ids: string[]) => {
    if (!onDelete) return;
    setDeleting(true);
    try { await onDelete(ids); } finally { setDeleting(false); setSelectedIds(new Set()); }
  };

  const toggleGroup = (id: string) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const topLevelFolders = displayFolders.filter(f => !f.parentId);
  const getChildren = (parentId: string) => displayFolders.filter(f => f.parentId === parentId);

  return (
    <div className="flex flex-col h-[calc(100vh-120px)] bg-muted/30">
      <div ref={containerRef} className="flex-1 flex border-t overflow-hidden bg-card min-h-0">
        {/* Folders - indented children under Inbox */}
        <div style={{ width: foldersWidth }} className="shrink-0 border-r bg-muted/20 p-2 overflow-y-auto">
          <div className="text-xs font-semibold text-muted-foreground px-3 py-2 tracking-wider uppercase">MAIL</div>
          {topLevelFolders.map(f => {
            const children = getChildren(f.id);
            const isGroup = f.isGroup || children.length > 0;
            const isExpanded = expandedGroups.has(f.id);
            const isSelected = selectedFolder === f.id;
            
            return (
              <div key={f.id} className="mb-0.5">
                <button
                  onClick={() => {
                    if (isGroup) {
                      if (!isExpanded) setExpandedGroups(prev => new Set([...prev, f.id]));
                      setSelectedFolder(f.id);
                    } else {
                      setSelectedFolder(f.id);
                    }
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium flex justify-between items-center ${isSelected ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    {isGroup && (
                      <span onClick={(e) => { e.stopPropagation(); toggleGroup(f.id); }} className="w-4 h-4 flex items-center justify-center text-xs">
                        {isExpanded ? '▼' : '▶'}
                      </span>
                    )}
                    <span>{f.icon}</span>
                    <span className="truncate">{f.label}</span>
                  </span>
                  <span className={`text-xs ${isSelected ? 'text-primary-foreground/80' : 'text-muted-foreground'}`}>{f.count || 0}</span>
                </button>
                {isGroup && isExpanded && children.length > 0 && (
                  <div className="ml-6 mt-1 border-l-2 border-muted-foreground/20 pl-3 space-y-1">
                    {children.map(child => {
                      const isChildSelected = selectedFolder === child.id;
                      return (
                        <button
                          key={child.id}
                          onClick={() => setSelectedFolder(child.id)}
                          className={`w-full text-left px-3 py-2 rounded-lg text-sm flex justify-between items-center ${isChildSelected ? 'bg-primary/90 text-primary-foreground' : 'hover:bg-muted/70'}`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span className="opacity-70">{child.icon}</span>
                            <span className="truncate">{child.label}</span>
                          </span>
                          <span className={`text-xs ${isChildSelected ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>{child.count || 0}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          <div className="mt-4 px-3 text-[11px] text-muted-foreground/60">
            Custom folders set at runtime by consuming app, not in Synolic.Core
          </div>
        </div>

        <div onMouseDown={handleMouseDown('folders')} className={`w-2 shrink-0 bg-muted/50 hover:bg-primary/20 cursor-col-resize flex items-center justify-center ${dragging === 'folders' ? 'bg-primary/30' : ''}`}>
          <div className="w-0.5 h-8 bg-border" />
        </div>

        {/* List */}
        <div style={{ width: listWidth }} className="shrink-0 border-r overflow-y-auto bg-card flex flex-col">
          <div className="p-3 border-b flex items-center justify-between bg-muted/30">
            <span className="text-sm font-medium">{displayFolders.find(f=>f.id===selectedFolder)?.label} • {filtered.length}</span>
            {selectedIds.size > 0 && <button onClick={() => handleDelete(Array.from(selectedIds))} className="text-xs px-2 py-1 bg-red-50 text-red-600 rounded">Delete {selectedIds.size}</button>}
          </div>
          <div className="flex-1 overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="p-8 text-sm text-muted-foreground text-center">
                No messages in {displayFolders.find(f=>f.id===selectedFolder)?.label}
              </div>
            ) : filtered.map((msg) => (
              <div key={msg.id} className={`flex items-center border-b hover:bg-muted/50 ${selectedId === msg.id ? 'bg-muted border-l-2 border-l-primary' : 'border-l-2 border-l-transparent'}`}>
                <input type="checkbox" checked={selectedIds.has(msg.id)} onChange={(e) => {
                  const next = new Set(selectedIds);
                  if (e.target.checked) next.add(msg.id); else next.delete(msg.id);
                  setSelectedIds(next);
                }} className="ml-3" />
                <button onClick={() => setSelectedId(msg.id)} className="flex-1 text-left p-3 min-w-0">
                  <div className="font-medium text-sm truncate">{msg.company || msg.subject}</div>
                  <div className="text-[13px] text-muted-foreground truncate">{msg.from}</div>
                  <div className="text-xs text-muted-foreground/70 truncate">{msg.preview?.slice(0,80)}</div>
                </button>
              </div>
            ))}
          </div>
        </div>

        <div onMouseDown={handleMouseDown('list')} className={`w-2 shrink-0 bg-muted/50 hover:bg-primary/20 cursor-col-resize ${dragging === 'list' ? 'bg-primary/30' : ''}`} />

        {/* Detail */}
        <div className="flex-1 flex flex-col min-w-0 bg-white">
          {selected ? (
            <>
              <div className="p-4 border-b bg-card">
                <h2 className="font-semibold text-base truncate">{selected.subject}</h2>
                <div className="text-sm text-muted-foreground mt-1">From: {selected.from}</div>
                {loadingBody && <div className="text-sm text-blue-600 mt-1">Loading...</div>}
              </div>
              <div className="flex-1 overflow-auto p-4 text-sm">
                {showAsHtml ? <iframe srcDoc={rawContent} className="w-full h-full border-0" sandbox="allow-same-origin" /> : <div className="whitespace-pre-wrap">{rawContent}</div>}
              </div>
              <div className="border-t p-3 bg-card">
                <textarea value={replyText} onChange={e => setReplyText(e.target.value)} placeholder="Reply..." className="w-full min-h-[80px] border rounded p-2.5 text-sm" />
                <button onClick={async () => { if (onReply) await onReply(selected, replyText); setReplyText(''); }} className="mt-2 bg-primary text-primary-foreground px-4 py-2 rounded text-sm">Reply</button>
              </div>
            </>
          ) : (
            <div className="flex-1 grid place-items-center text-sm text-muted-foreground">Select a message</div>
          )}
        </div>
      </div>
    </div>
  );
}
export default UnifiedInbox;
