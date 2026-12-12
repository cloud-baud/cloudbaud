// Server-side /api/emails endpoint for the CloudBaud Unified Inbox (Netlify Functions v2 + Vite dev middleware).
// Talks to Resend directly with the server-only RESEND_API_KEY. Every call requires a valid Hub session JWT.
//
//   GET  /api/emails?action=list&type=inbox|sent&limit=N   -> { ok, emails: [...] }
//   GET  /api/emails?action=get&id=...&type=inbox|sent     -> { ok, email: {...text, html} }
//   POST /api/emails { action: 'send', to, subject, text, html?, inReplyTo?, from? } -> { ok, id }

const RESEND_API = 'https://api.resend.com';
const ALLOWED_FROM_DOMAIN = 'cloudbaud.com';
const DEFAULT_FROM = 'CloudBaud Team <team@cloudbaud.com>';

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
    hubUrl: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || env.VITE_SUPABASE_HUB_URL || '').trim().replace(/\/$/, ''),
    hubKey: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY || env.VITE_SUPABASE_HUB_PUBLISHABLE_KEY || '').trim(),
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
  return { ok: true, email };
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
    const addr = (s.match(/<([^>]+)>/)?.[1] || s).toLowerCase();
    if (addr.endsWith(`@${ALLOWED_FROM_DOMAIN}`)) return s;
  }
  return DEFAULT_FROM;
}

export async function handleEmailsRequest({ method, url, headers, body, env = process.env }) {
  const cfg = resolveEnv(env);
  if (!cfg.hubUrl || !cfg.hubKey) return { status: 500, body: { ok: false, error: 'Hub credentials are not configured on the server.' } };
  if (!cfg.resendKey) return { status: 500, body: { ok: false, error: 'RESEND_API_KEY is not configured on the server.' } };

  const caller = await verifyHubCaller(headers, cfg);
  if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };

  const parsed = new URL(url || '/api/emails', 'http://localhost');
  const upper = String(method || 'GET').toUpperCase();

  try {
    if (upper === 'GET') {
      const action = parsed.searchParams.get('action') || 'list';
      const type = parsed.searchParams.get('type') === 'sent' ? 'sent' : 'inbox';
      const base = type === 'sent' ? '/emails' : '/emails/receiving';
      const direction = type === 'sent' ? 'outbound' : 'inbound';

      if (action === 'list') {
        const limit = Math.min(Math.max(Number(parsed.searchParams.get('limit') || 200), 1), 1000);
        const rows = await listAll(cfg, base, limit);
        return { status: 200, body: { ok: true, type, emails: rows.map((m) => normalize(m, direction)) } };
      }

      if (action === 'get') {
        const id = String(parsed.searchParams.get('id') || '').trim();
        if (!/^[0-9a-zA-Z-]{8,64}$/.test(id)) return { status: 400, body: { ok: false, error: 'Valid id is required.' } };
        const m = await resend(cfg, `${base}/${encodeURIComponent(id)}`);
        return { status: 200, body: { ok: true, email: normalize(m, direction) } };
      }

      return { status: 400, body: { ok: false, error: `Unknown action: ${action}` } };
    }

    if (upper === 'POST') {
      const input = body && typeof body === 'object' ? body : {};
      if (input.action !== 'send') return { status: 400, body: { ok: false, error: `Unknown action: ${input.action}` } };
      const to = toArray(input.to).map((s) => String(s).trim()).filter(Boolean);
      const cc = toArray(input.cc).map((s) => String(s).trim()).filter(Boolean);
      const text = String(input.text || '').trim();
      if (!to.length || !text) return { status: 400, body: { ok: false, error: '`to` and `text` are required.' } };

      const inReplyTo = input.inReplyTo ? String(input.inReplyTo).trim() : '';
      const payload = {
        from: pickFrom(input.from, caller.email),
        to,
        ...(cc.length ? { cc } : {}),
        subject: String(input.subject || '(no subject)').slice(0, 900),
        text,
        ...(input.html ? { html: String(input.html) } : {}),
        ...(Array.isArray(input.attachments) && input.attachments.length ? { attachments: input.attachments } : {}),
        reply_to: caller.email.endsWith(`@${ALLOWED_FROM_DOMAIN}`) ? caller.email : undefined,
        ...(inReplyTo ? { headers: { 'In-Reply-To': inReplyTo, References: inReplyTo } } : {}),
      };
      const sent = await resend(cfg, '/emails', { method: 'POST', body: JSON.stringify(payload) });
      return { status: 200, body: { ok: true, id: sent?.id || null, from: payload.from } };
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
