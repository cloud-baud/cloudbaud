/* global process */
// Server-side /api/emails endpoint for the CloudBaud Unified Inbox (Netlify Functions v2 + Vite dev middleware).
// Supports both Resend (default, with virtual @cloudbaud.com accounts in saas.entities) and
// Hostinger Business Email (IMAP + SMTP via ?provider=hostinger).
// Every call requires a valid Hub session JWT.
//
//   GET  /api/emails?action=providers
//   GET  /api/emails?action=folders&provider=hostinger&mailbox=...
//   GET  /api/emails?action=list&type=inbox|sent|trash&limit=N&provider=resend|hostinger&account=...&mailbox=...
//   GET  /api/emails?action=get&id=...&type=inbox|sent|trash&provider=resend|hostinger&mailbox=...
//   POST /api/emails { provider?, mailbox?, action: 'send'|'mark_read'|'mark_unread'|'flag'|'unflag'|'delete'|'move', ... }

import {
  hasGmailEnvConfigured,
  listConfiguredGmailMailboxes,
  loadGmailConnectorConfig,
  resolveGmailCredentials,
} from './_gmailMailClient.js';
import {
  getHostingerAttachment,
  getHostingerMessage,
  listConfiguredHostingerMailboxes,
  listHostingerFolders,
  listHostingerInboxWithPipelineFolders,
  listHostingerMessages,
  loadHostingerConnectorConfig,
  moveHostingerMessagesToNamedFolder,
  moveOrDeleteHostingerMessages,
  resolveMailboxCredentials,
  sendHostingerMessage,
  updateHostingerFlags,
} from './_hostingerMailClient.js';
import { loadEmailAccounts, visibleAccountsForCaller } from './email-accounts.js';

const RESEND_API = 'https://api.resend.com';
const ALLOWED_FROM_DOMAIN = 'cloudbaud.com';
const DEFAULT_FROM = 'CloudBaud Team <team@cloudbaud.com>';
const ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'sys_admin', 'sysadmin']);

function getHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return headers.get(name) || headers.get(name.toLowerCase()) || '';
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return Array.isArray(v) ? v[0] || '' : String(v || '');
  }
  return '';
}

function resolveEnv(env = process.env) {
  return {
    appSlug: String(env.APP_SLUG || env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase(),
    appDomain: String(env.APP_DOMAIN || env.VITE_APP_DOMAIN || ALLOWED_FROM_DOMAIN).trim().toLowerCase(),
    hubUrl: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || env.VITE_SUPABASE_HUB_URL || '').trim().replace(/\/$/, ''),
    hubKey: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY || env.VITE_SUPABASE_HUB_PUBLISHABLE_KEY || '').trim(),
    spokeUrl: String(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, ''),
    spokeKey: String(env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim(),
    resendKey: String(env.RESEND_API_KEY || '').trim(),
  };
}

async function verifyHubCaller(headers, cfg) {
  const auth = getHeader(headers, 'authorization');
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) return { ok: false, status: 401, error: 'Hub JWT Bearer token required.' };
  const res = await fetch(`${cfg.hubUrl}/auth/v1/user`, {
    headers: { apikey: cfg.hubKey, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return { ok: false, status: 401, error: `Invalid or expired Hub session (HTTP ${res.status}).` };
  const user = await res.json();
  const email = String(user?.email || '').trim().toLowerCase();
  if (!email) return { ok: false, status: 401, error: 'Hub session user has no email.' };

  let roles = [];
  try {
    const rpcRes = await fetch(`${cfg.hubUrl}/rest/v1/rpc/current_roles`, {
      method: 'POST',
      headers: {
        apikey: cfg.hubKey,
        Authorization: `Bearer ${token}`,
        'Content-Profile': 'udm',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_app_slug: cfg.appSlug }),
    });
    if (rpcRes.ok) {
      const parsed = await rpcRes.json();
      if (Array.isArray(parsed)) roles = parsed.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean);
    }
  } catch { /* fallback below */ }

  if (roles.length === 0) {
    if (email === `admin@${cfg.appDomain}`) roles = ['app_admin'];
    else if (email === 'admin@synolic.tech') roles = ['sys_admin'];
  }

  const viewAsRole = String(getHeader(headers, 'x-synolic-view-as-role') || '').trim().toLowerCase();
  const realIsAdmin = roles.some((r) => ADMIN_ROLES.has(r));
  const viewAsActive = Boolean(viewAsRole);
  const isAdmin = viewAsActive ? (realIsAdmin && ADMIN_ROLES.has(viewAsRole)) : realIsAdmin;

  return {
    ok: true,
    email,
    roles,
    isAdmin,
    realIsAdmin,
    viewAsActive,
    viewAsRole,
  };
}

async function getSpokeAccountsForCaller(cfg, caller) {
  if (!cfg.spokeUrl || !cfg.spokeKey) return { allActive: [], visible: [] };
  try {
    const loaded = await loadEmailAccounts(cfg, cfg.appSlug, cfg.appDomain);
    const allActive = loaded.filter((a) => a.status === 'ACTIVE' && a.is_active !== false);
    const visible = visibleAccountsForCaller(allActive, caller);
    return { allActive, visible };
  } catch {
    return { allActive: [], visible: [] };
  }
}

async function resend(cfg, path, init = {}) {
  const res = await fetch(`${RESEND_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${cfg.resendKey}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  if (!res.ok) {
    const msg = json?.message || json?.error || text.slice(0, 200) || `HTTP ${res.status}`;
    const err = new Error(`Resend ${path.split('?')[0]} failed: ${msg}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

async function listAll(cfg, basePath, limit) {
  const out = [];
  let after = null;
  while (out.length < limit) {
    const page = Math.min(100, limit - out.length);
    const qs = `limit=${page}${after ? `&after=${encodeURIComponent(after)}` : ''}`;
    const json = await resend(cfg, `${basePath}?${qs}`);
    const data = Array.isArray(json?.data) ? json.data : [];
    out.push(...data);
    if (!json?.has_more || data.length === 0) break;
    after = data[data.length - 1].id;
  }
  return out;
}

const toArray = (v) => (Array.isArray(v) ? v : v ? [v] : []);

function bareEmail(raw) {
  const s = String(raw || '').trim();
  const match = s.match(/<([^>]+)>/);
  return (match ? match[1] : s).trim().toLowerCase();
}

function addressesForAccount(acct) {
  if (!acct) return [];
  return [acct.address, ...(acct.aliases || [])].map((x) => String(x || '').trim().toLowerCase()).filter(Boolean);
}

// Resend returns both ISO strings and Postgres-style timestamps ("2026-12-08 21:38:06.334000+00").
function toIso(raw) {
  if (!raw) return null;
  const s = String(raw).trim().replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00');
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function normalize(m, direction) {
  return {
    id: m.id,
    direction,
    from: m.from || '',
    to: toArray(m.to),
    cc: toArray(m.cc),
    reply_to: toArray(m.reply_to),
    subject: m.subject || '(no subject)',
    created_at: toIso(m.created_at),
    message_id: m.message_id || null,
    last_event: m.last_event || null,
    attachments: (m.attachments || []).map((a) => ({ id: a.id, filename: a.filename, content_type: a.content_type, size: a.size })),
    ...(m.text !== undefined ? { text: m.text || '' } : {}),
    ...(m.html !== undefined ? { html: m.html || '' } : {}),
  };
}

function pickFrom(requested, callerEmail) {
  const candidates = [requested, callerEmail];
  for (const c of candidates) {
    const s = String(c || '').trim();
    const addr = bareEmail(s);
    if (addr.endsWith(`@${ALLOWED_FROM_DOMAIN}`)) return s;
  }
  return DEFAULT_FROM;
}

function normalizeHostingerType(rawType) {
  const t = String(rawType || 'inbox').trim().toLowerCase();
  if (t === 'sent' || t === 'trash' || t === 'drafts' || t === 'spam') return t;
  return 'inbox';
}

export async function handleEmailsRequest({ method, url, headers, body, env = process.env }) {
  const cfg = resolveEnv(env);
  if (!cfg.hubUrl || !cfg.hubKey) return { status: 500, body: { ok: false, error: 'Hub credentials are not configured on the server.' } };

  const caller = await verifyHubCaller(headers, cfg);
  if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
  if (caller.viewAsActive && !caller.isAdmin) {
    return { status: 403, body: { ok: false, error: 'Access denied.' } };
  }

  const parsed = new URL(url || '/api/emails', 'http://localhost');
  const upper = String(method || 'GET').toUpperCase();
  const input = body && typeof body === 'object' ? body : {};
  const hasHostingerEnv = Boolean(
    String(env.HOSTINGER_EMAIL_PASSWORD || '').trim() ||
    String(env.HOSTINGER_MAILBOX_CREDENTIALS_JSON || '').trim()
  );
  const defaultProvider = hasHostingerEnv
    ? 'hostinger'
    : (cfg.resendKey ? 'resend' : (hasGmailEnvConfigured(env) ? 'gmail' : 'hostinger'));
  const provider = String(
    upper === 'GET'
      ? parsed.searchParams.get('provider') || defaultProvider
      : input.provider || parsed.searchParams.get('provider') || defaultProvider
  ).trim().toLowerCase();

  try {
    if (upper === 'GET') {
      const action = String(parsed.searchParams.get('action') || 'list').trim().toLowerCase();

      if (action === 'providers') {
        if (!caller.isAdmin) {
          const spokeAccounts = await getSpokeAccountsForCaller(cfg, caller);
          if (spokeAccounts.visible.length === 0) {
            return { status: 403, body: { ok: false, error: 'Access denied.' } };
          }
          return {
            status: 200,
            body: {
              ok: true,
              providers: [
                {
                  id: 'resend',
                  label: 'Resend',
                  configured: Boolean(cfg.resendKey),
                  mailboxes: [],
                  accounts: spokeAccounts.visible.map((a) => ({
                    id: a.id,
                    address: a.address,
                    display_name: a.display_name,
                    account_type: a.account_type,
                    aliases: a.aliases || [],
                    status: a.status,
                  })),
                },
              ],
            },
          };
        }
        const [connectorCfg, gmailConnectorCfg, spokeAccounts] = await Promise.all([
          loadHostingerConnectorConfig(env),
          loadGmailConnectorConfig(env),
          getSpokeAccountsForCaller(cfg, caller),
        ]);
        const hostingerMeta = listConfiguredHostingerMailboxes(env, connectorCfg);
        const gmailMeta = listConfiguredGmailMailboxes(env, gmailConnectorCfg);
        return {
          status: 200,
          body: {
            ok: true,
            providers: [
              {
                id: 'resend',
                label: 'Resend',
                configured: Boolean(cfg.resendKey),
                mailboxes: ['cloudbaud.com'],
                accounts: spokeAccounts.visible.map((a) => ({
                  id: a.id,
                  address: a.address,
                  display_name: a.display_name,
                  account_type: a.account_type,
                  aliases: a.aliases || [],
                  status: a.status,
                })),
              },
              {
                id: 'hostinger',
                label: 'Hostinger Email',
                configured: hostingerMeta.configured,
                defaultMailbox: hostingerMeta.defaultMailbox,
                mailboxes: hostingerMeta.mailboxes,
              },
              {
                id: 'gmail',
                label: 'Gmail (IMAP / SMTP)',
                configured: gmailMeta.configured,
                defaultMailbox: gmailMeta.defaultMailbox,
                mailboxes: gmailMeta.mailboxes,
              },
            ],
          },
        };
      }

      if (provider === 'hostinger' || provider === 'gmail') {
        if (!caller.isAdmin) {
          return { status: 403, body: { ok: false, error: 'Access denied.' } };
        }
        const isGmail = provider === 'gmail';
        const providerLabel = isGmail ? 'Gmail' : 'Hostinger';
        const requestedMailbox = parsed.searchParams.get('mailbox') || '';
        const connectorCfg = isGmail
          ? await loadGmailConnectorConfig(env)
          : await loadHostingerConnectorConfig(env);
        const creds = isGmail
          ? resolveGmailCredentials(env, connectorCfg, requestedMailbox)
          : resolveMailboxCredentials(env, connectorCfg, requestedMailbox);
        const type = normalizeHostingerType(parsed.searchParams.get('type'));
        const folder = parsed.searchParams.get('folder') || '';

        if (action === 'folders') {
          const folders = await listHostingerFolders(creds);
          return { status: 200, body: { ok: true, provider, mailbox: creds.email, folders } };
        }

        if (action === 'list') {
          const limit = Math.min(Math.max(Number(parsed.searchParams.get('limit') || 100), 1), 250);
          const includePipeline = !isGmail && ['1', 'true'].includes(
            String(parsed.searchParams.get('include_pipeline') || '').toLowerCase()
          );
          const result =
            type === 'inbox' && !folder && includePipeline
              ? await listHostingerInboxWithPipelineFolders(creds, { limit })
              : await listHostingerMessages(creds, { type, folder, limit });
          return {
            status: 200,
            body: {
              ok: true,
              provider,
              mailbox: creds.email,
              type,
              folder: result.folder,
              ...(result.foldersScanned ? { foldersScanned: result.foldersScanned } : {}),
              emails: result.emails,
            },
          };
        }

        if (action === 'get') {
          const id = String(parsed.searchParams.get('id') || '').trim();
          if (!/^\d{1,12}$/.test(id)) return { status: 400, body: { ok: false, error: `Valid numeric ${providerLabel} message UID is required.` } };
          const markSeenParam = parsed.searchParams.get('markSeen');
          const markSeen = markSeenParam === null ? true : markSeenParam !== '0' && markSeenParam !== 'false';
          const email = await getHostingerMessage(creds, { uid: id, type, folder, markSeen });
          return { status: 200, body: { ok: true, provider, mailbox: creds.email, email } };
        }

        if (action === 'attachment') {
          const id = String(parsed.searchParams.get('id') || '').trim();
          if (!/^\d{1,12}$/.test(id)) return { status: 400, body: { ok: false, error: `Valid numeric ${providerLabel} message UID is required.` } };
          const index = parsed.searchParams.get('index');
          const attachmentId = String(parsed.searchParams.get('attachmentId') || '').trim();
          const attachment = await getHostingerAttachment(creds, { uid: id, type, folder, index, attachmentId });
          return { status: 200, body: { ok: true, provider, mailbox: creds.email, attachment } };
        }

        return { status: 400, body: { ok: false, error: `Unknown ${providerLabel} GET action: ${action}` } };
      }

      if (provider !== 'resend') {
        return { status: 400, body: { ok: false, error: `Unknown email provider: ${provider}` } };
      }
      if (!cfg.resendKey) return { status: 500, body: { ok: false, error: 'RESEND_API_KEY is not configured on the server.' } };

      const type = parsed.searchParams.get('type') === 'sent' ? 'sent' : 'inbox';
      const base = type === 'sent' ? '/emails' : '/emails/receiving';
      const direction = type === 'sent' ? 'outbound' : 'inbound';

      if (action === 'list') {
        const limit = Math.min(Math.max(Number(parsed.searchParams.get('limit') || 200), 1), 1000);
        const requestedAccountRaw = String(parsed.searchParams.get('account') || '').trim();
        const requestedAccount = requestedAccountRaw && requestedAccountRaw.toLowerCase() !== 'all'
          ? bareEmail(requestedAccountRaw)
          : '';

        const { allActive, visible } = await getSpokeAccountsForCaller(cfg, caller);

        // Fail closed: non-admins with no assigned email account cannot read company mail.
        if (!caller.isAdmin && visible.length === 0) {
          return { status: 403, body: { ok: false, error: 'Access denied.' } };
        }

        let targetSet = null;
        if (requestedAccount) {
          const matchVisible = visible.find((a) => addressesForAccount(a).includes(requestedAccount));
          if (!caller.isAdmin && !matchVisible) {
            return { status: 403, body: { ok: false, error: 'Access denied.' } };
          }
          const matchAny = matchVisible || allActive.find((a) => addressesForAccount(a).includes(requestedAccount));
          targetSet = new Set(matchAny ? addressesForAccount(matchAny) : [requestedAccount]);
        } else if (!caller.isAdmin) {
          targetSet = new Set(visible.flatMap((a) => addressesForAccount(a)));
        }

        const rows = await listAll(cfg, base, limit);
        let emails = rows.map((m) => normalize(m, direction));
        if (targetSet) {
          emails = emails.filter((m) => {
            if (direction === 'outbound') {
              return targetSet.has(bareEmail(m.from));
            }
            const recipients = [...(m.to || []), ...(m.cc || [])].map(bareEmail);
            return recipients.some((addr) => targetSet.has(addr));
          });
        }

        return {
          status: 200,
          body: {
            ok: true,
            provider: 'resend',
            ...(requestedAccount ? { account: requestedAccount } : {}),
            type,
            emails,
          },
        };
      }

      if (action === 'get') {
        const id = String(parsed.searchParams.get('id') || '').trim();
        if (!/^[0-9a-zA-Z-]{8,64}$/.test(id)) return { status: 400, body: { ok: false, error: 'Valid id is required.' } };
        const { visible } = await getSpokeAccountsForCaller(cfg, caller);
        if (!caller.isAdmin && visible.length === 0) {
          return { status: 403, body: { ok: false, error: 'Access denied.' } };
        }
        const m = await resend(cfg, `${base}/${encodeURIComponent(id)}`);
        const normalized = normalize(m, direction);
        if (!caller.isAdmin) {
          const targetSet = new Set(visible.flatMap((a) => addressesForAccount(a)));
          const allowed = direction === 'outbound'
            ? targetSet.has(bareEmail(normalized.from))
            : [...(normalized.to || []), ...(normalized.cc || [])].map(bareEmail).some((addr) => targetSet.has(addr));
          if (!allowed) {
            return { status: 403, body: { ok: false, error: 'Access denied.' } };
          }
        }
        return { status: 200, body: { ok: true, provider: 'resend', email: normalized } };
      }

      if (action === 'attachment') {
        const id = String(parsed.searchParams.get('id') || '').trim();
        const attachmentId = String(parsed.searchParams.get('attachmentId') || '').trim();
        if (!/^[0-9a-zA-Z-]{8,64}$/.test(id) || !attachmentId) {
          return { status: 400, body: { ok: false, error: 'Valid message id and attachmentId are required.' } };
        }
        const attMeta = await resend(cfg, `${base}/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}`);
        const downloadUrl = attMeta?.download_url || '';
        if (!downloadUrl) {
          return { status: 404, body: { ok: false, error: 'Resend attachment download URL not available.' } };
        }
        const fileRes = await fetch(downloadUrl);
        if (!fileRes.ok) {
          return { status: 502, body: { ok: false, error: `Failed to download Resend attachment (HTTP ${fileRes.status}).` } };
        }
        const arr = await fileRes.arrayBuffer();
        if (arr.byteLength > 15 * 1024 * 1024) {
          return { status: 413, body: { ok: false, error: 'Attachment exceeds the 15 MB inline download limit.' } };
        }
        return {
          status: 200,
          body: {
            ok: true,
            provider: 'resend',
            attachment: {
              id: attMeta.id || attachmentId,
              filename: attMeta.filename || 'attachment',
              content_type: attMeta.content_type || fileRes.headers.get('content-type') || 'application/octet-stream',
              size: arr.byteLength,
              content_base64: Buffer.from(arr).toString('base64'),
            },
          },
        };
      }

      return { status: 400, body: { ok: false, error: `Unknown action: ${action}` } };
    }

    if (upper === 'POST') {
      const action = String(input.action || '').trim().toLowerCase();

      if (provider === 'hostinger' || provider === 'gmail') {
        if (!caller.isAdmin) {
          return { status: 403, body: { ok: false, error: 'Access denied.' } };
        }
        const isGmail = provider === 'gmail';
        const providerLabel = isGmail ? 'Gmail' : 'Hostinger';
        const connectorCfg = isGmail
          ? await loadGmailConnectorConfig(env)
          : await loadHostingerConnectorConfig(env);
        const creds = isGmail
          ? resolveGmailCredentials(env, connectorCfg, input.mailbox || '')
          : resolveMailboxCredentials(env, connectorCfg, input.mailbox || '');
        const type = normalizeHostingerType(input.type);
        const folder = String(input.folder || '').trim();

        if (action === 'send') {
          const sent = await sendHostingerMessage(creds, {
            to: input.to,
            cc: input.cc,
            bcc: input.bcc,
            subject: input.subject,
            text: input.text,
            html: input.html,
            inReplyTo: input.inReplyTo,
            attachments: input.attachments,
          });
          return { status: 200, body: { ok: true, provider, mailbox: creds.email, id: sent.id, from: sent.from } };
        }

        if (action === 'mark_read' || action === 'mark_unread' || action === 'flag' || action === 'unflag') {
          const result = await updateHostingerFlags(creds, {
            ids: input.ids,
            type,
            folder,
            ...(action === 'mark_read' ? { seen: true } : {}),
            ...(action === 'mark_unread' ? { seen: false } : {}),
            ...(action === 'flag' ? { flagged: true } : {}),
            ...(action === 'unflag' ? { flagged: false } : {}),
          });
          return { status: 200, body: { ok: true, provider, mailbox: creds.email, ...result } };
        }

        if (action === 'delete' || action === 'move') {
          if (action === 'move' && input.targetFolderName) {
            const result = await moveHostingerMessagesToNamedFolder(creds, {
              ids: input.ids,
              type,
              folder,
              targetFolderName: input.targetFolderName,
            });
            return { status: 200, body: { ok: true, provider, mailbox: creds.email, ...result } };
          }
          const result = await moveOrDeleteHostingerMessages(creds, {
            ids: input.ids,
            type,
            folder,
            action,
            targetFolder: input.targetFolder || '',
          });
          return { status: 200, body: { ok: true, provider, mailbox: creds.email, ...result } };
        }

        return { status: 400, body: { ok: false, error: `Unknown ${providerLabel} POST action: ${action}` } };
      }

      if (provider !== 'resend') {
        return { status: 400, body: { ok: false, error: `Unknown email provider: ${provider}` } };
      }
      if (!cfg.resendKey) return { status: 500, body: { ok: false, error: 'RESEND_API_KEY is not configured on the server.' } };

      if (action !== 'send') return { status: 400, body: { ok: false, error: `Unknown action: ${input.action}` } };
      const to = toArray(input.to).map((s) => String(s).trim()).filter(Boolean);
      const cc = toArray(input.cc).map((s) => String(s).trim()).filter(Boolean);
      const rawText = String(input.text || '').trim();
      if (!to.length || !rawText) return { status: 400, body: { ok: false, error: '`to` and `text` are required.' } };

      const { allActive, visible } = await getSpokeAccountsForCaller(cfg, caller);
      if (!caller.isAdmin && visible.length === 0) {
        return { status: 403, body: { ok: false, error: 'Access denied.' } };
      }
      const requestedFromBare = input.from ? bareEmail(input.from) : '';
      if (requestedFromBare && !requestedFromBare.endsWith(`@${ALLOWED_FROM_DOMAIN}`)) {
        return { status: 400, body: { ok: false, error: `From address must use @${ALLOWED_FROM_DOMAIN}.` } };
      }
      if (!caller.isAdmin) {
        const targetAddr = requestedFromBare || bareEmail(pickFrom(input.from, caller.email));
        const allowed = visible.some((a) => addressesForAccount(a).includes(targetAddr));
        if (!allowed) {
          return { status: 403, body: { ok: false, error: 'Access denied.' } };
        }
      }

      let fromHeader = pickFrom(input.from, caller.email);
      const bareSending = bareEmail(fromHeader);
      const matchedAccount =
        visible.find((a) => addressesForAccount(a).includes(bareSending)) ||
        (caller.isAdmin ? allActive.find((a) => addressesForAccount(a).includes(bareSending)) : null) ||
        null;

      if (matchedAccount) {
        if (!String(input.from || '').includes('<') && matchedAccount.display_name) {
          fromHeader = `${matchedAccount.display_name.replace(/"/g, '')} <${bareSending}>`;
        }
      }

      let finalText = rawText;
      if (matchedAccount?.signature && !rawText.endsWith(matchedAccount.signature)) {
        finalText = `${rawText}\n\n--\n${matchedAccount.signature}`;
      }

      const inReplyTo = input.inReplyTo ? String(input.inReplyTo).trim() : '';
      const replyToAddress = bareSending.endsWith(`@${ALLOWED_FROM_DOMAIN}`)
        ? bareSending
        : caller.email.endsWith(`@${ALLOWED_FROM_DOMAIN}`)
        ? caller.email
        : undefined;

      const payload = {
        from: fromHeader,
        to,
        ...(cc.length ? { cc } : {}),
        subject: String(input.subject || '(no subject)').slice(0, 900),
        text: finalText,
        ...(input.html ? { html: String(input.html) } : {}),
        ...(Array.isArray(input.attachments) && input.attachments.length ? { attachments: input.attachments } : {}),
        ...(replyToAddress ? { reply_to: replyToAddress } : {}),
        ...(inReplyTo ? { headers: { 'In-Reply-To': inReplyTo, References: inReplyTo } } : {}),
      };
      const sent = await resend(cfg, '/emails', { method: 'POST', body: JSON.stringify(payload) });
      return { status: 200, body: { ok: true, provider: 'resend', id: sent?.id || null, from: payload.from } };
    }

    return { status: 405, body: { ok: false, error: `Method ${upper} not allowed.` } };
  } catch (err) {
    return { status: err.status && err.status < 500 ? err.status : 502, body: { ok: false, error: err.message } };
  }
}

export default async (req) => {
  let body = null;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    try { body = await req.json(); } catch { body = null; }
  }
  const result = await handleEmailsRequest({ method: req.method, url: req.url, headers: req.headers, body, env: process.env });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};
