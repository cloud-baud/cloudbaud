/* global process */
// Server-side /api/hostinger-mail endpoint for CloudBaud (Netlify Functions v2 + Vite dev middleware).
// Wraps Hostinger hPanel Mail API (https://developers.hostinger.com/api/mail/v1/*) for mailbox,
// alias, forwarder, and password administration. Restricted to Hub admin roles and audited to saas.events.
// Secrets stay strictly in server environment variables (HOSTINGER_API_TOKEN).

import crypto from 'crypto';
import {
  listConfiguredHostingerMailboxes,
  loadHostingerConnectorConfig,
} from './_hostingerMailClient.js';

const HOSTINGER_API_BASE = 'https://developers.hostinger.com';
const ENTITY_TYPE = 'hostinger_mail_admin';
const ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'sys_admin', 'sysadmin']);
const LOCAL_PART_RE = /^(?=[a-z0-9])(?=.*[a-z0-9]$)[a-z0-9_-]+(?:\.[a-z0-9_-]+)*$/;
const ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;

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
    hubUrl: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || env.VITE_SUPABASE_HUB_URL || '').trim().replace(/\/$/, ''),
    hubKey: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY || env.VITE_SUPABASE_HUB_PUBLISHABLE_KEY || '').trim(),
    spokeUrl: String(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, ''),
    spokeKey: String(env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim(),
    hostingerToken: String(env.HOSTINGER_API_TOKEN || '').trim(),
  };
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
  } catch { /* fallback to admin email mapping below */ }

  if (roles.length === 0) {
    if (email === `admin@${appDomain}`) roles = ['app_admin'];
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

function sha256Prefix32(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex').slice(0, 32);
}

async function appendSpokeEvent(cfg, appSlug, appDomain, { entitySlug, eventType, actor, payload }) {
  if (!cfg.spokeUrl || !cfg.spokeKey) return;
  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  const operationKey = sha256Prefix32(`synolic|operation|v1|${appDomain}|${ENTITY_TYPE}|${eventType}|${entitySlug || 'mail'}`);
  const attemptKey = sha256Prefix32(`synolic|attempt|v1|${runId}|${operationKey}|1`);
  const eventKey = sha256Prefix32(`synolic|event|v1|${runId}|${operationKey}|${eventType}|1`);
  await fetch(`${cfg.spokeUrl}/rest/v1/events`, {
    method: 'POST',
    headers: {
      apikey: cfg.spokeKey,
      Authorization: `Bearer ${cfg.spokeKey}`,
      'Accept-Profile': 'saas',
      'Content-Profile': 'saas',
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({
      app_slug: appSlug,
      entity_id: null,
      entity_type: ENTITY_TYPE,
      entity_slug: entitySlug || 'hostinger-mail',
      event_type: eventType,
      actor: actor || 'system',
      payload: {
        kind: 'hostinger_mail_admin_audit',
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

const toList = (j) => (Array.isArray(j) ? j : Array.isArray(j?.data) ? j.data : []);

function formatHostingerError(json, text, status) {
  const details = [];
  if (json?.message) details.push(String(json.message));
  if (json?.errors && typeof json.errors === 'object') {
    for (const [field, msgs] of Object.entries(json.errors)) {
      const list = Array.isArray(msgs) ? msgs : [msgs];
      details.push(`${field}: ${list.join(', ')}`);
    }
  }
  return details.join(' — ') || text?.slice(0, 220) || `HTTP ${status}`;
}

async function hostingerFetch(token, path, init = {}) {
  const hasBody = init.body !== undefined && init.body !== null;
  const res = await fetch(`${HOSTINGER_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(15000),
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    const err = new Error(`Hostinger API ${path.split('?')[0]} failed: ${formatHostingerError(json, text, res.status)}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

function validateId(val, label) {
  const s = String(val || '').trim();
  if (!ID_RE.test(s)) {
    const err = new Error(`Valid ${label} is required.`);
    err.status = 400;
    throw err;
  }
  return s;
}

function validateLocalPart(val) {
  const s = String(val || '').trim().toLowerCase();
  if (!s || s.length > 50 || !LOCAL_PART_RE.test(s)) {
    const err = new Error('Local part must be 1–50 lowercase chars (a-z, 0-9, _, -, .) starting/ending with a letter or digit.');
    err.status = 400;
    throw err;
  }
  return s;
}

function validatePassword(val) {
  const s = String(val || '');
  const hasUpper = /[A-Z]/.test(s);
  const hasLower = /[a-z]/.test(s);
  const hasDigit = /\d/.test(s);
  const hasSpecial = /[^A-Za-z0-9]/.test(s);
  if (s.length < 8 || s.length > 50 || !hasUpper || !hasLower || !hasDigit || !hasSpecial) {
    const err = new Error('Password must be 8–50 characters and include uppercase, lowercase, a number, and a special character.');
    err.status = 400;
    throw err;
  }
  return s;
}

function validateEmail(val, label = 'Email') {
  const s = String(val || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) {
    const err = new Error(`${label} must be a valid email address.`);
    err.status = 400;
    throw err;
  }
  return s;
}

export async function handleHostingerMailRequest({ method, url, headers, body, env = process.env }) {
  const cfg = resolveEnv(env);
  const { appSlug, appDomain } = resolveAppIdentity(env);
  if (!cfg.hubUrl || !cfg.hubKey) {
    return { status: 500, body: { ok: false, error: 'Hub credentials are not configured on the server.' } };
  }

  const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
  if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
  if (caller.viewAsActive && !caller.isAdmin) {
    return { status: 403, body: { ok: false, error: 'Access denied.' } };
  }
  if (!caller.isAdmin) {
    return { status: 403, body: { ok: false, error: 'Hostinger Email Administration is restricted to app_admin / sys_admin.' } };
  }

  const upper = String(method || 'GET').toUpperCase();
  const parsedUrl = new URL(url || '/api/hostinger-mail', 'http://localhost');

  try {
    if (upper === 'GET') {
      const action = String(parsedUrl.searchParams.get('action') || 'overview').trim().toLowerCase();
      if (action !== 'overview') {
        return { status: 400, body: { ok: false, error: `Unknown GET action: ${action}` } };
      }

      const connectorConfig = await loadHostingerConnectorConfig(env);
      const imapMeta = listConfiguredHostingerMailboxes(env, connectorConfig);
      const readyMap = new Map(imapMeta.mailboxes.map((m) => [m.email.toLowerCase(), m.hasPassword]));

      if (!cfg.hostingerToken) {
        return {
          status: 200,
          body: {
            ok: true,
            configured: false,
            tokenStatus: 'MISSING',
            imapConfigured: imapMeta.configured,
            orders: [],
            activeOrderId: null,
            mailboxes: [],
            aliases: [],
            forwarders: [],
            warnings: [],
          },
        };
      }

      const ordersRaw = await hostingerFetch(cfg.hostingerToken, '/api/mail/v1/orders');
      const orders = toList(ordersRaw);
      const requestedOrderId = String(parsedUrl.searchParams.get('orderId') || '').trim();
      const matchedOrder = requestedOrderId
        ? orders.find((o) => String(o.id) === requestedOrderId)
        : orders[0];
      const activeOrderId = matchedOrder?.id ? String(matchedOrder.id) : orders[0]?.id ? String(orders[0].id) : null;

      if (!activeOrderId) {
        return {
          status: 200,
          body: {
            ok: true,
            configured: true,
            tokenStatus: 'PASSED',
            imapConfigured: imapMeta.configured,
            orders,
            activeOrderId: null,
            mailboxes: [],
            aliases: [],
            forwarders: [],
            warnings: [],
          },
        };
      }

      const encOrderId = encodeURIComponent(activeOrderId);
      const [mbRes, alRes, fwRes] = await Promise.allSettled([
        hostingerFetch(cfg.hostingerToken, `/api/mail/v1/orders/${encOrderId}/mailboxes`),
        hostingerFetch(cfg.hostingerToken, `/api/mail/v1/orders/${encOrderId}/aliases`),
        hostingerFetch(cfg.hostingerToken, `/api/mail/v1/orders/${encOrderId}/forwarders`),
      ]);

      const warnings = [];
      const mailboxes = mbRes.status === 'fulfilled'
        ? toList(mbRes.value).map((m) => ({
            ...m,
            imap_env_ready: Boolean(readyMap.get(String(m.address || '').toLowerCase())),
          }))
        : (warnings.push(`Mailboxes: ${mbRes.reason?.message || 'failed'}`), []);

      const aliases = alRes.status === 'fulfilled'
        ? toList(alRes.value)
        : (warnings.push(`Aliases: ${alRes.reason?.message || 'failed'}`), []);

      const forwarders = fwRes.status === 'fulfilled'
        ? toList(fwRes.value)
        : (warnings.push(`Forwarders: ${fwRes.reason?.message || 'failed'}`), []);

      return {
        status: 200,
        body: {
          ok: true,
          configured: true,
          tokenStatus: 'PASSED',
          imapConfigured: imapMeta.configured,
          orders,
          activeOrderId,
          mailboxes,
          aliases,
          forwarders,
          warnings,
        },
      };
    }

    if (upper !== 'POST') {
      return { status: 405, body: { ok: false, error: `Method ${upper} not allowed.` } };
    }

    if (!cfg.hostingerToken) {
      return { status: 400, body: { ok: false, error: 'HOSTINGER_API_TOKEN is missing on the server.' } };
    }

    const input = body && typeof body === 'object' ? body : {};
    const action = String(input.action || '').trim().toLowerCase();

    switch (action) {
      case 'create_mailbox': {
        const orderId = validateId(input.orderId, 'orderId');
        const localPart = validateLocalPart(input.local_part);
        const password = validatePassword(input.password);
        const created = await hostingerFetch(
          cfg.hostingerToken,
          `/api/mail/v1/orders/${encodeURIComponent(orderId)}/mailboxes`,
          { method: 'POST', body: JSON.stringify({ local_part: localPart, password }) }
        );
        await appendSpokeEvent(cfg, appSlug, appDomain, {
          entitySlug: `order-${orderId}`,
          eventType: 'hostinger_mail.mailbox_created',
          actor: caller.email,
          payload: { orderId, local_part: localPart, address: created?.address || null },
        });
        return { status: 200, body: { ok: true, mailbox: created } };
      }

      case 'delete_mailbox': {
        const mailboxId = validateId(input.mailboxId, 'mailboxId');
        await hostingerFetch(
          cfg.hostingerToken,
          `/api/mail/v1/mailboxes/${encodeURIComponent(mailboxId)}`,
          { method: 'DELETE' }
        );
        await appendSpokeEvent(cfg, appSlug, appDomain, {
          entitySlug: `mailbox-${mailboxId}`,
          eventType: 'hostinger_mail.mailbox_deleted',
          actor: caller.email,
          payload: { mailboxId },
        });
        return { status: 200, body: { ok: true, deleted: mailboxId } };
      }

      case 'change_password': {
        const mailboxId = validateId(input.mailboxId, 'mailboxId');
        const password = validatePassword(input.password);
        await hostingerFetch(
          cfg.hostingerToken,
          `/api/mail/v1/mailboxes/${encodeURIComponent(mailboxId)}/password`,
          { method: 'PATCH', body: JSON.stringify({ password }) }
        );
        await appendSpokeEvent(cfg, appSlug, appDomain, {
          entitySlug: `mailbox-${mailboxId}`,
          eventType: 'hostinger_mail.password_changed',
          actor: caller.email,
          payload: { mailboxId },
        });
        return { status: 200, body: { ok: true, mailboxId } };
      }

      case 'create_alias': {
        const mailboxId = validateId(input.mailboxId, 'mailboxId');
        const localPart = validateLocalPart(input.local_part);
        const created = await hostingerFetch(
          cfg.hostingerToken,
          `/api/mail/v1/mailboxes/${encodeURIComponent(mailboxId)}/aliases`,
          { method: 'POST', body: JSON.stringify({ local_part: localPart }) }
        );
        await appendSpokeEvent(cfg, appSlug, appDomain, {
          entitySlug: `mailbox-${mailboxId}`,
          eventType: 'hostinger_mail.alias_created',
          actor: caller.email,
          payload: { mailboxId, local_part: localPart, alias: created?.address || null },
        });
        return { status: 200, body: { ok: true, alias: created } };
      }

      case 'delete_alias': {
        const aliasId = validateId(input.aliasId, 'aliasId');
        await hostingerFetch(
          cfg.hostingerToken,
          `/api/mail/v1/aliases/${encodeURIComponent(aliasId)}`,
          { method: 'DELETE' }
        );
        await appendSpokeEvent(cfg, appSlug, appDomain, {
          entitySlug: `alias-${aliasId}`,
          eventType: 'hostinger_mail.alias_deleted',
          actor: caller.email,
          payload: { aliasId },
        });
        return { status: 200, body: { ok: true, deleted: aliasId } };
      }

      case 'create_forwarder': {
        const mailboxId = validateId(input.mailboxId, 'mailboxId');
        const destination = validateEmail(input.destination, 'Destination');
        const isKeepCopy = Boolean(input.is_keep_copy_enabled);
        const created = await hostingerFetch(
          cfg.hostingerToken,
          `/api/mail/v1/mailboxes/${encodeURIComponent(mailboxId)}/forwarders`,
          { method: 'POST', body: JSON.stringify({ destination, is_keep_copy_enabled: isKeepCopy }) }
        );
        await appendSpokeEvent(cfg, appSlug, appDomain, {
          entitySlug: `mailbox-${mailboxId}`,
          eventType: 'hostinger_mail.forwarder_created',
          actor: caller.email,
          payload: { mailboxId, destination, is_keep_copy_enabled: isKeepCopy },
        });
        return { status: 200, body: { ok: true, forwarder: created } };
      }

      case 'update_forwarder_keep_copy': {
        const forwarderId = validateId(input.forwarderId, 'forwarderId');
        const isKeepCopy = Boolean(input.is_keep_copy_enabled);
        const updated = await hostingerFetch(
          cfg.hostingerToken,
          `/api/mail/v1/forwarders/${encodeURIComponent(forwarderId)}/keep-copy`,
          { method: 'PATCH', body: JSON.stringify({ is_keep_copy_enabled: isKeepCopy }) }
        );
        await appendSpokeEvent(cfg, appSlug, appDomain, {
          entitySlug: `forwarder-${forwarderId}`,
          eventType: 'hostinger_mail.forwarder_keep_copy_updated',
          actor: caller.email,
          payload: { forwarderId, is_keep_copy_enabled: isKeepCopy },
        });
        return { status: 200, body: { ok: true, forwarder: updated } };
      }

      case 'resend_forwarder_confirmation': {
        const forwarderId = validateId(input.forwarderId, 'forwarderId');
        await hostingerFetch(
          cfg.hostingerToken,
          `/api/mail/v1/forwarders/${encodeURIComponent(forwarderId)}/confirmation/resend`,
          { method: 'POST' }
        );
        await appendSpokeEvent(cfg, appSlug, appDomain, {
          entitySlug: `forwarder-${forwarderId}`,
          eventType: 'hostinger_mail.forwarder_confirmation_resent',
          actor: caller.email,
          payload: { forwarderId },
        });
        return { status: 200, body: { ok: true, forwarderId } };
      }

      case 'delete_forwarder': {
        const forwarderId = validateId(input.forwarderId, 'forwarderId');
        await hostingerFetch(
          cfg.hostingerToken,
          `/api/mail/v1/forwarders/${encodeURIComponent(forwarderId)}`,
          { method: 'DELETE' }
        );
        await appendSpokeEvent(cfg, appSlug, appDomain, {
          entitySlug: `forwarder-${forwarderId}`,
          eventType: 'hostinger_mail.forwarder_deleted',
          actor: caller.email,
          payload: { forwarderId },
        });
        return { status: 200, body: { ok: true, deleted: forwarderId } };
      }

      default:
        return { status: 400, body: { ok: false, error: `Unknown action: ${action}` } };
    }
  } catch (err) {
    return {
      status: err?.status && err.status >= 400 && err.status < 500 ? err.status : 502,
      body: { ok: false, error: err?.message || 'Hostinger Mail Admin API error' },
    };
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
  const result = await handleHostingerMailRequest({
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
