// Server-side /api/theme endpoint for CloudBaud (Netlify Functions v2 + Vite dev middleware)
// Policies: settings.theme_studio_from_synolic_core, settings.theme.all_roles,
// security.api_routes_hub_auth_required, idempotency_must_be_synolic_level, events.immutable_append_only.

import crypto from 'crypto';
import { sanitizeThemeConfig } from '../../src/shared/lib/sanitizeMenuTypography.js';
import {
  invalidateEmailThemeCache,
  resolveEmailTheme,
  syncSupabaseAuthEmailTemplates,
} from './_emailTheme.js';

const APP_SLUG = String(process.env.APP_SLUG || process.env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase();
const APP_DOMAIN = String(process.env.APP_DOMAIN || process.env.VITE_APP_DOMAIN || 'cloudbaud.com').trim().toLowerCase();
const ENTITY_TYPE = 'theme_config';
const ENTITY_SLUG = 'brand-theme-default';
const POLICY_TYPE = 'settings.theme.all_roles';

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
    hubPat: String(env.CLOUDBAUD_SUPABASE_PAT || env.SUPABASE_ACCESS_TOKEN || '').trim(),
  };
}

function spokeHeaders(spokeKey, write = false) {
  return {
    apikey: spokeKey,
    Authorization: `Bearer ${spokeKey}`,
    'Accept-Profile': 'saas',
    ...(write
      ? {
          'Content-Profile': 'saas',
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        }
      : {}),
  };
}

const HUB_CALLER_CACHE_TTL_MS = 45_000;
const HUB_CALLER_CACHE_MAX = 200;
const hubCallerCache = new Map();

async function verifyHubCaller(headers, cfg) {
  const auth = getHeader(headers, 'authorization');
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    return { ok: false, status: 401, error: 'Hub JWT Bearer token required.' };
  }

  const cacheKey = sha256Hex(`${token}|${APP_SLUG}|${APP_DOMAIN}`);
  const now = Date.now();
  const cached = hubCallerCache.get(cacheKey);
  if (cached && now < cached.expiresAt) {
    return cached.value;
  }
  if (cached) hubCallerCache.delete(cacheKey);

  const [userRes, rpcRes] = await Promise.all([
    fetch(`${cfg.hubUrl}/auth/v1/user`, {
      headers: { apikey: cfg.hubKey, Authorization: `Bearer ${token}` },
    }),
    fetch(`${cfg.hubUrl}/rest/v1/rpc/current_roles`, {
      method: 'POST',
      headers: {
        apikey: cfg.hubKey,
        Authorization: `Bearer ${token}`,
        'Content-Profile': 'udm',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_app_slug: APP_SLUG }),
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
    } catch {}
  }

  if (roles.length === 0) {
    if (email === `admin@${APP_DOMAIN}`) roles = ['app_admin'];
    else if (email === 'admin@synolic.tech') roles = ['sys_admin'];
  }

  const caller = { ok: true, email, userId: user.id || null, roles };
  if (hubCallerCache.size >= HUB_CALLER_CACHE_MAX) {
    for (const [k, v] of hubCallerCache.entries()) {
      if (now >= v.expiresAt) hubCallerCache.delete(k);
    }
    while (hubCallerCache.size >= HUB_CALLER_CACHE_MAX) {
      const oldestKey = hubCallerCache.keys().next().value;
      if (oldestKey === undefined) break;
      hubCallerCache.delete(oldestKey);
    }
  }
  hubCallerCache.set(cacheKey, { value: caller, expiresAt: now + HUB_CALLER_CACHE_TTL_MS });
  return caller;
}

function sha256Hex(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

function normalizeWorkspaceSlug(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s || s === 'general' || s === 'default' || s === 'app') return '';
  return /^[a-z0-9][a-z0-9-]{0,63}$/.test(s) ? s : '';
}

function resolveWorkspaceThemeSlug(workspaceSlug) {
  return workspaceSlug ? `workspace-theme-${workspaceSlug}` : ENTITY_SLUG;
}

function extractWorkspaceFromUrl(urlStr) {
  if (!urlStr) return '';
  try {
    const parsed = new URL(String(urlStr), 'http://localhost');
    return normalizeWorkspaceSlug(parsed.searchParams.get('workspace'));
  } catch {
    return '';
  }
}

export async function handleThemeRequest({ method, url, headers, body, env = process.env }) {
  const cfg = resolveEnv(env);
  if (!cfg.hubUrl || !cfg.hubKey || !cfg.spokeUrl || !cfg.spokeKey) {
    return { status: 500, body: { ok: false, error: 'CloudBaud Hub/Spoke credentials are not configured on the server.' } };
  }

  const upperMethod = String(method || 'GET').toUpperCase();
  if (upperMethod !== 'GET' && upperMethod !== 'POST') {
    return { status: 405, body: { ok: false, error: 'GET or POST only.' } };
  }

  const caller = await verifyHubCaller(headers, cfg);
  if (!caller.ok) {
    return { status: caller.status, body: { ok: false, error: caller.error } };
  }

  const workspaceSlug =
    normalizeWorkspaceSlug(body?.workspace || body?.workspaceSlug) || extractWorkspaceFromUrl(url);
  const targetSlug = resolveWorkspaceThemeSlug(workspaceSlug);

  if (upperMethod === 'GET') {
    let row = null;
    let scope = 'app';
    let inherited = false;

    if (workspaceSlug) {
      const wsQs = `select=id,name,slug,is_active,data,updated_at&app_slug=eq.${APP_SLUG}&entity_type=eq.${ENTITY_TYPE}&slug=eq.${encodeURIComponent(targetSlug)}&is_active=eq.true&limit=1`;
      const wsRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${wsQs}`, {
        headers: spokeHeaders(cfg.spokeKey, false),
      });
      if (!wsRes.ok) {
        const txt = await wsRes.text().catch(() => '');
        return { status: wsRes.status, body: { ok: false, error: txt || `HTTP ${wsRes.status}` } };
      }
      const wsRows = (await wsRes.json().catch(() => [])) || [];
      if (Array.isArray(wsRows) && wsRows[0]) {
        row = wsRows[0];
        scope = 'workspace';
        inherited = false;
      } else {
        inherited = true;
      }
    }

    if (!row) {
      const qs = `select=id,name,slug,is_active,data,updated_at&app_slug=eq.${APP_SLUG}&entity_type=eq.${ENTITY_TYPE}&slug=eq.${ENTITY_SLUG}&is_active=eq.true&limit=1`;
      const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${qs}`, {
        headers: spokeHeaders(cfg.spokeKey, false),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return { status: res.status, body: { ok: false, error: txt || `HTTP ${res.status}` } };
      }
      const rows = (await res.json().catch(() => [])) || [];
      row = Array.isArray(rows) ? rows[0] || null : null;
      scope = 'app';
    }

    return {
      status: 200,
      body: {
        ok: true,
        row,
        config: row?.data ? sanitizeThemeConfig(row.data) : null,
        scope,
        workspaceSlug: workspaceSlug || null,
        inherited,
        meta: {
          entityId: row?.id,
          updatedAt: row?.updated_at ?? null,
          source: 'supabase',
          scope,
          workspaceSlug: workspaceSlug || null,
          inherited,
        },
      },
    };
  }

  // POST: app_admin / app_owner only — non-admins may never mutate global branding.
  const roleSet = new Set((Array.isArray(caller.roles) ? caller.roles : []).map((r) => String(r || '').toLowerCase()));
  if (!roleSet.has('app_admin') && !roleSet.has('app_owner')) {
    return { status: 403, body: { ok: false, error: 'Access denied.' } };
  }
  const rawConfig = body?.config && typeof body.config === 'object' ? body.config : null;
  if (!rawConfig) {
    return { status: 400, body: { ok: false, error: 'Request body must contain a config object.' } };
  }
  const config = sanitizeThemeConfig(rawConfig);

  const nowIso = new Date().toISOString();
  const signature = JSON.stringify({
    brand: config.brand || {},
    mode: config.mode,
    preset: config.preset,
    accent: config.accent,
    surfaceContrast: config.surfaceContrast,
    typography: config.typography || {},
    layout: config.layout || {},
  });
  const operationKey = sha256Hex(`${APP_SLUG}|theme.branding.update|upsert_theme_config|${targetSlug}:${signature}`);
  const runId = `theme_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const attemptKey = sha256Hex(`${runId}|${operationKey}|1`);
  const eventKey = sha256Hex(`${runId}|${operationKey}|theme.branding.updated|1`);

  const lookupRes = await fetch(
    `${cfg.spokeUrl}/rest/v1/entities?select=id&app_slug=eq.${APP_SLUG}&entity_type=eq.${ENTITY_TYPE}&slug=eq.${encodeURIComponent(targetSlug)}&limit=1`,
    { headers: spokeHeaders(cfg.spokeKey, false) }
  );
  if (!lookupRes.ok) {
    const txt = await lookupRes.text().catch(() => '');
    return { status: lookupRes.status, body: { ok: false, error: txt || 'Failed querying saas.entities' } };
  }
  const existingRows = (await lookupRes.json().catch(() => [])) || [];
  const existingId = Array.isArray(existingRows) && existingRows[0]?.id ? existingRows[0].id : null;

  const entityPayload = {
    app_slug: APP_SLUG,
    entity_type: ENTITY_TYPE,
    slug: targetSlug,
    name: workspaceSlug
      ? `${config?.brand?.name || workspaceSlug} Workspace Theme`
      : `${config?.brand?.name || 'CloudBaud'} Theme`,
    is_active: true,
    data: {
      schema_version: 1,
      ...config,
      ...(workspaceSlug ? { workspace_slug: workspaceSlug } : {}),
      operation_key: operationKey,
    },
    updated_at: nowIso,
  };

  const entityRes = await fetch(
    existingId
      ? `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(existingId)}`
      : `${cfg.spokeUrl}/rest/v1/entities`,
    {
      method: existingId ? 'PATCH' : 'POST',
      headers: spokeHeaders(cfg.spokeKey, true),
      body: JSON.stringify(entityPayload),
    }
  );
  if (!entityRes.ok) {
    const txt = await entityRes.text().catch(() => '');
    return { status: entityRes.status, body: { ok: false, error: txt || 'Failed saving saas.entities' } };
  }
  const savedEntities = (await entityRes.json().catch(() => [])) || [];
  const savedEntity = Array.isArray(savedEntities) ? savedEntities[0] || null : savedEntities;

  // Workspace-scoped theme overrides must NOT mutate global app policies or Hub Auth email templates.
  if (workspaceSlug) {
    await fetch(`${cfg.spokeUrl}/rest/v1/events`, {
      method: 'POST',
      headers: spokeHeaders(cfg.spokeKey, true),
      body: JSON.stringify({
        app_slug: APP_SLUG,
        entity_id: savedEntity?.id || existingId || null,
        entity_type: ENTITY_TYPE,
        entity_slug: targetSlug,
        event_type: 'theme.branding.updated',
        actor: body?.actorEmail || caller.email || 'app_admin',
        payload: {
          operation_key: operationKey,
          attempt_key: attemptKey,
          event_key: eventKey,
          scope: 'workspace',
          workspace_slug: workspaceSlug,
          preset: config.preset,
          mode: config.mode,
          accent: config.accent,
          timestamp: nowIso,
        },
      }),
    }).catch(() => {});

    return {
      status: 200,
      body: {
        ok: true,
        scope: 'workspace',
        workspaceSlug,
        message: `Saved workspace theme "${config.preset}" (${config.mode}) for ${workspaceSlug}`,
        meta: {
          entityId: savedEntity?.id || existingId,
          updatedAt: savedEntity?.updated_at || nowIso,
          source: 'supabase',
          scope: 'workspace',
          workspaceSlug,
        },
      },
    };
  }

  const policyRule = {
    enforced: true,
    entity_slug: ENTITY_SLUG,
    mode: config.mode,
    preset: config.preset,
    accent: config.accent,
    logo_color_mode: config?.brand?.logoColorMode,
    logo_size_px: config?.brand?.logoSizePx,
    font_size_px: config?.typography?.fontSizePx,
    icon_size_px: config?.layout?.iconSizePx,
    tier1_height_px: config?.layout?.tier1Height,
    tier2_height_px: config?.layout?.tier2Height,
    surface_contrast: config.surfaceContrast,
    typography: config.typography,
    layout: config.layout,
    zero_scrollbars: true,
    typography_consistency: true,
  };

  const policyLookupRes = await fetch(
    `${cfg.spokeUrl}/rest/v1/policies?select=id&app_slug=eq.${APP_SLUG}&policy_type=eq.${POLICY_TYPE}&limit=1`,
    { headers: spokeHeaders(cfg.spokeKey, false) }
  );
  const existingPolicies = policyLookupRes.ok ? (await policyLookupRes.json().catch(() => [])) || [] : [];
  const existingPolicyId = Array.isArray(existingPolicies) && existingPolicies[0]?.id ? existingPolicies[0].id : null;

  const policyPayload = {
    app_slug: APP_SLUG,
    policy_type: POLICY_TYPE,
    scope: 'branding_and_layout',
    is_active: true,
    rule: policyRule,
    updated_at: nowIso,
  };

  const policyRes = await fetch(
    existingPolicyId
      ? `${cfg.spokeUrl}/rest/v1/policies?id=eq.${encodeURIComponent(existingPolicyId)}`
      : `${cfg.spokeUrl}/rest/v1/policies`,
    {
      method: existingPolicyId ? 'PATCH' : 'POST',
      headers: spokeHeaders(cfg.spokeKey, true),
      body: JSON.stringify(policyPayload),
    }
  );
  if (!policyRes.ok) {
    const txt = await policyRes.text().catch(() => '');
    return { status: policyRes.status, body: { ok: false, error: txt || 'Failed saving saas.policies' } };
  }

  invalidateEmailThemeCache(APP_SLUG);
  const emailTheme = resolveEmailTheme(config, { appDomain: APP_DOMAIN, appSlug: APP_SLUG });
  const authEmailTemplatesSync = await syncSupabaseAuthEmailTemplates({
    hubUrl: cfg.hubUrl,
    pat: cfg.hubPat,
    emailTheme,
  });

  await fetch(`${cfg.spokeUrl}/rest/v1/events`, {
    method: 'POST',
    headers: spokeHeaders(cfg.spokeKey, true),
    body: JSON.stringify({
      app_slug: APP_SLUG,
      entity_id: savedEntity?.id || existingId || null,
      entity_type: ENTITY_TYPE,
      entity_slug: ENTITY_SLUG,
      event_type: 'theme.branding.updated',
      actor: body?.actorEmail || caller.email || 'app_admin',
      payload: {
        operation_key: operationKey,
        attempt_key: attemptKey,
        event_key: eventKey,
        preset: config.preset,
        mode: config.mode,
        accent: config.accent,
        auth_email_templates_sync: authEmailTemplatesSync,
        timestamp: nowIso,
      },
    }),
  }).catch(() => {});

  return {
    status: 200,
    body: {
      ok: true,
      message: `Saved "${config.preset}" (${config.mode}) to saas.entities & saas.policies`,
      meta: {
        entityId: savedEntity?.id || existingId,
        updatedAt: savedEntity?.updated_at || nowIso,
        source: 'supabase',
        authEmailTemplatesSync,
      },
    },
  };
}

export default async (req) => {
  let body = null;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    body = await req.json().catch(() => null);
  }
  const result = await handleThemeRequest({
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
