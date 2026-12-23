// Server-side /api/channels endpoint for CloudBaud (Netlify Functions v2 + Vite dev middleware)
// Settings -> Integrations -> Communication Channels blade (Email, SMS, WhatsApp, Slack, Telegram).
// Policies: only_four_primitives, security.api_routes_hub_auth_required, security.server_side_pat_only,
// security.never_read_env_secrets_in_ide, infra.credential_status_enum, events.immutable_append_only.
//
// Storage model:
//   - Non-secret connector config lives in saas.entities (entity_type = 'channel_connector',
//     slug = '<channel>.<provider>').
//   - Secrets NEVER touch the database or the browser. Each provider declares the server env
//     keys it needs; the API only reports PASSED / MISSING presence and uses them server-side
//     for "Test connection".

import crypto from 'crypto';
import {
  listConfiguredGmailMailboxes,
  resolveGmailCredentials,
} from './_gmailMailClient.js';
import {
  listConfiguredHostingerMailboxes,
  resolveMailboxCredentials,
  testHostingerImapSmtp,
} from './_hostingerMailClient.js';

const ENTITY_TYPE = 'channel_connector';
const ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'client_admin', 'sys_admin', 'sysadmin']);

// ---------------------------------------------------------------------------
// Provider catalog
// field.type: text | email | url | number | select | phone
// ---------------------------------------------------------------------------
export const CHANNEL_CATALOG = [
  {
    key: 'email',
    label: 'Email',
    providers: [
      {
        key: 'resend',
        label: 'Resend',
        description: 'Transactional + inbound email via Resend API.',
        docsUrl: 'https://resend.com/docs',
        fields: [
          { key: 'from_email', label: 'From address', type: 'email', required: true, placeholder: 'noreply@cloudbaud.com' },
          { key: 'from_name', label: 'From name', type: 'text', placeholder: 'CloudBaud' },
          { key: 'reply_to', label: 'Reply-to', type: 'email' },
        ],
        secrets: [{ key: 'api_key', label: 'API key', env: 'RESEND_API_KEY' }],
        testable: true,
      },
      {
        key: 'hostinger',
        label: 'Hostinger Email (IMAP / SMTP + hPanel Admin)',
        description: 'Hostinger Business Email via IMAP/SMTP plus hPanel mailbox, alias & forwarder management.',
        docsUrl: 'https://developers.hostinger.com',
        fields: [
          { key: 'username', label: 'Default mailbox (email)', type: 'email', required: true, placeholder: 'team@cloudbaud.com' },
          { key: 'from_name', label: 'From name', type: 'text', placeholder: 'CloudBaud' },
          { key: 'domain', label: 'Domain', type: 'text', placeholder: 'cloudbaud.com' },
          { key: 'imap_host', label: 'IMAP host', type: 'text', required: true, default: 'imap.hostinger.com' },
          { key: 'imap_port', label: 'IMAP port', type: 'number', default: 993 },
          { key: 'smtp_host', label: 'SMTP host', type: 'text', required: true, default: 'smtp.hostinger.com' },
          { key: 'smtp_port', label: 'SMTP port', type: 'number', default: 465 },
          { key: 'smtp_security', label: 'SMTP security', type: 'select', options: ['ssl', 'starttls'], default: 'ssl' },
          { key: 'mailboxes', label: 'Additional mailboxes (comma-separated)', type: 'text', placeholder: 'team@cloudbaud.com, info@cloudbaud.com' },
        ],
        secrets: [
          { key: 'api_token', label: 'Hostinger hPanel API token', env: 'HOSTINGER_API_TOKEN', optional: true },
          { key: 'email_password', label: 'Default mailbox password', env: 'HOSTINGER_EMAIL_PASSWORD', optional: true },
          { key: 'mailbox_credentials', label: 'Multi-mailbox password map (JSON)', env: 'HOSTINGER_MAILBOX_CREDENTIALS_JSON', optional: true },
        ],
        testable: true,
      },
      {
        key: 'gmail',
        label: 'Gmail (IMAP / SMTP App Password)',
        description: 'Connect personal or Workspace Gmail via imap.gmail.com / smtp.gmail.com using a Google App Password.',
        docsUrl: 'https://support.google.com/accounts/answer/185833',
        fields: [
          { key: 'username', label: 'Primary Gmail address', type: 'email', required: true, placeholder: 'you@gmail.com' },
          { key: 'from_name', label: 'From name', type: 'text', placeholder: 'Your Name' },
          { key: 'imap_host', label: 'IMAP host', type: 'text', required: true, default: 'imap.gmail.com' },
          { key: 'imap_port', label: 'IMAP port', type: 'number', default: 993 },
          { key: 'smtp_host', label: 'SMTP host', type: 'text', required: true, default: 'smtp.gmail.com' },
          { key: 'smtp_port', label: 'SMTP port', type: 'number', default: 465 },
          { key: 'smtp_security', label: 'SMTP security', type: 'select', options: ['ssl', 'starttls'], default: 'ssl' },
          { key: 'mailboxes', label: 'Additional Gmail addresses (comma-separated)', type: 'text', placeholder: 'you@gmail.com' },
        ],
        secrets: [
          { key: 'app_password', label: 'Google App Password', env: 'GMAIL_APP_PASSWORD', optional: true },
          { key: 'mailbox_credentials', label: 'Multi-mailbox App Password map (JSON)', env: 'GMAIL_MAILBOX_CREDENTIALS_JSON', optional: true },
        ],
        testable: true,
      },
      {
        key: 'sendgrid',
        label: 'SendGrid',
        description: 'Twilio SendGrid v3 Mail Send API.',
        docsUrl: 'https://docs.sendgrid.com/api-reference',
        fields: [
          { key: 'from_email', label: 'From address', type: 'email', required: true },
          { key: 'from_name', label: 'From name', type: 'text' },
          { key: 'reply_to', label: 'Reply-to', type: 'email' },
        ],
        secrets: [{ key: 'api_key', label: 'API key', env: 'SENDGRID_API_KEY' }],
        testable: true,
      },
      {
        key: 'postmark',
        label: 'Postmark',
        description: 'Postmark server token with message streams.',
        docsUrl: 'https://postmarkapp.com/developer',
        fields: [
          { key: 'from_email', label: 'From address', type: 'email', required: true },
          { key: 'message_stream', label: 'Message stream', type: 'text', placeholder: 'outbound' },
        ],
        secrets: [{ key: 'server_token', label: 'Server token', env: 'POSTMARK_SERVER_TOKEN' }],
        testable: true,
      },
      {
        key: 'mailgun',
        label: 'Mailgun',
        description: 'Mailgun Messages API (US or EU region).',
        docsUrl: 'https://documentation.mailgun.com',
        fields: [
          { key: 'domain', label: 'Sending domain', type: 'text', required: true, placeholder: 'mg.cloudbaud.com' },
          { key: 'region', label: 'Region', type: 'select', options: ['us', 'eu'], default: 'us' },
          { key: 'from_email', label: 'From address', type: 'email', required: true },
        ],
        secrets: [{ key: 'api_key', label: 'API key', env: 'MAILGUN_API_KEY' }],
        testable: true,
      },
      {
        key: 'ses',
        label: 'Amazon SES',
        description: 'AWS Simple Email Service (SigV4 credentials).',
        docsUrl: 'https://docs.aws.amazon.com/ses/',
        fields: [
          { key: 'region', label: 'AWS region', type: 'text', required: true, placeholder: 'us-west-2' },
          { key: 'from_email', label: 'From address', type: 'email', required: true },
          { key: 'configuration_set', label: 'Configuration set', type: 'text' },
        ],
        secrets: [
          { key: 'access_key_id', label: 'Access key ID', env: 'AWS_SES_ACCESS_KEY_ID' },
          { key: 'secret_access_key', label: 'Secret access key', env: 'AWS_SES_SECRET_ACCESS_KEY' },
        ],
        testable: false,
      },
      {
        key: 'smtp',
        label: 'SMTP (Microsoft 365 / Google Workspace)',
        description: 'Generic SMTP relay with username + password / app password.',
        docsUrl: null,
        fields: [
          { key: 'host', label: 'Host', type: 'text', required: true, placeholder: 'smtp.office365.com' },
          { key: 'port', label: 'Port', type: 'number', default: 587 },
          { key: 'security', label: 'Security', type: 'select', options: ['starttls', 'ssl', 'none'], default: 'starttls' },
          { key: 'username', label: 'Username', type: 'text', required: true },
          { key: 'from_email', label: 'From address', type: 'email', required: true },
        ],
        secrets: [{ key: 'password', label: 'Password / app password', env: 'SMTP_PASSWORD' }],
        testable: false,
      },
    ],
  },
  {
    key: 'sms',
    label: 'SMS',
    providers: [
      {
        key: 'twilio',
        label: 'Twilio',
        description: 'Twilio Programmable Messaging.',
        docsUrl: 'https://www.twilio.com/docs/messaging',
        fields: [
          { key: 'account_sid', label: 'Account SID', type: 'text', required: true, placeholder: 'AC…' },
          { key: 'from_number', label: 'From number (E.164)', type: 'phone', placeholder: '+12065550100' },
          { key: 'messaging_service_sid', label: 'Messaging service SID', type: 'text', placeholder: 'MG…' },
        ],
        secrets: [{ key: 'auth_token', label: 'Auth token', env: 'TWILIO_AUTH_TOKEN' }],
        testable: true,
      },
      {
        key: 'vonage',
        label: 'Vonage',
        description: 'Vonage (Nexmo) SMS API.',
        docsUrl: 'https://developer.vonage.com/en/messaging/sms/overview',
        fields: [
          { key: 'api_key', label: 'API key', type: 'text', required: true },
          { key: 'from', label: 'From number / sender ID', type: 'text', required: true },
        ],
        secrets: [{ key: 'api_secret', label: 'API secret', env: 'VONAGE_API_SECRET' }],
        testable: true,
      },
      {
        key: 'telnyx',
        label: 'Telnyx',
        description: 'Telnyx Messaging v2.',
        docsUrl: 'https://developers.telnyx.com/docs/messaging',
        fields: [
          { key: 'from_number', label: 'From number (E.164)', type: 'phone', required: true },
          { key: 'messaging_profile_id', label: 'Messaging profile ID', type: 'text' },
        ],
        secrets: [{ key: 'api_key', label: 'API key', env: 'TELNYX_API_KEY' }],
        testable: true,
      },
    ],
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp',
    providers: [
      {
        key: 'meta_cloud',
        label: 'WhatsApp Cloud API (Meta)',
        description: 'Direct Meta Graph API with a WhatsApp Business phone number.',
        docsUrl: 'https://developers.facebook.com/docs/whatsapp/cloud-api',
        fields: [
          { key: 'phone_number_id', label: 'Phone number ID', type: 'text', required: true },
          { key: 'business_account_id', label: 'WhatsApp Business Account ID', type: 'text' },
          { key: 'graph_version', label: 'Graph API version', type: 'text', default: 'v21.0' },
        ],
        secrets: [
          { key: 'access_token', label: 'System user access token', env: 'WHATSAPP_ACCESS_TOKEN' },
          { key: 'verify_token', label: 'Webhook verify token', env: 'WHATSAPP_WEBHOOK_VERIFY_TOKEN', optional: true },
        ],
        testable: true,
      },
      {
        key: 'twilio_whatsapp',
        label: 'Twilio WhatsApp',
        description: 'WhatsApp via Twilio sender (whatsapp:+1…).',
        docsUrl: 'https://www.twilio.com/docs/whatsapp',
        fields: [
          { key: 'account_sid', label: 'Account SID', type: 'text', required: true, placeholder: 'AC…' },
          { key: 'from_number', label: 'WhatsApp sender (E.164)', type: 'phone', required: true },
        ],
        secrets: [{ key: 'auth_token', label: 'Auth token', env: 'TWILIO_AUTH_TOKEN' }],
        testable: true,
      },
    ],
  },
  {
    key: 'slack',
    label: 'Slack',
    providers: [
      {
        key: 'bot',
        label: 'Slack App (Bot token)',
        description: 'chat.postMessage with a bot token; supports any channel the bot is invited to.',
        docsUrl: 'https://api.slack.com/authentication/token-types#bot',
        fields: [
          { key: 'default_channel', label: 'Default channel', type: 'text', placeholder: '#ops-alerts' },
          { key: 'workspace', label: 'Workspace name', type: 'text' },
        ],
        secrets: [
          { key: 'bot_token', label: 'Bot token (xoxb-…)', env: 'SLACK_BOT_TOKEN' },
          { key: 'signing_secret', label: 'Signing secret', env: 'SLACK_SIGNING_SECRET', optional: true },
        ],
        testable: true,
      },
      {
        key: 'webhook',
        label: 'Incoming Webhook',
        description: 'Single-channel posting via an Incoming Webhook URL.',
        docsUrl: 'https://api.slack.com/messaging/webhooks',
        fields: [{ key: 'channel_label', label: 'Channel (label only)', type: 'text', placeholder: '#general' }],
        secrets: [{ key: 'webhook_url', label: 'Webhook URL', env: 'SLACK_WEBHOOK_URL' }],
        testable: false,
      },
    ],
  },
  {
    key: 'telegram',
    label: 'Telegram',
    providers: [
      {
        key: 'bot',
        label: 'Telegram Bot API',
        description: 'Bot created via @BotFather; sends to users, groups or channels.',
        docsUrl: 'https://core.telegram.org/bots/api',
        fields: [
          { key: 'bot_username', label: 'Bot username', type: 'text', placeholder: '@cloudbaud_bot' },
          { key: 'default_chat_id', label: 'Default chat ID', type: 'text', placeholder: '-100…' },
          { key: 'parse_mode', label: 'Parse mode', type: 'select', options: ['MarkdownV2', 'HTML', 'none'], default: 'HTML' },
        ],
        secrets: [
          { key: 'bot_token', label: 'Bot token', env: 'TELEGRAM_BOT_TOKEN' },
          { key: 'webhook_secret', label: 'Webhook secret token', env: 'TELEGRAM_WEBHOOK_SECRET', optional: true },
        ],
        testable: true,
      },
    ],
  },
];

function findProvider(channelKey, providerKey) {
  const channel = CHANNEL_CATALOG.find((c) => c.key === channelKey);
  const provider = channel?.providers.find((p) => p.key === providerKey);
  return channel && provider ? { channel, provider } : null;
}

// ---------------------------------------------------------------------------
// Shared helpers (mirrors entities.js / settings.js conventions)
// ---------------------------------------------------------------------------
function resolveAppIdentity(env = process.env) {
  return {
    appSlug: String(env.APP_SLUG || env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase(),
    appDomain: String(env.APP_DOMAIN || env.VITE_APP_DOMAIN || 'cloudbaud.com').trim().toLowerCase(),
  };
}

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
    hubUrl: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || env.VITE_SUPABASE_HUB_URL || '')
      .trim()
      .replace(/\/$/, ''),
    hubKey: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY || env.VITE_SUPABASE_HUB_PUBLISHABLE_KEY || '').trim(),
    spokeUrl: String(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '')
      .trim()
      .replace(/\/$/, ''),
    spokeKey: String(env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim(),
  };
}

function spokeHeaders(spokeKey, write = false, prefer = 'return=representation') {
  return {
    apikey: spokeKey,
    Authorization: `Bearer ${spokeKey}`,
    'Accept-Profile': 'saas',
    ...(write ? { 'Content-Profile': 'saas', 'Content-Type': 'application/json', Prefer: prefer } : {}),
  };
}

function sha256Prefix32(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex').slice(0, 32);
}

async function verifyHubCaller(headers, cfg, appSlug, appDomain) {
  const auth = getHeader(headers, 'authorization');
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) return { ok: false, status: 401, error: 'Hub JWT Bearer token required.' };

  const userRes = await fetch(`${cfg.hubUrl}/auth/v1/user`, {
    headers: { apikey: cfg.hubKey, Authorization: `Bearer ${token}` },
  });
  if (!userRes.ok) return { ok: false, status: 401, error: `Invalid or expired Hub session (HTTP ${userRes.status}).` };
  const user = await userRes.json();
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
      body: JSON.stringify({ p_app_slug: appSlug }),
    });
    if (rpcRes.ok) {
      const parsed = await rpcRes.json();
      if (Array.isArray(parsed)) roles = parsed.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean);
    }
  } catch {}

  if (roles.length === 0) {
    if (email === `admin@${appDomain}`) roles = ['app_admin'];
    else if (email === 'admin@synolic.tech') roles = ['sys_admin'];
  }

  const isAdmin = roles.some((r) => ADMIN_ROLES.has(r));
  return { ok: true, email, userId: user.id || null, roles, isAdmin };
}

async function appendSpokeEvent(cfg, appSlug, appDomain, { entityId, entitySlug, eventType, actor, payload }) {
  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  const operationKey = sha256Prefix32(`synolic|operation|v1|${appDomain}|${ENTITY_TYPE}|${eventType}|${entitySlug || entityId || 'list'}`);
  const attemptKey = sha256Prefix32(`synolic|attempt|v1|${runId}|${operationKey}|1`);
  const eventKey = sha256Prefix32(`synolic|event|v1|${runId}|${operationKey}|${eventType}|1`);
  await fetch(`${cfg.spokeUrl}/rest/v1/events`, {
    method: 'POST',
    headers: spokeHeaders(cfg.spokeKey, true, 'return=minimal'),
    body: JSON.stringify({
      app_slug: appSlug,
      entity_id: entityId || null,
      entity_type: ENTITY_TYPE,
      entity_slug: entitySlug || null,
      event_type: eventType,
      actor: actor || 'system',
      payload: {
        kind: 'channel_connector_audit',
        app_domain: appDomain,
        operation_key: operationKey,
        attempt_key: attemptKey,
        event_key: eventKey,
        ...payload,
        timestamp: new Date().toISOString(),
      },
    }),
  }).catch(() => {});
}

async function loadConnectorRows(cfg, appSlug) {
  const qs = `select=id,slug,name,status,is_active,data,created_at,updated_at&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.${ENTITY_TYPE}&is_active=eq.true&limit=200`;
  const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${qs}`, { headers: spokeHeaders(cfg.spokeKey, false) });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Connector read failed: HTTP ${res.status} ${txt.slice(0, 160)}`);
  }
  return (await res.json()) || [];
}

async function patchConnector(cfg, appSlug, id, data) {
  const res = await fetch(
    `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(id)}&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.${ENTITY_TYPE}`,
    {
      method: 'PATCH',
      headers: spokeHeaders(cfg.spokeKey, true),
      body: JSON.stringify({ data, updated_at: new Date().toISOString() }),
    }
  );
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Connector update failed: HTTP ${res.status} ${txt.slice(0, 160)}`);
  }
  const rows = await res.json();
  return rows?.[0] || null;
}

function secretStatus(env, secret) {
  const present = Boolean(env[secret.env] && String(env[secret.env]).trim());
  return present ? 'PASSED' : 'MISSING';
}

function sanitizeConfig(provider, rawConfig) {
  const input = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
  const out = {};
  for (const field of provider.fields) {
    let v = input[field.key];
    if (v === undefined || v === null || String(v).trim() === '') {
      out[field.key] = null;
      continue;
    }
    v = String(v).trim().slice(0, 300);
    if (field.type === 'number') {
      const n = Number(v);
      out[field.key] = Number.isFinite(n) ? n : null;
    } else if (field.type === 'select') {
      out[field.key] = field.options.includes(v) ? v : field.default ?? null;
    } else {
      out[field.key] = v;
    }
  }
  return out;
}

function validateConfig(provider, config) {
  const missing = provider.fields.filter((f) => f.required && (config[f.key] === null || config[f.key] === undefined));
  if (missing.length) return `Required: ${missing.map((f) => f.label).join(', ')}`;
  for (const f of provider.fields) {
    const v = config[f.key];
    if (v == null) continue;
    if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v))) return `${f.label} must be a valid email.`;
    if (f.type === 'phone' && !/^\+[1-9]\d{6,14}$/.test(String(v))) return `${f.label} must be E.164 (e.g. +12065550100).`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Connection tests (read-only credential checks; never send real messages)
// ---------------------------------------------------------------------------
function basicAuth(user, pass) {
  return `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;
}

async function runProviderTest(channelKey, providerKey, config, env) {
  const s = (name) => String(env[name] || '').trim();
  const call = async (url, init = {}, okCheck) => {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(10000) });
    let json = null;
    try {
      json = await res.json();
    } catch {}
    const passed = okCheck ? okCheck(res, json) : res.ok;
    return { passed, httpStatus: res.status, json };
  };

  const id = `${channelKey}.${providerKey}`;
  switch (id) {
    case 'email.resend': {
      const r = await call('https://api.resend.com/domains', { headers: { Authorization: `Bearer ${s('RESEND_API_KEY')}` } });
      const domains = Array.isArray(r.json?.data) ? r.json.data.map((d) => `${d.name} (${d.status})`) : [];
      return { ...r, message: r.passed ? `Authenticated. Domains: ${domains.join(', ') || 'none'}` : 'Resend rejected the API key.' };
    }
    case 'email.hostinger': {
      const apiToken = s('HOSTINGER_API_TOKEN');
      const connectorCfg = {
        ...config,
        mailboxes: String(config.mailboxes || '')
          .split(/[\s,;]+/)
          .map((x) => x.trim().toLowerCase())
          .filter((x) => x.includes('@')),
      };
      const mbMeta = listConfiguredHostingerMailboxes(env, connectorCfg);
      if (!apiToken && !mbMeta.configured) {
        return {
          passed: false,
          message: 'Set HOSTINGER_API_TOKEN and/or HOSTINGER_EMAIL_PASSWORD in server env.',
        };
      }

      const parts = [];
      let allPassed = true;
      let httpStatus = null;

      if (apiToken) {
        const r = await call('https://developers.hostinger.com/api/mail/v1/orders', {
          headers: { Authorization: `Bearer ${apiToken}`, Accept: 'application/json' },
        });
        httpStatus = r.httpStatus;
        if (r.passed) {
          const orders = Array.isArray(r.json) ? r.json : Array.isArray(r.json?.data) ? r.json.data : [];
          parts.push(`hPanel API OK (${orders.length} mail order${orders.length === 1 ? '' : 's'})`);
        } else {
          allPassed = false;
          parts.push(`hPanel API failed (HTTP ${r.httpStatus})`);
        }
      }

      if (mbMeta.configured) {
        try {
          const creds = resolveMailboxCredentials(env, connectorCfg);
          const probe = await testHostingerImapSmtp(creds);
          if (probe.imapOk && probe.smtpOk) {
            parts.push(`IMAP OK (${probe.folderCount} folders) · SMTP OK (${creds.email})`);
          } else {
            allPassed = false;
            parts.push(probe.error || 'IMAP/SMTP test failed');
          }
        } catch (err) {
          allPassed = false;
          parts.push(err?.message || 'IMAP/SMTP credential error');
        }
      }

      return { passed: allPassed, httpStatus, message: parts.join(' · ') };
    }
    case 'email.gmail': {
      const connectorCfg = {
        ...config,
        imap_host: config.imap_host || 'imap.gmail.com',
        imap_port: Number(config.imap_port) || 993,
        smtp_host: config.smtp_host || 'smtp.gmail.com',
        smtp_port: Number(config.smtp_port) || 465,
        smtp_security: config.smtp_security === 'starttls' ? 'starttls' : 'ssl',
        mailboxes: String(config.mailboxes || '')
          .split(/[\s,;]+/)
          .map((x) => x.trim().toLowerCase())
          .filter((x) => x.includes('@')),
      };
      const mbMeta = listConfiguredGmailMailboxes(env, connectorCfg);
      if (!mbMeta.configured) {
        return {
          passed: false,
          message: 'Set GMAIL_EMAIL_USER and GMAIL_APP_PASSWORD (or GMAIL_MAILBOX_CREDENTIALS_JSON) in server env.',
        };
      }
      try {
        const creds = resolveGmailCredentials(env, connectorCfg);
        const probe = await testHostingerImapSmtp(creds);
        if (probe.imapOk && probe.smtpOk) {
          return {
            passed: true,
            httpStatus: null,
            message: `Gmail IMAP OK (${probe.folderCount} folders) · SMTP OK (${creds.email})`,
          };
        }
        return {
          passed: false,
          httpStatus: null,
          message: probe.error || 'Gmail IMAP/SMTP test failed.',
        };
      } catch (err) {
        return {
          passed: false,
          httpStatus: null,
          message: err?.message || 'Gmail IMAP/SMTP credential error.',
        };
      }
    }
    case 'email.sendgrid': {
      const r = await call('https://api.sendgrid.com/v3/scopes', { headers: { Authorization: `Bearer ${s('SENDGRID_API_KEY')}` } });
      const canSend = Array.isArray(r.json?.scopes) && r.json.scopes.includes('mail.send');
      return { ...r, message: r.passed ? `Authenticated. mail.send scope: ${canSend ? 'yes' : 'NO'}` : 'SendGrid rejected the API key.' };
    }
    case 'email.postmark': {
      const r = await call('https://api.postmarkapp.com/server', {
        headers: { Accept: 'application/json', 'X-Postmark-Server-Token': s('POSTMARK_SERVER_TOKEN') },
      });
      return { ...r, message: r.passed ? `Authenticated. Server: ${r.json?.Name || 'unknown'}` : 'Postmark rejected the server token.' };
    }
    case 'email.mailgun': {
      if (!config.domain) return { passed: false, message: 'Sending domain is required.' };
      const base = config.region === 'eu' ? 'https://api.eu.mailgun.net' : 'https://api.mailgun.net';
      const r = await call(`${base}/v3/domains/${encodeURIComponent(config.domain)}`, {
        headers: { Authorization: basicAuth('api', s('MAILGUN_API_KEY')) },
      });
      return { ...r, message: r.passed ? `Domain state: ${r.json?.domain?.state || 'unknown'}` : 'Mailgun rejected the key or domain.' };
    }
    case 'sms.twilio':
    case 'whatsapp.twilio_whatsapp': {
      if (!config.account_sid) return { passed: false, message: 'Account SID is required.' };
      const r = await call(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.account_sid)}.json`, {
        headers: { Authorization: basicAuth(config.account_sid, s('TWILIO_AUTH_TOKEN')) },
      });
      return { ...r, message: r.passed ? `Account "${r.json?.friendly_name || ''}" status: ${r.json?.status}` : 'Twilio rejected the SID / auth token.' };
    }
    case 'sms.vonage': {
      if (!config.api_key) return { passed: false, message: 'API key is required.' };
      const qs = new URLSearchParams({ api_key: config.api_key, api_secret: s('VONAGE_API_SECRET') });
      const r = await call(`https://rest.nexmo.com/account/get-balance?${qs}`);
      return { ...r, message: r.passed ? `Authenticated. Balance: ${r.json?.value ?? 'n/a'}` : 'Vonage rejected the key / secret.' };
    }
    case 'sms.telnyx': {
      const r = await call('https://api.telnyx.com/v2/balance', { headers: { Authorization: `Bearer ${s('TELNYX_API_KEY')}` } });
      return { ...r, message: r.passed ? `Authenticated. Balance: ${r.json?.data?.balance ?? 'n/a'} ${r.json?.data?.currency || ''}` : 'Telnyx rejected the API key.' };
    }
    case 'whatsapp.meta_cloud': {
      if (!config.phone_number_id) return { passed: false, message: 'Phone number ID is required.' };
      const ver = /^v\d+\.\d+$/.test(String(config.graph_version || '')) ? config.graph_version : 'v21.0';
      const r = await call(
        `https://graph.facebook.com/${ver}/${encodeURIComponent(config.phone_number_id)}?fields=display_phone_number,verified_name,quality_rating`,
        { headers: { Authorization: `Bearer ${s('WHATSAPP_ACCESS_TOKEN')}` } }
      );
      return {
        ...r,
        message: r.passed
          ? `${r.json?.verified_name || 'Number'} ${r.json?.display_phone_number || ''} · quality ${r.json?.quality_rating || 'n/a'}`
          : `Meta Graph error: ${r.json?.error?.message?.slice(0, 120) || 'invalid token or phone number ID'}`,
      };
    }
    case 'slack.bot': {
      const r = await call(
        'https://slack.com/api/auth.test',
        { method: 'POST', headers: { Authorization: `Bearer ${s('SLACK_BOT_TOKEN')}` } },
        (res, json) => res.ok && json?.ok === true
      );
      return { ...r, message: r.passed ? `Connected to ${r.json?.team} as ${r.json?.user}` : `Slack error: ${r.json?.error || 'invalid_auth'}` };
    }
    case 'telegram.bot': {
      const token = s('TELEGRAM_BOT_TOKEN');
      const r = await call(`https://api.telegram.org/bot${token}/getMe`, {}, (res, json) => res.ok && json?.ok === true);
      return { ...r, message: r.passed ? `Bot @${r.json?.result?.username} is reachable.` : `Telegram error: ${r.json?.description || 'invalid token'}` };
    }
    default:
      return { passed: false, unsupported: true, message: 'Automated test not available for this provider; secret presence only.' };
  }
}

function redactSecrets(text, provider, env) {
  let out = String(text || '');
  for (const sec of provider.secrets) {
    const val = String(env[sec.env] || '').trim();
    if (val && val.length >= 6) out = out.split(val).join('•••');
  }
  return out;
}

// ---------------------------------------------------------------------------
// Request handler
// ---------------------------------------------------------------------------
function buildView(rows, env) {
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  return CHANNEL_CATALOG.map((channel) => ({
    key: channel.key,
    label: channel.label,
    providers: channel.providers.map((p) => {
      const slug = `${channel.key}.${p.key}`;
      const row = bySlug.get(slug) || null;
      const secrets = p.secrets.map((sec) => ({
        key: sec.key,
        label: sec.label,
        env: sec.env,
        optional: Boolean(sec.optional),
        status: secretStatus(env, sec),
      }));
      const secretsReady = secrets.every((x) => x.optional || x.status === 'PASSED');
      return {
        key: p.key,
        slug,
        label: p.label,
        description: p.description,
        docsUrl: p.docsUrl,
        testable: p.testable,
        fields: p.fields,
        secrets,
        secretsReady,
        record: row
          ? {
              id: row.id,
              enabled: Boolean(row.data?.enabled),
              is_default: Boolean(row.data?.is_default),
              config: row.data?.config || {},
              last_test: row.data?.last_test || null,
              updated_at: row.updated_at || row.created_at,
              updated_by: row.data?.updated_by || null,
            }
          : null,
      };
    }),
  }));
}

export async function handleChannelsRequest({ method, headers, body, env = process.env }) {
  const cfg = resolveEnv(env);
  const { appSlug, appDomain } = resolveAppIdentity(env);
  if (!cfg.hubUrl || !cfg.hubKey || !cfg.spokeUrl || !cfg.spokeKey) {
    return { status: 500, body: { ok: false, error: 'Hub or Spoke credentials are not configured on the server.' } };
  }

  const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
  if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
  if (!caller.isAdmin) {
    return { status: 403, body: { ok: false, error: 'Communication Channels are restricted to app_admin / sys_admin.' } };
  }

  const upperMethod = String(method || 'GET').toUpperCase();

  try {
    if (upperMethod === 'GET') {
      const rows = await loadConnectorRows(cfg, appSlug);
      return {
        status: 200,
        body: {
          ok: true,
          checkedAt: new Date().toISOString(),
          user: { email: caller.email, roles: caller.roles, isAdmin: caller.isAdmin },
          channels: buildView(rows, env),
        },
      };
    }

    if (upperMethod !== 'POST') {
      return { status: 405, body: { ok: false, error: `Method ${upperMethod} not allowed.` } };
    }

    const input = body && typeof body === 'object' ? body : {};
    const action = String(input.action || 'save').trim().toLowerCase();
    const [channelKey, providerKey] = String(input.slug || '').split('.');
    const found = findProvider(channelKey, providerKey);
    if (!found) return { status: 400, body: { ok: false, error: 'Unknown channel provider slug.' } };
    const { channel, provider } = found;
    const slug = `${channel.key}.${provider.key}`;

    const rows = await loadConnectorRows(cfg, appSlug);
    const existing = rows.find((r) => r.slug === slug) || null;

    if (action === 'save') {
      if (input.config && typeof input.config === 'object') {
        // Defense in depth: refuse anything that looks like a secret being posted as config.
        const secretKeys = new Set(provider.secrets.map((x) => x.key));
        if (Object.keys(input.config).some((k) => secretKeys.has(k))) {
          return { status: 400, body: { ok: false, error: 'Secrets cannot be stored in config; set them as server environment variables.' } };
        }
      }
      const config = sanitizeConfig(provider, input.config ?? existing?.data?.config);
      const enabled = input.enabled === undefined ? Boolean(existing?.data?.enabled) : Boolean(input.enabled);
      const isDefault = input.is_default === undefined ? Boolean(existing?.data?.is_default) : Boolean(input.is_default);
      if (enabled) {
        const err = validateConfig(provider, config);
        if (err) return { status: 400, body: { ok: false, error: err } };
      }

      const data = {
        kind: ENTITY_TYPE,
        channel: channel.key,
        provider: provider.key,
        enabled,
        is_default: isDefault && enabled,
        config,
        secret_env: Object.fromEntries(provider.secrets.map((x) => [x.key, x.env])),
        last_test: existing?.data?.last_test || null,
        updated_by: caller.email,
      };

      const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`, {
        method: 'POST',
        headers: spokeHeaders(cfg.spokeKey, true, 'resolution=merge-duplicates,return=representation'),
        body: JSON.stringify({
          app_slug: appSlug,
          entity_type: ENTITY_TYPE,
          slug,
          name: `${channel.label} · ${provider.label}`,
          status: enabled ? 'ACTIVE' : 'INACTIVE',
          is_active: true,
          data,
        }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return { status: res.status, body: { ok: false, error: `Connector save failed: ${txt.slice(0, 200)}` } };
      }
      const saved = (await res.json())?.[0] || null;

      // Only one default provider per channel.
      if (data.is_default) {
        for (const other of rows) {
          if (other.slug !== slug && other.data?.channel === channel.key && other.data?.is_default) {
            await patchConnector(cfg, appSlug, other.id, { ...other.data, is_default: false }).catch(() => {});
          }
        }
      }

      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: saved?.id,
        entitySlug: slug,
        eventType: `${ENTITY_TYPE}.saved`,
        actor: caller.email,
        payload: { channel: channel.key, provider: provider.key, enabled, is_default: data.is_default },
      });

      return { status: 200, body: { ok: true, item: saved } };
    }

    if (action === 'test') {
      const config = sanitizeConfig(provider, input.config ?? existing?.data?.config);
      const missing = provider.secrets.filter((x) => !x.optional && secretStatus(env, x) === 'MISSING');
      let result;
      if (missing.length) {
        result = { passed: false, message: `Missing server env: ${missing.map((x) => x.env).join(', ')}` };
      } else {
        try {
          result = await runProviderTest(channel.key, provider.key, config, env);
        } catch (err) {
          result = { passed: false, message: `Network error: ${err?.name === 'TimeoutError' ? 'timed out' : err?.message || 'unknown'}` };
        }
      }

      const lastTest = {
        status: result.unsupported ? 'UNSUPPORTED' : result.passed ? 'PASSED' : 'FAILED',
        message: redactSecrets(result.message, provider, env).slice(0, 300),
        http_status: result.httpStatus ?? null,
        at: new Date().toISOString(),
        by: caller.email,
      };

      if (existing) {
        await patchConnector(cfg, appSlug, existing.id, { ...existing.data, last_test: lastTest }).catch(() => {});
      }
      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: existing?.id,
        entitySlug: slug,
        eventType: `${ENTITY_TYPE}.tested`,
        actor: caller.email,
        payload: { channel: channel.key, provider: provider.key, status: lastTest.status },
      });

      return { status: 200, body: { ok: true, test: lastTest } };
    }

    return { status: 400, body: { ok: false, error: `Unknown action "${action}".` } };
  } catch (err) {
    return { status: 500, body: { ok: false, error: err?.message || 'Channels API error' } };
  }
}

export default async (req) => {
  let body = null;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    try {
      body = await req.json();
    } catch {
      body = null;
    }
  }
  const result = await handleChannelsRequest({ method: req.method, headers: req.headers, body, env: process.env });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};
