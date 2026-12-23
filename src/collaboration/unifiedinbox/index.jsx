import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, PenSquare, RefreshCw, Settings2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { formatTimeWithZone } from 'synolic.core/footer';
import { UnifiedInbox } from 'synolic.core/blueprints';
import { JobAgentDrawer } from './JobAgentDrawer';
import { QualifyingEmailModal } from './QualifyingEmailModal';
import { useAuth } from '@/shared/contexts/AuthContext';
import { supabaseHub } from '@/shared/lib/supabase';
import { L4_COUNTS_EVENT } from '@/shared/lib/synolicPrimitives';
import { getViewAsHeaders } from '@/shared/lib/viewAs';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';
import { googleDriveService } from '@/workspace/services/googleDriveService';

const INBOX_ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'sys_admin', 'sysadmin']);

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
  prospects: 'prospects',
  qualify: 'qualify',
  develop: 'develop',
  solution: 'solution',
  proof: 'proof',
  applied: 'applied',
  inbox: 'inbox_general',
  general: 'inbox_general',
  rejected: 'rejected',
  deleted: 'deleted',
};
const folderForStage = (stage) => STAGE_TO_FOLDER[String(stage || '').toLowerCase()] || 'inbox_general';

const JOB_RE = /(job|role|position|opportunity|opening|hiring|consultant|engineer)/i;
const CONTRACT_RE = /(contract|1099|c2c|corp\s*to\s*corp|corp2corp|independent contractor|w2)/i;
const REMOTE_RE = /(remote|work from home|wfh|fully remote|remote-first|distributed)/i;
const isProspectEmail = (text = '') => JOB_RE.test(text) && CONTRACT_RE.test(text) && REMOTE_RE.test(text);

const TRIAGE_TYPE = 'email_triage';
const COMMS_MESSAGE_TYPE = 'comms_message';
const CORE_CHANNELS = [
  { id: 'email', label: 'Email' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'sms', label: 'SMS' },
];

async function authHeaders() {
  const {
    data: { session },
  } = await supabaseHub.auth.getSession();
  if (!session?.access_token) throw new Error('Not signed in - please sign in again.');
  return {
    Authorization: `Bearer ${session.access_token}`,
    'Content-Type': 'application/json',
    ...getViewAsHeaders(),
  };
}

async function api(path, init = {}) {
  const res = await fetch(path, { ...init, headers: { ...(await authHeaders()), ...(init.headers || {}) } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}

const htmlToText = (html = '') =>
  html
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const sanitizeSlugPart = (raw) =>
  String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'default';

const normalizeMessageId = (raw) =>
  String(raw || '')
    .trim()
    .replace(/^<|>$/g, '')
    .toLowerCase();

const bareEmailAddress = (raw) => {
  const s = String(raw || '').trim();
  const angle = s.match(/<([^>]+)>/);
  return (angle ? angle[1] : s).trim().toLowerCase();
};

const formatChannelLabel = (id) => {
  const key = String(id || '').trim().toLowerCase();
  if (key === 'email') return 'Email';
  if (key === 'whatsapp') return 'WhatsApp';
  if (key === 'sms') return 'SMS';
  if (key === 'slack') return 'Slack';
  if (key === 'telegram') return 'Telegram';
  return key ? key.charAt(0).toUpperCase() + key.slice(1) : 'Message';
};

function makeUiId({ channel = 'email', provider = 'unknown', account = 'default', folder = '', rawId = '' }) {
  return `${channel}:${provider}:${account || 'default'}:${folder || ''}:${rawId}`;
}

export default function CloudBaudInboxPage() {
  const { user, loading: authLoading, rolesLoading, effectiveRoles, viewAs } = useAuth();
  const { workspaceSlug } = useParams();
  if (authLoading || rolesLoading) return null;
  const viewAsRole = String(viewAs?.role || '').trim().toLowerCase();
  const roleList = viewAsRole
    ? [viewAsRole]
    : Array.isArray(effectiveRoles)
      ? effectiveRoles
      : [];
  const isAdmin = roleList.some((r) => INBOX_ADMIN_ROLES.has(String(r || '').toLowerCase()));
  if (!user || !isAdmin) {
    const targetWs = viewAs?.workspace || workspaceSlug || null;
    return <Navigate to={targetWs ? `/collaboration/${targetWs}` : '/collaboration'} replace />;
  }
  return (
    <CloudBaudInboxPageInner
      key={`${viewAs?.role || 'self'}:${viewAs?.workspace || ''}`}
      workspaceSlug={workspaceSlug || ''}
      isAdmin={isAdmin}
    />
  );
}

function CloudBaudInboxPageInner({ workspaceSlug = '', isAdmin = false }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeFolderId = searchParams.get('folder') || 'all';
  const activeChannel = searchParams.get('channel') || 'all';
  const activeAccount = searchParams.get('account') || searchParams.get('mailbox') || 'all';

  const [providersInfo, setProvidersInfo] = useState(null);
  const providersInfoRef = useRef(null);
  const [channelCatalog, setChannelCatalog] = useState([]);
  const channelCatalogRef = useRef([]);

  const [inbound, setInbound] = useState([]);
  const [outbound, setOutbound] = useState([]);
  const [commsMessages, setCommsMessages] = useState([]);
  const [triage, setTriage] = useState({}); // key -> meta
  const [details, setDetails] = useState({}); // detailKey -> { text, html }
  const [sourceWarnings, setSourceWarnings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastSync, setLastSync] = useState(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [jobAgentOpen, setJobAgentOpen] = useState(false);
  const [qualifyingMsg, setQualifyingMsg] = useState(null);
  const [workspaceOptions, setWorkspaceOptions] = useState([]);
  const [workspaceOptionsLoading, setWorkspaceOptionsLoading] = useState(false);
  const workspaceOptionsLoadedRef = useRef(false);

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
  const gmailMeta = useMemo(
    () => (providersInfo || []).find((p) => p.id === 'gmail') || null,
    [providersInfo]
  );
  const gmailMailboxes = useMemo(() => gmailMeta?.mailboxes || [], [gmailMeta]);
  const isImapProvider = (p) => p === 'hostinger' || p === 'gmail';

  const triageKeyFor = useCallback((m) => {
    const provider = m.provider || 'resend';
    const rawId = m.rawId || m.id;
    if (isImapProvider(provider)) {
      const mb = m.account || m.mailbox || 'default';
      const folder = m.folder || 'INBOX';
      return `${provider}:${mb}:${folder}:${rawId}`;
    }
    return String(rawId);
  }, []);

  const legacyTriageKeyFor = useCallback((m) => {
    const provider = m.provider || 'resend';
    const rawId = m.rawId || m.id;
    if (isImapProvider(provider)) {
      return `${provider}:${m.account || m.mailbox || 'default'}:${rawId}`;
    }
    return String(rawId);
  }, []);

  const detailKeyFor = useCallback(
    (m) =>
      `${m.channel || 'email'}:${m.provider || 'unknown'}:${m.account || m.mailbox || 'default'}:${
        m.direction || 'inbound'
      }:${m.folder || 'INBOX'}:${m.rawId || m.id}`,
    []
  );

  const loadDiscovery = useCallback(async () => {
    const [provRes, chanRes] = await Promise.allSettled([
      api('/api/emails?action=providers'),
      api('/api/channels'),
    ]);
    let providers = providersInfoRef.current || [];
    if (provRes.status === 'fulfilled' && Array.isArray(provRes.value?.providers)) {
      providers = provRes.value.providers;
      providersInfoRef.current = providers;
      setProvidersInfo(providers);
    }
    let channels = channelCatalogRef.current || [];
    if (chanRes.status === 'fulfilled' && Array.isArray(chanRes.value?.channels)) {
      channels = chanRes.value.channels;
      channelCatalogRef.current = channels;
      setChannelCatalog(channels);
    }
    return { providers, channels };
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const warnings = [];
    try {
      const { providers } = await loadDiscovery();
      const hMeta = (providers || []).find((p) => p.id === 'hostinger') || null;
      const gMeta = (providers || []).find((p) => p.id === 'gmail') || null;
      const rMeta = (providers || []).find((p) => p.id === 'resend') || null;

      const readyMailboxes = (hMeta?.mailboxes || []).filter((m) => m.hasPassword);
      const readyGmailMailboxes = (gMeta?.mailboxes || []).filter((m) => m.hasPassword);
      const tasks = [];

      // 1. Fetch ALL ready Hostinger IMAP mailboxes in parallel
      for (const mb of readyMailboxes) {
        const mbQuery = `&mailbox=${encodeURIComponent(mb.email)}`;
        tasks.push(
          api(`/api/emails?provider=hostinger${mbQuery}&action=list&type=inbox&limit=200&include_pipeline=1`)
            .then((res) => ({
              kind: 'email_inbound',
              provider: 'hostinger',
              account: mb.email,
              emails: res.emails || [],
            }))
            .catch((e) => {
              warnings.push(`Hostinger (${mb.email}): ${e.message}`);
              return { kind: 'email_inbound', provider: 'hostinger', account: mb.email, emails: [] };
            })
        );
        tasks.push(
          api(`/api/emails?provider=hostinger${mbQuery}&action=list&type=sent&limit=100`)
            .then((res) => ({
              kind: 'email_outbound',
              provider: 'hostinger',
              account: mb.email,
              emails: res.emails || [],
            }))
            .catch(() => ({ kind: 'email_outbound', provider: 'hostinger', account: mb.email, emails: [] }))
        );
      }

      // 1b. Fetch ALL ready Gmail IMAP mailboxes in parallel
      for (const mb of readyGmailMailboxes) {
        const mbQuery = `&mailbox=${encodeURIComponent(mb.email)}`;
        tasks.push(
          api(`/api/emails?provider=gmail${mbQuery}&action=list&type=inbox&limit=200`)
            .then((res) => ({
              kind: 'email_inbound',
              provider: 'gmail',
              account: mb.email,
              emails: res.emails || [],
            }))
            .catch((e) => {
              warnings.push(`Gmail (${mb.email}): ${e.message}`);
              return { kind: 'email_inbound', provider: 'gmail', account: mb.email, emails: [] };
            })
        );
        tasks.push(
          api(`/api/emails?provider=gmail${mbQuery}&action=list&type=sent&limit=100`)
            .then((res) => ({
              kind: 'email_outbound',
              provider: 'gmail',
              account: mb.email,
              emails: res.emails || [],
            }))
            .catch(() => ({ kind: 'email_outbound', provider: 'gmail', account: mb.email, emails: [] }))
        );
      }

      // 2. Fetch Resend inbox + sent when configured
      if (rMeta?.configured) {
        tasks.push(
          api('/api/emails?provider=resend&action=list&type=inbox&limit=500')
            .then((res) => ({
              kind: 'email_inbound',
              provider: 'resend',
              account: 'cloudbaud.com',
              emails: res.emails || [],
            }))
            .catch((e) => {
              warnings.push(`Resend inbox: ${e.message}`);
              return { kind: 'email_inbound', provider: 'resend', account: 'cloudbaud.com', emails: [] };
            })
        );
        tasks.push(
          api('/api/emails?provider=resend&action=list&type=sent&limit=200')
            .then((res) => ({
              kind: 'email_outbound',
              provider: 'resend',
              account: 'cloudbaud.com',
              emails: res.emails || [],
            }))
            .catch(() => ({ kind: 'email_outbound', provider: 'resend', account: 'cloudbaud.com', emails: [] }))
        );
      }

      // 3. Fetch omnichannel Spoke entities (WhatsApp, SMS, Slack, Telegram, etc.)
      tasks.push(
        api(`/api/entities?entity_type=${COMMS_MESSAGE_TYPE}&limit=500`)
          .then((res) => ({ kind: 'comms', items: res.items || [] }))
          .catch(() => ({ kind: 'comms', items: [] }))
      );

      // 4. Fetch email triage metadata
      tasks.push(
        api(`/api/entities?entity_type=${TRIAGE_TYPE}&limit=1000`)
          .then((res) => ({ kind: 'triage', items: res.items || [] }))
          .catch((e) => {
            console.warn('Triage load failed', e);
            return { kind: 'triage', items: [] };
          })
      );

      const results = await Promise.all(tasks);

      const nextInbound = [];
      const nextOutbound = [];
      const nextComms = [];
      const nextTriage = {};

      for (const r of results) {
        if (r.kind === 'email_inbound') {
          for (const e of r.emails) {
            const matchedTo = (e.to || []).map(bareEmailAddress).find((a) => a.endsWith('@cloudbaud.com'));
            const acct = isImapProvider(r.provider) ? r.account : matchedTo || r.account;
            nextInbound.push({ ...e, channel: 'email', provider: r.provider, account: acct, mailbox: isImapProvider(r.provider) ? r.account : '' });
          }
        } else if (r.kind === 'email_outbound') {
          for (const e of r.emails) {
            const fromAddr = bareEmailAddress(e.from);
            const acct = isImapProvider(r.provider) ? r.account : fromAddr.endsWith('@cloudbaud.com') ? fromAddr : r.account;
            nextOutbound.push({ ...e, channel: 'email', provider: r.provider, account: acct, mailbox: isImapProvider(r.provider) ? r.account : '' });
          }
        } else if (r.kind === 'comms') {
          nextComms.push(...r.items);
        } else if (r.kind === 'triage') {
          for (const row of r.items) {
            const d = row?.data;
            if (!d || typeof d !== 'object') continue;
            const meta = {
              stage: d.pipeline_stage,
              fit_score: Number(d.fit_score || 0),
              company: d.company || '',
              role: d.role || '',
              contract_type: d.contract_type || d.engagement_type || '',
              rate: d.rate || '',
              agent_reason: d.agent_reason || '',
            };
            if (d.triage_key) nextTriage[d.triage_key] = meta;
            if (isImapProvider(d.provider) && d.email_id) {
              const mb = d.mailbox || 'default';
              const fld = d.folder || 'INBOX';
              nextTriage[`${d.provider}:${mb}:${fld}:${d.email_id}`] = meta;
              if (fld.toUpperCase() === 'INBOX') {
                nextTriage[`${d.provider}:${mb}:${d.email_id}`] = meta;
              }
            } else if (d.email_id && !d.provider) {
              nextTriage[String(d.email_id)] = meta;
            }
          }
        }
      }

      // Deduplicate Resend emails that already exist in Hostinger IMAP by message_id
      const hostingerMsgIds = new Set(
        [...nextInbound, ...nextOutbound]
          .filter((e) => e.provider === 'hostinger' && e.message_id)
          .map((e) => normalizeMessageId(e.message_id))
      );
      const dedupedInbound = nextInbound.filter(
        (e) =>
          e.provider !== 'resend' ||
          !e.message_id ||
          !hostingerMsgIds.has(normalizeMessageId(e.message_id))
      );
      const dedupedOutbound = nextOutbound.filter(
        (e) =>
          e.provider !== 'resend' ||
          !e.message_id ||
          !hostingerMsgIds.has(normalizeMessageId(e.message_id))
      );

      setTriage(nextTriage);
      setInbound(dedupedInbound);
      setOutbound(dedupedOutbound);
      setCommsMessages(nextComms);
      setSourceWarnings(warnings);
      setLastSync(new Date().toISOString());
    } catch (e) {
      console.error('Inbox load failed', e);
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [loadDiscovery]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const messages = useMemo(() => {
    const ib = inbound.map((m) => {
      const folder = m.folder || 'INBOX';
      const base = {
        rawId: m.id,
        channel: 'email',
        provider: m.provider || 'resend',
        account: m.account || m.mailbox || '',
        mailbox: m.mailbox || '',
        folder,
        direction: 'inbound',
      };
      const tKey = triageKeyFor(base);
      const legacyKey = legacyTriageKeyFor(base);
      const rawMeta = triage[tKey] || (folder.toUpperCase() === 'INBOX' ? triage[legacyKey] : null);
      const triageMeta = typeof rawMeta === 'string' ? { stage: rawMeta } : rawMeta || null;
      const stage =
        triageMeta?.stage ||
        m.pipeline_folder_stage ||
        (isProspectEmail(m.subject) ? 'Prospects' : 'Inbox');
      const d = details[detailKeyFor(base)];
      const body = d ? d.text || htmlToText(d.html) : '';
      return {
        ...base,
        id: makeUiId(base),
        from: m.from,
        to: (m.to || []).join(', '),
        toList: m.to || [],
        subject: m.subject,
        preview: body ? body.slice(0, 140) : m.subject,
        body,
        html: d?.html || '',
        detailLoaded: !!d,
        createdAt: m.created_at,
        seen: m.seen,
        flagged: m.flagged,
        folderId: folderForStage(stage),
        pipeline_stage: stage,
        fit_score: triageMeta?.fit_score || 0,
        company: triageMeta?.company || '',
        contract_type: triageMeta?.contract_type || '',
        rate: triageMeta?.rate || '',
        agent_reason: triageMeta?.agent_reason || '',
        message_id: m.message_id,
        reply_to: m.reply_to,
        attachments: d?.attachments?.length ? d.attachments : m.attachments || [],
      };
    });

    const ob = outbound.map((m) => {
      const folder = m.folder || (isImapProvider(m.provider) ? 'INBOX.Sent' : '');
      const base = {
        rawId: m.id,
        channel: 'email',
        provider: m.provider || 'resend',
        account: m.account || m.mailbox || '',
        mailbox: m.mailbox || '',
        folder,
        direction: 'outbound',
      };
      const tKey = triageKeyFor(base);
      const legacyKey = legacyTriageKeyFor(base);
      const rawMeta = triage[tKey] || (folder.toUpperCase() === 'INBOX' ? triage[legacyKey] : null);
      const triageStage = typeof rawMeta === 'string' ? rawMeta : rawMeta?.stage;
      const d = details[detailKeyFor(base)];
      const body = d ? d.text || htmlToText(d.html) : '';
      return {
        ...base,
        id: makeUiId(base),
        from: m.from,
        to: (m.to || []).join(', '),
        toList: m.to || [],
        subject: m.subject,
        preview: body ? body.slice(0, 140) : m.last_event ? `Status: ${m.last_event}` : '',
        body,
        html: d?.html || '',
        detailLoaded: !!d,
        createdAt: m.created_at,
        seen: m.seen,
        flagged: m.flagged,
        folderId: triageStage && folderForStage(triageStage) === 'deleted' ? 'deleted' : 'sent',
        pipeline_stage: 'Sent',
        attachments: d?.attachments?.length ? d.attachments : m.attachments || [],
      };
    });

    const omni = commsMessages.map((row) => {
      const d = row?.data && typeof row.data === 'object' ? row.data : {};
      const ch = String(d.channel || 'whatsapp').trim().toLowerCase();
      const direction = d.direction === 'outbound' ? 'outbound' : 'inbound';
      const provider = String(d.provider || ch).trim().toLowerCase();
      const toHandles = Array.isArray(d.to_handles) ? d.to_handles : d.to ? [d.to] : [];
      const account = String(d.account || (direction === 'outbound' ? d.from_handle : toHandles[0]) || '').trim();
      const rawId = row.id || row.slug || d.external_message_id;
      const base = {
        rawId,
        channel: ch,
        provider,
        account,
        mailbox: '',
        folder: direction === 'outbound' ? 'sent' : 'inbox',
        direction,
      };
      const tKey = `${ch}:${rawId}`;
      const rawMeta = triage[tKey];
      const stage =
        (typeof rawMeta === 'string' ? rawMeta : rawMeta?.stage) ||
        (direction === 'outbound' ? 'Sent' : 'Inbox');
      const bodyText = d.body_text || htmlToText(d.body_html || '');
      return {
        ...base,
        id: makeUiId(base),
        from: d.from_handle || d.from || '',
        to: toHandles.join(', '),
        toList: toHandles,
        subject: d.subject || '',
        preview: bodyText.slice(0, 140) || row.name || '',
        body: bodyText,
        html: d.body_html || '',
        detailLoaded: true,
        createdAt: d.sent_at || row.created_at,
        seen: d.seen ?? true,
        flagged: Boolean(d.flagged),
        folderId: direction === 'outbound' ? 'sent' : folderForStage(stage),
        pipeline_stage: stage,
        attachments: Array.isArray(d.attachments) ? d.attachments : [],
      };
    });

    return [...ib, ...ob, ...omni].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  }, [inbound, outbound, commsMessages, triage, details, triageKeyFor, legacyTriageKeyFor, detailKeyFor]);

  const loadDetail = useCallback(
    async (msg) => {
      if (!msg || msg.detailLoaded) return;
      if (msg.channel && msg.channel !== 'email') return;
      const rawId = msg.rawId || msg.id;
      const folder = msg.folder || '';
      const dKey = detailKeyFor(msg);
      if (details[dKey]) return;
      try {
        const type = msg.direction === 'outbound' ? 'sent' : 'inbox';
        const mb = msg.account || msg.mailbox || '';
        const query =
          isImapProvider(msg.provider)
            ? `/api/emails?provider=${encodeURIComponent(msg.provider)}&mailbox=${encodeURIComponent(mb)}&action=get&type=${type}&folder=${encodeURIComponent(folder)}&id=${encodeURIComponent(rawId)}`
            : `/api/emails?provider=resend&action=get&type=${type}&id=${encodeURIComponent(rawId)}`;
        const { email } = await api(query);
        setDetails((prev) => ({
          ...prev,
          [dKey]: {
            text: email.text || '',
            html: email.html || '',
            attachments: Array.isArray(email.attachments) ? email.attachments : [],
          },
        }));
        if (isImapProvider(msg.provider) && msg.seen === false) {
          const setter = msg.direction === 'outbound' ? setOutbound : setInbound;
          setter((prev) =>
            prev.map((m) =>
              m.provider === msg.provider && m.account === mb && (m.folder || 'INBOX') === folder && String(m.id) === String(rawId)
                ? { ...m, seen: true }
                : m
            )
          );
        }
      } catch (e) {
        setDetails((prev) => ({ ...prev, [dKey]: { text: `(Failed to load message: ${e.message})`, html: '' } }));
      }
    },
    [details, detailKeyFor]
  );

  const handleOpenQualifyingEmail = useCallback(
    (msg) => {
      if (!msg) return;
      if (!msg.detailLoaded) {
        void loadDetail(msg);
      }
      setQualifyingMsg(msg);
    },
    [loadDetail]
  );

  const hydratedQualifyingMsg = useMemo(() => {
    if (!qualifyingMsg) return null;
    return messages.find((m) => m.id === qualifyingMsg.id) || qualifyingMsg;
  }, [qualifyingMsg, messages]);

  const fetchAttachmentFile = useCallback(async (msg, att) => {
    const type = msg.direction === 'outbound' ? 'sent' : 'inbox';
    const mb = msg.account || msg.mailbox || '';
    const rawId = msg.rawId || msg.id;
    const params = new URLSearchParams({
      action: 'attachment',
      provider: msg.provider || 'hostinger',
      type,
      id: String(rawId),
    });
    if (isImapProvider(msg.provider)) {
      if (mb) params.set('mailbox', mb);
      if (msg.folder) params.set('folder', msg.folder);
      if (att.index !== undefined && att.index !== null) params.set('index', String(att.index));
    }
    if (att.id || att.filename) params.set('attachmentId', String(att.id || att.filename));

    const { attachment } = await api(`/api/emails?${params.toString()}`);
    const b64 = attachment?.content_base64 || '';
    if (!b64) throw new Error('Attachment content was empty.');
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    const filename = attachment.filename || att.filename || 'attachment';
    const contentType = attachment.content_type || att.content_type || 'application/octet-stream';
    const blob = new Blob([bytes], { type: contentType });
    const file = new File([blob], filename, { type: contentType });
    return { blob, file, filename, contentType, size: bytes.length };
  }, []);

  const loadWorkspaceOptions = useCallback(async () => {
    if (workspaceOptionsLoadedRef.current || workspaceOptionsLoading) return;
    setWorkspaceOptionsLoading(true);
    try {
      const [wsRows, jobRows] = await Promise.all([
        listSpokeEntities('workspace', { limit: 100 }).catch(() => []),
        isAdmin
          ? listSpokeEntities('job_application', { publicRead: false, limit: 50 }).catch(() => [])
          : Promise.resolve([]),
      ]);
      const map = new Map();
      for (const w of Array.isArray(wsRows) ? wsRows : []) {
        const slug = String(w?.slug || '').trim().toLowerCase();
        if (!slug) continue;
        map.set(slug, {
          slug,
          name: w.name || slug,
          kind: w.workspace_kind || 'workspace',
        });
      }
      for (const j of Array.isArray(jobRows) ? jobRows : []) {
        const slug = String(j?.slug || '').trim().toLowerCase();
        if (!slug || map.has(slug)) continue;
        map.set(slug, {
          slug,
          name: j.name || (j.company ? `${j.company} — ${j.roleTitle || slug}` : slug),
          kind: 'job_application',
        });
      }
      const list = Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
      if (isAdmin) {
        list.unshift({
          slug: 'finance',
          name: 'Finance (Direct L1 Access)',
          kind: 'finance_l1',
        });
      }
      setWorkspaceOptions(list);
      workspaceOptionsLoadedRef.current = true;
    } finally {
      setWorkspaceOptionsLoading(false);
    }
  }, [isAdmin, workspaceOptionsLoading]);

  const handleInviteToWorkspace = useCallback(
    async ({ workspaceSlug: targetWs, email, name, role, sendEmail }) => {
      const json = await api('/api/entities', {
        method: 'POST',
        headers: { 'X-Synolic-Workspace': targetWs },
        body: JSON.stringify({
          kind: 'workspace_invite_create',
          workspace_slug: targetWs,
          email,
          name,
          role,
          send_email: sendEmail,
          origin: typeof window !== 'undefined' ? window.location.origin : '',
        }),
      });
      if (json.already_member) {
        toast.info(json.message || `${email} is already an active member.`);
      } else {
        toast.success(
          json.email_sent
            ? `Invitation emailed to ${email}`
            : `Invitation link created for ${email}`
        );
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('synolic:workspace-members-updated', { detail: { workspace: targetWs } })
          );
        }
      }
      return json;
    },
    []
  );

  const handleSaveAttachmentToDrive = useCallback(
    async (msg, att) => {
      const { file, filename } = await fetchAttachmentFile(msg, att);
      await googleDriveService.ensureSignedIn();
      const rootId = await googleDriveService.getRootFolderId();
      const folder = await googleDriveService.ensureSubfolder(rootId, 'Email Attachments');
      const uploaded = await googleDriveService.uploadFile(folder.id, file);
      toast.success(`Saved "${filename}" to Google Drive`, {
        description: 'CloudBaud / Email Attachments',
        action: uploaded?.webViewLink
          ? {
              label: 'Open in Drive',
              onClick: () => window.open(uploaded.webViewLink, '_blank', 'noopener,noreferrer'),
            }
          : undefined,
      });
      return {
        id: uploaded?.id,
        name: uploaded?.name || filename,
        webViewLink: uploaded?.webViewLink || null,
      };
    },
    [fetchAttachmentFile]
  );

  const saveStage = useCallback(
    async (ids, stage) => {
      const prev = triage;
      const targets = ids
        .map((id) => messages.find((m) => m.id === id))
        .filter(Boolean)
        .map((msg) => {
          const isImap = isImapProvider(msg.provider);
          const isEmail = (msg.channel || 'email') === 'email';
          const tKey = isEmail ? triageKeyFor(msg) : `${msg.channel}:${msg.rawId}`;
          return { msg, tKey, isImap, isEmail };
        });

      setTriage((t) => {
        const next = { ...t };
        for (const item of targets) {
          const existing = typeof next[item.tKey] === 'object' ? next[item.tKey] : {};
          next[item.tKey] = { ...existing, stage };
        }
        return next;
      });
      try {
        await Promise.all(
          targets.map(({ msg, tKey, isImap, isEmail }) => {
            const mb = msg.account || msg.mailbox || 'default';
            const folder = msg.folder || 'INBOX';
            const slug = isImap
              ? `email-${sanitizeSlugPart(msg.provider)}-${sanitizeSlugPart(mb)}-${sanitizeSlugPart(folder)}-${msg.rawId}`
              : isEmail
                ? `email-${msg.rawId}`
                : `comms-${sanitizeSlugPart(msg.channel)}-${sanitizeSlugPart(msg.rawId)}`;
            return api('/api/entities', {
              method: 'POST',
              body: JSON.stringify({
                entity_type: TRIAGE_TYPE,
                slug,
                name: msg.subject || msg.preview || String(msg.rawId),
                data: {
                  email_id: msg.rawId,
                  pipeline_stage: stage,
                  ...(isImap
                    ? { provider: msg.provider, mailbox: mb, folder, triage_key: tKey }
                    : !isEmail
                      ? { channel: msg.channel, provider: msg.provider, triage_key: tKey }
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
    [triage, messages, triageKeyFor]
  );

  const handleDelete = useCallback(
    async (ids) => {
      if (!ids?.length) return;
      const targetSet = new Set(ids);
      const targets = messages.filter((m) => targetSet.has(m.id));
      const imapTargets = targets.filter((m) => isImapProvider(m.provider));
      const otherTargets = targets.filter((m) => !isImapProvider(m.provider));

      if (otherTargets.length > 0) {
        await saveStage(
          otherTargets.map((m) => m.id),
          'Deleted'
        );
      }
      if (imapTargets.length === 0) return;

      const groups = new Map();
      for (const m of imapTargets) {
        const type = m.direction === 'outbound' ? 'sent' : 'inbox';
        const mb = m.account || m.mailbox || '';
        const folder = m.folder || '';
        const key = `${m.provider}|${mb}|${type}|${folder}`;
        if (!groups.has(key)) groups.set(key, { provider: m.provider, mailbox: mb, type, folder, ids: [] });
        groups.get(key).ids.push(m.rawId || m.id);
      }

      try {
        await Promise.all(
          Array.from(groups.values()).map((g) =>
            api('/api/emails', {
              method: 'POST',
              body: JSON.stringify({
                provider: g.provider,
                mailbox: g.mailbox,
                action: 'delete',
                type: g.type,
                folder: g.folder,
                ids: g.ids,
              }),
            })
          )
        );
        const removeIds = new Set(imapTargets.map((m) => makeUiId(m)));
        setInbound((prev) => prev.filter((m) => !removeIds.has(makeUiId({ ...m, rawId: m.id, channel: 'email', direction: 'inbound', folder: m.folder || 'INBOX' }))));
        setOutbound((prev) => prev.filter((m) => !removeIds.has(makeUiId({ ...m, rawId: m.id, channel: 'email', direction: 'outbound', folder: m.folder || 'INBOX.Sent' }))));
      } catch (e) {
        setError(`Delete failed: ${e.message}`);
      }
    },
    [messages, saveStage]
  );

  const handleToggleRead = useCallback(async (msg) => {
    if (!msg || !isImapProvider(msg.provider)) return;
    const nextSeen = msg.seen === false;
    const action = nextSeen ? 'mark_read' : 'mark_unread';
    const type = msg.direction === 'outbound' ? 'sent' : 'inbox';
    const mb = msg.account || msg.mailbox || '';
    const folder = msg.folder || (type === 'sent' ? 'INBOX.Sent' : 'INBOX');
    try {
      await api('/api/emails', {
        method: 'POST',
        body: JSON.stringify({
          provider: msg.provider,
          mailbox: mb,
          action,
          type,
          folder,
          ids: [msg.rawId || msg.id],
        }),
      });
      const setter = msg.direction === 'outbound' ? setOutbound : setInbound;
      setter((prev) =>
        prev.map((m) =>
          m.provider === msg.provider && m.account === mb && (m.folder || folder) === folder && String(m.id) === String(msg.rawId)
            ? { ...m, seen: nextSeen }
            : m
        )
      );
    } catch (e) {
      setError(`Flag update failed: ${e.message}`);
    }
  }, []);

  const enabledConnectorForChannel = useCallback(
    (chKey) => {
      const ch = (channelCatalog || []).find((c) => c.key === chKey);
      if (!ch || !Array.isArray(ch.providers)) return null;
      return ch.providers.find((p) => p.record?.enabled) || null;
    },
    [channelCatalog]
  );

  const sendOmnichannelMessage = useCallback(
    async ({ channel, to, from, subject, text, provider }) => {
      const connector = enabledConnectorForChannel(channel);
      if (!connector) {
        throw new Error(
          `${formatChannelLabel(channel)} is not enabled yet. Enable a provider in Settings → Communication Channels.`
        );
      }
      const externalId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const slug = `comms-${sanitizeSlugPart(channel)}-${externalId}`;
      await api('/api/entities', {
        method: 'POST',
        body: JSON.stringify({
          entity_type: COMMS_MESSAGE_TYPE,
          slug,
          name: `${formatChannelLabel(channel)} to ${Array.isArray(to) ? to.join(', ') : to}`,
          status: 'queued',
          data: {
            channel,
            provider: provider || connector.key,
            direction: 'outbound',
            external_message_id: externalId,
            from_handle: from || connector.record?.config?.from_number || connector.record?.config?.phone_number_id || '',
            to_handles: Array.isArray(to) ? to : [to],
            account: from || connector.record?.config?.from_number || '',
            subject: subject || '',
            body_text: text,
            sent_at: new Date().toISOString(),
            seen: true,
          },
        }),
      });
    },
    [enabledConnectorForChannel]
  );

  const handleReply = async (msg, text) => {
    const ch = String(msg.channel || 'email').toLowerCase();
    try {
      if (ch !== 'email') {
        await sendOmnichannelMessage({
          channel: ch,
          provider: msg.provider,
          from: msg.account || '',
          to: [msg.from],
          subject: msg.subject,
          text,
        });
        setTimeout(refresh, 800);
        return;
      }

      const replyTo = msg.reply_to?.[0] || msg.from;
      const isImap = isImapProvider(msg.provider);
      const account = msg.account || msg.mailbox || '';
      await api('/api/emails', {
        method: 'POST',
        body: JSON.stringify({
          provider: isImap ? msg.provider : 'resend',
          ...(isImap ? { mailbox: account } : account && account !== 'cloudbaud.com' ? { from: account } : {}),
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

  const handleComposeSend = async ({ channel = 'email', provider, from, to, cc, subject, text }) => {
    try {
      if (channel !== 'email') {
        await sendOmnichannelMessage({ channel, provider, from, to, subject, text });
        setTimeout(refresh, 800);
        return;
      }

      const inferredProvider =
        provider ||
        (hostingerMailboxes.some((m) => m.hasPassword && m.email === from)
          ? 'hostinger'
          : gmailMailboxes.some((m) => m.hasPassword && m.email === from)
            ? 'gmail'
            : 'resend');
      const isImap = isImapProvider(inferredProvider);
      await api('/api/emails', {
        method: 'POST',
        body: JSON.stringify({
          provider: inferredProvider,
          ...(isImap
            ? {
                mailbox:
                  from ||
                  (inferredProvider === 'gmail' ? gmailMeta?.defaultMailbox : hostingerMeta?.defaultMailbox) ||
                  '',
              }
            : from
              ? { from }
              : {}),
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

  const channelOptions = useMemo(() => {
    const countsByChannel = new Map();
    for (const m of messages) {
      const ch = String(m.channel || 'email').toLowerCase();
      countsByChannel.set(ch, (countsByChannel.get(ch) || 0) + 1);
    }
    const keys = new Set(CORE_CHANNELS.map((c) => c.id));
    for (const ch of channelCatalog || []) {
      if (ch.providers?.some((p) => p.record?.enabled)) keys.add(ch.key);
    }
    for (const k of countsByChannel.keys()) keys.add(k);

    const list = [{ id: 'all', label: 'All', count: messages.length, connected: true }];
    for (const key of keys) {
      const connected =
        key === 'email'
          ? Boolean(hostingerMeta?.configured || gmailMeta?.configured || resendMeta?.configured)
          : Boolean(enabledConnectorForChannel(key));
      list.push({
        id: key,
        label: formatChannelLabel(key),
        count: countsByChannel.get(key) || 0,
        connected,
      });
    }
    return list;
  }, [messages, channelCatalog, hostingerMeta, gmailMeta, resendMeta, enabledConnectorForChannel]);

  const accountOptions = useMemo(() => {
    const opts = [];
    const seen = new Set();
    const push = (o) => {
      const key = `${o.channel}:${o.provider}:${o.id}`;
      if (seen.has(key)) return;
      seen.add(key);
      opts.push(o);
    };
    for (const mb of hostingerMailboxes) {
      push({
        id: mb.email,
        label: `${mb.email} (Hostinger)`,
        channel: 'email',
        provider: 'hostinger',
        ready: Boolean(mb.hasPassword),
      });
    }
    for (const mb of gmailMailboxes) {
      push({
        id: mb.email,
        label: `${mb.email} (Gmail)`,
        channel: 'email',
        provider: 'gmail',
        ready: Boolean(mb.hasPassword),
      });
    }
    for (const a of resendAccounts) {
      push({
        id: a.address,
        label: `${a.address} (Resend)`,
        channel: 'email',
        provider: 'resend',
        ready: Boolean(resendMeta?.configured),
      });
    }
    for (const ch of channelCatalog || []) {
      if (ch.key === 'email') continue;
      for (const p of ch.providers || []) {
        if (!p.record?.enabled) continue;
        const handle =
          p.record?.config?.from_number ||
          p.record?.config?.phone_number_id ||
          p.record?.config?.username ||
          p.label;
        push({
          id: handle,
          label: `${handle} (${formatChannelLabel(ch.key)})`,
          channel: ch.key,
          provider: p.key,
          ready: true,
        });
      }
    }
    return opts;
  }, [hostingerMailboxes, gmailMailboxes, resendAccounts, resendMeta, channelCatalog]);

  const composeFromOptions = useMemo(() => {
    const opts = [];
    for (const mb of hostingerMailboxes) {
      if (!mb.hasPassword) continue;
      opts.push({
        value: mb.email,
        label: `${mb.email} (Hostinger SMTP)`,
        channel: 'email',
        provider: 'hostinger',
      });
    }
    for (const mb of gmailMailboxes) {
      if (!mb.hasPassword) continue;
      opts.push({
        value: mb.email,
        label: `${mb.email} (Gmail SMTP)`,
        channel: 'email',
        provider: 'gmail',
      });
    }
    for (const a of resendAccounts) {
      opts.push({
        value: a.address,
        label: a.display_name ? `${a.display_name} <${a.address}> (Resend)` : `${a.address} (Resend)`,
        channel: 'email',
        provider: 'resend',
      });
    }
    for (const ch of channelCatalog || []) {
      if (ch.key === 'email') continue;
      for (const p of ch.providers || []) {
        if (!p.record?.enabled) continue;
        const handle =
          p.record?.config?.from_number ||
          p.record?.config?.phone_number_id ||
          p.record?.config?.username ||
          p.label;
        opts.push({
          value: handle,
          label: `${handle} (${p.label})`,
          channel: ch.key,
          provider: p.key,
        });
      }
    }
    return opts;
  }, [hostingerMailboxes, gmailMailboxes, resendAccounts, channelCatalog]);

  const composeChannels = useMemo(
    () => channelOptions.filter((c) => c.id !== 'all').map((c) => ({ id: c.id, label: c.label })),
    [channelOptions]
  );

  const defaultComposeFrom = useMemo(() => {
    if (activeAccount && activeAccount !== 'all') return activeAccount;
    return hostingerMeta?.defaultMailbox || composeFromOptions[0]?.value || '';
  }, [activeAccount, hostingerMeta, composeFromOptions]);

  const activeFolderLabel = PIPELINE_FOLDERS.find((f) => f.id === activeFolderId)?.label || 'All Mail';

  const jobAgentProvider = useMemo(() => {
    if (hostingerMailboxes.some((m) => m.hasPassword && (activeAccount === 'all' || m.email === activeAccount))) {
      return 'hostinger';
    }
    return 'resend';
  }, [hostingerMailboxes, activeAccount]);

  const jobAgentMailbox = useMemo(() => {
    if (jobAgentProvider !== 'hostinger') return '';
    if (activeAccount !== 'all' && hostingerMailboxes.some((m) => m.hasPassword && m.email === activeAccount)) {
      return activeAccount;
    }
    return hostingerMeta?.defaultMailbox || hostingerMailboxes.find((m) => m.hasPassword)?.email || '';
  }, [jobAgentProvider, activeAccount, hostingerMailboxes, hostingerMeta]);

  const nothingConfigured =
    providersInfo && !hostingerMeta?.configured && !gmailMeta?.configured && !resendMeta?.configured && commsMessages.length === 0;

  return (
    <div className="flex flex-col h-full min-h-0" style={{ background: 'var(--bg-primary)' }}>
      <div
        className="flex items-center justify-between gap-2.5 px-4 py-2 border-b text-sm flex-wrap shrink-0"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border disabled:opacity-50 text-xs font-medium cursor-pointer hover:opacity-85"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Syncing...' : 'Sync All'}</span>
          </button>

          <button
            type="button"
            onClick={() => setComposeOpen(true)}
            disabled={nothingConfigured}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded disabled:opacity-50 text-xs font-medium cursor-pointer hover:opacity-90"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg, #ffffff)' }}
          >
            <PenSquare className="w-3.5 h-3.5" />
            <span>Compose</span>
          </button>

          <button
            type="button"
            onClick={() => setJobAgentOpen(true)}
            disabled={nothingConfigured}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border disabled:opacity-50 text-xs font-medium cursor-pointer hover:opacity-85"
            style={{
              background: 'var(--accent-soft)',
              borderColor: 'color-mix(in srgb, var(--accent) 40%, transparent)',
              color: 'var(--accent)',
            }}
            title="Run Prospector, Qualifier, Developer, Solutioner, Prover & Applicant agents"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Pipeline Agents</span>
          </button>

          <span className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
            {activeFolderLabel}
          </span>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {lastSync
              ? `Unified · Last sync: ${formatTimeWithZone(new Date(lastSync))} · ${messages.length.toLocaleString()} total`
              : loading
                ? 'Syncing all accounts & channels...'
                : 'Not synced'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {error && (
            <span role="alert" className="text-xs" style={{ color: 'var(--status-warn)' }}>
              {error}
            </span>
          )}
          <Link
            to="/settings/channels/email"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border text-xs hover:opacity-85"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border)',
              color: 'var(--text-secondary)',
            }}
            title="Manage Email, WhatsApp, SMS, Slack & Telegram accounts"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>Manage Channels</span>
          </Link>
        </div>
      </div>

      {sourceWarnings.length > 0 && (
        <div
          className="px-4 py-1.5 border-b text-xs flex flex-wrap items-center justify-between gap-2 shrink-0"
          style={{
            background: 'color-mix(in srgb, var(--status-warn) 10%, var(--bg-surface))',
            borderColor: 'var(--border)',
            color: 'var(--text-primary)',
          }}
        >
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--status-warn)' }} />
            <span className="truncate">{sourceWarnings.join(' | ')}</span>
          </span>
          <Link
            to="/settings/channels/email"
            className="px-2 py-0.5 rounded border text-xs font-medium shrink-0 hover:opacity-85"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          >
            Fix Credentials
          </Link>
        </div>
      )}

      {nothingConfigured && (
        <div
          className="px-4 py-2.5 border-b text-xs flex flex-wrap items-center justify-between gap-2 shrink-0"
          style={{
            background: 'color-mix(in srgb, var(--status-warn) 10%, var(--bg-surface))',
            borderColor: 'var(--border)',
            color: 'var(--text-primary)',
          }}
        >
          <span>
            No communication channels are connected yet. Enable <strong>Hostinger Email</strong>,{' '}
            <strong>Gmail</strong>, <strong>Resend</strong>, <strong>WhatsApp</strong>, or <strong>SMS</strong> in Settings.
          </span>
          <Link
            to="/settings/channels/email"
            className="px-2.5 py-1 rounded border font-medium"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          >
            Configure Channels
          </Link>
        </div>
      )}

      <UnifiedInbox
        tenant="cloudbaud"
        domain="cloudbaud.com"
        folders={PIPELINE_FOLDERS}
        messages={messages}
        title="Unified Inbox"
        activeFolderId={activeFolderId}
        onFolderChange={(fid) => updateParams({ folder: fid })}
        hideFolderSidebar={true}
        channels={channelOptions}
        activeChannel={activeChannel}
        onChannelChange={(ch) => updateParams({ channel: ch === 'all' ? null : ch, account: null, mailbox: null })}
        accounts={accountOptions}
        activeAccount={activeAccount}
        onAccountChange={(acct) => updateParams({ account: acct === 'all' ? null : acct, mailbox: null })}
        onSelect={loadDetail}
        onReply={handleReply}
        onDelete={handleDelete}
        onMoveToStage={(id, stage) => saveStage([id], stage)}
        onToggleRead={handleToggleRead}
        onLoadAttachmentBlob={fetchAttachmentFile}
        onSaveAttachmentToDrive={handleSaveAttachmentToDrive}
        onOpenQualifyingEmail={handleOpenQualifyingEmail}
        onInviteToWorkspace={handleInviteToWorkspace}
        workspaceOptions={workspaceOptions}
        workspaceOptionsLoading={workspaceOptionsLoading}
        defaultWorkspaceSlug={workspaceSlug}
        onLoadWorkspaceOptions={loadWorkspaceOptions}
        onRefresh={refresh}
        composeOpen={composeOpen}
        onCloseCompose={() => setComposeOpen(false)}
        onSendCompose={handleComposeSend}
        composeFromLabel={defaultComposeFrom || 'CloudBaud'}
        composeChannels={composeChannels}
        composeFromOptions={composeFromOptions}
        defaultComposeFrom={defaultComposeFrom}
      />

      <JobAgentDrawer
        open={jobAgentOpen}
        onClose={() => setJobAgentOpen(false)}
        provider={jobAgentProvider}
        mailbox={jobAgentMailbox}
        account={activeAccount}
        api={api}
        onApplied={refresh}
      />

      <QualifyingEmailModal
        open={Boolean(qualifyingMsg)}
        message={hydratedQualifyingMsg}
        onClose={() => setQualifyingMsg(null)}
        provider={jobAgentProvider}
        mailbox={jobAgentMailbox}
        activeAccount={activeAccount}
        api={api}
        onSent={refresh}
      />
    </div>
  );
}
