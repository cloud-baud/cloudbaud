import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PenSquare, RefreshCw, Settings2 } from 'lucide-react';
import { UnifiedInbox } from './UnifiedInbox';
import { supabaseHub } from '@/shared/lib/supabase';
import { L4_COUNTS_EVENT } from '@/shared/lib/synolicPrimitives';

// RUNTIME CUSTOM FOLDERS: Set by cloudbaud.com at runtime, NOT by Synolic.Core.
const PIPELINE_FOLDERS = [
  { id: 'all', label: 'All Mail' },
  { id: 'inbox', label: 'Inbox', isGroup: true },
  { id: 'prospects', label: 'Prospects', parentId: 'inbox', stage: 'Prospects' },
  { id: 'qualify', label: 'Qualify', parentId: 'inbox', stage: 'Qualify' },
  { id: 'develop', label: 'Develop', parentId: 'inbox', stage: 'Develop' },
  { id: 'solution', label: 'Solution', parentId: 'inbox', stage: 'Solution' },
  { id: 'proof', label: 'Proof', parentId: 'inbox', stage: 'Proof' },
  { id: 'applied', label: 'Applied', parentId: 'inbox', stage: 'Applied' },
  { id: 'inbox_general', label: 'General', parentId: 'inbox', stage: 'Inbox' },
  { id: 'sent', label: 'Sent' },
  { id: 'rejected', label: 'Rejected', stage: 'Rejected' },
  { id: 'deleted', label: 'Deleted' },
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

const sanitizeSlugPart = (raw) =>
  String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'default';

export default function CloudBaudInboxPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeFolderId = searchParams.get('folder') || 'all';
  const activeProvider = searchParams.get('provider') === 'hostinger' ? 'hostinger' : 'resend';
  const requestedMailbox = searchParams.get('mailbox') || '';
  const activeAccount = searchParams.get('account') || 'all';

  const [providersInfo, setProvidersInfo] = useState(null);
  const [inbound, setInbound] = useState([]);
  const [outbound, setOutbound] = useState([]);
  const [triage, setTriage] = useState({}); // key -> pipeline_stage
  const [details, setDetails] = useState({}); // cacheKey -> { text, html }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastSync, setLastSync] = useState(null);
  const [composeOpen, setComposeOpen] = useState(false);

  const updateParams = useCallback(
    (patch) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v === null || v === undefined || v === '') next.delete(k);
          else next.set(k, v);
        }
        return next;
      });
    },
    [setSearchParams]
  );

  const resendMeta = useMemo(
    () => (providersInfo || []).find((p) => p.id === 'resend') || null,
    [providersInfo]
  );
  const resendAccounts = useMemo(() => resendMeta?.accounts || [], [resendMeta]);
  const hostingerMeta = useMemo(
    () => (providersInfo || []).find((p) => p.id === 'hostinger') || null,
    [providersInfo]
  );
  const hostingerMailboxes = useMemo(() => hostingerMeta?.mailboxes || [], [hostingerMeta]);
  const activeMailbox = useMemo(() => {
    if (activeProvider !== 'hostinger') return '';
    if (requestedMailbox) return requestedMailbox;
    return hostingerMeta?.defaultMailbox || hostingerMailboxes[0]?.email || '';
  }, [activeProvider, requestedMailbox, hostingerMeta, hostingerMailboxes]);

  const triageKeyFor = useCallback(
    (id) => (activeProvider === 'hostinger' ? `hostinger:${activeMailbox || 'default'}:${id}` : String(id)),
    [activeProvider, activeMailbox]
  );

  const detailKeyFor = useCallback(
    (id, direction = 'inbound') =>
      activeProvider === 'hostinger'
        ? `hostinger:${activeMailbox || 'default'}:${direction}:${id}`
        : `resend:${direction}:${id}`,
    [activeProvider, activeMailbox]
  );

  const loadProviders = useCallback(async () => {
    try {
      const res = await api('/api/emails?action=providers');
      if (Array.isArray(res.providers)) {
        setProvidersInfo(res.providers);
        return res.providers;
      }
    } catch (e) {
      console.warn('Provider discovery failed', e);
    }
    return null;
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let currentProviders = providersInfo;
      if (!currentProviders) {
        currentProviders = await loadProviders();
      }

      if (activeProvider === 'hostinger') {
        const hMeta = (currentProviders || []).find((p) => p.id === 'hostinger');
        const resolvedMb =
          requestedMailbox ||
          hMeta?.defaultMailbox ||
          hMeta?.mailboxes?.find((m) => m.hasPassword)?.email ||
          hMeta?.mailboxes?.[0]?.email ||
          '';

        if (!resolvedMb || (hMeta && !hMeta.configured && !requestedMailbox)) {
          setInbound([]);
          setOutbound([]);
          setLastSync(null);
          setLoading(false);
          return;
        }

        const mbQuery = `&mailbox=${encodeURIComponent(resolvedMb)}`;
        const [inboxRes, sentRes, triageRes] = await Promise.all([
          api(`/api/emails?provider=hostinger${mbQuery}&action=list&type=inbox&limit=100`),
          api(`/api/emails?provider=hostinger${mbQuery}&action=list&type=sent&limit=100`),
          api(`/api/entities?entity_type=${TRIAGE_TYPE}&limit=1000`).catch((e) => {
            console.warn('Triage load failed', e);
            return { items: [] };
          }),
        ]);

        const t = {};
        for (const row of triageRes.items || []) {
          const d = row?.data;
          if (d?.triage_key) t[d.triage_key] = d.pipeline_stage;
          else if (d?.provider === 'hostinger' && d?.email_id) {
            t[`hostinger:${d.mailbox || resolvedMb}:${d.email_id}`] = d.pipeline_stage;
          }
        }
        setTriage(t);
        setInbound(inboxRes.emails || []);
        setOutbound(sentRes.emails || []);
        setLastSync(new Date().toISOString());
        return;
      }

      const acctQuery =
        activeAccount && activeAccount !== 'all'
          ? `&account=${encodeURIComponent(activeAccount)}`
          : '';
      const [inboxRes, sentRes, triageRes] = await Promise.all([
        api(`/api/emails?action=list&type=inbox&limit=500${acctQuery}`),
        api(`/api/emails?action=list&type=sent&limit=200${acctQuery}`),
        api(`/api/entities?entity_type=${TRIAGE_TYPE}&limit=1000`).catch((e) => {
          console.warn('Triage load failed', e);
          return { items: [] };
        }),
      ]);
      const t = {};
      for (const row of triageRes.items || []) {
        if (row?.data?.email_id && !row?.data?.provider) t[row.data.email_id] = row.data.pipeline_stage;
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
  }, [activeProvider, requestedMailbox, activeAccount, providersInfo, loadProviders]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const messages = useMemo(() => {
    const ib = inbound.map((m) => {
      const tKey = triageKeyFor(m.id);
      const stage = triage[tKey] || (isProspectEmail(m.subject) ? 'Prospects' : 'Inbox');
      const d = details[detailKeyFor(m.id, 'inbound')];
      const body = d ? d.text || htmlToText(d.html) : '';
      return {
        id: m.id,
        from: m.from,
        to: (m.to || []).join(', '),
        toList: m.to || [],
        subject: m.subject,
        preview: body ? body.slice(0, 140) : m.subject,
        body,
        html: d?.html || '',
        detailLoaded: !!d,
        createdAt: m.created_at,
        direction: 'inbound',
        folder: m.folder || '',
        seen: m.seen,
        flagged: m.flagged,
        folderId: folderForStage(stage),
        pipeline_stage: stage,
        message_id: m.message_id,
        reply_to: m.reply_to,
        attachments: m.attachments,
      };
    });
    const ob = outbound.map((m) => {
      const tKey = triageKeyFor(m.id);
      const d = details[detailKeyFor(m.id, 'outbound')];
      const body = d ? d.text || htmlToText(d.html) : '';
      return {
        id: m.id,
        from: m.from,
        to: (m.to || []).join(', '),
        subject: m.subject,
        preview: body ? body.slice(0, 140) : m.last_event ? `Status: ${m.last_event}` : '',
        body,
        html: d?.html || '',
        detailLoaded: !!d,
        createdAt: m.created_at,
        direction: 'outbound',
        folder: m.folder || '',
        seen: m.seen,
        flagged: m.flagged,
        folderId: triage[tKey] && folderForStage(triage[tKey]) === 'deleted' ? 'deleted' : 'sent',
        pipeline_stage: 'Sent',
      };
    });
    return [...ib, ...ob].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  }, [inbound, outbound, triage, details, triageKeyFor, detailKeyFor]);

  const loadDetail = useCallback(
    async (msg) => {
      if (!msg) return;
      const dKey = detailKeyFor(msg.id, msg.direction);
      if (details[dKey]) return;
      try {
        const type = msg.direction === 'outbound' ? 'sent' : 'inbox';
        const query =
          activeProvider === 'hostinger'
            ? `/api/emails?provider=hostinger&mailbox=${encodeURIComponent(activeMailbox)}&action=get&type=${type}&folder=${encodeURIComponent(msg.folder || '')}&id=${encodeURIComponent(msg.id)}`
            : `/api/emails?action=get&type=${type}&id=${encodeURIComponent(msg.id)}`;
        const { email } = await api(query);
        setDetails((prev) => ({ ...prev, [dKey]: { text: email.text || '', html: email.html || '' } }));
        if (activeProvider === 'hostinger' && msg.seen === false) {
          const setter = msg.direction === 'outbound' ? setOutbound : setInbound;
          setter((prev) => prev.map((m) => (m.id === msg.id ? { ...m, seen: true } : m)));
        }
      } catch (e) {
        setDetails((prev) => ({ ...prev, [dKey]: { text: `(Failed to load message: ${e.message})`, html: '' } }));
      }
    },
    [details, detailKeyFor, activeProvider, activeMailbox]
  );

  const saveStage = useCallback(
    async (ids, stage) => {
      const prev = triage;
      const updates = Object.fromEntries(ids.map((id) => [triageKeyFor(id), stage]));
      setTriage((t) => ({ ...t, ...updates }));
      try {
        await Promise.all(
          ids.map((id) => {
            const tKey = triageKeyFor(id);
            const slug =
              activeProvider === 'hostinger'
                ? `email-hostinger-${sanitizeSlugPart(activeMailbox)}-${id}`
                : `email-${id}`;
            return api('/api/entities', {
              method: 'POST',
              body: JSON.stringify({
                entity_type: TRIAGE_TYPE,
                slug,
                name: messages.find((m) => m.id === id)?.subject || id,
                data: {
                  email_id: id,
                  pipeline_stage: stage,
                  ...(activeProvider === 'hostinger'
                    ? { provider: 'hostinger', mailbox: activeMailbox, triage_key: tKey }
                    : {}),
                },
              }),
            });
          })
        );
      } catch (e) {
        setTriage(prev);
        setError(`Could not save stage: ${e.message}`);
      }
    },
    [triage, messages, triageKeyFor, activeProvider, activeMailbox]
  );

  const handleDelete = useCallback(
    async (ids) => {
      if (!ids?.length) return;
      if (activeProvider !== 'hostinger') {
        await saveStage(ids, 'Deleted');
        return;
      }

      const targetSet = new Set(ids);
      const targets = messages.filter((m) => targetSet.has(m.id));
      const groups = new Map();
      for (const m of targets) {
        const type = m.direction === 'outbound' ? 'sent' : 'inbox';
        const folder = m.folder || '';
        const key = `${type}|${folder}`;
        if (!groups.has(key)) groups.set(key, { type, folder, ids: [] });
        groups.get(key).ids.push(m.id);
      }

      try {
        await Promise.all(
          Array.from(groups.values()).map((g) =>
            api('/api/emails', {
              method: 'POST',
              body: JSON.stringify({
                provider: 'hostinger',
                mailbox: activeMailbox,
                action: 'delete',
                type: g.type,
                folder: g.folder,
                ids: g.ids,
              }),
            })
          )
        );
        setInbound((prev) => prev.filter((m) => !targetSet.has(m.id)));
        setOutbound((prev) => prev.filter((m) => !targetSet.has(m.id)));
      } catch (e) {
        setError(`Delete failed: ${e.message}`);
      }
    },
    [activeProvider, activeMailbox, messages, saveStage]
  );

  const handleToggleRead = useCallback(
    async (msg) => {
      if (activeProvider !== 'hostinger' || !msg) return;
      const nextSeen = msg.seen === false;
      const action = nextSeen ? 'mark_read' : 'mark_unread';
      const type = msg.direction === 'outbound' ? 'sent' : 'inbox';
      try {
        await api('/api/emails', {
          method: 'POST',
          body: JSON.stringify({
            provider: 'hostinger',
            mailbox: activeMailbox,
            action,
            type,
            folder: msg.folder || '',
            ids: [msg.id],
          }),
        });
        const setter = msg.direction === 'outbound' ? setOutbound : setInbound;
        setter((prev) => prev.map((m) => (m.id === msg.id ? { ...m, seen: nextSeen } : m)));
      } catch (e) {
        setError(`Flag update failed: ${e.message}`);
      }
    },
    [activeProvider, activeMailbox]
  );

  const handleReply = async (msg, text) => {
    const replyTo = msg.reply_to?.[0] || msg.from;
    const ownAddress =
      (msg.toList || []).find((a) => /@cloudbaud\.com>?$/i.test(String(a).trim())) ||
      (activeAccount && activeAccount !== 'all' ? activeAccount : undefined);
    try {
      await api('/api/emails', {
        method: 'POST',
        body: JSON.stringify({
          provider: activeProvider,
          ...(activeProvider === 'hostinger' ? { mailbox: activeMailbox } : { from: ownAddress }),
          action: 'send',
          to: replyTo,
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

  const handleComposeSend = async ({ from, to, cc, subject, text }) => {
    try {
      const resendFrom = from || (activeAccount && activeAccount !== 'all' ? activeAccount : undefined);
      await api('/api/emails', {
        method: 'POST',
        body: JSON.stringify({
          provider: activeProvider,
          ...(activeProvider === 'hostinger' ? { mailbox: activeMailbox } : resendFrom ? { from: resendFrom } : {}),
          action: 'send',
          to,
          ...(cc?.length ? { cc } : {}),
          subject,
          text,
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

  const composeFromOptions = useMemo(() => {
    if (activeProvider !== 'resend') return [];
    return resendAccounts.map((a) => ({
      value: a.address,
      label: a.display_name ? `${a.display_name} <${a.address}>` : a.address,
    }));
  }, [activeProvider, resendAccounts]);

  const defaultComposeFrom = useMemo(() => {
    if (activeProvider !== 'resend') return '';
    if (activeAccount && activeAccount !== 'all') return activeAccount;
    return resendAccounts[0]?.address || '';
  }, [activeProvider, activeAccount, resendAccounts]);

  const activeFolderLabel =
    PIPELINE_FOLDERS.find((f) => f.id === activeFolderId)?.label || 'All Mail';

  const hostingerNeedsSetup =
    activeProvider === 'hostinger' && providersInfo && !hostingerMeta?.configured && !requestedMailbox;

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center justify-between gap-2.5 px-4 py-2 bg-muted/30 border-b text-sm flex-wrap shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded border bg-background overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => updateParams({ provider: 'resend', mailbox: null })}
              className={`px-2.5 py-1 font-medium cursor-pointer ${
                activeProvider === 'resend' ? 'bg-primary text-primary-foreground' : 'hover:bg-muted text-muted-foreground'
              }`}
            >
              Resend
            </button>
            <button
              type="button"
              onClick={() => updateParams({ provider: 'hostinger', account: null })}
              className={`px-2.5 py-1 font-medium cursor-pointer border-l ${
                activeProvider === 'hostinger' ? 'bg-primary text-primary-foreground' : 'hover:bg-muted text-muted-foreground'
              }`}
            >
              Hostinger
            </button>
          </div>

          {activeProvider === 'resend' && resendAccounts.length > 0 && (
            <select
              value={activeAccount}
              onChange={(e) => {
                const next = e.target.value;
                updateParams({ provider: 'resend', account: next === 'all' ? null : next });
              }}
              className="h-7 px-2 rounded border bg-background text-xs font-mono"
              aria-label="CloudBaud email account"
            >
              <option value="all">All @cloudbaud.com ({resendAccounts.length})</option>
              {resendAccounts.map((a) => (
                <option key={a.id || a.address} value={a.address}>
                  {a.address} — {a.display_name || a.account_type}
                </option>
              ))}
            </select>
          )}

          {activeProvider === 'hostinger' && hostingerMailboxes.length > 0 && (
            <select
              value={activeMailbox}
              onChange={(e) => updateParams({ provider: 'hostinger', mailbox: e.target.value })}
              className="h-7 px-2 rounded border bg-background text-xs font-mono"
              aria-label="Hostinger mailbox"
            >
              {hostingerMailboxes.map((m) => (
                <option key={m.email} value={m.email} disabled={!m.hasPassword}>
                  {m.email}{m.hasPassword ? '' : ' (no env password)'}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border bg-background hover:bg-muted disabled:opacity-50 text-xs font-medium cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Syncing...' : 'Sync'}</span>
          </button>

          <button
            type="button"
            onClick={() => setComposeOpen(true)}
            disabled={hostingerNeedsSetup}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 text-xs font-medium cursor-pointer"
          >
            <PenSquare className="w-3.5 h-3.5" />
            <span>Compose</span>
          </button>

          <span className="font-semibold text-sm">{activeFolderLabel}</span>
          <span className="text-xs text-muted-foreground">
            {lastSync
              ? `Live (${
                  activeProvider === 'hostinger'
                    ? activeMailbox || 'Hostinger'
                    : activeAccount !== 'all'
                    ? activeAccount
                    : 'Resend'
                }) • Last sync: ${new Date(lastSync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • Inbox ${inbound.length} • Sent ${outbound.length}`
              : loading
              ? `Loading from ${activeProvider === 'hostinger' ? 'Hostinger IMAP' : 'Resend'}...`
              : 'Not synced'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {error && <span role="alert" className="text-destructive text-xs">{error}</span>}
          <Link
            to="/settings/channels/email"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border bg-background hover:bg-muted text-xs text-muted-foreground hover:text-foreground"
            title="Manage @cloudbaud.com accounts and email connectors"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>Manage Accounts</span>
          </Link>
        </div>
      </div>

      {hostingerNeedsSetup && (
        <div className="px-4 py-2.5 border-b bg-amber-500/10 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span>
            Hostinger IMAP/SMTP is not configured yet. Enable <strong>Hostinger Email</strong> in Settings and set{' '}
            <code className="font-mono">HOSTINGER_EMAIL_PASSWORD</code> (or{' '}
            <code className="font-mono">HOSTINGER_MAILBOX_CREDENTIALS_JSON</code>) in server env.
          </span>
          <Link
            to="/settings/channels/email"
            className="px-2.5 py-1 rounded border bg-background hover:bg-muted font-medium"
          >
            Configure Hostinger Email
          </Link>
        </div>
      )}

      <UnifiedInbox
        tenant="cloudbaud"
        domain="cloudbaud.com"
        folders={PIPELINE_FOLDERS}
        messages={messages}
        title={activeProvider === 'hostinger' ? activeMailbox || 'Hostinger' : 'cloudbaud.com'}
        activeFolderId={activeFolderId}
        onFolderChange={(fid) => updateParams({ folder: fid })}
        hideFolderSidebar={true}
        onSelect={loadDetail}
        onReply={handleReply}
        onDelete={handleDelete}
        onMoveToStage={(id, stage) => saveStage([id], stage)}
        onToggleRead={activeProvider === 'hostinger' ? handleToggleRead : undefined}
        onRefresh={refresh}
        composeOpen={composeOpen}
        onCloseCompose={() => setComposeOpen(false)}
        onSendCompose={handleComposeSend}
        composeFromLabel={
          activeProvider === 'hostinger'
            ? activeMailbox || 'Hostinger Mailbox'
            : activeAccount !== 'all'
            ? activeAccount
            : 'CloudBaud Team <team@cloudbaud.com>'
        }
        composeFromOptions={composeFromOptions}
        defaultComposeFrom={defaultComposeFrom}
      />
    </div>
  );
}
