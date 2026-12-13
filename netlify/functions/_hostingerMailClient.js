/* global process */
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
      const res = await fetch(`${spokeUrl}/rest/v1/entities?${qs}`, {
        headers: {
          apikey: spokeKey,
          Authorization: `Bearer ${spokeKey}`,
          'Accept-Profile': 'saas',
        },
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
          filename: a.filename || `attachment-${idx + 1}`,
          content_type: a.contentType || 'application/octet-stream',
          size: Number(a.size || 0),
        })),
      };
    } finally {
      lock.release();
    }
  });
}

export async function sendHostingerMessage(creds, { to, cc, bcc, subject, text, html, inReplyTo, attachments } = {}) {
  const toList = (Array.isArray(to) ? to : to ? [to] : []).map((x) => String(x || '').trim()).filter(Boolean);
  const ccList = (Array.isArray(cc) ? cc : cc ? [cc] : []).map((x) => String(x || '').trim()).filter(Boolean);
  const bccList = (Array.isArray(bcc) ? bcc : bcc ? [bcc] : []).map((x) => String(x || '').trim()).filter(Boolean);

  if (!toList.length || (!String(text || '').trim() && !String(html || '').trim())) {
    throw makeError('`to` and `text` (or `html`) are required.', 400);
  }

  const fromHeader = creds.fromName ? `"${creds.fromName.replace(/"/g, '')}" <${creds.email}>` : creds.email;
  const mailOptions = {
    from: fromHeader,
    to: toList,
    ...(ccList.length ? { cc: ccList } : {}),
    ...(bccList.length ? { bcc: bccList } : {}),
    subject: String(subject || '(no subject)').slice(0, 900),
    text: String(text || ''),
    ...(html ? { html: String(html) } : {}),
    ...(inReplyTo ? { inReplyTo: String(inReplyTo).trim(), references: String(inReplyTo).trim() } : {}),
    ...(Array.isArray(attachments) && attachments.length ? { attachments } : {}),
  };

  const transporter = createSmtpTransporter(creds);
  const info = await transporter.sendMail(mailOptions);

  // Best-effort mirror to IMAP Sent folder so sent items appear in Hostinger Sent.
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

  return {
    id: info?.messageId || null,
    from: fromHeader,
    accepted: info?.accepted || [],
  };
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
