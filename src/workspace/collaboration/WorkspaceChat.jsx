import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Avatar, AvatarFallback } from '@/shared/ui/avatar';
import { Send, Users, RefreshCw, AlertCircle, MessageSquare } from 'lucide-react';
import { cn } from '@/shared/lib/utils';
import { useAuth } from '@/shared/contexts/AuthContext';
import {
  getWorkspaceMessages,
  sendMessage,
  subscribeToMessages,
  unsubscribeFromMessages,
  getWorkspaceMembers,
  resolveWorkspaceFromRoute,
} from '@/workspace/services/workspaceService';
import { getSpokeEntity } from '@/shared/lib/spokeEntitiesClient';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getInitials(name) {
  if (!name) return 'TM';
  const parts = String(name).trim().split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return String(name).slice(0, 2).toUpperCase() || 'TM';
}

function formatChannelName(raw) {
  const s = String(raw || 'general').trim();
  if (!s) return 'General';
  return s
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const WorkspaceChat = ({ className, workspaceId: propWorkspaceId }) => {
  const { user } = useAuth();
  const currentUserId = user?.id || null;
  const effectiveWorkspaceId = String(propWorkspaceId || 'general').trim() || 'general';

  const [messages, setMessages] = useState([]);
  const [members, setMembers] = useState([]);
  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [resolvedWs, setResolvedWs] = useState(null);
  const messagesEndRef = useRef(null);
  const channelRef = useRef(null);

  // Resolve workspace entity from UUID, route, or slug — with deterministic channel fallback
  useEffect(() => {
    let alive = true;
    setResolvedWs(null);
    setMessages([]);
    setMembers([]);
    setError('');
    setLoading(true);

    async function resolve() {
      const fallbackSlug = effectiveWorkspaceId.toLowerCase();
      const fallbackChannel = {
        id: fallbackSlug,
        slug: fallbackSlug,
        name: formatChannelName(fallbackSlug),
      };

      if (!currentUserId) {
        if (alive) {
          setResolvedWs(fallbackChannel);
          setLoading(false);
        }
        return;
      }

      if (UUID_RE.test(effectiveWorkspaceId)) {
        const byId = await getSpokeEntity('workspace', { id: effectiveWorkspaceId }).catch(() => null);
        if (alive) {
          setResolvedWs(
            byId || { id: effectiveWorkspaceId, slug: effectiveWorkspaceId, name: 'Workspace' }
          );
        }
        return;
      }

      const routePath = `/collaboration/${effectiveWorkspaceId}`;
      let ws = await resolveWorkspaceFromRoute(routePath).catch(() => null);
      if (!ws) {
        ws = await getSpokeEntity('workspace', { slug: effectiveWorkspaceId }).catch(() => null);
      }

      if (alive) {
        setResolvedWs(ws || fallbackChannel);
      }
    }

    void resolve();
    return () => {
      alive = false;
    };
  }, [effectiveWorkspaceId, currentUserId]);

  // Load messages and members once workspace is resolved
  const loadData = useCallback(async () => {
    if (!resolvedWs?.id) return;
    if (!currentUserId) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError('');
      const [msgs, mems] = await Promise.all([
        getWorkspaceMessages(resolvedWs.id),
        getWorkspaceMembers(resolvedWs.id).catch(() => []),
      ]);
      setMessages(Array.isArray(msgs) ? msgs : []);
      setMembers(Array.isArray(mems) ? mems : []);
    } catch (err) {
      console.error('Error loading workspace chat:', err);
      setError(err?.message || 'Unable to load Team Chat messages.');
    } finally {
      setLoading(false);
    }
  }, [resolvedWs?.id, currentUserId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Subscribe to new messages via polling
  useEffect(() => {
    if (!resolvedWs?.id || !currentUserId) return;

    const channel = subscribeToMessages(resolvedWs.id, (newMessage) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === newMessage.id)) return prev;
        return [...prev, newMessage];
      });
    });
    channelRef.current = channel;

    return () => {
      unsubscribeFromMessages(channelRef.current);
      channelRef.current = null;
    };
  }, [resolvedWs?.id, currentUserId]);

  // Auto-scroll to bottom when messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e) => {
    e.preventDefault();
    const content = inputValue.trim();
    if (!content || !resolvedWs?.id || !currentUserId || sending) return;

    setInputValue('');
    setSending(true);
    setError('');

    try {
      const saved = await sendMessage(resolvedWs.id, content, 'text', {
        workspaceSlug: resolvedWs.slug || undefined,
      });
      if (saved) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === saved.id)) return prev;
          return [...prev, saved];
        });
      }
    } catch (err) {
      console.error('Error sending message:', err);
      setInputValue(content);
      setError(err?.message || 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const getSenderName = (msg) => {
    if (msg.sender_id && msg.sender_id === currentUserId) return 'Me';
    if (msg.sender_name) return msg.sender_name;
    const member = members.find((m) => m.user_id && m.user_id === msg.sender_id);
    if (member?.contact?.name) return member.contact.name;
    if (msg.sender_email) return msg.sender_email.split('@')[0];
    return 'Team member';
  };

  const activeMembers = members.filter((m) => m.status === 'active');
  const wsName = resolvedWs?.name || formatChannelName(effectiveWorkspaceId);

  return (
    <div
      className={cn('flex flex-col h-full min-h-0', className)}
      style={{
        background: 'var(--bg-surface, #ffffff)',
        color: 'var(--text-primary, inherit)',
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between px-3 py-2.5 border-b shrink-0"
        style={{
          borderColor: 'var(--border)',
          background: 'var(--bg-secondary)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="relative shrink-0">
            <Users className="size-4" style={{ color: 'var(--accent)' }} />
            {activeMembers.length > 0 && (
              <span className="absolute -top-1 -right-1 flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
            )}
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold text-xs leading-tight truncate">
              {wsName} Chat
            </h3>
            <p className="text-[10px] truncate" style={{ color: 'var(--text-muted)' }}>
              {members.length > 0
                ? `${members.length} member${members.length !== 1 ? 's' : ''}${activeMembers.length > 0 ? ` · ${activeMembers.length} active` : ''}`
                : `${messages.length} message${messages.length !== 1 ? 's' : ''}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading || !currentUserId}
          className="p-1.5 rounded hover:opacity-80 cursor-pointer disabled:opacity-40"
          style={{ color: 'var(--text-muted)' }}
          title="Refresh messages"
          aria-label="Refresh Team Chat"
        >
          <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
        </button>
      </div>

      {/* Members Bar */}
      {members.length > 0 && (
        <div
          className="flex items-center gap-1.5 px-3 py-2 border-b shrink-0"
          style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}
        >
          {members.slice(0, 6).map((member) => (
            <Avatar key={member.id} className="h-6 w-6" title={member.contact?.name || 'Member'}>
              <AvatarFallback
                className={cn(
                  'text-[10px] font-medium',
                  member.status === 'active'
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : 'bg-slate-500/15 text-slate-400'
                )}
              >
                {getInitials(member.contact?.name)}
              </AvatarFallback>
            </Avatar>
          ))}
          {members.length > 6 && (
            <span className="text-[10px] ml-1" style={{ color: 'var(--text-muted)' }}>
              +{members.length - 6}
            </span>
          )}
        </div>
      )}

      {/* Error banner */}
      {error && (
        <div
          className="px-3 py-2 text-xs flex items-center justify-between gap-2 border-b shrink-0"
          style={{
            background: 'rgba(239, 68, 68, 0.1)',
            borderColor: 'rgba(239, 68, 68, 0.3)',
            color: '#f87171',
          }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertCircle className="size-3.5 shrink-0" />
            <span className="truncate">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="text-[11px] font-medium underline shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3">
        <div className="space-y-3">
          {!currentUserId ? (
            <div className="text-center py-10 px-4 space-y-2" style={{ color: 'var(--text-muted)' }}>
              <MessageSquare className="size-7 mx-auto opacity-50" />
              <p className="text-xs">Sign in to view and send Team Chat messages.</p>
            </div>
          ) : loading ? (
            <div className="text-center text-xs py-8" style={{ color: 'var(--text-muted)' }}>
              Loading messages...
            </div>
          ) : messages.length === 0 ? (
            <div className="text-center py-10 px-4 space-y-2" style={{ color: 'var(--text-muted)' }}>
              <MessageSquare className="size-7 mx-auto opacity-40" />
              <p className="text-xs">No messages yet in {wsName}. Start the conversation!</p>
            </div>
          ) : (
            messages.map((msg) => {
              const isMe = Boolean(currentUserId && msg.sender_id === currentUserId);
              const isSystem = msg.message_type === 'system';
              const senderName = getSenderName(msg);
              const timestamp = msg.created_at
                ? new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : '';

              return (
                <div
                  key={msg.id}
                  className={cn(
                    'flex gap-2 max-w-[90%]',
                    isMe ? 'ml-auto flex-row-reverse' : '',
                    isSystem ? 'max-w-full w-full' : ''
                  )}
                >
                  {!isMe && !isSystem && (
                    <Avatar className="h-6 w-6 mt-1 shrink-0">
                      <AvatarFallback
                        className="text-[10px]"
                        style={{ background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}
                      >
                        {getInitials(senderName)}
                      </AvatarFallback>
                    </Avatar>
                  )}

                  <div
                    className={cn(
                      'flex flex-col min-w-0',
                      isMe ? 'items-end' : 'items-start',
                      isSystem ? 'w-full items-center' : ''
                    )}
                  >
                    {isSystem ? (
                      <div className="flex items-center gap-2 my-2 w-full">
                        <div className="h-px flex-1" style={{ background: 'var(--border)' }} />
                        <span
                          className="text-[10px] font-mono px-2 tracking-wide"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {msg.content}
                        </span>
                        <div className="h-px flex-1" style={{ background: 'var(--border)' }} />
                      </div>
                    ) : (
                      <>
                        {!isMe && (
                          <span className="text-[10px] ml-1 mb-0.5" style={{ color: 'var(--text-muted)' }}>
                            {senderName}
                          </span>
                        )}
                        <div
                          className={cn(
                            'px-3 py-2 rounded-2xl text-xs whitespace-pre-wrap break-words',
                            isMe ? 'rounded-br-none' : 'rounded-bl-none'
                          )}
                          style={
                            isMe
                              ? { background: 'var(--accent)', color: '#ffffff' }
                              : {
                                  background: 'var(--bg-secondary)',
                                  color: 'var(--text-primary)',
                                  border: '1px solid var(--border)',
                                }
                          }
                        >
                          {msg.content}
                        </div>
                        {timestamp && (
                          <span className="text-[10px] mt-0.5 px-1" style={{ color: 'var(--text-muted)' }}>
                            {timestamp}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Input */}
      <div
        className="p-3 border-t shrink-0"
        style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
      >
        <form onSubmit={handleSend} className="flex gap-2">
          <Input
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder={currentUserId ? `Message ${wsName}...` : 'Sign in to chat...'}
            className="h-9 text-xs"
            style={{
              background: 'var(--bg-surface)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
            disabled={!resolvedWs || !currentUserId || sending}
          />
          <Button
            type="submit"
            size="icon"
            className="h-9 w-9 shrink-0 cursor-pointer"
            style={{ background: 'var(--accent)', color: '#ffffff' }}
            disabled={!resolvedWs || !currentUserId || !inputValue.trim() || sending}
            title="Send message"
            aria-label="Send message"
          >
            <Send className="size-4" />
          </Button>
        </form>
      </div>
    </div>
  );
};

export default WorkspaceChat;
