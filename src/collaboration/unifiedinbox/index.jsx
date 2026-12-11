import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { UnifiedInbox } from './UnifiedInbox';
import { supabaseHub } from '@/shared/lib/supabase';
import { L4_COUNTS_EVENT } from '@/shared/lib/synolicPrimitives';

// RUNTIME CUSTOM FOLDERS: Set by cloudbaud.com at runtime, NOT by Synolic.Core.
const PIPELINE_FOLDERS = [
  { id: 'all', label: 'All', icon: '📧' },
  { id: 'inbox', label: 'Inbox', icon: '📥', isGroup: true },
  { id: 'prospects', label: 'Prospects', icon: '🎯', parentId: 'inbox', color: 'bg-blue-500', stage: 'Prospects' },
  { id: 'qualify', label: 'Qualify', icon: '💰', parentId: 'inbox', color: 'bg-yellow-500', stage: 'Qualify' },
  { id: 'develop', label: 'Develop', icon: '📄', parentId: 'inbox', color: 'bg-orange-500', stage: 'Develop' },
  { id: 'solution', label: 'Solution', icon: '📅', parentId: 'inbox', color: 'bg-purple-500', stage: 'Solution' },
  { id: 'proof', label: 'Proof', icon: '🧪', parentId: 'inbox', color: 'bg-green-500', stage: 'Proof' },
  { id: 'applied', label: 'Applied', icon: '📤', parentId: 'inbox', color: 'bg-slate-500', stage: 'Applied' },
  { id: 'inbox_general', label: 'General', icon: '📥', parentId: 'inbox', stage: 'Inbox' },
  { id: 'sent', label: 'Sent', icon: '📤' },
  { id: 'rejected', label: 'Rejected', icon: '❌', stage: 'Rejected' },
  { id: 'deleted', label: 'Deleted', icon: '🗑️' },
];

const STAGE_TO_FOLDER = {
  prospects: 'prospects', qualify: 'qualify', develop: 'develop', solution: 'solution', proof: 'proof',
  applied: 'applied', inbox: 'inbox_general', general: 'inbox_general', rejected: 'rejected', deleted: 'deleted',
};
const folderForStage = (stage) => STAGE_TO_FOLDER[String(stage || '').toLowerCase()] || 'inbox_general';

const JOB_RE = /(job|role|position|opportunity|opening|hiring|consultant|engineer)/i;
const CONTRACT_RE = /(contract|1099|c2c|corp\s*to\s*corp|corp2corp|independent contractor|w2)/i;
const REMOTE_RE = /(remote|work from home|wfh|fully remote|remote-first|distributed)/i;
const isProspectEmail = (text = '') => JOB_RE.test(text) && CONTRACT_RE.test(text) && REMOTE_RE.test(text);

const TRIAGE_TYPE = 'email_triage';

async function authHeaders() {
  const { data: { session } } = await supabaseHub.auth.getSession();
  if (!session?.access_token) throw new Error('Not signed in - please sign in again.');
  return { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' };
}

async function api(path, init = {}) {
  const res = await fetch(path, { ...init, headers: { ...(await authHeaders()), ...(init.headers || {}) } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}

const htmlToText = (html = '') =>
  html.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

export default function CloudBaudInboxPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeFolderId = searchParams.get('folder') || 'all';
  const [inbound, setInbound] = useState([]);
  const [outbound, setOutbound] = useState([]);
  const [triage, setTriage] = useState({}); // email_id -> pipeline_stage
  const [details, setDetails] = useState({}); // email_id -> { text, html }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastSync, setLastSync] = useState(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [inboxRes, sentRes, triageRes] = await Promise.all([
        api('/api/emails?action=list&type=inbox&limit=500'),
        api('/api/emails?action=list&type=sent&limit=200'),
        api(`/api/entities?entity_type=${TRIAGE_TYPE}&limit=1000`).catch((e) => {
          console.warn('Triage load failed', e);
          return { items: [] };
        }),
      ]);
      const t = {};
      for (const row of triageRes.items || []) {
        if (row?.data?.email_id) t[row.data.email_id] = row.data.pipeline_stage;
      }
      setTriage(t);
      setInbound(inboxRes.emails || []);
      setOutbound(sentRes.emails || []);
      setLastSync(new Date().toISOString());
    } catch (e) {
      console.error('Inbox load failed', e);
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const messages = useMemo(() => {
    const ib = inbound.map((m) => {
      const stage = triage[m.id] || (isProspectEmail(m.subject) ? 'Prospects' : 'Inbox');
      const d = details[m.id];
      const body = d ? d.text || htmlToText(d.html) : '';
      return {
        id: m.id,
        from: m.from,
        to: m.to.join(', '),
        toList: m.to,
        subject: m.subject,
        preview: body ? body.slice(0, 140) : m.subject,
        body,
        html: d?.html || '',
        detailLoaded: !!d,
        createdAt: m.created_at,
        direction: 'inbound',
        folderId: folderForStage(stage),
        pipeline_stage: stage,
        message_id: m.message_id,
        reply_to: m.reply_to,
        attachments: m.attachments,
      };
    });
    const ob = outbound.map((m) => {
      const d = details[m.id];
      const body = d ? d.text || htmlToText(d.html) : '';
      return {
        id: m.id,
        from: m.from,
        to: m.to.join(', '),
        subject: m.subject,
        preview: body ? body.slice(0, 140) : m.last_event ? `Status: ${m.last_event}` : '',
        body,
        html: d?.html || '',
        detailLoaded: !!d,
        createdAt: m.created_at,
        direction: 'outbound',
        folderId: triage[m.id] && folderForStage(triage[m.id]) === 'deleted' ? 'deleted' : 'sent',
        pipeline_stage: 'Sent',
      };
    });
    return [...ib, ...ob].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  }, [inbound, outbound, triage, details]);

  const loadDetail = useCallback(async (msg) => {
    if (!msg || details[msg.id]) return;
    try {
      const type = msg.direction === 'outbound' ? 'sent' : 'inbox';
      const { email } = await api(`/api/emails?action=get&type=${type}&id=${encodeURIComponent(msg.id)}`);
      setDetails((prev) => ({ ...prev, [msg.id]: { text: email.text || '', html: email.html || '' } }));
    } catch (e) {
      setDetails((prev) => ({ ...prev, [msg.id]: { text: `(Failed to load message: ${e.message})`, html: '' } }));
    }
  }, [details]);

  const saveStage = useCallback(async (ids, stage) => {
    const prev = triage;
    setTriage((t) => ({ ...t, ...Object.fromEntries(ids.map((id) => [id, stage])) }));
    try {
      await Promise.all(ids.map((id) => api('/api/entities', {
        method: 'POST',
        body: JSON.stringify({
          entity_type: TRIAGE_TYPE,
          slug: `email-${id}`,
          name: messages.find((m) => m.id === id)?.subject || id,
          data: { email_id: id, pipeline_stage: stage },
        }),
      })));
    } catch (e) {
      setTriage(prev);
      setError(`Could not save stage: ${e.message}`);
    }
  }, [triage, messages]);

  const handleReply = async (msg, text) => {
    const replyTo = msg.reply_to?.[0] || msg.from;
    const ownAddress = (msg.toList || []).find((a) => /@cloudbaud\.com>?$/i.test(String(a).trim()));
    try {
      await api('/api/emails', {
        method: 'POST',
        body: JSON.stringify({
          action: 'send',
          to: replyTo,
          from: ownAddress,
          subject: /^re:/i.test(msg.subject) ? msg.subject : `Re: ${msg.subject}`,
          text,
          inReplyTo: msg.message_id,
        }),
      });
      setTimeout(refresh, 1500);
    } catch (e) {
      setError(`Send failed: ${e.message}`);
      throw e;
    }
  };

  const counts = useMemo(() => {
    const c = { all: messages.length, inbox: 0 };
    const inboxLeafs = new Set(['prospects', 'qualify', 'develop', 'solution', 'proof', 'applied', 'inbox_general']);
    for (const f of PIPELINE_FOLDERS) {
      if (f.id !== 'all' && f.id !== 'inbox') c[f.id] = 0;
    }
    for (const m of messages) {
      const fid = (m.folderId || '').toLowerCase();
      c[fid] = (c[fid] || 0) + 1;
      if (inboxLeafs.has(fid)) c.inbox += 1;
    }
    return c;
  }, [messages]);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent(L4_COUNTS_EVENT, {
        detail: { parentKey: 'l3_home_inbox', counts },
      })
    );
  }, [counts]);

  const activeFolderLabel =
    PIPELINE_FOLDERS.find((f) => f.id === activeFolderId)?.label || 'All Mail';

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center gap-2.5 px-4 py-2 bg-muted/30 border-b text-sm flex-wrap shrink-0">
        <button onClick={refresh} disabled={loading} className="px-3 py-1 rounded bg-primary text-primary-foreground disabled:opacity-50 text-xs font-medium cursor-pointer">
          {loading ? '⟳ Syncing...' : '↻ Sync'}
        </button>
        <span className="font-semibold text-sm">{activeFolderLabel}</span>
        <span className="text-xs text-muted-foreground">
          {lastSync
            ? `Live • Last sync: ${new Date(lastSync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • Inbox ${inbound.length} • Sent ${outbound.length}`
            : loading ? 'Loading from Resend...' : 'Not synced'}
        </span>
        {error && <span role="alert" className="text-destructive text-xs">{error}</span>}
      </div>
      <UnifiedInbox
        tenant="cloudbaud"
        domain="cloudbaud.com"
        folders={PIPELINE_FOLDERS}
        messages={messages}
        title="cloudbaud.com"
        activeFolderId={activeFolderId}
        onFolderChange={(fid) => setSearchParams({ folder: fid })}
        hideFolderSidebar={true}
        onSelect={loadDetail}
        onReply={handleReply}
        onDelete={(ids) => saveStage(ids, 'Deleted')}
        onMoveToStage={(id, stage) => saveStage([id], stage)}
        onRefresh={refresh}
      />
    </div>
  );
}
