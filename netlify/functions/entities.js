// Server-side /api/entities endpoint for CloudBaud (Netlify Functions v2 + Vite dev middleware)
// Policies: only_four_primitives, canonical_plural_primitives, db.no_public_schema,
// security.api_routes_hub_auth_required, preserve_existing_content, events.immutable_append_only,
// idempotency_must_be_synolic_level.

import crypto from 'crypto';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIELD_RE = /^[a-z_][a-z0-9_]{0,63}$/;

// ── Entity type access registry ──────────────────────────────────────────────
// public_read : anonymous portal visitors may list/get (catalog content; writes are admin-only).
// owner       : rows scoped to data.owner_id === caller (admins may target ?owner_id=).
// admin       : app_admin / sys_admin only (legacy row mirrors, schema metadata).
// (anything else): shared workspace data for any authenticated Hub user (existing behaviour).
const PUBLIC_READ_ENTITY_TYPES = new Set([
  'booking_availability',
  'calendar_busy_slot',
  'industry',
  'portal_nav_item',
  'assessment_template',
  'competency',
  'competency_demo',
  'geo_country',
  'geo_region',
  'jurisdiction',
  'naics_code',
  'job_application',
  'candidate_profile',
]);
const PUBLIC_WRITE_ENTITY_TYPES = new Set(['calendar_event']);
const PUBLIC_EVENT_TYPES = new Set([
  'portal.demo_interaction',
  'portal.assessment_submitted',
  'portal.discovery_submitted',
]);
const OWNER_SCOPED_ENTITY_TYPES = new Set([
  'coa_account',
  'business_entity',
  'tax_input_category',
  'tax_input_value',
  'tax_entry',
  'tax_state',
  'tax_document',
  'consulting_project',
  'consulting_close_doc',
  'org_membership',
  'assessment',
  'job_prospect',
]);
const ADMIN_ONLY_ENTITY_TYPES = new Set(['row', 'table', 'column', 'workflow_checkpoint']);
const ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'client_admin', 'sys_admin', 'sysadmin']);
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

const isAdmin = (caller) => Boolean(caller?.roles?.some((r) => ADMIN_ROLES.has(r)));

/**
 * Resolves workspace memberships for a caller via saas.relationships (member_of -> workspace).
 * Returns { all: string[], owned: string[], accessBySlug: Map<string, string> }.
 */
async function resolveMemberWorkspaces(cfg, appSlug, caller) {
  const empty = { all: [], owned: [], accessBySlug: new Map() };
  if (!caller?.email && !caller?.userId) return empty;
  try {
    const acctRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.account&is_active=eq.true&select=id,slug,data`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!acctRes.ok) return empty;
    const accounts = (await acctRes.json()) || [];
    const acct = accounts.find(
      (a) =>
        String(a?.data?.email || '').trim().toLowerCase() === caller.email ||
        (caller.userId && String(a?.data?.user_id || '') === String(caller.userId))
    );
    if (!acct?.id) return empty;

    const relRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&from_entity_id=eq.${encodeURIComponent(acct.id)}&relationship_type=eq.member_of&is_active=eq.true&select=to_entity_id,metadata`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!relRes.ok) return empty;
    const rels = (await relRes.json()) || [];
    const accessById = new Map();
    for (const r of rels) {
      if (!r?.to_entity_id) continue;
      const access = String(r?.metadata?.access || 'member').trim().toLowerCase();
      if (accessById.get(r.to_entity_id) !== 'owner') {
        accessById.set(r.to_entity_id, access);
      }
    }
    const wsIds = [...accessById.keys()];
    if (!wsIds.length) return empty;

    const wsRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&is_active=eq.true&id=in.(${wsIds.join(',')})&select=id,slug`,
      { headers: spokeHeaders(cfg.spokeKey, false) }
    );
    if (!wsRes.ok) return empty;
    const workspaces = (await wsRes.json()) || [];
    const all = [];
    const owned = [];
    const accessBySlug = new Map();
    for (const w of workspaces) {
      const slug = String(w.slug || '').trim().toLowerCase();
      if (!slug) continue;
      const access = accessById.get(w.id) || 'member';
      all.push(slug);
      accessBySlug.set(slug, access);
      if (access === 'owner') owned.push(slug);
    }
    return { all, owned, accessBySlug };
  } catch {
    return empty;
  }
}

function resolveViewAs(headers, caller, membership) {
  const role = String(getHeader(headers, 'x-synolic-view-as-role') || '').trim().toLowerCase();
  const rawWs = String(getHeader(headers, 'x-synolic-view-as-workspace') || '').trim().toLowerCase();
  if (!role || !SLUG_RE.test(role)) return null;
  const workspace = rawWs && SLUG_RE.test(rawWs) ? rawWs : null;

  if (isAdmin(caller)) {
    return { active: true, role, workspace, scope: 'admin' };
  }
  // Workspace owners may View As non-admin roles strictly within a workspace they own.
  if (!workspace || ADMIN_ROLES.has(role)) return null;
  if (!membership?.owned?.includes(workspace)) return null;
  return { active: true, role, workspace, scope: 'workspace_owner' };
}

/**
 * Ensures the authenticated creator of a workspace has an account entity in saas.entities
 * and an active `member_of` (access: owner) edge in saas.relationships.
 */
async function ensureWorkspaceOwnerMembership(cfg, appSlug, caller, workspaceRow) {
  if (!caller?.email || !workspaceRow?.id) return;
  try {
    const acctSlug = `acct-${String(caller.email).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;
    const acctRes = await fetch(
      `${cfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`,
      {
        method: 'POST',
        headers: spokeHeaders(cfg.spokeKey, true, 'resolution=merge-duplicates,return=representation'),
        body: JSON.stringify({
          app_slug: appSlug,
          entity_type: 'account',
          slug: acctSlug,
          name: caller.email,
          is_active: true,
          data: { email: caller.email, user_id: caller.userId || null },
        }),
      }
    );
    if (!acctRes.ok) return;
    const acctRows = await acctRes.json();
    const acctId = acctRows?.[0]?.id;
    if (!acctId) return;

    await fetch(`${cfg.spokeUrl}/rest/v1/relationships`, {
      method: 'POST',
      headers: spokeHeaders(cfg.spokeKey, true, 'resolution=ignore-duplicates,return=minimal'),
      body: JSON.stringify({
        app_slug: appSlug,
        from_entity_id: acctId,
        to_entity_id: workspaceRow.id,
        relationship_type: 'member_of',
        is_active: true,
        metadata: { access: 'owner', created_by: caller.email },
      }),
    });
  } catch {
    // Non-blocking membership link
  }
}

// Whose rows an owner-scoped request targets. Non-admins can only ever target themselves.
function resolveOwnerId(caller, requested) {
  const req = String(requested || '').trim();
  if (req && UUID_RE.test(req) && isAdmin(caller)) return req;
  return caller?.userId || null;
}

function accessDenied(message = 'Not allowed for this entity type.') {
  return { status: 403, body: { ok: false, error: message } };
}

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
    ...(write
      ? {
          'Content-Profile': 'saas',
          'Content-Type': 'application/json',
          Prefer: prefer,
        }
      : {}),
  };
}

function sha256Prefix32(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex').slice(0, 32);
}

async function verifyHubCaller(headers, cfg, appSlug, appDomain) {
  const auth = getHeader(headers, 'authorization');
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    return { ok: false, status: 401, error: 'Hub JWT Bearer token required.' };
  }

  const userRes = await fetch(`${cfg.hubUrl}/auth/v1/user`, {
    headers: { apikey: cfg.hubKey, Authorization: `Bearer ${token}` },
  });
  if (!userRes.ok) {
    return { ok: false, status: 401, error: `Invalid or expired Hub session (HTTP ${userRes.status}).` };
  }
  const user = await userRes.json();
  const email = String(user?.email || '').trim().toLowerCase();
  if (!email) {
    return { ok: false, status: 401, error: 'Hub session user has no email.' };
  }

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
    // Fallback below only if RPC returned nothing
  }

  if (roles.length === 0) {
    if (email === `admin@${appDomain}` || (appSlug === 'cloudbaud' && email === 'jish.nath@cloudbaud.com')) {
      roles = ['app_admin'];
    } else if (email === 'admin@synolic.tech') {
      roles = ['sys_admin'];
    }
  }

  return { ok: true, email, userId: user.id || null, roles };
}

async function appendSpokeEvent(cfg, appSlug, appDomain, { entityId, entityType, entitySlug, eventType, actor, payload }) {
  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  const operationKey = sha256Prefix32(`synolic|operation|v1|${appDomain}|${entityType}|${eventType}|${entitySlug || entityId || 'list'}`);
  const attemptKey = sha256Prefix32(`synolic|attempt|v1|${runId}|${operationKey}|1`);
  const eventKey = sha256Prefix32(`synolic|event|v1|${runId}|${operationKey}|${eventType}|1`);

  await fetch(`${cfg.spokeUrl}/rest/v1/events`, {
    method: 'POST',
    headers: spokeHeaders(cfg.spokeKey, true, 'return=minimal'),
    body: JSON.stringify({
      app_slug: appSlug,
      entity_id: entityId || null,
      entity_type: entityType || 'entity',
      entity_slug: entitySlug || null,
      event_type: eventType,
      actor: actor || 'system',
      payload: {
        kind: payload?.kind || 'entity_audit',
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

function buildSlug(entityType, rawSlug, rawName) {
  const candidate = String(rawSlug || rawName || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (candidate) return candidate.slice(0, 120);
  return `${entityType}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

export function normalizeOrganizationTaxIds(data) {
  const out = data && typeof data === 'object' ? { ...data } : {};
  for (const key of ['ssn', 'dob', 'personal_tin']) {
    if (key in out && out[key] !== undefined && out[key] !== null && String(out[key]).trim() !== '') {
      return {
        ok: false,
        error: 'Personal SSN/DOB fields are prohibited on organization records; use business UBI and/or EIN.',
      };
    }
  }

  if ('ubi' in out) {
    if (out.ubi === null || out.ubi === undefined || String(out.ubi).trim() === '') {
      out.ubi = null;
    } else {
      const digits = String(out.ubi).replace(/[\s-]+/g, '');
      if (!/^\d{9}$/.test(digits)) {
        return {
          ok: false,
          error: 'WA UBI must be exactly 9 digits (e.g. 604077179 or 604-077-179).',
        };
      }
      out.ubi = digits;
    }
  }

  if ('ein' in out) {
    if (out.ein === null || out.ein === undefined || String(out.ein).trim() === '') {
      out.ein = null;
    } else {
      const digits = String(out.ein).replace(/[\s-]+/g, '');
      if (!/^\d{9}$/.test(digits)) {
        return {
          ok: false,
          error: 'Federal EIN must be 9 digits (XX-XXXXXXX).',
        };
      }
      out.ein = `${digits.slice(0, 2)}-${digits.slice(2)}`;
    }
  }

  if ('state_of_formation' in out) {
    if (out.state_of_formation === null || out.state_of_formation === undefined || String(out.state_of_formation).trim() === '') {
      out.state_of_formation = null;
    } else {
      out.state_of_formation = String(out.state_of_formation).trim().toUpperCase();
    }
  }

  if ('w9_on_file' in out) {
    out.w9_on_file = Boolean(out.w9_on_file);
  }

  const hasUbi = Boolean(out.ubi);
  const hasEin = Boolean(out.ein);
  const isWa = String(out.state_of_formation || '').toUpperCase() === 'WA';
  if (!hasUbi && !hasEin) {
    out.tax_id_status = 'MISSING';
  } else if (hasEin && (!isWa || hasUbi)) {
    out.tax_id_status = 'COMPLETE';
  } else {
    out.tax_id_status = 'PARTIAL';
  }

  return { ok: true, data: out };
}

export async function handleEntitiesRequest({ method, url, headers, body, env = process.env }) {
  const cfg = resolveEnv(env);
  const { appSlug, appDomain } = resolveAppIdentity(env);
  if (!cfg.hubUrl || !cfg.hubKey || !cfg.spokeUrl || !cfg.spokeKey) {
    return { status: 500, body: { ok: false, error: 'Hub or Spoke credentials are not configured on the server.' } };
  }

  const parsedUrl = new URL(url || '/api/entities', 'http://localhost');
  const upperMethod = String(method || 'GET').toUpperCase();

  if (upperMethod === 'GET') {
    const kind = String(parsedUrl.searchParams.get('kind') || 'entities').trim().toLowerCase();

    if (kind === 'events') {
      const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };

      const eventType = String(parsedUrl.searchParams.get('event_type') || '').trim();
      const limit = Math.min(Math.max(Number(parsedUrl.searchParams.get('limit') || 100), 1), 500);
      let qs = `select=id,app_slug,entity_id,entity_type,entity_slug,event_type,actor,payload,created_at&app_slug=eq.${encodeURIComponent(appSlug)}&order=created_at.desc&limit=${limit}`;
      if (eventType) qs += `&event_type=eq.${encodeURIComponent(eventType)}`;

      const res = await fetch(`${cfg.spokeUrl}/rest/v1/events?${qs}`, {
        headers: spokeHeaders(cfg.spokeKey, false),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return { status: res.status, body: { ok: false, error: `Events read failed: ${txt.slice(0, 200)}` } };
      }
      const items = (await res.json()) || [];
      return { status: 200, body: { ok: true, items } };
    }

    if (kind === 'workspace_members') {
      const wsSlug = String(parsedUrl.searchParams.get('workspace') || '').trim().toLowerCase();
      if (!wsSlug || !SLUG_RE.test(wsSlug)) {
        return { status: 400, body: { ok: false, error: 'Valid workspace query parameter is required.' } };
      }

      const wsRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&limit=1&select=id,slug,name,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      if (!wsRes.ok) {
        return { status: wsRes.status, body: { ok: false, error: 'Workspace lookup failed.' } };
      }
      const wsRows = (await wsRes.json()) || [];
      const ws = wsRows[0];
      if (!ws?.id) {
        return { status: 200, body: { ok: true, workspace: wsSlug, items: [] } };
      }

      const isPublicJobWs = String(ws.data?.workspace_kind || '').toLowerCase() === 'job_application';
      const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!isPublicJobWs && !caller.ok) {
        return { status: caller.status, body: { ok: false, error: caller.error } };
      }
      const includeEmail = Boolean(caller.ok);

      const relRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&to_entity_id=eq.${encodeURIComponent(ws.id)}&relationship_type=in.(member_of,invited_to)&is_active=eq.true&select=from_entity_id,relationship_type,metadata,created_at`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      const rels = relRes.ok ? ((await relRes.json()) || []) : [];
      const memberIds = [...new Set(rels.map((r) => r.from_entity_id).filter(Boolean))];

      const entityById = new Map();
      if (memberIds.length > 0) {
        const entRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&id=in.(${memberIds.join(',')})&is_active=eq.true&select=id,entity_type,slug,name,status,data`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        );
        if (entRes.ok) {
          for (const e of (await entRes.json()) || []) entityById.set(e.id, e);
        }
      }

      const items = [];
      const seenKey = new Set();
      for (const rel of rels) {
        const ent = entityById.get(rel.from_entity_id);
        const email = String(ent?.data?.email || rel.metadata?.email || '').trim().toLowerCase();
        const rawName = String(ent?.data?.full_name || ent?.data?.display_name || ent?.name || email || '').trim();
        const displayName =
          !includeEmail && rawName.includes('@')
            ? rawName.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
            : rawName || 'Workspace Member';
        const dedupeKey = email || ent?.id || rel.from_entity_id;
        if (!dedupeKey || seenKey.has(dedupeKey)) continue;
        seenKey.add(dedupeKey);
        const access = String(rel.metadata?.access || (rel.relationship_type === 'invited_to' ? 'invited' : 'member')).toLowerCase();
        items.push({
          id: ent?.id || rel.from_entity_id,
          name: displayName,
          email: includeEmail ? email : undefined,
          access,
          role: String(rel.metadata?.role || ent?.data?.role || access),
          status: rel.relationship_type === 'invited_to' ? 'INVITED' : String(ent?.status || 'ACTIVE'),
        });
      }

      // Also include pending invite entities scoped to this workspace slug
      const invRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(invite,workspace_invite,member_invite)&is_active=eq.true&select=id,slug,name,status,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      if (invRes.ok) {
        for (const inv of (await invRes.json()) || []) {
          const invWs = String(inv.data?.workspace_slug || inv.data?.workspace || '').trim().toLowerCase();
          if (invWs !== wsSlug) continue;
          const email = String(inv.data?.email || inv.data?.invitee_email || '').trim().toLowerCase();
          const dedupeKey = email || inv.id;
          if (seenKey.has(dedupeKey)) continue;
          seenKey.add(dedupeKey);
          const rawName = String(inv.data?.name || inv.name || email || 'Invited Collaborator').trim();
          items.push({
            id: inv.id,
            name: !includeEmail && rawName.includes('@') ? rawName.split('@')[0] : rawName,
            email: includeEmail ? email : undefined,
            access: 'invited',
            role: String(inv.data?.role || 'collaborator'),
            status: String(inv.status || 'INVITED'),
          });
        }
      }

      return { status: 200, body: { ok: true, workspace: wsSlug, items } };
    }

    if (kind === 'workspace_availability') {
      const wsSlug = String(parsedUrl.searchParams.get('workspace') || '').trim().toLowerCase();
      if (!wsSlug || !SLUG_RE.test(wsSlug)) {
        return { status: 400, body: { ok: false, error: 'Valid workspace query parameter is required.' } };
      }

      const DEFAULT_OWNER_EMAIL = 'jish.nath@cloudbaud.com';
      const DEFAULT_OWNER_NAME = 'Jishnu Nath';
      const DEFAULT_RULES = {
        timezone: 'America/Los_Angeles',
        working_days: [1, 2, 3, 4, 5],
        start_hour: 9,
        end_hour: 17,
        slot_increment_minutes: 30,
        buffer_minutes: 0,
        min_notice_hours: 2,
        window_days: 21,
        durations_minutes: [15, 30, 45],
      };

      let ownerEmail = DEFAULT_OWNER_EMAIL;
      let ownerName = DEFAULT_OWNER_NAME;
      let ownerAccountId = null;

      // 1. Resolve workspace and its owner via saas.relationships (member_of, access = 'owner')
      const wsRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.workspace&slug=eq.${encodeURIComponent(wsSlug)}&is_active=eq.true&limit=1&select=id,slug,name,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      const wsRows = wsRes.ok ? ((await wsRes.json()) || []) : [];
      const ws = wsRows[0] || null;
      if (ws?.data?.owner_email) {
        ownerEmail = String(ws.data.owner_email).trim().toLowerCase();
      }
      if (ws?.data?.owner_name) {
        ownerName = String(ws.data.owner_name).trim();
      }

      if (ws?.id) {
        const relRes = await fetch(
          `${cfg.spokeUrl}/rest/v1/relationships?app_slug=eq.${encodeURIComponent(appSlug)}&to_entity_id=eq.${encodeURIComponent(ws.id)}&relationship_type=eq.member_of&is_active=eq.true&select=from_entity_id,metadata`,
          { headers: spokeHeaders(cfg.spokeKey, false) }
        );
        const rels = relRes.ok ? ((await relRes.json()) || []) : [];
        const ownerRel =
          rels.find((r) => String(r.metadata?.access || '').toLowerCase() === 'owner') ||
          rels.find((r) => String(r.metadata?.role || '').toLowerCase() === 'owner') ||
          null;
        if (ownerRel?.from_entity_id) {
          ownerAccountId = ownerRel.from_entity_id;
          const acctRes = await fetch(
            `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&id=eq.${encodeURIComponent(ownerAccountId)}&is_active=eq.true&limit=1&select=id,slug,name,data`,
            { headers: spokeHeaders(cfg.spokeKey, false) }
          );
          const acct = acctRes.ok ? ((await acctRes.json()) || [])[0] : null;
          const resolvedEmail = String(acct?.data?.email || ownerRel.metadata?.email || '').trim().toLowerCase();
          if (resolvedEmail) ownerEmail = resolvedEmail;
          const resolvedName = String(acct?.data?.full_name || acct?.data?.display_name || acct?.name || '').trim();
          if (resolvedName && !resolvedName.includes('@')) ownerName = resolvedName;
        }
      }

      // 2. Load owner's booking_availability rules from saas.entities
      const availRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.booking_availability&is_active=eq.true&limit=100&select=id,slug,name,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      const availRows = availRes.ok ? ((await availRes.json()) || []) : [];
      const matchedAvail =
        availRows.find((row) => String(row.data?.owner_email || '').trim().toLowerCase() === ownerEmail) ||
        availRows.find((row) => ownerAccountId && String(row.data?.owner_id || '') === String(ownerAccountId)) ||
        availRows[0] ||
        null;

      const rules = {
        ...DEFAULT_RULES,
        ...(matchedAvail?.data || {}),
      };
      if (matchedAvail?.data?.owner_name && ownerName === DEFAULT_OWNER_NAME) {
        ownerName = String(matchedAvail.data.owner_name).trim();
      }

      // 3. Load sanitized busy slots (only start_time & end_time, never private titles/notes)
      const nowMs = Date.now() - 24 * 60 * 60 * 1000;
      const busyRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.(calendar_busy_slot,calendar_event)&is_active=eq.true&limit=500&select=entity_type,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      const busyRows = busyRes.ok ? ((await busyRes.json()) || []) : [];
      const busySlots = [];
      for (const row of busyRows) {
        const d = row.data || {};
        if (!d.start_time || !d.end_time) continue;
        const endMs = new Date(d.end_time).getTime();
        if (!Number.isFinite(endMs) || endMs < nowMs) continue;
        const rowOwner = String(d.owner_email || d.host_email || '').trim().toLowerCase();
        const rowUser = String(d.user_email || '').trim().toLowerCase();
        const rowWs = String(d.workspace_slug || '').trim().toLowerCase();
        const matchesOwner =
          !rowOwner ||
          rowOwner === ownerEmail ||
          rowUser === ownerEmail ||
          (rowWs && rowWs === wsSlug);
        if (!matchesOwner) continue;
        busySlots.push({
          start_time: d.start_time,
          end_time: d.end_time,
        });
      }

      return {
        status: 200,
        body: {
          ok: true,
          workspace: wsSlug,
          owner: {
            name: ownerName,
            email: ownerEmail,
          },
          availability: {
            id: matchedAvail?.id || null,
            timezone: String(rules.timezone || 'America/Los_Angeles'),
            working_days: Array.isArray(rules.working_days) ? rules.working_days : DEFAULT_RULES.working_days,
            start_hour: Number.isFinite(Number(rules.start_hour)) ? Number(rules.start_hour) : 9,
            end_hour: Number.isFinite(Number(rules.end_hour)) ? Number(rules.end_hour) : 17,
            slot_increment_minutes: Number.isFinite(Number(rules.slot_increment_minutes))
              ? Number(rules.slot_increment_minutes)
              : 30,
            buffer_minutes: Number.isFinite(Number(rules.buffer_minutes)) ? Number(rules.buffer_minutes) : 0,
            min_notice_hours: Number.isFinite(Number(rules.min_notice_hours)) ? Number(rules.min_notice_hours) : 2,
            window_days: Number.isFinite(Number(rules.window_days)) ? Number(rules.window_days) : 21,
            durations_minutes: Array.isArray(rules.durations_minutes)
              ? rules.durations_minutes
              : DEFAULT_RULES.durations_minutes,
          },
          busySlots,
        },
      };
    }

    const entityType = String(parsedUrl.searchParams.get('entity_type') || '').trim();
    if (!entityType) {
      return { status: 400, body: { ok: false, error: 'entity_type query parameter is required.' } };
    }

    const isPublicRead = PUBLIC_READ_ENTITY_TYPES.has(entityType);
    let caller = null;
    let viewAs = null;
    let effectiveIsAdmin = false;
    let allowedWorkspaces = null;
    let membership = null;
    if (!isPublicRead) {
      caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
      const needsMembership = !isAdmin(caller) || entityType === 'workspace';
      membership = needsMembership ? await resolveMemberWorkspaces(cfg, appSlug, caller) : null;
      viewAs = resolveViewAs(headers, caller, membership);
      effectiveIsAdmin = viewAs ? ADMIN_ROLES.has(viewAs.role) : isAdmin(caller);
      if (ADMIN_ONLY_ENTITY_TYPES.has(entityType) && !effectiveIsAdmin) return accessDenied();
      if (!effectiveIsAdmin) {
        allowedWorkspaces = viewAs
          ? (viewAs.workspace ? [viewAs.workspace] : [])
          : (membership?.all || []);
      }
    }

    const queryType = entityType === 'calendar_busy_slot' ? 'calendar_event' : entityType;
    const id = String(parsedUrl.searchParams.get('id') || '').trim();
    const slug = String(parsedUrl.searchParams.get('slug') || '').trim();
    const limit = Math.min(Math.max(Number(parsedUrl.searchParams.get('limit') || 200), 1), 5000);

    let qs = `select=id,app_slug,entity_type,slug,name,parent_id,status,is_active,data,created_at,updated_at&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.${encodeURIComponent(queryType)}&is_active=eq.true&order=created_at.desc&limit=${limit}`;
    if (id && UUID_RE.test(id)) qs += `&id=eq.${encodeURIComponent(id)}`;
    if (slug) qs += `&slug=eq.${encodeURIComponent(slug)}`;
    const parentFilter = String(parsedUrl.searchParams.get('parent_id') || '').trim();
    if (parentFilter && UUID_RE.test(parentFilter)) qs += `&parent_id=eq.${encodeURIComponent(parentFilter)}`;

    // Data field filters: ?filter.<field>=<value>  ->  data->>field = value
    for (const [key, value] of parsedUrl.searchParams.entries()) {
      if (!key.startsWith('filter.')) continue;
      const field = key.slice(7);
      if (!FIELD_RE.test(field) || field === 'owner_id') continue;
      qs += `&data->>${field}=eq.${encodeURIComponent(value)}`;
    }

    if (OWNER_SCOPED_ENTITY_TYPES.has(entityType)) {
      if (viewAs && !effectiveIsAdmin) {
        // When previewing a non-admin role/workspace, never leak the admin's private owner-scoped rows;
        // only return rows explicitly tagged to the previewed workspace.
        if (!allowedWorkspaces || allowedWorkspaces.length === 0) {
          return { status: 200, body: { ok: true, items: [], caller: caller?.email || null, viewAs } };
        }
        qs += `&data->>workspace_slug=eq.${encodeURIComponent(allowedWorkspaces[0])}`;
      } else {
        const ownerId = resolveOwnerId(caller, parsedUrl.searchParams.get('owner_id'));
        if (!ownerId) return accessDenied('Owner-scoped entity type requires a Hub user id.');
        qs += `&data->>owner_id=eq.${encodeURIComponent(ownerId)}`;
      }
    }

    const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${qs}`, {
      headers: spokeHeaders(cfg.spokeKey, false),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { status: res.status, body: { ok: false, error: `Entities read failed: ${txt.slice(0, 200)}` } };
    }

    let items = (await res.json()) || [];
    if (entityType === 'workspace' && !isPublicRead) {
      items = items.map((row) => {
        const wsSlug = String(row.slug || '').trim().toLowerCase();
        const callerAccess = isAdmin(caller)
          ? 'owner'
          : (membership?.accessBySlug?.get(wsSlug) || 'member');
        return { ...row, data: { ...(row.data || {}), caller_access: callerAccess } };
      });
    }
    if (!isPublicRead && !effectiveIsAdmin && Array.isArray(allowedWorkspaces)) {
      const wsSet = new Set(allowedWorkspaces);
      if (entityType === 'workspace') {
        items = items.filter((row) => wsSet.has(String(row.slug || '').trim().toLowerCase()));
      } else {
        items = items.filter((row) => {
          const rowWs = row?.data?.workspace_slug ? String(row.data.workspace_slug).trim().toLowerCase() : null;
          return !rowWs || wsSet.has(rowWs);
        });
      }
    }
    if (entityType === 'calendar_busy_slot') {
      items = items.map((row) => ({
        id: row.id,
        entity_type: 'calendar_busy_slot',
        data: {
          start_time: row?.data?.start_time || null,
          end_time: row?.data?.end_time || null,
        },
      }));
    }

    return { status: 200, body: { ok: true, items, caller: caller?.email || null } };
  }

  if (upperMethod === 'POST') {
    const input = body && typeof body === 'object' ? body : {};

    if (input.kind === 'event') {
      const eventType = String(input.event_type || '').trim();
      if (!eventType) {
        return { status: 400, body: { ok: false, error: 'event_type is required.' } };
      }
      // Anonymous portal telemetry / submissions: append-only events on an allow-list.
      let actor = 'public';
      const isPublicEvent = PUBLIC_EVENT_TYPES.has(eventType);
      if (getHeader(headers, 'authorization') || !isPublicEvent) {
        const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
        if (caller.ok) actor = caller.email;
        else if (!isPublicEvent) return { status: caller.status, body: { ok: false, error: caller.error } };
      }

      const entityType = String(input.entity_type || 'event').trim();
      const entitySlug = input.entity_slug ? String(input.entity_slug).trim() : null;
      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: UUID_RE.test(String(input.entity_id || '')) ? input.entity_id : null,
        entityType,
        entitySlug,
        eventType,
        actor,
        payload: input.payload && typeof input.payload === 'object' ? input.payload : {},
      });
      return { status: 200, body: { ok: true } };
    }

    const entityType = String(input.entity_type || '').trim();
    if (!entityType) {
      return { status: 400, body: { ok: false, error: 'entity_type is required.' } };
    }

    const isPublicWrite = Boolean(input.publicSubmission) && PUBLIC_WRITE_ENTITY_TYPES.has(entityType);
    let actor = String(input?.data?.email || input?.data?.user_email || 'public').trim().toLowerCase();
    let userId = null;
    let caller = null;
    if (!isPublicWrite) {
      caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
      if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
      if (ADMIN_ONLY_ENTITY_TYPES.has(entityType) && !isAdmin(caller)) return accessDenied();
      if (PUBLIC_READ_ENTITY_TYPES.has(entityType) && !isAdmin(caller)) return accessDenied('Catalog content is admin-managed.');
      actor = caller.email;
      userId = caller.userId;
    }

    const dataObj = input.data && typeof input.data === 'object' ? { ...input.data } : {};
    if (userId && !dataObj.user_id) dataObj.user_id = userId;

    let ownerId = null;
    if (OWNER_SCOPED_ENTITY_TYPES.has(entityType)) {
      ownerId = resolveOwnerId(caller, input.owner_id || dataObj.owner_id);
      if (!ownerId) return accessDenied('Owner-scoped entity type requires a Hub user id.');
      dataObj.owner_id = ownerId;
    }

    // Owner-scoped slugs are namespaced per owner so users can never collide with or overwrite each other.
    const baseSlug = buildSlug(entityType, input.slug, input.name || dataObj.name || dataObj.title || dataObj.email);
    const slug = ownerId && !baseSlug.startsWith(`u-${ownerId}-`) ? `u-${ownerId}-${baseSlug}`.slice(0, 160) : baseSlug;
    if (ownerId) {
      const exRes = await fetch(
        `${cfg.spokeUrl}/rest/v1/entities?select=id,data&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.${encodeURIComponent(entityType)}&slug=eq.${encodeURIComponent(slug)}`,
        { headers: spokeHeaders(cfg.spokeKey, false) },
      );
      const existing = exRes.ok ? (await exRes.json())?.[0] : null;
      if (existing?.data?.owner_id && existing.data.owner_id !== ownerId) return accessDenied('Slug belongs to another owner.');
      if (existing) Object.assign(dataObj, { ...(existing.data || {}), ...dataObj });
    }
    const name = String(input.name || dataObj.name || dataObj.title || slug).trim();
    const parentId = UUID_RE.test(String(input.parent_id || '')) ? input.parent_id : null;

    let finalData = {
      kind: entityType,
      ...dataObj,
    };
    if (entityType === 'organization') {
      const norm = normalizeOrganizationTaxIds(finalData);
      if (!norm.ok) {
        return { status: 400, body: { ok: false, error: norm.error } };
      }
      finalData = norm.data;
    }

    const payloadRow = {
      app_slug: appSlug,
      entity_type: entityType,
      slug,
      name,
      ...(parentId ? { parent_id: parentId } : {}),
      ...(ownerId ? { created_by: ownerId } : {}),
      is_active: true,
      data: finalData,
    };

    const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`, {
      method: 'POST',
      headers: spokeHeaders(cfg.spokeKey, true, 'resolution=merge-duplicates,return=representation'),
      body: JSON.stringify(payloadRow),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { status: res.status, body: { ok: false, error: `Entity upsert failed: ${txt.slice(0, 200)}` } };
    }
    const rows = await res.json();
    const saved = rows?.[0] || null;

    if (entityType === 'workspace' && caller && saved?.id) {
      await ensureWorkspaceOwnerMembership(cfg, appSlug, caller, saved);
    }

    await appendSpokeEvent(cfg, appSlug, appDomain, {
      entityId: saved?.id || null,
      entityType,
      entitySlug: saved?.slug || slug,
      eventType: `${entityType}.saved`,
      actor,
      payload: { slug: saved?.slug || slug, publicSubmission: isPublicWrite },
    });

    return { status: 200, body: { ok: true, item: saved } };
  }

  if (upperMethod === 'PATCH') {
    const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain);
    if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };

    const input = body && typeof body === 'object' ? body : {};
    const id = String(input.id || '').trim();
    const entityType = String(input.entity_type || '').trim();
    if (!UUID_RE.test(id)) {
      return { status: 400, body: { ok: false, error: 'Valid entity id UUID is required.' } };
    }

    const action = String(input.action || 'update').trim().toLowerCase();
    let filterQs = `id=eq.${encodeURIComponent(id)}&app_slug=eq.${encodeURIComponent(appSlug)}`;
    if (entityType) filterQs += `&entity_type=eq.${encodeURIComponent(entityType)}`;

    // Access check against the stored row (the entity_type in the body is not trusted).
    const guardRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities?select=id,entity_type,data&${filterQs}`, {
      headers: spokeHeaders(cfg.spokeKey, false),
    });
    const guardRow = guardRes.ok ? (await guardRes.json())?.[0] : null;
    if (!guardRow) return { status: 404, body: { ok: false, error: 'Entity not found.' } };
    if ((ADMIN_ONLY_ENTITY_TYPES.has(guardRow.entity_type) || PUBLIC_READ_ENTITY_TYPES.has(guardRow.entity_type)) && !isAdmin(caller)) {
      return accessDenied();
    }
    if (OWNER_SCOPED_ENTITY_TYPES.has(guardRow.entity_type) && !isAdmin(caller) && guardRow.data?.owner_id !== caller.userId) {
      return { status: 404, body: { ok: false, error: 'Entity not found.' } };
    }

    if (action === 'archive') {
      const res = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${filterQs}`, {
        method: 'PATCH',
        headers: spokeHeaders(cfg.spokeKey, true),
        body: JSON.stringify({ is_active: false, status: 'ARCHIVED', updated_at: new Date().toISOString() }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return { status: res.status, body: { ok: false, error: `Entity archive failed: ${txt.slice(0, 200)}` } };
      }
      const rows = await res.json();
      const archived = rows?.[0] || null;
      await appendSpokeEvent(cfg, appSlug, appDomain, {
        entityId: id,
        entityType: archived?.entity_type || entityType || 'entity',
        entitySlug: archived?.slug || null,
        eventType: `${archived?.entity_type || entityType || 'entity'}.archived`,
        actor: caller.email,
        payload: { archived: true },
      });
      return { status: 200, body: { ok: true, item: archived } };
    }

    const curRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities?select=id,entity_type,slug,name,data&${filterQs}`, {
      headers: spokeHeaders(cfg.spokeKey, false),
    });
    if (!curRes.ok) {
      return { status: curRes.status, body: { ok: false, error: 'Failed to load existing entity before update.' } };
    }
    const existingRows = (await curRes.json()) || [];
    const existing = existingRows[0];
    if (!existing) {
      return { status: 404, body: { ok: false, error: 'Entity not found.' } };
    }

    const updates = input.data && typeof input.data === 'object' ? { ...input.data } : {};
    delete updates.owner_id; // ownership is immutable through the API
    let mergedData = { ...(existing.data || {}), ...updates };
    if (existing.entity_type === 'organization') {
      const norm = normalizeOrganizationTaxIds(mergedData);
      if (!norm.ok) {
        return { status: 400, body: { ok: false, error: norm.error } };
      }
      mergedData = norm.data;
    }
    const nextName = String(input.name || updates.name || updates.title || existing.name || existing.slug).trim();

    const patchRes = await fetch(`${cfg.spokeUrl}/rest/v1/entities?${filterQs}`, {
      method: 'PATCH',
      headers: spokeHeaders(cfg.spokeKey, true),
      body: JSON.stringify({
        name: nextName,
        data: mergedData,
        updated_at: new Date().toISOString(),
      }),
    });
    if (!patchRes.ok) {
      const txt = await patchRes.text().catch(() => '');
      return { status: patchRes.status, body: { ok: false, error: `Entity update failed: ${txt.slice(0, 200)}` } };
    }
    const updatedRows = await patchRes.json();
    const updated = updatedRows?.[0] || null;

    await appendSpokeEvent(cfg, appSlug, appDomain, {
      entityId: id,
      entityType: existing.entity_type,
      entitySlug: existing.slug,
      eventType: `${existing.entity_type}.updated`,
      actor: caller.email,
      payload: { updatedKeys: Object.keys(updates) },
    });

    return { status: 200, body: { ok: true, item: updated } };
  }

  return { status: 405, body: { ok: false, error: `Method ${upperMethod} not allowed.` } };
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
  const result = await handleEntitiesRequest({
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
