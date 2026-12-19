// Server-side /api/finance proxy for CloudBaud (Netlify Functions + Vite dev middleware).
// Strictly verifies Hub JWT session and proxies only the Spoke `finance` 4-primitive tables & RPCs.

const ALLOWED_TABLES = new Set(['entities', 'relationships', 'events', 'policies']);
const ALLOWED_RPCS = new Set(['post_journal_entry', 'reverse_journal_entry', 'adopt_pack', 'effective_config']);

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
    hubUrl: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || env.VITE_HUB_SUPABASE_URL || env.VITE_SUPABASE_HUB_URL || '').trim().replace(/\/$/, ''),
    hubKey: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY || env.VITE_HUB_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_HUB_PUBLISHABLE_KEY || '').trim(),
    spokeUrl: String(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, ''),
    spokeKey: String(env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim(),
  };
}

const FINANCE_READ_ROLES = new Set(['app_admin', 'app_owner', 'accountant', 'cpa_external', 'spouse_cofiler', 'cfo', 'sys_admin', 'sysadmin']);
const FINANCE_WRITE_ROLES = new Set(['app_admin', 'app_owner', 'client_admin', 'finance_admin', 'spouse_cofiler']);

async function verifyHubCaller(headers, cfg, appSlug = 'cloudbaud') {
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
      if (Array.isArray(parsed)) {
        roles = parsed.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean);
      }
    }
  } catch {
    // Fail closed with empty roles.
  }

  return { ok: true, email, roles };
}

export async function handleFinanceRequest({ method, url, headers, body, env = process.env }) {
  const cfg = resolveEnv(env);
  if (!cfg.spokeUrl || !cfg.spokeKey) {
    return { status: 404, body: { ok: false, code: 'PGRST106', message: 'Spoke database is not configured for finance.' } };
  }
  const appSlug = String(env.APP_SLUG || env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase();
  const caller = await verifyHubCaller(headers, cfg, appSlug);
  if (!caller.ok) {
    return { status: caller.status, body: { ok: false, message: caller.error } };
  }
  const upperMethod = String(method || 'GET').toUpperCase();
  const isRead = upperMethod === 'GET' || upperMethod === 'HEAD';
  const viewAsRole = String(getHeader(headers, 'x-synolic-view-as-role') || '').trim().toLowerCase();
  const viewAsWs = String(getHeader(headers, 'x-synolic-view-as-workspace') || '').trim().toLowerCase();
  if (viewAsWs.startsWith('sc-')) {
    return { status: 403, body: { ok: false, message: 'Access denied.' } };
  }
  if (viewAsRole) {
    const viewAsAllowed = isRead ? FINANCE_READ_ROLES.has(viewAsRole) : FINANCE_WRITE_ROLES.has(viewAsRole);
    if (!viewAsAllowed) {
      return { status: 403, body: { ok: false, message: 'Access denied.' } };
    }
  }
  const roleSet = new Set(caller.roles || []);
  const canRead = [...roleSet].some((r) => FINANCE_READ_ROLES.has(r));
  const canWrite = [...roleSet].some((r) => FINANCE_WRITE_ROLES.has(r));
  if (isRead ? !canRead : !canWrite) {
    return { status: 403, body: { ok: false, message: 'Access denied.' } };
  }

  const parsedUrl = new URL(url, 'http://localhost');
  const subPath = parsedUrl.pathname.replace(/^\/(?:\.netlify\/functions|api)\/finance/, '').replace(/^\/+/, '');
  const segs = subPath.split('/').filter(Boolean);

  if (
    parsedUrl.search.toLowerCase().includes('bank_connection_secret') ||
    (body && JSON.stringify(body).toLowerCase().includes('bank_connection_secret'))
  ) {
    return { status: 403, body: { ok: false, message: 'bank_connection_secret is server-only.' } };
  }

  let targetSubPath = '';
  if (segs[0] === 'rpc' && segs[1] && ALLOWED_RPCS.has(segs[1])) {
    targetSubPath = `/rest/v1/rpc/${segs[1]}${parsedUrl.search}`;
  } else if (segs[0] && ALLOWED_TABLES.has(segs[0])) {
    if (segs[0] === 'events' && !['GET', 'POST'].includes(method.toUpperCase())) {
      return { status: 403, body: { ok: false, message: 'finance.events is immutable and append-only.' } };
    }
    let search = parsedUrl.search || '';
    if (segs[0] === 'entities' && method.toUpperCase() === 'GET') {
      search += (search ? '&' : '?') + 'entity_type=neq.bank_connection_secret';
    }
    targetSubPath = `/rest/v1/${segs[0]}${search}`;
  } else {
    return { status: 400, body: { ok: false, message: `Disallowed finance endpoint: ${subPath}` } };
  }

  const upstreamHeaders = {
    apikey: cfg.spokeKey,
    Authorization: `Bearer ${cfg.spokeKey}`,
    'Accept-Profile': 'finance',
    'Content-Profile': 'finance',
    'Content-Type': 'application/json',
  };
  const prefer = getHeader(headers, 'prefer');
  if (prefer) upstreamHeaders.Prefer = prefer;

  const res = await fetch(`${cfg.spokeUrl}${targetSubPath}`, {
    method: method.toUpperCase(),
    headers: upstreamHeaders,
    body: body != null && !['GET', 'HEAD'].includes(method.toUpperCase()) ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { message: text };
  }
  return { status: res.status, body: json };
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
  const result = await handleFinanceRequest({
    method: req.method,
    url: req.url,
    headers: req.headers,
    body,
    env: process.env,
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};
