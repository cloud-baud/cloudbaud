/* global process */
// Server-side Gmail (IMAP / SMTP via Google App Password) client helper for CloudBaud.
// Underscore-prefixed so Netlify Functions does not expose it as a public endpoint.
// Secrets stay strictly in server environment variables and are never returned to callers.
//
// Supported env vars:
//   GMAIL_EMAIL_USER                 Primary Gmail address (e.g. you@gmail.com)
//   GMAIL_EMAIL_USERS                Optional comma/whitespace-separated extra Gmail addresses
//   GMAIL_APP_PASSWORD               Google App Password for primary/single mailbox (spaces stripped)
//   GMAIL_APP_PASSWORD_<LOCAL_PART>  Optional per-mailbox App Password (e.g. GMAIL_APP_PASSWORD_JISH_NATH)
//   GMAIL_MAILBOX_CREDENTIALS_JSON   Optional JSON map { "you@gmail.com": "xxxx xxxx xxxx xxxx" }

const DEFAULT_GMAIL_CONFIG = {
  imap_host: 'imap.gmail.com',
  imap_port: 993,
  smtp_host: 'smtp.gmail.com',
  smtp_port: 465,
  smtp_security: 'ssl',
  username: '',
  from_name: '',
  mailboxes: [],
};

function makeError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function normalizeAppPassword(raw) {
  // Google displays 16-char App Passwords in 4-char groups with spaces; strip whitespace.
  return String(raw || '').replace(/\s+/g, '');
}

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
  const raw = String(env.GMAIL_MAILBOX_CREDENTIALS_JSON || '').trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out = {};
    for (const [k, v] of Object.entries(parsed)) {
      const email = String(k || '').trim().toLowerCase();
      const pass = normalizeAppPassword(v);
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
      const perMailbox = normalizeAppPassword(env[`GMAIL_APP_PASSWORD_${upperSnake}`] || '');
      if (perMailbox) return perMailbox;
    }
  }

  const fallback = normalizeAppPassword(env.GMAIL_APP_PASSWORD || '');
  if (fallback && (!primaryUsername || normalized === primaryUsername || totalKnownMailboxes <= 1)) {
    return fallback;
  }
  return '';
}

export async function loadGmailConnectorConfig(env = process.env) {
  const appSlug = String(env.APP_SLUG || env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase();
  const spokeUrl = String(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, '');
  const spokeKey = String(env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();

  let savedConfig = {};
  let enabled = false;

  if (spokeUrl && spokeKey) {
    try {
      const qs = `select=data&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.channel_connector&slug=eq.email.gmail&is_active=eq.true&limit=1`;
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

  const username = String(savedConfig.username || env.GMAIL_EMAIL_USER || '').trim().toLowerCase();
  const mailboxes = parseMailboxList(savedConfig.mailboxes);

  return {
    enabled,
    imap_host: String(savedConfig.imap_host || DEFAULT_GMAIL_CONFIG.imap_host).trim(),
    imap_port: Number(savedConfig.imap_port) || DEFAULT_GMAIL_CONFIG.imap_port,
    smtp_host: String(savedConfig.smtp_host || DEFAULT_GMAIL_CONFIG.smtp_host).trim(),
    smtp_port: Number(savedConfig.smtp_port) || DEFAULT_GMAIL_CONFIG.smtp_port,
    smtp_security: savedConfig.smtp_security === 'starttls' ? 'starttls' : 'ssl',
    username,
    from_name: String(savedConfig.from_name || DEFAULT_GMAIL_CONFIG.from_name).trim(),
    mailboxes,
  };
}

export function listConfiguredGmailMailboxes(env = process.env, connectorConfig = DEFAULT_GMAIL_CONFIG) {
  const cfg = connectorConfig || DEFAULT_GMAIL_CONFIG;
  const primary = String(cfg.username || env.GMAIL_EMAIL_USER || '').trim().toLowerCase();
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
  for (const m of parseMailboxList(env.GMAIL_EMAIL_USERS)) pushEmail(m);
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

  const defaultEntry =
    mailboxes.find((m) => m.isDefault && m.hasPassword) ||
    mailboxes.find((m) => m.hasPassword) ||
    mailboxes[0] ||
    null;

  return {
    configured: mailboxes.some((m) => m.hasPassword),
    defaultMailbox: defaultEntry ? defaultEntry.email : null,
    mailboxes,
  };
}

export function resolveGmailCredentials(env = process.env, connectorConfig = DEFAULT_GMAIL_CONFIG, requestedMailbox = '') {
  const cfg = connectorConfig || DEFAULT_GMAIL_CONFIG;
  const meta = listConfiguredGmailMailboxes(env, cfg);
  const requested = String(requestedMailbox || '').trim().toLowerCase();
  const primary = String(cfg.username || env.GMAIL_EMAIL_USER || '').trim().toLowerCase();

  const email = requested || primary || meta.defaultMailbox || '';
  if (!email || !email.includes('@')) {
    throw makeError(
      'Gmail address is not configured. Save a username in Settings -> Communication Channels -> Email (Gmail) or set GMAIL_EMAIL_USER / GMAIL_MAILBOX_CREDENTIALS_JSON.',
      400
    );
  }

  const password = resolvePasswordForEmail(email, env, primary, Math.max(1, meta.mailboxes.length));
  if (!password) {
    throw makeError(
      `Missing App Password for Gmail mailbox ${email}. Set GMAIL_APP_PASSWORD (or GMAIL_MAILBOX_CREDENTIALS_JSON) in server environment variables.`,
      400
    );
  }

  return {
    email,
    password,
    fromName: cfg.from_name || '',
    imapHost: cfg.imap_host || DEFAULT_GMAIL_CONFIG.imap_host,
    imapPort: Number(cfg.imap_port) || DEFAULT_GMAIL_CONFIG.imap_port,
    smtpHost: cfg.smtp_host || DEFAULT_GMAIL_CONFIG.smtp_host,
    smtpPort: Number(cfg.smtp_port) || DEFAULT_GMAIL_CONFIG.smtp_port,
    smtpSecurity: cfg.smtp_security === 'starttls' ? 'starttls' : 'ssl',
  };
}

export function hasGmailEnvConfigured(env = process.env) {
  return Boolean(
    String(env.GMAIL_APP_PASSWORD || '').trim() ||
    String(env.GMAIL_MAILBOX_CREDENTIALS_JSON || '').trim() ||
    Object.keys(env || {}).some((k) => k.startsWith('GMAIL_APP_PASSWORD_') && String(env[k] || '').trim())
  );
}
