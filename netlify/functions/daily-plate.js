/* global process */
// Server-side /api/daily-plate endpoint for CloudBaud (Netlify Functions v2 + Vite dev middleware).
// Policies: only_four_primitives, canonical_plural_primitives, db.no_public_schema,
// security.api_routes_hub_auth_required, workspace.strict_boundary_isolation,
// perf.workspace_switch_and_api_hydration.

import crypto from 'crypto';
import dns from 'dns';
import {
  DEFAULT_PLATE_TIMEZONE,
  buildPostgrestHeaders,
  computeDailyPlateSnapshot,
  readLatestDailyPlate,
  refreshDailyPlate,
  resolvePlateEnv,
} from './_dailyPlateEngine.js';

try {
  dns.setDefaultResultOrder('ipv4first');
} catch {
  // Ignore on runtimes where setDefaultResultOrder is unavailable.
}

const ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'client_admin', 'sys_admin', 'sysadmin']);
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,63}$/i;
const CALLER_CACHE_TTL_MS = 45_000;
const CALLER_CACHE_MAX = 128;
const hubCallerCache = new Map();

function getCachedCaller(key) {
  const entry = hubCallerCache.get(key);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    hubCallerCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCachedCaller(key, value) {
  if (hubCallerCache.size >= CALLER_CACHE_MAX) {
    const oldestKey = hubCallerCache.keys().next().value;
    if (oldestKey !== undefined) hubCallerCache.delete(oldestKey);
  }
  hubCallerCache.set(key, { value, expiresAt: Date.now() + CALLER_CACHE_TTL_MS });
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

async function verifyHubCaller(headers, cfg, fetchImpl = fetch) {
  const auth = getHeader(headers, 'authorization');
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    return { ok: false, status: 401, error: 'Hub JWT Bearer token required.' };
  }

  const cacheKey = crypto.createHash('sha256').update(`${cfg.appSlug}|${token}`).digest('hex');
  if (fetchImpl === fetch) {
    const cached = getCachedCaller(cacheKey);
    if (cached) return cached;
  }

  const [userRes, rpcRes] = await Promise.all([
    fetchImpl(`${cfg.hubUrl}/auth/v1/user`, {
      headers: { apikey: cfg.hubKey, Authorization: `Bearer ${token}` },
    }),
    fetchImpl(`${cfg.hubUrl}/rest/v1/rpc/current_roles`, {
      method: 'POST',
      headers: {
        apikey: cfg.hubKey,
        Authorization: `Bearer ${token}`,
        'Content-Profile': 'udm',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_app_slug: cfg.appSlug }),
    }).catch(() => null),
  ]);

  if (!userRes.ok) {
    return { ok: false, status: 401, error: `Invalid or expired Hub session (HTTP ${userRes.status}).` };
  }
  const user = await userRes.json();
  const email = String(user?.email || '').trim().toLowerCase();
  if (!email) {
    return { ok: false, status: 401, error: 'Hub session user has no email.' };
  }

  let roles = [];
  if (rpcRes && rpcRes.ok) {
    try {
      const parsed = await rpcRes.json();
      if (Array.isArray(parsed)) {
        roles = parsed.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean);
      }
    } catch {
      // Fallback below.
    }
  }

  if (roles.length === 0) {
    if (email === `admin@${cfg.appDomain}` || (cfg.appSlug === 'cloudbaud' && email === 'jish.nath@cloudbaud.com')) {
      roles = ['app_admin'];
    } else if (email === 'admin@synolic.tech') {
      roles = ['sys_admin'];
    }
  }

  const verified = { ok: true, email, userId: user.id || null, roles };
  if (fetchImpl === fetch) {
    setCachedCaller(cacheKey, verified);
  }
  return verified;
}

async function resolveMemberWorkspaceSlugs(cfg, caller, fetchImpl = fetch) {
  const slugs = new Set();
  const email = String(caller?.email || '').trim().toLowerCase();
  if (!email) return [];

  try {
    const spRes = await fetchImpl(
      `${cfg.spokeUrl}/rest/v1/entities?select=slug,data&app_slug=eq.${encodeURIComponent(cfg.appSlug)}&entity_type=eq.workspace_member&is_active=eq.true&limit=200`,
      { headers: buildPostgrestHeaders(cfg.spokeKey, { schema: 'saas' }) }
    );
    if (spRes.ok) {
      const rows = (await spRes.json()) || [];
      for (const r of rows) {
        const memberEmail = String(r?.data?.email || '').trim().toLowerCase();
        const wsSlug = String(r?.data?.workspace_slug || '').trim().toLowerCase();
        if (memberEmail === email && wsSlug && SLUG_RE.test(wsSlug)) {
          slugs.add(wsSlug);
        }
      }
    }
  } catch {
    // Non-fatal fallback.
  }

  return [...slugs];
}

export async function handleDailyPlateRequest({
  method,
  headers,
  env = process.env,
  fetchImpl = fetch,
}) {
  const cfg = resolvePlateEnv(env);
  if (!cfg.hubUrl || !cfg.hubKey || !cfg.spokeUrl || !cfg.spokeKey) {
    return {
      status: 500,
      body: { ok: false, error: 'Hub or Spoke credentials are not configured on the server.' },
    };
  }

  const caller = await verifyHubCaller(headers, cfg, fetchImpl);
  if (!caller.ok) {
    return { status: caller.status, body: { ok: false, error: caller.error } };
  }

  const realIsAdmin = caller.roles.some((r) => ADMIN_ROLES.has(r));
  const viewAsRole = String(getHeader(headers, 'x-synolic-view-as-role') || '').trim().toLowerCase();
  const viewAsWsRaw = String(getHeader(headers, 'x-synolic-view-as-workspace') || '').trim().toLowerCase();
  const viewAsWorkspace = viewAsWsRaw && SLUG_RE.test(viewAsWsRaw) ? viewAsWsRaw : null;

  const effectiveIsAdmin = viewAsRole
    ? realIsAdmin && ADMIN_ROLES.has(viewAsRole) && !viewAsWorkspace
    : realIsAdmin;

  const upperMethod = String(method || 'GET').toUpperCase();

  try {
    if (upperMethod === 'GET') {
      if (effectiveIsAdmin) {
        const cached = await readLatestDailyPlate({ env, fetchImpl });
        if (cached && typeof cached === 'object') {
          return { status: 200, body: { ok: true, plate: cached, source: 'persisted' } };
        }
        const refreshed = await refreshDailyPlate({
          env,
          generatedBy: 'dashboard-first-load',
          actor: caller.email,
          timeZone: DEFAULT_PLATE_TIMEZONE,
          fetchImpl,
        });
        return { status: 200, body: { ok: true, plate: refreshed.snapshot, source: 'generated' } };
      }

      const scopedWsSlugs = viewAsWorkspace
        ? [viewAsWorkspace]
        : await resolveMemberWorkspaceSlugs(cfg, caller, fetchImpl);

      const snapshot = await computeDailyPlateSnapshot({
        env,
        generatedBy: 'live-scoped',
        timeZone: DEFAULT_PLATE_TIMEZONE,
        allowedWorkspaceSlugs: scopedWsSlugs,
        allowedAppSlugs: [cfg.appSlug],
        fetchImpl,
      });
      return { status: 200, body: { ok: true, plate: snapshot, source: 'live-scoped' } };
    }

    if (upperMethod === 'POST') {
      if (!effectiveIsAdmin) {
        return {
          status: 403,
          body: { ok: false, error: 'Admin access is required to refresh the global daily plate.' },
        };
      }
      const refreshed = await refreshDailyPlate({
        env,
        generatedBy: 'manual-dashboard-refresh',
        actor: caller.email,
        timeZone: DEFAULT_PLATE_TIMEZONE,
        fetchImpl,
      });
      return { status: 200, body: { ok: true, plate: refreshed.snapshot, source: 'refreshed' } };
    }

    return { status: 405, body: { ok: false, error: `Method ${upperMethod} not allowed.` } };
  } catch (err) {
    return {
      status: 500,
      body: { ok: false, error: err?.message || 'Daily plate request failed.' },
    };
  }
}

export default async (req) => {
  const result = await handleDailyPlateRequest({
    method: req.method,
    headers: req.headers,
    env: process.env,
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};
