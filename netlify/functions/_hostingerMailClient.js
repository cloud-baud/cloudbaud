/* global process, Buffer */
// Server-side Hostinger Business Email (IMAP / SMTP) client helper for CloudBaud.
// Underscore-prefixed so Netlify Functions does not expose it as a public endpoint.
// Secrets stay strictly in server environment variables and are never returned to callers.

import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';
import { simpleParser } from 'mailparser';

const DEFAULT_CONFIG = {
  imap_host: 'imap.hostinger.com',
  imap_port: 993,
  smtp_host: 'smtp.hostinger.com',
  smtp_port: 465,
  smtp_security: 'ssl',
  username: '',
  from_name: 'CloudBaud',
  domain: 'cloudbaud.com',
  mailboxes: [],
};

function parseMailboxList(raw) {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x || '').trim().toLowerCase()).filter((x) => x.includes('@'));
  }
  return String(raw || '')
    .split(/[\s,;]+/)
    .map((x) => x.trim().toLowerCase())
    .filter((x) => x.includes('@'));
}

function parseMailboxCredentialsMap(env = process.env) {
  const raw = String(env.HOSTINGER_MAILBOX_CREDENTIALS_JSON || '').trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out = {};
    for (const [k, v] of Object.entries(parsed)) {
      const email = String(k || '').trim().toLowerCase();
      const pass = String(v || '');
      if (email && pass) out[email] = pass;
    }
    return out;
  } catch {
    return {};
  }
}

function resolvePasswordForEmail(email, env = process.env, primaryUsername = '', totalKnownMailboxes = 1) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return '';

  const map = parseMailboxCredentialsMap(env);
  if (map[normalized]) return map[normalized];

  const localPart = normalized.split('@')[0] || '';
  if (localPart) {
    const upperSnake = localPart.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (upperSnake) {
      const perMailbox = String(env[`HOSTINGER_EMAIL_PASSWORD_${upperSnake}`] || '');
      if (perMailbox) return perMailbox;
    }
  }

  const fallback = String(env.HOSTINGER_EMAIL_PASSWORD || '');
  if (fallback && (!primaryUsername || normalized === primaryUsername || totalKnownMailboxes <= 1)) {
    return fallback;
  }
  return '';
}

function makeError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

export async function loadHostingerConnectorConfig(env = process.env) {
  const appSlug = String(env.APP_SLUG || env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase();
  const spokeUrl = String(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, '');
  const spokeKey = String(env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();

  let savedConfig = {};
  let enabled = false;

  if (spokeUrl && spokeKey) {
    try {
      const qs = `select=data&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.channel_connector&slug=eq.email.hostinger&is_active=eq.true&limit=1`;
      const headers = {
        apikey: spokeKey,
        'Accept-Profile': 'saas',
      };
      if (!spokeKey.startsWith('sb_secret_')) {
        headers.Authorization = `Bearer ${spokeKey}`;
      }
      const res = await fetch(`${spokeUrl}/rest/v1/entities?${qs}`, {
        headers,
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const rows = await res.json();
        const data = rows?.[0]?.data;
        if (data && typeof data === 'object') {
          enabled = Boolean(data.enabled);
          if (data.config && typeof data.config === 'object') {
            savedConfig = data.config;
          }
        }
      }
    } catch {
      // Fall back cleanly to defaults + env when Spoke is unreachable
    }
  }

  const username = String(savedConfig.username || env.HOSTINGER_EMAIL_USER || '').trim().toLowerCase();
  const mailboxes = parseMailboxList(savedConfig.mailboxes);

  return {
    enabled,
    imap_host: String(savedConfig.imap_host || DEFAULT_CONFIG.imap_host).trim(),
    imap_port: Number(savedConfig.imap_port) || DEFAULT_CONFIG.imap_port,
    smtp_host: String(savedConfig.smtp_host || DEFAULT_CONFIG.smtp_host).trim(),
    smtp_port: Number(savedConfig.smtp_port) || DEFAULT_CONFIG.smtp_port,
    smtp_security: savedConfig.smtp_security === 'starttls' ? 'starttls' : 'ssl',
    username,
    from_name: String(savedConfig.from_name || DEFAULT_CONFIG.from_name).trim(),
    domain: String(savedConfig.domain || DEFAULT_CONFIG.domain).trim().toLowerCase(),
    mailboxes,
  };
}

export function listConfiguredHostingerMailboxes(env = process.env, connectorConfig = DEFAULT_CONFIG) {
  const cfg = connectorConfig || DEFAULT_CONFIG;
  const primary = String(cfg.username || env.HOSTINGER_EMAIL_USER || '').trim().toLowerCase();
  const credMap = parseMailboxCredentialsMap(env);

  const seen = new Set();
  const orderedEmails = [];
  const pushEmail = (val) => {
    const e = String(val || '').trim().toLowerCase();
    if (e && e.includes('@') && !seen.has(e)) {
      seen.add(e);
      orderedEmails.push(e);
    }
  };

  pushEmail(primary);
  for (const m of parseMailboxList(env.HOSTINGER_EMAIL_USERS)) pushEmail(m);
  for (const m of cfg.mailboxes || []) pushEmail(m);
  for (const k of Object.keys(credMap)) pushEmail(k);

  const mailboxes = orderedEmails.map((email) => ({
    email,
    hasPassword: Boolean(resolvePasswordForEmail(email, env, primary, orderedEmails.length)),
    isDefault: Boolean(primary && email === primary),
  }));

  if (!mailboxes.some((m) => m.isDefault) && mailboxes.length > 0) {
    const firstReady = mailboxes.find((m) => m.hasPassword) || mailboxes[0];
    firstReady.isDefault = true;
  }

  const defaultEntry = mailboxes.find((m) => m.isDefault && m.hasPassword) || mailboxes.find((m) => m.hasPassword) || mailboxes[0] || null;

  return {
    configured: mailboxes.some((m) => m.hasPassword),
    defaultMailbox: defaultEntry ? defaultEntry.email : null,
    mailboxes,
  };
}

export function resolveMailboxCredentials(env = process.env, connectorConfig = DEFAULT_CONFIG, requestedMailbox = '') {
  const cfg = connectorConfig || DEFAULT_CONFIG;
  const meta = listConfiguredHostingerMailboxes(env, cfg);
  const requested = String(requestedMailbox || '').trim().toLowerCase();
  const primary = String(cfg.username || env.HOSTINGER_EMAIL_USER || '').trim().toLowerCase();

  const email = requested || primary || meta.defaultMailbox || '';
  if (!email || !email.includes('@')) {
    throw makeError(
      'Hostinger mailbox address is not configured. Save a username in Settings -> Communication Channels -> Email (Hostinger) or set HOSTINGER_EMAIL_USER / HOSTINGER_MAILBOX_CREDENTIALS_JSON.',
      400
    );
  }

  const password = resolvePasswordForEmail(email, env, primary, Math.max(1, meta.mailboxes.length));
  if (!password) {
    throw makeError(
      `Missing password for Hostinger mailbox ${email}. Set HOSTINGER_EMAIL_PASSWORD (or HOSTINGER_MAILBOX_CREDENTIALS_JSON) in server environment variables.`,
      400
    );
  }

  return {
    email,
    password,
    fromName: cfg.from_name || 'CloudBaud',
    imapHost: cfg.imap_host || DEFAULT_CONFIG.imap_host,
    imapPort: Number(cfg.imap_port) || DEFAULT_CONFIG.imap_port,
    smtpHost: cfg.smtp_host || DEFAULT_CONFIG.smtp_host,
    smtpPort: Number(cfg.smtp_port) || DEFAULT_CONFIG.smtp_port,
    smtpSecurity: cfg.smtp_security === 'starttls' ? 'starttls' : 'ssl',
  };
}

export async function withImapClient(creds, fn) {
  const client = new ImapFlow({
    host: creds.imapHost,
    port: Number(creds.imapPort) || 993,
    secure: Number(creds.imapPort) !== 143,
    auth: { user: creds.email, pass: creds.password },
    logger: false,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.logout().catch(() => client.close());
  }
}

export async function resolveFolderPath(client, requestedType = 'inbox', explicitFolder = '') {
  const explicit = String(explicitFolder || '').trim();
  if (explicit) return explicit;

  const normType = String(requestedType || 'inbox').trim().toLowerCase();
  if (normType === 'inbox') return 'INBOX';

  const folders = await client.list();
  const findMatch = (specialUse, pattern, fallback) => {
    const bySpecial = folders.find((f) => f.specialUse === specialUse);
    if (bySpecial?.path) return bySpecial.path;
    const byPattern = folders.find((f) => pattern.test(String(f.path || '')) || pattern.test(String(f.name || '')));
    if (byPattern?.path) return byPattern.path;
    return fallback;
  };

  if (normType === 'sent') return findMatch('\\Sent', /^(INBOX\.)?(Sent|Sent Items|Sent Mail)$/i, 'INBOX.Sent');
  if (normType === 'trash') return findMatch('\\Trash', /^(INBOX\.)?(Trash|Deleted|Deleted Items|Bin)$/i, 'INBOX.Trash');
  if (normType === 'drafts') return findMatch('\\Drafts', /^(INBOX\.)?(Drafts|Draft)$/i, 'INBOX.Drafts');
  if (normType === 'spam' || normType === 'junk') return findMatch('\\Junk', /^(INBOX\.)?(Spam|Junk|Junk E-mail)$/i, 'INBOX.Spam');
  return 'INBOX';
}

function formatAddr(addr) {
  if (!addr) return '';
  if (typeof addr === 'string') return addr;
  const email = String(addr.address || '').trim();
  const name = String(addr.name || '').trim();
  if (name && email) return `${name} <${email}>`;
  return email || name;
}

function extractAttachmentsFromBodyStructure(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node.childNodes)) {
    for (const child of node.childNodes) {
      extractAttachmentsFromBodyStructure(child, out);
    }
  }
  const filename =
    node.dispositionParameters?.filename ||
    node.parameters?.name ||
    null;
  const isAttachment = String(node.disposition || '').toLowerCase() === 'attachment' || Boolean(filename);
  if (isAttachment && node.type && !String(node.type).startsWith('multipart/')) {
    out.push({
      id: node.part || String(out.length + 1),
      filename: filename || `attachment-${out.length + 1}`,
      content_type: node.type || 'application/octet-stream',
      size: Number(node.size || 0),
    });
  }
  return out;
}

function createSmtpTransporter(creds) {
  const port = Number(creds.smtpPort) || 465;
  const isStarttls = creds.smtpSecurity === 'starttls' || port === 587;
  return nodemailer.createTransport({
    host: creds.smtpHost,
    port,
    secure: !isStarttls,
    requireTLS: isStarttls,
    auth: { user: creds.email, pass: creds.password },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

export async function listHostingerFolders(creds) {
  return withImapClient(creds, async (client) => {
    const folders = await client.list({ statusQuery: { messages: true, unseen: true } });
    return folders.map((f) => ({
      path: f.path,
      name: f.name,
      specialUse: f.specialUse || null,
      messages: Number(f.status?.messages ?? 0),
      unseen: Number(f.status?.unseen ?? 0),
    }));
  });
}

export async function listHostingerMessages(creds, { type = 'inbox', folder = '', limit = 100 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 250);
  return withImapClient(creds, async (client) => {
    const folderPath = await resolveFolderPath(client, type, folder);
    let lock;
    try {
      lock = await client.getMailboxLock(folderPath);
    } catch (err) {
      if (type !== 'inbox' && !folder) {
        return { folder: folderPath, emails: [] };
      }
      throw makeError(`Unable to open folder "${folderPath}": ${err?.message || 'IMAP error'}`, 400);
    }

    try {
      const total = Number(client.mailbox?.exists || 0);
      if (total === 0) return { folder: folderPath, emails: [] };

      const start = Math.max(1, total - safeLimit + 1);
      const seqRange = `${start}:${total}`;
      const emails = [];

      // seqRange uses sequence numbers, so do NOT pass { uid: true } as the 3rd option.
      for await (const msg of client.fetch(seqRange, {
        uid: true,
        envelope: true,
        flags: true,
        internalDate: true,
        bodyStructure: true,
      })) {
        const env = msg.envelope || {};
        const createdRaw = msg.internalDate || env.date || null;
        const createdAt = createdRaw && !Number.isNaN(new Date(createdRaw).getTime())
          ? new Date(createdRaw).toISOString()
          : null;

        emails.push({
          id: String(msg.uid),
          uid: msg.uid,
          provider: 'hostinger',
          mailbox: creds.email,
          folder: folderPath,
          direction: type === 'sent' ? 'outbound' : 'inbound',
          from: formatAddr(env.from?.[0]),
          to: (env.to || []).map(formatAddr).filter(Boolean),
          cc: (env.cc || []).map(formatAddr).filter(Boolean),
          reply_to: (env.replyTo || []).map(formatAddr).filter(Boolean),
          subject: env.subject || '(no subject)',
          created_at: createdAt,
          message_id: env.messageId || null,
          seen: Boolean(msg.flags?.has('\\Seen')),
          flagged: Boolean(msg.flags?.has('\\Flagged')),
          last_event: null,
          attachments: extractAttachmentsFromBodyStructure(msg.bodyStructure),
        });
      }

      emails.sort((a, b) => {
        const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
        const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
        if (tb !== ta) return tb - ta;
        return Number(b.uid || 0) - Number(a.uid || 0);
      });

      return { folder: folderPath, emails };
    } finally {
      lock.release();
    }
  });
}

export async function getHostingerMessage(creds, { uid, type = 'inbox', folder = '', markSeen = true } = {}) {
  const numUid = Number(uid);
  if (!Number.isInteger(numUid) || numUid <= 0) {
    throw makeError('Valid numeric UID is required.', 400);
  }

  return withImapClient(creds, async (client) => {
    const folderPath = await resolveFolderPath(client, type, folder);
    const lock = await client.getMailboxLock(folderPath);
    try {
      const dl = await client.download(String(numUid), undefined, { uid: true });
      if (!dl?.content) {
        throw makeError(`Message UID ${numUid} not found in ${folderPath}.`, 404);
      }

      const parsed = await simpleParser(dl.content);
      if (markSeen) {
        await client.messageFlagsAdd(String(numUid), ['\\Seen'], { uid: true }).catch(() => {});
      }

      const toList = (addrObj) => {
        if (!addrObj) return [];
        const list = Array.isArray(addrObj) ? addrObj : [addrObj];
        const out = [];
        for (const entry of list) {
          for (const v of entry?.value || []) {
            const formatted = formatAddr(v);
            if (formatted) out.push(formatted);
          }
        }
        return out;
      };

      return {
        id: String(numUid),
        uid: numUid,
        provider: 'hostinger',
        mailbox: creds.email,
        folder: folderPath,
        direction: type === 'sent' ? 'outbound' : 'inbound',
        from: toList(parsed.from)[0] || '',
        to: toList(parsed.to),
        cc: toList(parsed.cc),
        reply_to: toList(parsed.replyTo),
        subject: parsed.subject || '(no subject)',
        created_at: parsed.date ? new Date(parsed.date).toISOString() : null,
        message_id: parsed.messageId || null,
        seen: true,
        text: parsed.text || '',
        html: typeof parsed.html === 'string' ? parsed.html : '',
        attachments: (parsed.attachments || []).map((a, idx) => ({
          id: a.cid || String(idx + 1),
          index: idx,
          filename: a.filename || `attachment-${idx + 1}`,
          content_type: a.contentType || 'application/octet-stream',
          size: Number(a.size || (a.content ? a.content.length : 0)),
        })),
      };
    } finally {
      lock.release();
    }
  });
}

const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

export async function getHostingerAttachment(
  creds,
  { uid, type = 'inbox', folder = '', index, attachmentId = '' } = {}
) {
  const numUid = Number(uid);
  if (!Number.isInteger(numUid) || numUid <= 0) {
    throw makeError('Valid numeric UID is required.', 400);
  }

  return withImapClient(creds, async (client) => {
    const folderPath = await resolveFolderPath(client, type, folder);
    const lock = await client.getMailboxLock(folderPath);
    try {
      const dl = await client.download(String(numUid), undefined, { uid: true });
      if (!dl?.content) {
        throw makeError(`Message UID ${numUid} not found in ${folderPath}.`, 404);
      }

      const parsed = await simpleParser(dl.content);
      const list = parsed.attachments || [];
      let matchedIdx = -1;
      const parsedIdx = index !== undefined && index !== null && index !== '' ? Number(index) : NaN;
      if (Number.isInteger(parsedIdx) && parsedIdx >= 0 && parsedIdx < list.length) {
        matchedIdx = parsedIdx;
      } else if (attachmentId) {
        const needle = String(attachmentId).trim();
        matchedIdx = list.findIndex(
          (a, i) =>
            String(a.cid || '') === needle ||
            String(i + 1) === needle ||
            String(a.filename || '') === needle
        );
      }

      if (matchedIdx < 0 || !list[matchedIdx]) {
        throw makeError('Attachment not found on message.', 404);
      }

      const att = list[matchedIdx];
      const buf = Buffer.isBuffer(att.content) ? att.content : Buffer.from(att.content || []);
      if (buf.length > MAX_ATTACHMENT_BYTES) {
        throw makeError('Attachment exceeds the 15 MB inline download limit.', 413);
      }

      return {
        id: att.cid || String(matchedIdx + 1),
        index: matchedIdx,
        filename: att.filename || `attachment-${matchedIdx + 1}`,
        content_type: att.contentType || 'application/octet-stream',
        size: buf.length,
        content_base64: buf.toString('base64'),
      };
    } finally {
      lock.release();
    }
  });
}

export function normalizeNodemailerAttachments(attachments) {
  if (!Array.isArray(attachments)) return [];
  const out = [];
  for (const a of attachments) {
    if (!a || typeof a !== 'object') continue;
    const filename = String(a.filename || 'attachment').trim() || 'attachment';
    let content = a.content;
    if (content === undefined || content === null || content === '') continue;
    if (!Buffer.isBuffer(content)) {
      if (typeof content === 'string' && a.encoding !== 'utf8') {
        const cleaned = content.replace(/^data:[^;]+;base64,/, '');
        content = Buffer.from(cleaned, 'base64');
      }
    }
    const contentType = String(a.contentType || a.content_type || 'application/octet-stream').trim();
    const cid = a.cid || a.content_id;
    const entry = { filename, content, contentType };
    if (cid) {
      entry.cid = String(cid);
      entry.contentDisposition = 'inline';
    }
    out.push(entry);
  }
  return out;
}

export async function sendHostingerMessage(creds, { to, cc, bcc, replyTo, fromName, subject, text, html, inReplyTo, attachments, mirrorToSent = true } = {}) {
  const toList = (Array.isArray(to) ? to : to ? [to] : []).map((x) => String(x || '').trim()).filter(Boolean);
  const ccList = (Array.isArray(cc) ? cc : cc ? [cc] : []).map((x) => String(x || '').trim()).filter(Boolean);
  const bccList = (Array.isArray(bcc) ? bcc : bcc ? [bcc] : []).map((x) => String(x || '').trim()).filter(Boolean);

  if (!toList.length || (!String(text || '').trim() && !String(html || '').trim())) {
    throw makeError('`to` and `text` (or `html`) are required.', 400);
  }

  const resolvedFromName = String(fromName ?? creds.fromName ?? '').trim();
  const fromHeader = resolvedFromName ? `"${resolvedFromName.replace(/"/g, '')}" <${creds.email}>` : creds.email;
  const normalizedAttachments = normalizeNodemailerAttachments(attachments);
  const mailOptions = {
    from: fromHeader,
    to: toList,
    ...(ccList.length ? { cc: ccList } : {}),
    ...(bccList.length ? { bcc: bccList } : {}),
    ...(replyTo ? { replyTo: String(replyTo).trim() } : {}),
    subject: String(subject || '(no subject)').slice(0, 900),
    text: String(text || ''),
    ...(html ? { html: String(html) } : {}),
    ...(inReplyTo ? { inReplyTo: String(inReplyTo).trim(), references: String(inReplyTo).trim() } : {}),
    ...(normalizedAttachments.length ? { attachments: normalizedAttachments } : {}),
  };

  const transporter = createSmtpTransporter(creds);
  const info = await transporter.sendMail(mailOptions);

  // Best-effort mirror to IMAP Sent folder so sent items appear in Hostinger Sent.
  if (mirrorToSent) {
    try {
      const streamTx = nodemailer.createTransport({ streamTransport: true, buffer: true });
      const rawResult = await streamTx.sendMail({
        ...mailOptions,
        ...(info?.messageId ? { messageId: info.messageId } : {}),
      });
      if (rawResult?.message) {
        await withImapClient(creds, async (client) => {
          const sentFolder = await resolveFolderPath(client, 'sent', '');
          await client.append(sentFolder, rawResult.message, ['\\Seen']);
        });
      }
    } catch {
      // Do not fail a sent email if Sent-folder mirroring fails
    }
  }

  return {
    id: info?.messageId || null,
    from: fromHeader,
    accepted: info?.accepted || [],
  };
}

export async function sendTransactionalHostingerEmail(
  env = process.env,
  { to, cc, bcc, replyTo, fromName, mailbox = '', subject, text, html, inReplyTo, attachments } = {}
) {
  const connectorCfg = await loadHostingerConnectorConfig(env);
  const meta = listConfiguredHostingerMailboxes(env, connectorCfg);
  if (!meta.configured) {
    return { configured: false, sent: false, provider: 'hostinger' };
  }
  try {
    const creds = resolveMailboxCredentials(env, connectorCfg, mailbox || env.HOSTINGER_TRANSACTIONAL_EMAIL || '');
    const sent = await sendHostingerMessage(creds, {
      to,
      cc,
      bcc,
      replyTo,
      fromName,
      subject,
      text,
      html,
      inReplyTo,
      attachments,
      mirrorToSent: false,
    });
    return { configured: true, sent: true, id: sent.id, from: sent.from, provider: 'hostinger' };
  } catch (err) {
    return {
      configured: true,
      sent: false,
      error: err?.message || 'Hostinger SMTP send failed.',
      provider: 'hostinger',
    };
  }
}

function normalizeUidList(ids) {
  const list = (Array.isArray(ids) ? ids : [ids])
    .map((x) => String(x || '').trim())
    .filter((x) => /^\d{1,12}$/.test(x));
  if (!list.length) throw makeError('At least one valid numeric message UID is required.', 400);
  return list;
}

export async function updateHostingerFlags(creds, { ids, type = 'inbox', folder = '', seen, flagged } = {}) {
  const uidList = normalizeUidList(ids);
  const uidSet = uidList.join(',');

  return withImapClient(creds, async (client) => {
    const folderPath = await resolveFolderPath(client, type, folder);
    const lock = await client.getMailboxLock(folderPath);
    try {
      if (seen === true) await client.messageFlagsAdd(uidSet, ['\\Seen'], { uid: true });
      else if (seen === false) await client.messageFlagsRemove(uidSet, ['\\Seen'], { uid: true });

      if (flagged === true) await client.messageFlagsAdd(uidSet, ['\\Flagged'], { uid: true });
      else if (flagged === false) await client.messageFlagsRemove(uidSet, ['\\Flagged'], { uid: true });

      return { folder: folderPath, updated: uidList.length };
    } finally {
      lock.release();
    }
  });
}

function htmlToPlainText(html = '') {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}

function trailingFolderSegment(pathStr = '', delimiter = '.') {
  const clean = String(pathStr || '').trim();
  if (!clean) return '';
  const delim = delimiter || (clean.includes('/') ? '/' : '.');
  const parts = clean.split(delim);
  return String(parts[parts.length - 1] || clean).trim();
}

async function ensureHostingerFolder(client, folderName) {
  const target = String(folderName || '').trim();
  if (!target) throw makeError('`targetFolderName` is required.', 400);

  const folders = await client.list();
  const targetLower = target.toLowerCase();

  const existing = folders.find((f) => {
    const fName = String(f.name || '').trim().toLowerCase();
    const fPath = String(f.path || '').trim().toLowerCase();
    const fTail = trailingFolderSegment(f.path, f.delimiter).toLowerCase();
    return fName === targetLower || fPath === targetLower || fTail === targetLower;
  });
  if (existing?.path) return existing.path;

  let prefix = String(client.namespace?.personal?.[0]?.prefix || '');
  if (!prefix) {
    for (const f of folders) {
      const fPath = String(f.path || '');
      const delim = f.delimiter || '.';
      const inboxPrefix = `INBOX${delim}`;
      if (fPath.toUpperCase().startsWith(inboxPrefix.toUpperCase()) && fPath.length > inboxPrefix.length) {
        prefix = fPath.slice(0, inboxPrefix.length);
        break;
      }
    }
  }

  const targetPath = prefix ? `${prefix}${target}` : target;
  const created = await client.mailboxCreate(targetPath);
  return created?.path || targetPath;
}

export async function listHostingerInboxWithPipelineFolders(
  creds,
  {
    limit = 200,
    pipelineFolderNames = ['Prospects', 'Qualify', 'Develop', 'Solution', 'Proof', 'Applied', 'Rejected'],
  } = {}
) {
  const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), 250);
  const canonicalByLower = new Map(
    pipelineFolderNames.map((n) => [String(n).trim().toLowerCase(), String(n).trim()])
  );

  return withImapClient(creds, async (client) => {
    const folders = await client.list();
    const targets = [{ path: 'INBOX', stage: null, limit: safeLimit }];
    const seenPaths = new Set(['inbox']);

    for (const f of folders) {
      const fPath = String(f.path || '').trim();
      if (!fPath) continue;
      const fPathLower = fPath.toLowerCase();
      if (seenPaths.has(fPathLower)) continue;
      const fNameLower = String(f.name || '').trim().toLowerCase();
      const fTailLower = trailingFolderSegment(fPath, f.delimiter).toLowerCase();
      const stage = canonicalByLower.get(fNameLower) || canonicalByLower.get(fTailLower) || null;
      if (stage) {
        seenPaths.add(fPathLower);
        targets.push({ path: fPath, stage, limit: Math.min(safeLimit, 100) });
      }
    }

    const allEmails = [];
    for (const target of targets) {
      let lock;
      try {
        lock = await client.getMailboxLock(target.path);
      } catch {
        continue;
      }
      try {
        const total = Number(client.mailbox?.exists || 0);
        if (total === 0) continue;

        const start = Math.max(1, total - target.limit + 1);
        const seqRange = `${start}:${total}`;

        for await (const msg of client.fetch(seqRange, {
          uid: true,
          envelope: true,
          flags: true,
          internalDate: true,
          bodyStructure: true,
        })) {
          const env = msg.envelope || {};
          const createdRaw = msg.internalDate || env.date || null;
          const createdAt = createdRaw && !Number.isNaN(new Date(createdRaw).getTime())
            ? new Date(createdRaw).toISOString()
            : null;

          allEmails.push({
            id: String(msg.uid),
            uid: msg.uid,
            provider: 'hostinger',
            mailbox: creds.email,
            folder: target.path,
            pipeline_folder_stage: target.stage,
            direction: 'inbound',
            from: formatAddr(env.from?.[0]),
            to: (env.to || []).map(formatAddr).filter(Boolean),
            cc: (env.cc || []).map(formatAddr).filter(Boolean),
            reply_to: (env.replyTo || []).map(formatAddr).filter(Boolean),
            subject: env.subject || '(no subject)',
            created_at: createdAt,
            message_id: env.messageId || null,
            seen: Boolean(msg.flags?.has('\\Seen')),
            flagged: Boolean(msg.flags?.has('\\Flagged')),
            last_event: null,
            attachments: extractAttachmentsFromBodyStructure(msg.bodyStructure),
          });
        }
      } finally {
        lock.release();
      }
    }

    allEmails.sort((a, b) => {
      const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
      const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
      if (tb !== ta) return tb - ta;
      return Number(b.uid || 0) - Number(a.uid || 0);
    });

    return {
      folder: 'INBOX',
      foldersScanned: targets.map((t) => t.path),
      emails: allEmails,
    };
  });
}

export async function listHostingerMessagesMultiFolder(
  creds,
  { folderNames = ['INBOX'], limitPerFolder = 30 } = {}
) {
  const safeLimit = Math.min(Math.max(Number(limitPerFolder) || 30, 1), 200);
  const canonicalPipeline = ['Prospects', 'Qualify', 'Develop', 'Solution', 'Proof', 'Applied', 'Rejected'];
  const stageByLower = new Map(canonicalPipeline.map((n) => [n.toLowerCase(), n]));

  return withImapClient(creds, async (client) => {
    const folders = await client.list();
    const resolvedTargets = [];
    const seenPaths = new Set();

    for (const reqName of folderNames) {
      const clean = String(reqName || '').trim();
      if (!clean) continue;
      const lower = clean.toLowerCase();

      let matchPath = null;
      let matchStage = stageByLower.get(lower) || null;
      if (lower === 'inbox') {
        matchPath = 'INBOX';
        matchStage = null;
      } else {
        const hit = folders.find((f) => {
          const fName = String(f.name || '').trim().toLowerCase();
          const fPath = String(f.path || '').trim().toLowerCase();
          const fTail = trailingFolderSegment(f.path, f.delimiter).toLowerCase();
          return fName === lower || fPath === lower || fTail === lower;
        });
        if (hit?.path) {
          matchPath = hit.path;
          const tailLower = trailingFolderSegment(hit.path, hit.delimiter).toLowerCase();
          const nameLower = String(hit.name || '').trim().toLowerCase();
          matchStage = stageByLower.get(nameLower) || stageByLower.get(tailLower) || matchStage;
        }
      }

      if (matchPath && !seenPaths.has(matchPath.toLowerCase())) {
        seenPaths.add(matchPath.toLowerCase());
        resolvedTargets.push({ path: matchPath, stage: matchStage });
      }
    }

    const emails = [];
    for (const target of resolvedTargets) {
      let lock;
      try {
        lock = await client.getMailboxLock(target.path);
      } catch {
        continue;
      }
      try {
        const total = Number(client.mailbox?.exists || 0);
        if (total === 0) continue;

        const start = Math.max(1, total - safeLimit + 1);
        const seqRange = `${start}:${total}`;

        for await (const msg of client.fetch(seqRange, {
          uid: true,
          envelope: true,
          flags: true,
          internalDate: true,
          bodyStructure: true,
        })) {
          const env = msg.envelope || {};
          const createdRaw = msg.internalDate || env.date || null;
          const createdAt = createdRaw && !Number.isNaN(new Date(createdRaw).getTime())
            ? new Date(createdRaw).toISOString()
            : null;

          emails.push({
            id: String(msg.uid),
            uid: msg.uid,
            provider: 'hostinger',
            mailbox: creds.email,
            folder: target.path,
            pipeline_folder_stage: target.stage,
            direction: 'inbound',
            from: formatAddr(env.from?.[0]),
            to: (env.to || []).map(formatAddr).filter(Boolean),
            cc: (env.cc || []).map(formatAddr).filter(Boolean),
            reply_to: (env.replyTo || []).map(formatAddr).filter(Boolean),
            subject: env.subject || '(no subject)',
            created_at: createdAt,
            message_id: env.messageId || null,
            seen: Boolean(msg.flags?.has('\\Seen')),
            flagged: Boolean(msg.flags?.has('\\Flagged')),
            last_event: null,
            attachments: extractAttachmentsFromBodyStructure(msg.bodyStructure),
          });
        }
      } finally {
        lock.release();
      }
    }

    emails.sort((a, b) => {
      const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
      const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
      if (tb !== ta) return tb - ta;
      return Number(b.uid || 0) - Number(a.uid || 0);
    });

    return {
      foldersScanned: resolvedTargets.map((t) => t.path),
      emails,
    };
  });
}

export async function getHostingerMessagesMultiFolderBatch(
  creds,
  { folderGroups = [], maxBodyChars = 2600 } = {}
) {
  const bodyLimit = Math.max(200, Math.min(Number(maxBodyChars) || 2600, 12000));
  const groups = [];
  let remaining = 30;

  for (const g of Array.isArray(folderGroups) ? folderGroups : []) {
    if (remaining <= 0) break;
    const folderPath = String(g?.folder || 'INBOX').trim() || 'INBOX';
    const validIds = (Array.isArray(g?.ids) ? g.ids : [])
      .map((x) => String(x || '').trim())
      .filter((x) => /^\d{1,12}$/.test(x))
      .slice(0, remaining);
    if (!validIds.length) continue;
    groups.push({ folder: folderPath, ids: validIds });
    remaining -= validIds.length;
  }

  if (!groups.length) return [];

  return withImapClient(creds, async (client) => {
    const results = [];
    const toList = (addrObj) => {
      if (!addrObj) return [];
      const list = Array.isArray(addrObj) ? addrObj : [addrObj];
      const out = [];
      for (const entry of list) {
        for (const v of entry?.value || []) {
          const formatted = formatAddr(v);
          if (formatted) out.push(formatted);
        }
      }
      return out;
    };

    for (const group of groups) {
      let lock;
      try {
        lock = await client.getMailboxLock(group.folder);
      } catch {
        continue;
      }
      try {
        for (const uidStr of group.ids) {
          try {
            const dl = await client.download(String(uidStr), undefined, { uid: true });
            if (!dl?.content) continue;
            const parsed = await simpleParser(dl.content);
            const rawText = parsed.text
              ? String(parsed.text).trim()
              : typeof parsed.html === 'string'
                ? htmlToPlainText(parsed.html)
                : '';
            const text = rawText.slice(0, bodyLimit);
            results.push({
              id: String(uidStr),
              uid: Number(uidStr),
              folder: group.folder,
              from: toList(parsed.from)[0] || '',
              to: toList(parsed.to),
              subject: parsed.subject || '(no subject)',
              created_at: parsed.date ? new Date(parsed.date).toISOString() : null,
              message_id: parsed.messageId || null,
              text,
              snippet: text.slice(0, 280),
            });
          } catch {
            // Skip unreadable individual messages so the rest of the batch still scans.
          }
        }
      } finally {
        lock.release();
      }
    }
    return results;
  });
}

export async function getHostingerMessagesBatch(
  creds,
  { ids, type = 'inbox', folder = '', maxBodyChars = 2800 } = {}
) {
  const uidList = normalizeUidList(ids).slice(0, 30);
  const bodyLimit = Math.max(200, Math.min(Number(maxBodyChars) || 2800, 12000));

  return withImapClient(creds, async (client) => {
    const folderPath = await resolveFolderPath(client, type, folder);
    const lock = await client.getMailboxLock(folderPath);
    const results = [];
    try {
      const toList = (addrObj) => {
        if (!addrObj) return [];
        const list = Array.isArray(addrObj) ? addrObj : [addrObj];
        const out = [];
        for (const entry of list) {
          for (const v of entry?.value || []) {
            const formatted = formatAddr(v);
            if (formatted) out.push(formatted);
          }
        }
        return out;
      };

      for (const uidStr of uidList) {
        try {
          const dl = await client.download(String(uidStr), undefined, { uid: true });
          if (!dl?.content) continue;
          const parsed = await simpleParser(dl.content);
          const rawText = parsed.text
            ? String(parsed.text).trim()
            : typeof parsed.html === 'string'
              ? htmlToPlainText(parsed.html)
              : '';
          const text = rawText.slice(0, bodyLimit);
          results.push({
            id: String(uidStr),
            uid: Number(uidStr),
            folder: folderPath,
            from: toList(parsed.from)[0] || '',
            to: toList(parsed.to),
            subject: parsed.subject || '(no subject)',
            created_at: parsed.date ? new Date(parsed.date).toISOString() : null,
            message_id: parsed.messageId || null,
            text,
            snippet: text.slice(0, 280),
          });
        } catch {
          // Skip unreadable individual messages so the rest of the batch still scans.
        }
      }
      return results;
    } finally {
      lock.release();
    }
  });
}

function normalizeUidMap(rawUidMap) {
  const out = {};
  if (!rawUidMap) return out;
  if (rawUidMap instanceof Map) {
    for (const [k, v] of rawUidMap.entries()) {
      out[String(k)] = String(v);
    }
    return out;
  }
  if (typeof rawUidMap === 'object') {
    for (const [k, v] of Object.entries(rawUidMap)) {
      out[String(k)] = String(v);
    }
  }
  return out;
}

export async function moveHostingerMessagesToNamedFolder(
  creds,
  { ids, type = 'inbox', folder = '', targetFolderName = 'Prospects' } = {}
) {
  const uidList = normalizeUidList(ids);
  const uidSet = uidList.join(',');

  return withImapClient(creds, async (client) => {
    const destPath = await ensureHostingerFolder(client, targetFolderName);
    const sourcePath = await resolveFolderPath(client, type, folder);

    if (sourcePath.toLowerCase() === destPath.toLowerCase()) {
      return {
        folder: sourcePath,
        destination: destPath,
        alreadyInFolder: true,
        uidMap: Object.fromEntries(uidList.map((u) => [u, u])),
        count: uidList.length,
      };
    }

    const lock = await client.getMailboxLock(sourcePath);
    try {
      const moveRes = await client.messageMove(uidSet, destPath, { uid: true });
      const uidMap = normalizeUidMap(moveRes?.uidMap);
      return {
        folder: sourcePath,
        destination: destPath,
        alreadyInFolder: false,
        uidMap,
        count: uidList.length,
      };
    } finally {
      lock.release();
    }
  });
}

export async function moveOrDeleteHostingerMessages(creds, { ids, type = 'inbox', folder = '', action = 'delete', targetFolder = '' } = {}) {
  const uidList = normalizeUidList(ids);
  const uidSet = uidList.join(',');

  return withImapClient(creds, async (client) => {
    const folderPath = await resolveFolderPath(client, type, folder);
    const lock = await client.getMailboxLock(folderPath);
    try {
      if (action === 'move') {
        const dest = String(targetFolder || '').trim();
        if (!dest) throw makeError('`targetFolder` is required for move.', 400);
        await client.messageMove(uidSet, dest, { uid: true });
        return { folder: folderPath, destination: dest, count: uidList.length };
      }

      const trashFolder = await resolveFolderPath(client, 'trash', '');
      if (folderPath.toLowerCase() === trashFolder.toLowerCase()) {
        await client.messageDelete(uidSet, { uid: true });
        return { folder: folderPath, destination: null, deletedPermanently: true, count: uidList.length };
      }
      await client.messageMove(uidSet, trashFolder, { uid: true });
      return { folder: folderPath, destination: trashFolder, deletedPermanently: false, count: uidList.length };
    } finally {
      lock.release();
    }
  });
}

export async function testHostingerImapSmtp(creds) {
  let folderCount = 0;
  let imapOk = false;
  let smtpOk = false;
  const errors = [];

  try {
    folderCount = await withImapClient(creds, async (client) => {
      const list = await client.list();
      return list.length;
    });
    imapOk = true;
  } catch (err) {
    errors.push(`IMAP: ${err?.message || 'connection failed'}`);
  }

  try {
    const transporter = createSmtpTransporter(creds);
    await transporter.verify();
    smtpOk = true;
  } catch (err) {
    errors.push(`SMTP: ${err?.message || 'verification failed'}`);
  }

  return {
    imapOk,
    smtpOk,
    folderCount,
    error: errors.length ? errors.join(' | ') : null,
  };
}

/**
 * Fast, read-only IMAP envelope search across INBOX for up to 3 search terms.
 * Never marks messages seen; returns [] on timeout or connection error.
 */
export async function searchHostingerEnvelopesByTerms(
  creds,
  { terms = [], limit = 20, timeoutMs = 4500 } = {}
) {
  const cleanTerms = [...new Set(
    (Array.isArray(terms) ? terms : [])
      .map((t) => String(t || '').trim())
      .filter((t) => t.length >= 3)
  )].slice(0, 3);
  if (!creds?.email || !creds?.password || cleanTerms.length === 0) return [];

  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 40);
  let timerId = null;

  const runSearch = async () => {
    const client = new ImapFlow({
      host: creds.imapHost || 'imap.hostinger.com',
      port: Number(creds.imapPort || 993),
      secure: true,
      auth: { user: creds.email, pass: creds.password },
      logger: false,
    });
    await client.connect();
    try {
      const lock = await client.getMailboxLock('INBOX', { readOnly: true });
      try {
        const uidSet = new Set();
        for (const term of cleanTerms) {
          try {
            const matched = await client.search({ text: term }, { uid: true });
            if (Array.isArray(matched)) {
              for (const uid of matched) uidSet.add(uid);
            }
          } catch {
            // Skip failing term
          }
        }
        const sortedUids = [...uidSet].sort((a, b) => Number(a) - Number(b)).slice(-safeLimit);
        if (sortedUids.length === 0) return [];

        const out = [];
        for await (const msg of client.fetch(
          sortedUids,
          { uid: true, envelope: true, internalDate: true },
          { uid: true }
        )) {
          const env = msg.envelope || {};
          const rawDate = msg.internalDate || env.date || null;
          const dateIso =
            rawDate && !Number.isNaN(new Date(rawDate).getTime())
              ? new Date(rawDate).toISOString()
              : null;
          out.push({
            uid: msg.uid,
            mailbox: creds.email,
            subject: String(env.subject || '').trim(),
            date: dateIso,
            from: (env.from || []).map((a) => ({ name: String(a.name || '').trim(), address: String(a.address || '').trim().toLowerCase() })).filter((a) => a.address),
            to: (env.to || []).map((a) => ({ name: String(a.name || '').trim(), address: String(a.address || '').trim().toLowerCase() })).filter((a) => a.address),
            cc: (env.cc || []).map((a) => ({ name: String(a.name || '').trim(), address: String(a.address || '').trim().toLowerCase() })).filter((a) => a.address),
          });
        }
        return out;
      } finally {
        lock.release();
      }
    } finally {
      await client.logout().catch(() => {});
    }
  };

  try {
    return await Promise.race([
      runSearch(),
      new Promise((resolve) => {
        timerId = setTimeout(() => resolve([]), timeoutMs);
      }),
    ]);
  } catch {
    return [];
  } finally {
    if (timerId) clearTimeout(timerId);
  }
}
