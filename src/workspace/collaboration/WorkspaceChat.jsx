import React, { useState, useRef, useEffect, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Avatar, AvatarFallback } from '@/shared/ui/avatar';
import {
  Send,
  Users,
  RefreshCw,
  AlertCircle,
  MessageSquare,
  Bot,
  Sparkles,
  ThumbsUp,
  ThumbsDown,
} from 'lucide-react';
import { cn } from '@/shared/lib/utils';
import { useAuth } from '@/shared/contexts/AuthContext';
import { supabase } from '@/shared/lib/supabase';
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

const WorkspaceChat = ({
  className,
  workspaceId: propWorkspaceId,
  botName = 'Advisor',
  getAuthToken,
}) => {
  const { user } = useAuth();
  const currentUserId = user?.id || null;
  const effectiveWorkspaceId = String(propWorkspaceId || 'general').trim() || 'general';
  const cleanBotName =
    String(botName || '').trim().toLowerCase() === 'advirsor'
      ? 'Advisor'
      : String(botName || '').trim() || 'Advisor';

  const [messages, setMessages] = useState([]);
  const [members, setMembers] = useState([]);
  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [advisorReplying, setAdvisorReplying] = useState(false);
  const [error, setError] = useState('');
  const [resolvedWs, setResolvedWs] = useState(null);
  const messagesEndRef = useRef(null);
  const channelRef = useRef(null);
  const inputRef = useRef(null);

  // Resolve workspace entity from UUID, route, or slug — with immediate deterministic channel fallback
  useEffect(() => {
    let alive = true;
    const fallbackSlug = effectiveWorkspaceId.toLowerCase();
    const fallbackChannel = {
      id: fallbackSlug,
      slug: fallbackSlug,
      name: formatChannelName(fallbackSlug),
    };
    setResolvedWs(fallbackChannel);
    setMessages([]);
    setMembers([]);
    setError('');
    setLoading(Boolean(currentUserId));

    async function resolve() {
      if (!currentUserId) {
        if (alive) {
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

      if (alive && ws) {
        setResolvedWs(ws);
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
  }, [messages.length, advisorReplying]);

  // Refresh immediately when Advisor shares feedback into Team Chat
  useEffect(() => {
    if (typeof window === 'undefined' || !resolvedWs?.id) return undefined;
    const onUpdated = (e) => {
      const targetSlug = String(e?.detail?.workspaceSlug || '').trim().toLowerCase();
      const mySlug = String(resolvedWs?.slug || effectiveWorkspaceId).trim().toLowerCase();
      if (!targetSlug || targetSlug === mySlug) {
        void loadData();
      }
    };
    window.addEventListener('synolic:workspace-chat-updated', onUpdated);
    return () => window.removeEventListener('synolic:workspace-chat-updated', onUpdated);
  }, [resolvedWs?.id, resolvedWs?.slug, effectiveWorkspaceId, loadData]);

  const insertAdvisorMention = () => {
    const tag = `@${cleanBotName} `;
    setInputValue((prev) => {
      if (new RegExp(`@${cleanBotName}\\b`, 'i').test(prev)) return prev;
      return prev ? `${tag}${prev}` : tag;
    });
    inputRef.current?.focus();
  };

  const resolveBearerToken = async () => {
    if (getAuthToken) {
      const t = await getAuthToken();
      if (t) return t;
    }
    try {
      const { data } = await supabase.auth.getSession();
      return data?.session?.access_token || '';
    } catch {
      return '';
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const content = inputValue.trim();
    if (!content || !resolvedWs?.id || !currentUserId || sending) return;

    const wsSlug = String(resolvedWs.slug || effectiveWorkspaceId).trim().toLowerCase();
    const mentionRegex = new RegExp(`@(advisor|${cleanBotName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\b`, 'i');
    const shouldInvokeAdvisor = mentionRegex.test(content);

    setInputValue('');
    setSending(true);
    setError('');

    try {
      const saved = await sendMessage(resolvedWs.id, content, 'text', {
        workspaceSlug: wsSlug || undefined,
      });
      if (saved) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === saved.id)) return prev;
          return [...prev, saved];
        });
      }

      if (shouldInvokeAdvisor) {
        const promptText = content.replace(mentionRegex, '').replace(/^[:,.\s]+/, '').trim() || content;
        setAdvisorReplying(true);
        try {
          const token = await resolveBearerToken();
          const headers = { 'Content-Type': 'application/json' };
          if (token) headers.Authorization = `Bearer ${token}`;

          const recentContext = [...messages.slice(-6)]
            .filter((m) => m && m.content)
            .map((m) => ({
              role: m.sender_id === 'ai-advisor' || m.message_type === 'advisor_reply' ? 'assistant' : 'user',
              content:
                m.sender_id === 'ai-advisor' || m.message_type === 'advisor_reply'
                  ? String(m.content)
                  : `${m.sender_name || 'Member'}: ${String(m.content)}`,
            }));
          recentContext.push({ role: 'user', content: promptText });

          const aiRes = await fetch(`/api/ai/chat?workspace=${encodeURIComponent(wsSlug)}`, {
            method: 'POST',
            credentials: 'omit',
            headers,
            body: JSON.stringify({
              appSlug: 'cloudbaud',
              workspaceSlug: wsSlug,
              contextLabel: resolvedWs.name || wsSlug,
              messages: recentContext,
            }),
          });
          const aiJson = await aiRes.json().catch(() => ({}));
          if (!aiRes.ok || aiJson?.ok === false) {
            throw new Error(aiJson?.error || `${cleanBotName} error (HTTP ${aiRes.status})`);
          }
          const replyText = String(aiJson.reply || '').trim();
          if (replyText) {
            const botSaved = await sendMessage(resolvedWs.id, replyText, 'advisor_reply', {
              workspaceSlug: wsSlug || undefined,
              senderId: 'ai-advisor',
              senderName: aiJson.botName || cleanBotName,
              senderEmail: 'advisor@cloudbaud.com',
              meta: {
                model: aiJson.model || 'gemini-flash-latest',
                provider: aiJson.provider || 'gemini',
                triggeredBy: user?.email || null,
              },
            });
            if (botSaved) {
              setMessages((prev) => {
                if (prev.some((m) => m.id === botSaved.id)) return prev;
                return [...prev, botSaved];
              });
            }
          }
        } catch (aiErr) {
          setError(aiErr?.message || `Unable to reach ${cleanBotName}.`);
        } finally {
          setAdvisorReplying(false);
        }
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
              const isAdvisorReply = msg.message_type === 'advisor_reply' || msg.sender_id === 'ai-advisor';
              const isAdvisorFeedback = msg.message_type === 'advisor_feedback';
              const isMe = Boolean(!isAdvisorReply && currentUserId && msg.sender_id === currentUserId);
              const isSystem = msg.message_type === 'system';
              const senderName = isAdvisorReply ? (msg.sender_name || cleanBotName) : getSenderName(msg);
              const timestamp = msg.created_at
                ? new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : '';
              const meta = msg.meta && typeof msg.meta === 'object' ? msg.meta : {};

              return (
                <div
                  key={msg.id}
                  className={cn(
                    'flex gap-2 max-w-[92%]',
                    isMe ? 'ml-auto flex-row-reverse' : '',
                    isSystem ? 'max-w-full w-full' : ''
                  )}
                >
                  {!isMe && !isSystem && (
                    isAdvisorReply ? (
                      <div
                        className="h-6 w-6 mt-1 rounded-full shrink-0 flex items-center justify-center border"
                        style={{
                          background: 'var(--accent-soft)',
                          borderColor: 'color-mix(in srgb, var(--accent) 40%, transparent)',
                          color: 'var(--accent)',
                        }}
                      >
                        <Bot className="w-3.5 h-3.5" />
                      </div>
                    ) : (
                      <Avatar className="h-6 w-6 mt-1 shrink-0">
                        <AvatarFallback
                          className="text-[10px]"
                          style={{ background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}
                        >
                          {getInitials(senderName)}
                        </AvatarFallback>
                      </Avatar>
                    )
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
                    ) : isAdvisorFeedback ? (
                      <>
                        {!isMe && (
                          <span className="text-[10px] ml-1 mb-0.5" style={{ color: 'var(--text-muted)' }}>
                            {senderName}
                          </span>
                        )}
                        <div
                          className="px-3 py-2 rounded-xl text-xs border space-y-1.5 max-w-full"
                          style={{
                            background: 'var(--bg-secondary)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {meta.rating === 'up' && (
                              <span
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold"
                                style={{ backgroundColor: 'rgba(16, 185, 129, 0.14)', color: '#10b981' }}
                              >
                                <ThumbsUp className="w-2.5 h-2.5" />
                                Helpful
                              </span>
                            )}
                            {meta.rating === 'down' && (
                              <span
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold"
                                style={{ backgroundColor: 'rgba(245, 158, 11, 0.14)', color: '#f59e0b' }}
                              >
                                <ThumbsDown className="w-2.5 h-2.5" />
                                Needs tweak
                              </span>
                            )}
                            <span
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium"
                              style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                            >
                              <Sparkles className="w-2.5 h-2.5" />
                              Advisor Feedback
                            </span>
                          </div>

                          <div className="whitespace-pre-wrap break-words font-medium">
                            {meta.note || msg.content}
                          </div>

                          {(meta.question || meta.answerExcerpt) && (
                            <details
                              className="rounded-lg border px-2 py-1.5 text-[11px]"
                              style={{
                                borderColor: 'var(--border)',
                                background: 'var(--bg-surface)',
                                color: 'var(--text-muted)',
                              }}
                              open
                            >
                              <summary className="cursor-pointer font-mono text-[10px] select-none">
                                Quoted {cleanBotName} exchange
                              </summary>
                              <div className="mt-1 space-y-1">
                                {meta.question && (
                                  <div>
                                    <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                                      Q:{' '}
                                    </span>
                                    <span>{meta.question}</span>
                                  </div>
                                )}
                                {meta.answerExcerpt && (
                                  <div className="whitespace-pre-wrap break-words">
                                    <span className="font-semibold" style={{ color: 'var(--accent)' }}>
                                      {cleanBotName}:{' '}
                                    </span>
                                    <span>{meta.answerExcerpt}</span>
                                  </div>
                                )}
                              </div>
                            </details>
                          )}
                        </div>
                        {timestamp && (
                          <span className="text-[10px] mt-0.5 px-1" style={{ color: 'var(--text-muted)' }}>
                            {timestamp}
                          </span>
                        )}
                      </>
                    ) : isAdvisorReply ? (
                      <>
                        <span className="text-[10px] ml-1 mb-0.5 font-mono" style={{ color: 'var(--accent)' }}>
                          {senderName} · {meta.provider === 'gemini' ? 'Gemini Flash' : meta.model || 'AI'}
                        </span>
                        <div
                          className="px-3 py-2 rounded-2xl rounded-bl-none text-xs border space-y-1.5 [&_h1]:text-xs [&_h1]:font-bold [&_h2]:text-xs [&_h2]:font-bold [&_h3]:text-xs [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:pl-4 [&_ul]:space-y-0.5 [&_ol]:list-decimal [&_ol]:pl-4 [&_ol]:space-y-0.5 [&_strong]:font-semibold [&_code]:font-mono [&_code]:text-[11px] [&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded [&_code]:bg-black/10 dark:[&_code]:bg-white/10"
                          style={{
                            background: 'var(--bg-secondary)',
                            color: 'var(--text-primary)',
                            borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
                          }}
                        >
                          <ReactMarkdown>{msg.content}</ReactMarkdown>
                        </div>
                        {timestamp && (
                          <span className="text-[10px] mt-0.5 px-1" style={{ color: 'var(--text-muted)' }}>
                            {timestamp}
                          </span>
                        )}
                      </>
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
          {advisorReplying && (
            <div className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <Bot className="w-3.5 h-3.5 animate-pulse" style={{ color: 'var(--accent)' }} />
              <span>{cleanBotName} is replying...</span>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Input */}
      <div
        className="p-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] border-t shrink-0 space-y-1.5"
        style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
      >
        {currentUserId && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={insertAdvisorMention}
              disabled={!resolvedWs || sending || advisorReplying}
              className="px-2 py-0.5 rounded-full border text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer hover:opacity-90 disabled:opacity-45"
              style={{
                borderColor: 'color-mix(in srgb, var(--accent) 40%, transparent)',
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
              }}
              title={`Tag @${cleanBotName} to ask AI directly inside Team Chat`}
            >
              <Sparkles className="w-2.5 h-2.5" />
              <span>@{cleanBotName}</span>
            </button>
            <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              Ask AI inline inside Team Chat
            </span>
          </div>
        )}
        <form onSubmit={handleSend} className="flex gap-2">
          <Input
            ref={inputRef}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder={
              currentUserId
                ? `Message ${wsName}... (type @${cleanBotName} to ask AI here)`
                : 'Sign in to chat...'
            }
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
