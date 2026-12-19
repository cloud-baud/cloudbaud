/* global process */
// Server-side /api/email-accounts endpoint for CloudBaud (Netlify Functions v2 + Vite dev middleware).
// Manages CBDC-native @cloudbaud.com virtual email accounts in Spoke saas.entities (entity_type = 'email_account')
// without requiring Hostinger. Includes live DNS MX/SPF + Resend domain health diagnostics.
// Policies: only_four_primitives, security.api_routes_hub_auth_required, events.immutable_append_only.

import crypto from 'crypto';
import dns from 'node:dns/promises';

const ENTITY_TYPE = 'email_account';
const ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'sys_admin', 'sysadmin']);
const ACCOUNT_TYPES = new Set(['personal', 'shared', 'alias']);
const LOCAL_PART_RE = /^(?=[a-z0-9])(?=.*[a-z0-9]$)[a-z0-9_-]+(?:\.[a-z0-9_-]+)*$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
    resendKey: String(env.RESEND_API_KEY || '').trim(),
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
  } catch { /* fallback below */ }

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
    userId: user.id || null,
    roles,
    isAdmin,
    realIsAdmin,
    viewAsActive,
    viewAsRole,
  };
}

async function appendSpokeEvent(cfg, appSlug, appDomain, { entityId, entitySlug, eventType, actor, payload }) {
  if (!cfg.spokeUrl || !cfg.spokeKey) return;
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
        kind: 'email_account_audit',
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

export function slugForLocalPart(localPart) {
  const clean = String(localPart || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `acct-${clean || 'mail'}`;
}

function normalizeEmailList(raw) {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[\s,;]+/);
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const email = String(item || '').trim().toLowerCase();
    if (email && !seen.has(email)) {
      seen.add(email);
      out.push(email);
    }
  }
  return out;
}

export function normalizeAccountRow(row, appDomain = 'cloudbaud.com') {
  const d = row?.data && typeof row.data === 'object' ? row.data : {};
  const domain = String(d.domain || appDomain).trim().toLowerCase();
  const localPart = String(d.local_part || (d.address ? String(d.address).split('@')[0] : '') || '')
    .trim()
    .toLowerCase();
  const address = String(d.address || (localPart ? `${localPart}@${domain}` : '')).trim().toLowerCase();
  const accountType = ACCOUNT_TYPES.has(String(d.account_type || '').toLowerCase())
    ? String(d.account_type).toLowerCase()
    : 'personal';

  return {
    id: row.id,
    slug: row.slug,
    status: String(row.status || d.status || 'ACTIVE').toUpperCase(),
    is_active: row.is_active !== false,
    created_at: row.created_at || null,
    updated_at: row.updated_at || row.created_at || null,
    domain,
    local_part: localPart,
    address,
    display_name: String(d.display_name || row.name || localPart || address).trim(),
    account_type: accountType,
    owner_email: d.owner_email ? String(d.owner_email).trim().toLowerCase() : null,
    member_emails: normalizeEmailList(d.member_emails),
    aliases: normalizeEmailList(d.aliases),
    forward_to: d.forward_to ? String(d.forward_to).trim().toLowerCase() : null,
    signature: d.signature ? String(d.signature) : '',
    updated_by: d.updated_by || null,
  };
}

export async function loadEmailAccounts(cfg, appSlug, appDomain = 'cloudbaud.com') {
  if (!cfg.spokeUrl || !cfg.spokeKey) return [];
  const qs = `select=id,slug,name,status,is_active,data,created_at,updated_at&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.${ENTITY_TYPE}&is_active=eq.true&order=created_at.asc&limit=500`;
  const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${qs}`, {
    headers: spokeHeaders(cfg.spokeKey, false),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Email accounts read failed: HTTP ${res.status} ${txt.slice(0, 160)}`);
  }
  const rows = (await res.json()) || [];
  return rows.map((r) => normalizeAccountRow(r, appDomain));
}

export function visibleAccountsForCaller(accounts, caller) {
  const list = Array.isArray(accounts) ? accounts : [];
  if (caller?.isAdmin) return list;
  const email = String(caller?.email || '').trim().toLowerCase();
  if (!email) return [];
  return list.filter((a) => {
    if (a.status !== 'ACTIVE' || a.is_active === false) return false;
    return (
      a.owner_email === email ||
      a.address === email ||
      (Array.isArray(a.member_emails) && a.member_emails.includes(email))
    );
  });
}

function makeHttpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function validateAliasList(raw, appDomain) {
  const items = normalizeEmailList(raw);
  const out = [];
  const seen = new Set();
  for (const item of items) {
    let addr = item;
    if (!addr.includes('@')) {
      if (!LOCAL_PART_RE.test(addr) || addr.length > 50) {
        throw makeHttpError(`Invalid alias local part: "${item}".`);
      }
      addr = `${addr}@${appDomain}`;
    } else {
      if (!EMAIL_RE.test(addr)) throw makeHttpError(`Invalid alias email: "${item}".`);
      const [lp, dom] = addr.split('@');
      if (dom !== appDomain) {
        throw makeHttpError(`Alias "${addr}" must use domain @${appDomain}.`);
      }
      if (!LOCAL_PART_RE.test(lp) || lp.length > 50) {
        throw makeHttpError(`Invalid alias local part in "${addr}".`);
      }
    }
    if (!seen.has(addr)) {
      seen.add(addr);
      out.push(addr);
    }
  }
  return out;
}

function validateMemberEmails(raw) {
  const items = normalizeEmailList(raw);
  for (const e of items) {
    if (!EMAIL_RE.test(e)) throw makeHttpError(`Invalid member email: "${e}".`);
  }
  return items;
}

function findConflicts(accounts, targetAddress, targetAliases, ignoreId = null) {
  const claimed = new Set([targetAddress, ...targetAliases]);
  for (const acct of accounts) {
    if (ignoreId && String(acct.id) === String(ignoreId)) continue;
    if (claimed.has(acct.address)) {
      return `Address "${acct.address}" is already assigned to account "${acct.display_name || acct.address}".`;
    }
    for (const al of acct.aliases || []) {
      if (claimed.has(al)) {
        return `Address "${al}" is already used as an alias on account "${acct.address}".`;
      }
    }
  }
  return null;
}

export async function inspectDomainEmailHealth(domain, resendKey = '') {
  let mxRecords = [];
  let spfRecords = [];
  let dnsError = null;

  try {
    const [mxRes, txtRes] = await Promise.allSettled([
      dns.resolveMx(domain),
      dns.resolveTxt(domain),
    ]);
    if (mxRes.status === 'fulfilled' && Array.isArray(mxRes.value)) {
      mxRecords = mxRes.value
        .map((m) => ({ priority: Number(m.priority), exchange: String(m.exchange || '').replace(/\.$/, '').toLowerCase() }))
        .sort((a, b) => a.priority - b.priority);
    } else if (mxRes.status === 'rejected') {
      dnsError = mxRes.reason?.message || 'MX lookup failed';
    }

    if (txtRes.status === 'fulfilled' && Array.isArray(txtRes.value)) {
      const joined = txtRes.value.map((chunks) => (Array.isArray(chunks) ? chunks.join('') : String(chunks || '')));
      spfRecords = joined.filter((s) => /^v=spf1\b/i.test(s.trim()));
    } else if (txtRes.status === 'rejected' && !dnsError) {
      dnsError = txtRes.reason?.message || 'TXT lookup failed';
    }
  } catch (err) {
    dnsError = err?.message || 'DNS lookup error';
  }

  const isHostingerExchange = (ex) => /hostinger\.com$/i.test(ex);
  const isResendExchange = (ex) => /inbound-smtp\..*\.amazonaws\.com$/i.test(ex);

  const hasHostingerMx = mxRecords.some((m) => isHostingerExchange(m.exchange));
  const hasResendMx = mxRecords.some((m) => isResendExchange(m.exchange));
  const hostingerIntercepting = Boolean(mxRecords.length > 0 && isHostingerExchange(mxRecords[0].exchange));
  const duplicateSpf = spfRecords.length > 1;

  let resendDomain = null;
  if (resendKey) {
    try {
      const res = await fetch('https://api.resend.com/domains', {
        headers: { Authorization: `Bearer ${resendKey}` },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const json = await res.json();
        const match = Array.isArray(json?.data)
          ? json.data.find((d) => String(d.name || '').toLowerCase() === domain)
          : null;
        if (match) {
          resendDomain = {
            id: match.id || null,
            name: match.name,
            status: match.status || 'unknown',
            region: match.region || null,
            records: Array.isArray(match.records) ? match.records : null,
          };
        }
      }
    } catch {
      // Non-fatal if Resend domain API is unreachable
    }
  }

  return {
    domain,
    checkedAt: new Date().toISOString(),
    mxRecords,
    spfRecords,
    hasHostingerMx,
    hasResendMx,
    hostingerIntercepting,
    duplicateSpf,
    resendDomain,
    resendConfigured: Boolean(resendKey),
    dnsError,
    recommendedDns: {
      removeMx: mxRecords.filter((m) => isHostingerExchange(m.exchange)).map((m) => `${m.exchange} (priority ${m.priority})`),
      keepMx: { type: 'MX', name: '@', priority: 10, value: 'inbound-smtp.us-east-1.amazonaws.com' },
      spf: { type: 'TXT', name: '@', value: 'v=spf1 include:amazonses.com ~all' },
    },
  };
}

async function upsertSpokeAccount(cfg, appSlug, { slug, name, status, isActive, data }) {
  const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`, {
    method: 'POST',
    headers: spokeHeaders(cfg.spokeKey, true, 'resolution=merge-duplicates,return=representation'),
    body: JSON.stringify({
      app_slug: appSlug,
      entity_type: ENTITY_TYPE,
      slug,
      name: String(name || slug).slice(0, 300),
      status,
      is_active: isActive,
      data,
    }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Account save failed: HTTP ${res.status} ${txt.slice(0, 200)}`);
  }
  const rows = await res.json();
  return rows?.[0] || null;
}

async function patchSpokeAccount(cfg, appSlug, id, patchBody) {
  const res = await fetch(
    `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(id)}&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.${ENTITY_TYPE}`,
    {
      method: 'PATCH',
      headers: spokeHeaders(cfg.spokeKey, true),
      body: JSON.stringify({ ...patchBody, updated_at: new Date().toISOString() }),
    }
  );
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Account update failed: HTTP ${res.status} ${txt.slice(0, 200)}`);
  }
  const rows = await res.json();
  return rows?.[0] || null;
}

export async function handleEmailAccountsRequest({ method, url, headers, body, env = process.env }) {
  const cfg = resolveEnv(env);
  const { appSlug, appDomain } = resolveAppIdentity(env);
  if (!cfg.hubUrl || !cfg.hubKey || !cfg.spokeUrl || !cfg.spokeKey) {
    return { status: 500, body: { ok: false, error: 'Hub or Spoke credentials are not configured on the server.' } };
  }

  const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
  if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
  if (caller.viewAsActive && !caller.isAdmin) {
    return { status: 403, body: { ok: false, error: 'Access denied.' } };
  }

  const upper = String(method || 'GET').toUpperCase();
  const parsed = new URL(url || '/api/email-accounts', 'http://localhost');

  try {
    if (upper === 'GET') {
      const action = String(parsed.searchParams.get('action') || 'list').trim().toLowerCase();
      const includeDns = parsed.searchParams.get('include_dns') === '1' || action === 'dns_status';
      const allAccounts = await loadEmailAccounts(cfg, appSlug, appDomain);
      const visible = visibleAccountsForCaller(allAccounts, caller);
      const dnsHealth = caller.isAdmin && includeDns ? await inspectDomainEmailHealth(appDomain, cfg.resendKey) : null;

      return {
        status: 200,
        body: {
          ok: true,
          domain: appDomain,
          isAdmin: caller.isAdmin,
          accounts: visible,
          dnsHealth,
        },
      };
    }

    if (upper !== 'POST') {
      return { status: 405, body: { ok: false, error: `Method ${upper} not allowed.` } };
    }

    if (!caller.isAdmin) {
      return { status: 403, body: { ok: false, error: 'Managing domain email accounts is restricted to app_admin / sys_admin.' } };
    }

    const input = body && typeof body === 'object' ? body : {};
    const action = String(input.action || '').trim().toLowerCase();
    const existingAccounts = await loadEmailAccounts(cfg, appSlug, appDomain);

    if (action === 'create') {
      const rawLocal = String(input.local_part || '').trim().toLowerCase().replace(/@.*$/, '');
      if (!rawLocal || rawLocal.length > 50 || !LOCAL_PART_RE.test(rawLocal)) {
        return {
          status: 400,
          body: { ok: false, error: 'Local part must be 1–50 lowercase chars (a-z, 0-9, _, -, .) starting/ending with a letter or digit.' },
        };
      }
      const address = `${rawLocal}@${appDomain}`;
      const accountType = String(input.account_type || 'personal').trim().toLowerCase();
      if (!ACCOUNT_TYPES.has(accountType)) {
        return { status: 400, body: { ok: false, error: 'Account type must be personal, shared, or alias.' } };
      }

      const displayName = String(input.display_name || rawLocal).trim().slice(0, 120);
      const ownerEmail = input.owner_email ? String(input.owner_email).trim().toLowerCase() : null;
      if (ownerEmail && !EMAIL_RE.test(ownerEmail)) {
        return { status: 400, body: { ok: false, error: 'Owner Hub email must be a valid email address.' } };
      }
      const forwardTo = input.forward_to ? String(input.forward_to).trim().toLowerCase() : null;
      if (forwardTo && !EMAIL_RE.test(forwardTo)) {
        return { status: 400, body: { ok: false, error: 'Forward-to address must be a valid email address.' } };
      }
      const memberEmails = validateMemberEmails(input.member_emails);
      const aliases = validateAliasList(input.aliases, appDomain).filter((a) => a !== address);
      const signature = String(input.signature || '').slice(0, 1000);

      const conflict = findConflicts(existingAccounts, address, aliases);
      if (conflict) return { status: 409, body: { ok: false, error: conflict } };

      const slug = slugForLocalPart(rawLocal);
      const data = {
        kind: ENTITY_TYPE,
        domain: appDomain,
        local_part: rawLocal,
        address,
        display_name: displayName,
        account_type: accountType,
        owner_email: ownerEmail,
        member_emails: memberEmails,
        aliases,
        forward_to: forwardTo,
        signature,
        updated_by: caller.email,
      };

      const saved = await upsertSpokeAccount(cfg, appSlug, {
        slug,
        name: displayName || address,
        status: 'ACTIVE',
        isActive: true,
        data,
      });

      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: saved?.id,
        entitySlug: slug,
        eventType: `${ENTITY_TYPE}.created`,
        actor: caller.email,
        payload: { address, account_type: accountType, owner_email: ownerEmail, aliases, forward_to: forwardTo },
      });

      return { status: 200, body: { ok: true, account: normalizeAccountRow(saved, appDomain) } };
    }

    if (action === 'update') {
      const targetId = String(input.id || '').trim();
      const targetSlug = String(input.slug || '').trim();
      const target = existingAccounts.find(
        (a) => (targetId && String(a.id) === targetId) || (targetSlug && a.slug === targetSlug)
      );
      if (!target) return { status: 404, body: { ok: false, error: 'Email account not found.' } };

      const accountType =
        input.account_type !== undefined ? String(input.account_type).trim().toLowerCase() : target.account_type;
      if (!ACCOUNT_TYPES.has(accountType)) {
        return { status: 400, body: { ok: false, error: 'Account type must be personal, shared, or alias.' } };
      }

      const displayName =
        input.display_name !== undefined ? String(input.display_name || target.local_part).trim().slice(0, 120) : target.display_name;
      const ownerEmail =
        input.owner_email !== undefined
          ? (String(input.owner_email || '').trim().toLowerCase() || null)
          : target.owner_email;
      if (ownerEmail && !EMAIL_RE.test(ownerEmail)) {
        return { status: 400, body: { ok: false, error: 'Owner Hub email must be a valid email address.' } };
      }

      const forwardTo =
        input.forward_to !== undefined
          ? (String(input.forward_to || '').trim().toLowerCase() || null)
          : target.forward_to;
      if (forwardTo && !EMAIL_RE.test(forwardTo)) {
        return { status: 400, body: { ok: false, error: 'Forward-to address must be a valid email address.' } };
      }

      const memberEmails =
        input.member_emails !== undefined ? validateMemberEmails(input.member_emails) : target.member_emails;
      const aliases =
        input.aliases !== undefined
          ? validateAliasList(input.aliases, target.domain).filter((a) => a !== target.address)
          : target.aliases;
      const signature =
        input.signature !== undefined ? String(input.signature || '').slice(0, 1000) : target.signature;
      const status =
        input.enabled === false ? 'DISABLED' : input.enabled === true ? 'ACTIVE' : target.status;

      const conflict = findConflicts(existingAccounts, target.address, aliases, target.id);
      if (conflict) return { status: 409, body: { ok: false, error: conflict } };

      const nextData = {
        kind: ENTITY_TYPE,
        domain: target.domain,
        local_part: target.local_part,
        address: target.address,
        display_name: displayName,
        account_type: accountType,
        owner_email: ownerEmail,
        member_emails: memberEmails,
        aliases,
        forward_to: forwardTo,
        signature,
        updated_by: caller.email,
      };

      const saved = await patchSpokeAccount(cfg, appSlug, target.id, {
        name: displayName || target.address,
        status,
        data: nextData,
      });

      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: target.id,
        entitySlug: target.slug,
        eventType: `${ENTITY_TYPE}.updated`,
        actor: caller.email,
        payload: { address: target.address, status, account_type: accountType, aliases, forward_to: forwardTo },
      });

      return { status: 200, body: { ok: true, account: normalizeAccountRow(saved, appDomain) } };
    }

    if (action === 'archive') {
      const targetId = String(input.id || '').trim();
      const targetSlug = String(input.slug || '').trim();
      const target = existingAccounts.find(
        (a) => (targetId && String(a.id) === targetId) || (targetSlug && a.slug === targetSlug)
      );
      if (!target) return { status: 404, body: { ok: false, error: 'Email account not found.' } };

      await patchSpokeAccount(cfg, appSlug, target.id, {
        status: 'ARCHIVED',
        is_active: false,
        data: {
          kind: ENTITY_TYPE,
          domain: target.domain,
          local_part: target.local_part,
          address: target.address,
          display_name: target.display_name,
          account_type: target.account_type,
          owner_email: target.owner_email,
          member_emails: target.member_emails,
          aliases: target.aliases,
          forward_to: target.forward_to,
          signature: target.signature,
          archived_at: new Date().toISOString(),
          archived_by: caller.email,
          updated_by: caller.email,
        },
      });

      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: target.id,
        entitySlug: target.slug,
        eventType: `${ENTITY_TYPE}.archived`,
        actor: caller.email,
        payload: { address: target.address },
      });

      return { status: 200, body: { ok: true, archived: target.address } };
    }

    if (action === 'seed_defaults') {
      const existingByAddr = new Set(existingAccounts.map((a) => a.address));
      const candidates = [
        {
          local_part: 'team',
          display_name: 'CloudBaud Team',
          account_type: 'shared',
          owner_email: caller.email,
          member_emails: [caller.email],
        },
      ];

      if (caller.email.endsWith(`@${appDomain}`)) {
        const callerLocal = caller.email.split('@')[0];
        if (callerLocal && callerLocal !== 'team' && LOCAL_PART_RE.test(callerLocal)) {
          candidates.push({
            local_part: callerLocal,
            display_name: callerLocal
              .split(/[._-]+/)
              .filter(Boolean)
              .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
              .join(' '),
            account_type: 'personal',
            owner_email: caller.email,
            member_emails: [],
          });
        }
      }

      const created = [];
      for (const c of candidates) {
        const address = `${c.local_part}@${appDomain}`;
        if (existingByAddr.has(address)) continue;
        const conflict = findConflicts(existingAccounts, address, []);
        if (conflict) continue;

        const slug = slugForLocalPart(c.local_part);
        const saved = await upsertSpokeAccount(cfg, appSlug, {
          slug,
          name: c.display_name,
          status: 'ACTIVE',
          isActive: true,
          data: {
            kind: ENTITY_TYPE,
            domain: appDomain,
            local_part: c.local_part,
            address,
            display_name: c.display_name,
            account_type: c.account_type,
            owner_email: c.owner_email,
            member_emails: c.member_emails,
            aliases: [],
            forward_to: null,
            signature: '',
            updated_by: caller.email,
          },
        });
        if (saved) created.push(normalizeAccountRow(saved, appDomain));
      }

      if (created.length > 0) {
        await appendSpokeEvent(cfg, appSlug, appDomain, {
          entitySlug: 'seed-defaults',
          eventType: `${ENTITY_TYPE}.seeded`,
          actor: caller.email,
          payload: { created: created.map((c) => c.address) },
        });
      }

      return { status: 200, body: { ok: true, created } };
    }

    return { status: 400, body: { ok: false, error: `Unknown action "${action}".` } };
  } catch (err) {
    return {
      status: err?.status && err.status >= 400 && err.status < 500 ? err.status : 500,
      body: { ok: false, error: err?.message || 'Email accounts API error' },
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
  const result = await handleEmailAccountsRequest({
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
