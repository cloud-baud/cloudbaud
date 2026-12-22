/* global process, Buffer */
// Server-side /api/backlog-federation endpoint & shared aggregation/SDP federation helpers
// Policies: only_four_primitives, canonical_plural_primitives, db.no_public_schema,
// security.api_routes_hub_auth_required, workspace.strict_boundary_isolation,
// data.no_noop_writes_and_create_update_semantics, backlog.aggregation_and_sdp_federation.

import crypto from 'crypto';

export const TASK_ENTITY_TYPES = new Set([
  'work_item',
  'backlog_item',
  'task',
  'c6951_sprint_item',
  'c6951_compliance_item',
  'c6951_logistics_item',
  'compliance_item',
  'marketing_item',
]);

export const TASK_ENTITY_TYPE_LIST = [...TASK_ENTITY_TYPES];

export const CLOUDBAUD_OWNER_ALIASES = new Set([
  'cbdc',
  'cloudbaud',
  'cloudbaud.com',
  'cloudbaud-llc',
]);

const ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'client_admin', 'sys_admin', 'sysadmin']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isCloudBaudOwner(raw) {
  const normalized = String(raw || '').trim().toLowerCase();
  return CLOUDBAUD_OWNER_ALIASES.has(normalized);
}

export function normalizeTaskStatus(raw) {
  const s = String(raw || 'ready').trim().toLowerCase().replace(/-/g, '_');
  if (['ready', 'open', 'todo', 'draft', 'pending'].includes(s)) return 'ready';
  if (['in_progress', 'active', 'review'].includes(s)) return 'in_progress';
  if (s === 'blocked') return 'blocked';
  if (['done', 'completed', 'closed', 'resolved', 'approved'].includes(s)) return 'done';
  return 'ready';
}

function sanitizeSlugPart(raw, fallback = 'item') {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

export function buildCanonicalTaskKey({
  sourceAppSlug = 'cloudbaud',
  sourceWorkspaceSlug = null,
  sourceEntityType = 'work_item',
  sourceSlug = 'item',
}) {
  const appPart = sanitizeSlugPart(sourceAppSlug, 'cloudbaud');
  const wsPart = sourceWorkspaceSlug ? sanitizeSlugPart(sourceWorkspaceSlug, 'root') : 'root';
  const typePart = sanitizeSlugPart(sourceEntityType, 'work_item');
  const slugPart = sanitizeSlugPart(sourceSlug, 'item');
  return `task|${appPart}|${wsPart}|${typePart}|${slugPart}`;
}

export function buildSdpFederatedSlug({
  sourceAppSlug = 'cloudbaud',
  sourceWorkspaceSlug = null,
  sourceSlug = 'item',
}) {
  const appPart = sanitizeSlugPart(sourceAppSlug, 'cloudbaud');
  const wsPart = sourceWorkspaceSlug ? sanitizeSlugPart(sourceWorkspaceSlug, 'root') : 'root';
  const slugPart = sanitizeSlugPart(sourceSlug, 'item');
  return `fed-${appPart}-${wsPart}-${slugPart}`.replace(/-+/g, '-').slice(0, 120);
}

export function buildDisclosedCloudBaudSlug({
  sourceAppSlug = 'external',
  sourceWorkspaceSlug = null,
  sourceSlug = 'item',
}) {
  const appPart = sanitizeSlugPart(sourceAppSlug, 'external');
  const wsPart = sourceWorkspaceSlug ? sanitizeSlugPart(sourceWorkspaceSlug, 'root') : 'root';
  const slugPart = sanitizeSlugPart(sourceSlug, 'item');
  return `sdp-${appPart}-${wsPart}-${slugPart}`.replace(/-+/g, '-').slice(0, 120);
}

export function resolveSdpConfig(env = process.env) {
  const apiUrl = String(env.SDP_BACKLOG_API_URL || '').trim().replace(/\/$/, '');
  const secret = String(env.SDP_FEDERATION_SECRET || '').trim();
  if (apiUrl) {
    return {
      configured: true,
      mode: 'http_api',
      apiUrl,
      secret: secret || null,
      sdpAppSlug: String(env.SDP_APP_SLUG || 'systemsdesign').trim().toLowerCase(),
    };
  }

  const spokeUrl = String(env.SDP_SUPABASE_SPOKE_URL || '').trim().replace(/\/$/, '');
  const spokeKey = String(env.SDP_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim();
  if (spokeUrl && spokeKey) {
    return {
      configured: true,
      mode: 'supabase_spoke',
      spokeUrl,
      spokeKey,
      secret: secret || null,
      sdpAppSlug: String(env.SDP_APP_SLUG || 'systemsdesign').trim().toLowerCase(),
    };
  }

  return {
    configured: false,
    mode: 'unconfigured',
    secret: secret || null,
    sdpAppSlug: String(env.SDP_APP_SLUG || 'systemsdesign').trim().toLowerCase(),
  };
}

function mapItemType(entityType, rawItemType) {
  if (rawItemType) return String(rawItemType);
  if (entityType === 'c6951_compliance_item' || entityType === 'compliance_item') return 'Compliance';
  if (entityType === 'c6951_logistics_item') return 'Logistics';
  if (entityType === 'marketing_item') return 'Marketing';
  if (entityType === 'c6951_sprint_item') return 'Sprint Item';
  return 'Task';
}

function normalizeIdentityToken(value) {
  const s = String(value || '').trim().toLowerCase();
  return s.length >= 3 ? s : '';
}

function normalizeNameToken(value) {
  const s = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[.,]+/g, '')
    .replace(/\s+/g, ' ');
  return s.length >= 3 ? s : '';
}

function collectAssigneeCandidateValues(raw) {
  if (raw === undefined || raw === null) return [];
  if (Array.isArray(raw)) {
    const out = [];
    for (const item of raw) out.push(...collectAssigneeCandidateValues(item));
    return out;
  }
  if (typeof raw === 'object') {
    const out = [];
    if (raw.id) out.push(raw.id);
    if (raw.user_id) out.push(raw.user_id);
    if (raw.email) out.push(raw.email);
    if (raw.name) out.push(raw.name);
    if (raw.full_name) out.push(raw.full_name);
    return out;
  }
  const str = String(raw).trim();
  return str ? [str] : [];
}

function getEffectiveAssigneeCandidates(d) {
  const explicitCandidates = [
    ...collectAssigneeCandidateValues(d.assignee),
    ...collectAssigneeCandidateValues(d.assigned_to),
    ...collectAssigneeCandidateValues(d.assignee_email),
    ...collectAssigneeCandidateValues(d.assignee_id),
    ...collectAssigneeCandidateValues(d.assigned_to_id),
    ...collectAssigneeCandidateValues(d.assignees),
  ];

  if (explicitCandidates.length > 0) return explicitCandidates;

  // Respect explicit unassignment (e.g. assignee cleared to null/'') instead of falling back to owner.
  const explicitlyCleared =
    Object.prototype.hasOwnProperty.call(d, 'assignee') &&
    (d.assignee === null || String(d.assignee).trim() === '');
  if (explicitlyCleared) return [];

  return [
    ...collectAssigneeCandidateValues(d.owner),
    ...collectAssigneeCandidateValues(d.owner_email),
  ];
}

/**
 * Returns true when a task row has no explicit assignee and no owner/owner_email fallback
 * (or when assignee was explicitly cleared).
 */
export function isTaskUnassigned(row) {
  if (!row) return true;
  const d = row?.data && typeof row.data === 'object' ? row.data : {};
  const candidates = getEffectiveAssigneeCandidates(d);

  return !candidates.some((raw) => {
    const clean = String(raw || '').trim().toLowerCase();
    return Boolean(clean) && clean !== 'unassigned';
  });
}

/**
 * Matches a task row against a normalized user identity.
 * Checks explicit assignee fields first; only falls back to owner/owner_email
 * when no explicit assignee field is populated (never owner_type or app_owner).
 */
export function matchesTaskAssignee(row, identity) {
  if (!row || !identity) return false;
  const d = row?.data && typeof row.data === 'object' ? row.data : {};

  const emailSet = new Set(
    (Array.isArray(identity.emails) ? identity.emails : [identity.email])
      .map(normalizeIdentityToken)
      .filter(Boolean)
  );
  const nameSet = new Set();
  for (const rawName of Array.isArray(identity.names) ? identity.names : []) {
    const exact = normalizeIdentityToken(rawName);
    const norm = normalizeNameToken(rawName);
    if (exact) nameSet.add(exact);
    if (norm) nameSet.add(norm);
  }
  const targetUserId = String(identity.userId || '').trim().toLowerCase() || null;

  if (!targetUserId && emailSet.size === 0 && nameSet.size === 0) return false;

  const candidates = getEffectiveAssigneeCandidates(d);

  if (candidates.length === 0) return false;

  for (const raw of candidates) {
    const trimmed = String(raw || '').trim().toLowerCase();
    if (!trimmed) continue;

    if (targetUserId && UUID_RE.test(trimmed) && trimmed === targetUserId) {
      return true;
    }
    const normTrimmed = normalizeNameToken(trimmed);
    if (emailSet.has(trimmed) || nameSet.has(trimmed) || (normTrimmed && nameSet.has(normTrimmed))) {
      return true;
    }

    const parts = trimmed.split(/[/,;&+|]+/);
    if (parts.length > 1) {
      for (const part of parts) {
        const clean = part.trim();
        if (!clean) continue;
        if (targetUserId && UUID_RE.test(clean) && clean === targetUserId) return true;
        const normClean = normalizeNameToken(clean);
        if (emailSet.has(clean) || nameSet.has(clean) || (normClean && nameSet.has(normClean))) return true;
      }
    }
  }

  return false;
}

export function normalizeAggregatedTaskRow(
  row,
  {
    appSlug = 'cloudbaud',
    appDomain = 'cloudbaud.com',
    workspaceNameBySlug = new Map(),
    appNameBySlug = new Map(),
    appDomainBySlug = new Map(),
    productWorkspaceSlugs = new Set(),
  } = {}
) {
  const d = row?.data && typeof row.data === 'object' ? row.data : {};
  const fed = d.federation && typeof d.federation === 'object' ? d.federation : {};

  const sourceAppSlug = String(
    d.source_app_slug || fed.source_app_slug || row?.app_slug || appSlug
  )
    .trim()
    .toLowerCase();
  const sourceAppName =
    appNameBySlug?.get?.(sourceAppSlug) ||
    d.source_app_name ||
    fed.source_app_name ||
    (sourceAppSlug === 'cloudbaud' ? 'CloudBaud' : sourceAppSlug);
  const sourceAppDomain =
    appDomainBySlug?.get?.(sourceAppSlug) ||
    d.source_app_domain ||
    fed.source_app_domain ||
    (sourceAppSlug === 'cloudbaud' ? appDomain : null);

  let rawWsSlug = String(
    d.source_workspace_slug || d.workspace_slug || fed.source_workspace_slug || ''
  )
    .trim()
    .toLowerCase();
  if (!rawWsSlug && sourceAppSlug !== appSlug && workspaceNameBySlug?.has?.(sourceAppSlug)) {
    rawWsSlug = sourceAppSlug;
  }
  const sourceWorkspaceSlug = rawWsSlug || null;
  const sourceWorkspaceName =
    (sourceWorkspaceSlug && workspaceNameBySlug?.get?.(sourceWorkspaceSlug)) ||
    d.source_workspace_name ||
    fed.source_workspace_name ||
    sourceWorkspaceSlug ||
    null;

  const isProductOrigin =
    sourceAppSlug !== appSlug ||
    Boolean(sourceWorkspaceSlug && productWorkspaceSlugs?.has?.(sourceWorkspaceSlug));

  const originLayer =
    fed.origin === 'sdp_disclosed'
      ? 'sdp_disclosed'
      : isProductOrigin
        ? 'product'
        : sourceWorkspaceSlug
          ? 'workspace'
          : 'local';

  const sourceEntityType = String(d.source_entity_type || row?.entity_type || 'work_item');
  const sourceSlug = String(d.source_slug || row?.slug || row?.id || 'item');
  const appOwner = String(d.app_owner || fed.app_owner || 'cbdc').trim().toLowerCase() || 'cbdc';
  const title = String(d.title || row?.name || row?.slug || 'Untitled Task');
  const itemType = mapItemType(row?.entity_type, d.item_type);
  const itemStatus = normalizeTaskStatus(d.item_status || d.status || row?.status);
  const canonicalKey =
    d.canonical_task_key ||
    fed.canonical_task_key ||
    buildCanonicalTaskKey({
      sourceAppSlug,
      sourceWorkspaceSlug,
      sourceEntityType,
      sourceSlug,
    });

  const sdpSyncStatus =
    fed.sdp_sync_status ||
    (originLayer === 'sdp_disclosed' ? 'disclosed_from_sdp' : 'pending_sdp_config');

  return {
    ...row,
    name: row?.name || title,
    data: {
      ...d,
      kind: d.kind || row?.entity_type || 'work_item',
      title,
      item_type: itemType,
      priority: String(d.priority || 'P2').toUpperCase(),
      item_status: itemStatus,
      sprint_slug: d.sprint_slug || d.sprint_name || null,
      epic_slug: d.epic_slug || d.milestone || null,
      assignee: d.assignee || d.owner || d.owner_type || null,
      description: d.description || d.notes || d.schedule_or_location || d.summary || null,
      source_app_slug: sourceAppSlug,
      source_app_name: sourceAppName,
      source_app_domain: sourceAppDomain,
      source_workspace_slug: sourceWorkspaceSlug,
      source_workspace_name: sourceWorkspaceName,
      source_entity_type: sourceEntityType,
      source_slug: sourceSlug,
      app_owner: appOwner,
      origin_layer: originLayer,
      canonical_task_key: canonicalKey,
      federation: {
        ...fed,
        origin: originLayer,
        source_app_slug: sourceAppSlug,
        source_workspace_slug: sourceWorkspaceSlug,
        app_owner: appOwner,
        canonical_task_key: canonicalKey,
        sdp_sync_status: sdpSyncStatus,
      },
    },
  };
}

export function stampTaskProvenance({
  entityType = 'work_item',
  slug,
  data = {},
  appSlug = 'cloudbaud',
  appDomain = 'cloudbaud.com',
}) {
  const existing = data && typeof data === 'object' ? { ...data } : {};
  const existingFed = existing.federation && typeof existing.federation === 'object' ? { ...existing.federation } : {};
  const isDisclosed = existingFed.origin === 'sdp_disclosed';

  const sourceAppSlug = String(existing.source_app_slug || existingFed.source_app_slug || appSlug)
    .trim()
    .toLowerCase();
  const sourceWorkspaceSlug =
    String(existing.source_workspace_slug || existing.workspace_slug || existingFed.source_workspace_slug || '')
      .trim()
      .toLowerCase() || null;
  const sourceEntityType = String(existing.source_entity_type || entityType || 'work_item');
  const sourceSlug = String(existing.source_slug || slug || 'item');
  const appOwner = String(existing.app_owner || existingFed.app_owner || 'cbdc').trim().toLowerCase() || 'cbdc';

  const canonicalTaskKey =
    existing.canonical_task_key ||
    existingFed.canonical_task_key ||
    buildCanonicalTaskKey({
      sourceAppSlug,
      sourceWorkspaceSlug,
      sourceEntityType,
      sourceSlug,
    });

  const origin = isDisclosed ? 'sdp_disclosed' : sourceWorkspaceSlug ? 'workspace' : 'local';

  return {
    ...existing,
    ...(sourceWorkspaceSlug && !existing.workspace_slug ? { workspace_slug: sourceWorkspaceSlug } : {}),
    source_app_slug: sourceAppSlug,
    source_app_name:
      existing.source_app_name ||
      (sourceAppSlug === 'cloudbaud' ? 'CloudBaud' : sourceAppSlug),
    source_app_domain:
      existing.source_app_domain ||
      (sourceAppSlug === 'cloudbaud' ? appDomain : null),
    source_workspace_slug: sourceWorkspaceSlug,
    source_entity_type: sourceEntityType,
    source_slug: sourceSlug,
    app_owner: appOwner,
    canonical_task_key: canonicalTaskKey,
    federation: {
      ...existingFed,
      origin,
      bubble_to_sdp: isDisclosed ? false : existingFed.bubble_to_sdp !== false,
      source_app_slug: sourceAppSlug,
      source_workspace_slug: sourceWorkspaceSlug,
      app_owner: appOwner,
      canonical_task_key: canonicalTaskKey,
    },
  };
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

function resolveAppIdentity(env = process.env) {
  return {
    appSlug: String(env.APP_SLUG || env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase(),
    appDomain: String(env.APP_DOMAIN || env.VITE_APP_DOMAIN || 'cloudbaud.com').trim().toLowerCase(),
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

function getHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return headers.get(name) || headers.get(name.toLowerCase()) || '';
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return Array.isArray(v) ? v[0] || '' : String(v || '');
  }
  return '';
}

function sha256Prefix32(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex').slice(0, 32);
}

function stableStringify(value) {
  if (value === undefined) return 'undefined';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v === undefined ? null : v)).join(',')}]`;
  }
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

function stripVolatileFieldsForDiff(obj) {
  if (!obj || typeof obj !== 'object') return {};
  const clone = { ...obj };
  if (clone.federation && typeof clone.federation === 'object') {
    const fedClone = { ...clone.federation };
    delete fedClone.disclosed_at;
    delete fedClone.sdp_synced_at;
    clone.federation = fedClone;
  }
  return clone;
}

async function appendEventSafe(spokeUrl, spokeKey, appSlug, appDomain, {
  entityId,
  entityType,
  entitySlug,
  eventType,
  actor,
  payload,
  fetchImpl = fetch,
}) {
  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  const operationKey =
    payload?.operation_key ||
    sha256Prefix32(`synolic|operation|v1|${appDomain}|${entityType}|${eventType}|${entitySlug || entityId || 'list'}`);
  const attemptKey = sha256Prefix32(`synolic|attempt|v1|${runId}|${operationKey}|1`);
  const eventKey = sha256Prefix32(`synolic|event|v1|${runId}|${operationKey}|${eventType}|1`);

  await fetchImpl(`${spokeUrl}/rest/v1/events`, {
    method: 'POST',
    headers: spokeHeaders(spokeKey, true, 'return=minimal'),
    body: JSON.stringify({
      app_slug: appSlug,
      entity_id: entityId || null,
      entity_type: entityType || 'entity',
      entity_slug: entitySlug || null,
      event_type: eventType,
      actor: actor || 'system',
      payload: {
        kind: payload?.kind || 'backlog_federation',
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

async function verifyHubCaller(headers, cfg, appSlug, appDomain, fetchImpl = fetch) {
  const auth = getHeader(headers, 'authorization');
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    return { ok: false, status: 401, error: 'Hub JWT Bearer token required.' };
  }
  const userRes = await fetchImpl(`${cfg.hubUrl}/auth/v1/user`, {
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
    const rpcRes = await fetchImpl(`${cfg.hubUrl}/rest/v1/rpc/current_roles`, {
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
    // Fallback below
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

function isAdmin(caller) {
  return Boolean(caller?.roles?.some((r) => ADMIN_ROLES.has(r)));
}

function timingSafeSecretEqual(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(String(provided));
  const b = Buffer.from(String(expected));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function patchSpokeFederationState({ cfg, appSlug, taskRow, federationPatch, fetchImpl = fetch }) {
  if (!taskRow?.id || !cfg?.spokeUrl || !cfg?.spokeKey) return taskRow;
  const existingData = taskRow.data && typeof taskRow.data === 'object' ? taskRow.data : {};
  const existingFed = existingData.federation && typeof existingData.federation === 'object' ? existingData.federation : {};
  const nextFed = { ...existingFed, ...federationPatch };
  if (stableStringify(existingFed) === stableStringify(nextFed)) {
    return taskRow;
  }
  const res = await fetchImpl(
    `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(taskRow.id)}&app_slug=eq.${encodeURIComponent(appSlug)}`,
    {
      method: 'PATCH',
      headers: spokeHeaders(cfg.spokeKey, true),
      body: JSON.stringify({
        data: { ...existingData, federation: nextFed },
        updated_at: new Date().toISOString(),
      }),
    }
  );
  if (!res.ok) return taskRow;
  const rows = await res.json().catch(() => []);
  return rows?.[0] || taskRow;
}

export async function bubbleTaskToSdp({
  cfg,
  env = process.env,
  appSlug = 'cloudbaud',
  appDomain = 'cloudbaud.com',
  taskRow,
  actor = 'system',
  fetchImpl = fetch,
}) {
  if (!taskRow?.id) {
    return { ok: false, skipped: true, reason: 'missing_task_row' };
  }

  const normalized = normalizeAggregatedTaskRow(taskRow, { appSlug, appDomain });
  const nd = normalized.data || {};
  const existingFed = taskRow?.data?.federation && typeof taskRow.data.federation === 'object'
    ? taskRow.data.federation
    : {};

  // Loop guard: never re-bubble tasks that were disclosed down from SDP
  if (existingFed.origin === 'sdp_disclosed' || nd.origin_layer === 'sdp_disclosed') {
    return { ok: true, skipped: true, reason: 'loop_guard_sdp_disclosed' };
  }

  const sdpCfg = resolveSdpConfig(env);
  const sdpSlug = buildSdpFederatedSlug({
    sourceAppSlug: nd.source_app_slug,
    sourceWorkspaceSlug: nd.source_workspace_slug,
    sourceSlug: taskRow.slug || taskRow.id,
  });

  const canonicalPayload = {
    title: nd.title,
    item_type: nd.item_type,
    priority: nd.priority,
    item_status: nd.item_status,
    sprint_slug: nd.sprint_slug,
    epic_slug: nd.epic_slug,
    story_points: nd.story_points ?? null,
    assignee: nd.assignee,
    description: nd.description,
    source_app_slug: nd.source_app_slug,
    source_app_name: nd.source_app_name,
    source_app_domain: nd.source_app_domain,
    source_workspace_slug: nd.source_workspace_slug,
    source_workspace_name: nd.source_workspace_name,
    source_entity_type: taskRow.entity_type,
    source_entity_id: taskRow.id,
    source_slug: taskRow.slug,
    app_owner: nd.app_owner,
    canonical_task_key: nd.canonical_task_key,
    sdp_slug: sdpSlug,
  };

  if (!sdpCfg.configured) {
    const needsQueuePatch =
      existingFed.sdp_sync_status !== 'pending_sdp_config' ||
      existingFed.sdp_slug !== sdpSlug ||
      existingFed.canonical_task_key !== nd.canonical_task_key;

    if (needsQueuePatch) {
      await patchSpokeFederationState({
        cfg,
        appSlug,
        taskRow,
        federationPatch: {
          origin: nd.origin_layer,
          bubble_to_sdp: true,
          sdp_sync_status: 'pending_sdp_config',
          sdp_slug: sdpSlug,
          canonical_task_key: nd.canonical_task_key,
        },
        fetchImpl,
      });

      await appendEventSafe(cfg.spokeUrl, cfg.spokeKey, appSlug, appDomain, {
        entityId: taskRow.id,
        entityType: taskRow.entity_type,
        entitySlug: taskRow.slug,
        eventType: 'backlog.sdp_bubble_queued',
        actor,
        payload: {
          sdp_slug: sdpSlug,
          app_owner: nd.app_owner,
          source_workspace_slug: nd.source_workspace_slug,
          canonical_task_key: nd.canonical_task_key,
          operation_key: sha256Prefix32(`sdp_queue|${taskRow.id}|${sdpSlug}`),
        },
        fetchImpl,
      });
    }

    return { ok: true, status: 'pending_sdp_config', sdp_slug: sdpSlug };
  }

  const nowIso = new Date().toISOString();
  try {
    let sdpEntityId = existingFed.sdp_entity_id || null;

    if (sdpCfg.mode === 'http_api') {
      const headers = { 'Content-Type': 'application/json' };
      if (sdpCfg.secret) headers['X-Synolic-Federation-Secret'] = sdpCfg.secret;
      const res = await fetchImpl(sdpCfg.apiUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'bubble_up', task: canonicalPayload }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(`SDP HTTP ${res.status}: ${txt.slice(0, 180)}`);
      }
      const json = await res.json().catch(() => ({}));
      if (json?.ok === false) {
        throw new Error(json?.error || 'SDP endpoint rejected bubble_up');
      }
      sdpEntityId = json?.item?.id || json?.sdp_entity_id || sdpEntityId;
    } else if (sdpCfg.mode === 'supabase_spoke') {
      const sdpBody = {
        app_slug: sdpCfg.sdpAppSlug,
        entity_type: 'work_item',
        slug: sdpSlug,
        name: canonicalPayload.title,
        status: 'ACTIVE',
        is_active: true,
        data: {
          kind: 'work_item',
          ...canonicalPayload,
          federation: {
            origin: 'app_bubbled',
            source_app_slug: canonicalPayload.source_app_slug,
            source_workspace_slug: canonicalPayload.source_workspace_slug,
            source_entity_id: taskRow.id,
            source_entity_type: taskRow.entity_type,
            app_owner: canonicalPayload.app_owner,
            canonical_task_key: canonicalPayload.canonical_task_key,
            bubbled_at: nowIso,
          },
        },
      };
      const res = await fetchImpl(
        `${sdpCfg.spokeUrl}/rest/v1/entities?on_conflict=app_slug,entity_type,slug`,
        {
          method: 'POST',
          headers: spokeHeaders(sdpCfg.spokeKey, true, 'resolution=merge-duplicates,return=representation'),
          body: JSON.stringify(sdpBody),
        }
      );
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(`SDP Spoke HTTP ${res.status}: ${txt.slice(0, 180)}`);
      }
      const rows = await res.json().catch(() => []);
      sdpEntityId = rows?.[0]?.id || sdpEntityId;

      await appendEventSafe(sdpCfg.spokeUrl, sdpCfg.spokeKey, sdpCfg.sdpAppSlug, 'systemsdesign.pro', {
        entityId: sdpEntityId,
        entityType: 'work_item',
        entitySlug: sdpSlug,
        eventType: 'backlog.bubbled_from_app',
        actor,
        payload: {
          source_app_slug: canonicalPayload.source_app_slug,
          source_workspace_slug: canonicalPayload.source_workspace_slug,
          app_owner: canonicalPayload.app_owner,
          canonical_task_key: canonicalPayload.canonical_task_key,
          operation_key: sha256Prefix32(`sdp_recv|${sdpSlug}|${canonicalPayload.item_status}|${canonicalPayload.priority}`),
        },
        fetchImpl,
      });
    }

    await patchSpokeFederationState({
      cfg,
      appSlug,
      taskRow,
      federationPatch: {
        origin: nd.origin_layer,
        bubble_to_sdp: true,
        sdp_sync_status: 'synced',
        sdp_entity_id: sdpEntityId,
        sdp_slug: sdpSlug,
        sdp_synced_at: nowIso,
        sdp_last_error: null,
        canonical_task_key: nd.canonical_task_key,
      },
      fetchImpl,
    });

    await appendEventSafe(cfg.spokeUrl, cfg.spokeKey, appSlug, appDomain, {
      entityId: taskRow.id,
      entityType: taskRow.entity_type,
      entitySlug: taskRow.slug,
      eventType: 'backlog.bubbled_to_sdp',
      actor,
      payload: {
        sdp_entity_id: sdpEntityId,
        sdp_slug: sdpSlug,
        app_owner: nd.app_owner,
        source_workspace_slug: nd.source_workspace_slug,
        operation_key: sha256Prefix32(`sdp_synced|${taskRow.id}|${sdpSlug}`),
      },
      fetchImpl,
    });

    return { ok: true, status: 'synced', sdp_entity_id: sdpEntityId, sdp_slug: sdpSlug };
  } catch (err) {
    const errMsg = String(err?.message || 'Failed to sync task to SDP').slice(0, 240);
    await patchSpokeFederationState({
      cfg,
      appSlug,
      taskRow,
      federationPatch: {
        origin: nd.origin_layer,
        bubble_to_sdp: true,
        sdp_sync_status: 'failed',
        sdp_slug: sdpSlug,
        sdp_last_error: errMsg,
        canonical_task_key: nd.canonical_task_key,
      },
      fetchImpl,
    });

    await appendEventSafe(cfg.spokeUrl, cfg.spokeKey, appSlug, appDomain, {
      entityId: taskRow.id,
      entityType: taskRow.entity_type,
      entitySlug: taskRow.slug,
      eventType: 'backlog.sdp_bubble_failed',
      actor,
      payload: {
        sdp_slug: sdpSlug,
        error: errMsg,
      },
      fetchImpl,
    });

    return { ok: false, status: 'failed', error: errMsg, sdp_slug: sdpSlug };
  }
}

export async function discloseSdpTaskIntoCloudBaud({
  cfg,
  appSlug = 'cloudbaud',
  appDomain = 'cloudbaud.com',
  incomingTask,
  actor = 'sdp-federation',
  fetchImpl = fetch,
}) {
  if (!incomingTask || typeof incomingTask !== 'object') {
    return { ok: false, status: 400, error: 'Task payload is required.' };
  }

  const rawOwner = incomingTask.app_owner ?? incomingTask.data?.app_owner ?? incomingTask.owner_app ?? '';
  if (!isCloudBaudOwner(rawOwner)) {
    return {
      ok: false,
      status: 403,
      skipped: true,
      reason: 'app_owner_not_cbdc',
      error: 'Disclosure denied: app_owner must be cbdc (CloudBaud) to disclose into CloudBaud backlog.',
    };
  }

  const srcData = incomingTask.data && typeof incomingTask.data === 'object' ? incomingTask.data : {};
  const title = String(incomingTask.title || srcData.title || incomingTask.name || '').trim();
  const sourceAppSlug = String(
    incomingTask.source_app_slug || srcData.source_app_slug || incomingTask.app_slug || ''
  )
    .trim()
    .toLowerCase();

  if (!title || !sourceAppSlug) {
    return {
      ok: false,
      status: 400,
      error: 'title and source_app_slug are required for SDP disclosure.',
    };
  }

  const sourceWorkspaceSlug =
    String(
      incomingTask.source_workspace_slug ||
        srcData.source_workspace_slug ||
        incomingTask.workspace_slug ||
        srcData.workspace_slug ||
        ''
    )
      .trim()
      .toLowerCase() || null;
  const sourceEntityType = String(
    incomingTask.source_entity_type || srcData.source_entity_type || incomingTask.entity_type || 'work_item'
  ).trim();
  const sourceEntityId = String(incomingTask.source_entity_id || srcData.source_entity_id || '').trim() || null;
  const sourceSlug = String(
    incomingTask.source_slug || srcData.source_slug || incomingTask.slug || sourceEntityId || title
  ).trim();
  const sdpEntityId = String(incomingTask.sdp_entity_id || incomingTask.id || srcData.sdp_entity_id || '').trim() || null;
  const sdpSlug = String(incomingTask.sdp_slug || incomingTask.slug || '').trim() || null;

  // Origin-echo check: if the task originated in CloudBaud itself, link without creating a duplicate row
  if (sourceAppSlug === appSlug) {
    let originRow = null;
    if (sourceEntityId && UUID_RE.test(sourceEntityId)) {
      const byIdRes = await fetchImpl(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&id=eq.${encodeURIComponent(sourceEntityId)}&limit=1&select=id,entity_type,slug,name,status,is_active,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      if (byIdRes.ok) originRow = ((await byIdRes.json()) || [])[0] || null;
    }
    if (!originRow && sourceSlug) {
      const bySlugRes = await fetchImpl(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.${encodeURIComponent(sourceEntityType)}&slug=eq.${encodeURIComponent(sourceSlug)}&limit=1&select=id,entity_type,slug,name,status,is_active,data`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      if (bySlugRes.ok) originRow = ((await bySlugRes.json()) || [])[0] || null;
    }
    if (originRow) {
      const prevFed = originRow.data?.federation || {};
      const needsUpdate =
        prevFed.sdp_sync_status !== 'synced' ||
        (sdpEntityId && prevFed.sdp_entity_id !== sdpEntityId);
      const updated = needsUpdate
        ? await patchSpokeFederationState({
            cfg,
            appSlug,
            taskRow: originRow,
            federationPatch: {
              sdp_sync_status: 'synced',
              ...(sdpEntityId ? { sdp_entity_id: sdpEntityId } : {}),
              ...(sdpSlug ? { sdp_slug: sdpSlug } : {}),
            },
            fetchImpl,
          })
        : originRow;
      return {
        ok: true,
        status: 200,
        action: 'linked_origin',
        changed: Boolean(needsUpdate),
        item: updated,
      };
    }
  }

  const slug = buildDisclosedCloudBaudSlug({
    sourceAppSlug,
    sourceWorkspaceSlug,
    sourceSlug,
  });

  const existingRes = await fetchImpl(
    `${cfg.spokeUrl}/rest/v1/entities?select=id,entity_type,slug,name,status,is_active,data&app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.work_item&slug=eq.${encodeURIComponent(slug)}&limit=1`,
    { headers: spokeHeaders(cfg.spokeKey, false) }
  );
  if (!existingRes.ok) {
    const txt = await existingRes.text().catch(() => '');
    return { ok: false, status: existingRes.status, error: `Lookup failed: ${txt.slice(0, 180)}` };
  }
  const existing = ((await existingRes.json()) || [])[0] || null;
  const nowIso = new Date().toISOString();

  const canonicalTaskKey =
    incomingTask.canonical_task_key ||
    srcData.canonical_task_key ||
    buildCanonicalTaskKey({
      sourceAppSlug,
      sourceWorkspaceSlug,
      sourceEntityType,
      sourceSlug,
    });

  const itemStatus = normalizeTaskStatus(
    incomingTask.item_status || srcData.item_status || incomingTask.status || srcData.status
  );
  const priority = String(incomingTask.priority || srcData.priority || 'P2').toUpperCase();
  const itemType = mapItemType(sourceEntityType, incomingTask.item_type || srcData.item_type);
  const sourceAppName = String(
    incomingTask.source_app_name || srcData.source_app_name || sourceAppSlug
  ).trim();
  const sourceAppDomain =
    String(incomingTask.source_app_domain || srcData.source_app_domain || '').trim() || null;
  const sourceWorkspaceName =
    String(incomingTask.source_workspace_name || srcData.source_workspace_name || '').trim() || null;

  const nextData = {
    kind: 'work_item',
    title,
    item_type: itemType,
    priority,
    item_status: itemStatus,
    sprint_slug: incomingTask.sprint_slug ?? srcData.sprint_slug ?? null,
    epic_slug: incomingTask.epic_slug ?? srcData.epic_slug ?? null,
    story_points: incomingTask.story_points ?? srcData.story_points ?? null,
    assignee: incomingTask.assignee ?? srcData.assignee ?? null,
    description: incomingTask.description ?? srcData.description ?? null,
    source_app_slug: sourceAppSlug,
    source_app_name: sourceAppName,
    source_app_domain: sourceAppDomain,
    source_workspace_slug: sourceWorkspaceSlug,
    source_workspace_name: sourceWorkspaceName,
    source_entity_type: sourceEntityType,
    source_entity_id: sourceEntityId,
    source_slug: sourceSlug,
    app_owner: 'cbdc',
    canonical_task_key: canonicalTaskKey,
    federation: {
      origin: 'sdp_disclosed',
      bubble_to_sdp: false,
      sdp_sync_status: 'disclosed_from_sdp',
      sdp_entity_id: sdpEntityId,
      sdp_slug: sdpSlug,
      source_app_slug: sourceAppSlug,
      source_workspace_slug: sourceWorkspaceSlug,
      app_owner: 'cbdc',
      canonical_task_key: canonicalTaskKey,
      disclosed_reason: 'app_owner=cbdc',
      disclosed_at: existing?.data?.federation?.disclosed_at || nowIso,
    },
  };

  if (existing?.id) {
    const prevDiff = stableStringify(stripVolatileFieldsForDiff(existing.data || {}));
    const nextDiff = stableStringify(stripVolatileFieldsForDiff(nextData));
    if (prevDiff === nextDiff && existing.name === title && existing.is_active === true) {
      return {
        ok: true,
        status: 200,
        action: 'unchanged',
        changed: false,
        item: existing,
      };
    }

    const patchRes = await fetchImpl(
      `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(existing.id)}&app_slug=eq.${encodeURIComponent(appSlug)}`,
      {
        method: 'PATCH',
        headers: spokeHeaders(cfg.spokeKey, true),
        body: JSON.stringify({
          name: title,
          status: 'ACTIVE',
          is_active: true,
          data: {
            ...nextData,
            federation: { ...nextData.federation, disclosed_at: nowIso },
          },
          updated_at: nowIso,
        }),
      }
    );
    if (!patchRes.ok) {
      const txt = await patchRes.text().catch(() => '');
      return { ok: false, status: patchRes.status, error: `Disclosure update failed: ${txt.slice(0, 180)}` };
    }
    const saved = ((await patchRes.json()) || [])[0] || existing;

    await appendEventSafe(cfg.spokeUrl, cfg.spokeKey, appSlug, appDomain, {
      entityId: saved.id,
      entityType: 'work_item',
      entitySlug: slug,
      eventType: 'backlog.disclosed_from_sdp',
      actor,
      payload: {
        action: 'updated',
        source_app_slug: sourceAppSlug,
        source_workspace_slug: sourceWorkspaceSlug,
        app_owner: 'cbdc',
        sdp_entity_id: sdpEntityId,
        operation_key: sha256Prefix32(`disclose|upd|${slug}|${itemStatus}|${priority}`),
      },
      fetchImpl,
    });

    return { ok: true, status: 200, action: 'updated', changed: true, item: saved };
  }

  const insRes = await fetchImpl(`${cfg.spokeUrl}/rest/v1/entities`, {
    method: 'POST',
    headers: spokeHeaders(cfg.spokeKey, true),
    body: JSON.stringify({
      app_slug: appSlug,
      entity_type: 'work_item',
      slug,
      name: title,
      status: 'ACTIVE',
      is_active: true,
      data: nextData,
    }),
  });
  if (!insRes.ok) {
    const txt = await insRes.text().catch(() => '');
    return { ok: false, status: insRes.status, error: `Disclosure create failed: ${txt.slice(0, 180)}` };
  }
  const saved = ((await insRes.json()) || [])[0] || null;

  // Best-effort relationship edge linking disclosed task to parent CloudBaud app entity
  if (saved?.id) {
    try {
      const appRes = await fetchImpl(
        `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=eq.app&slug=eq.${encodeURIComponent(appSlug)}&limit=1&select=id`,
        { headers: spokeHeaders(cfg.spokeKey, false) }
      );
      const appRow = appRes.ok ? ((await appRes.json()) || [])[0] : null;
      if (appRow?.id) {
        await fetchImpl(
          `${cfg.spokeUrl}/rest/v1/relationships?on_conflict=app_slug,from_entity_id,to_entity_id,relationship_type`,
          {
            method: 'POST',
            headers: spokeHeaders(cfg.spokeKey, true, 'resolution=merge-duplicates,return=minimal'),
            body: JSON.stringify([
              {
                app_slug: appSlug,
                from_entity_id: saved.id,
                to_entity_id: appRow.id,
                relationship_type: 'disclosed_to_parent',
                is_active: true,
                metadata: {
                  source_app_slug: sourceAppSlug,
                  source_workspace_slug: sourceWorkspaceSlug,
                  app_owner: 'cbdc',
                  via: 'sdp',
                },
              },
            ]),
          }
        ).catch(() => {});
      }
    } catch {
      // Non-blocking relationship link
    }
  }

  await appendEventSafe(cfg.spokeUrl, cfg.spokeKey, appSlug, appDomain, {
    entityId: saved?.id || null,
    entityType: 'work_item',
    entitySlug: slug,
    eventType: 'backlog.disclosed_from_sdp',
    actor,
    payload: {
      action: 'created',
      source_app_slug: sourceAppSlug,
      source_workspace_slug: sourceWorkspaceSlug,
      app_owner: 'cbdc',
      sdp_entity_id: sdpEntityId,
      operation_key: sha256Prefix32(`disclose|crt|${slug}`),
    },
    fetchImpl,
  });

  return { ok: true, status: 200, action: 'created', changed: true, item: saved };
}

async function fetchCloudBaudTaskEntities(cfg, appSlug, fetchImpl = fetch) {
  const typesFilter = `(${TASK_ENTITY_TYPE_LIST.join(',')})`;
  const res = await fetchImpl(
    `${cfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(appSlug)}&entity_type=in.${encodeURIComponent(typesFilter)}&is_active=eq.true&order=created_at.desc&limit=2000&select=id,app_slug,entity_type,slug,name,parent_id,status,is_active,data,created_at,updated_at`,
    { headers: spokeHeaders(cfg.spokeKey, false) }
  );
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    return { ok: false, status: res.status, items: [], error: txt.slice(0, 200) };
  }
  const items = (await res.json()) || [];
  return { ok: true, status: 200, items };
}

async function pullTasksFromSdp({ sdpCfg, fetchImpl = fetch }) {
  if (!sdpCfg.configured) {
    return { ok: true, configured: false, tasks: [] };
  }
  if (sdpCfg.mode === 'http_api') {
    const headers = {};
    if (sdpCfg.secret) headers['X-Synolic-Federation-Secret'] = sdpCfg.secret;
    const sep = sdpCfg.apiUrl.includes('?') ? '&' : '?';
    const res = await fetchImpl(`${sdpCfg.apiUrl}${sep}app_owner=cbdc`, { headers });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, configured: true, error: `SDP pull failed (HTTP ${res.status}): ${txt.slice(0, 180)}`, tasks: [] };
    }
    const json = await res.json().catch(() => ({}));
    const list = Array.isArray(json.items) ? json.items : Array.isArray(json.tasks) ? json.tasks : [];
    return { ok: true, configured: true, tasks: list };
  }
  if (sdpCfg.mode === 'supabase_spoke') {
    const res = await fetchImpl(
      `${sdpCfg.spokeUrl}/rest/v1/entities?app_slug=eq.${encodeURIComponent(sdpCfg.sdpAppSlug)}&entity_type=eq.work_item&is_active=eq.true&limit=2000&select=id,entity_type,slug,name,status,data,created_at,updated_at`,
      { headers: spokeHeaders(sdpCfg.spokeKey, false) }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, configured: true, error: `SDP Spoke pull failed (HTTP ${res.status}): ${txt.slice(0, 180)}`, tasks: [] };
    }
    const rows = (await res.json()) || [];
    const matching = rows.filter((r) => isCloudBaudOwner(r?.data?.app_owner || r?.data?.federation?.app_owner));
    return { ok: true, configured: true, tasks: matching };
  }
  return { ok: true, configured: false, tasks: [] };
}

export async function handleBacklogFederationRequest({
  method,
  headers,
  body,
  env = process.env,
  fetchImpl = fetch,
}) {
  const cfg = resolveEnv(env);
  const { appSlug, appDomain } = resolveAppIdentity(env);
  if (!cfg.hubUrl || !cfg.hubKey || !cfg.spokeUrl || !cfg.spokeKey) {
    return { status: 500, body: { ok: false, error: 'Hub or Spoke credentials are not configured on the server.' } };
  }

  const sdpCfg = resolveSdpConfig(env);
  const upperMethod = String(method || 'GET').toUpperCase();

  if (upperMethod === 'GET') {
    const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain, fetchImpl);
    if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
    if (!isAdmin(caller)) {
      return { status: 403, body: { ok: false, error: 'Admin access required for backlog federation status.' } };
    }

    const listRes = await fetchCloudBaudTaskEntities(cfg, appSlug, fetchImpl);
    if (!listRes.ok) {
      return { status: listRes.status, body: { ok: false, error: `Failed to inspect tasks: ${listRes.error}` } };
    }

    const normalized = listRes.items.map((r) => normalizeAggregatedTaskRow(r, { appSlug, appDomain }));
    const stats = {
      total: normalized.length,
      local: 0,
      workspace: 0,
      product: 0,
      sdpDisclosed: 0,
      synced: 0,
      pendingSdpConfig: 0,
      failed: 0,
    };
    for (const item of normalized) {
      const origin = item.data?.origin_layer;
      if (origin === 'sdp_disclosed') stats.sdpDisclosed += 1;
      else if (origin === 'product') stats.product += 1;
      else if (origin === 'workspace') stats.workspace += 1;
      else stats.local += 1;

      const syncStatus = item.data?.federation?.sdp_sync_status;
      if (syncStatus === 'synced') stats.synced += 1;
      else if (syncStatus === 'failed') stats.failed += 1;
      else if (origin !== 'sdp_disclosed') stats.pendingSdpConfig += 1;
    }

    return {
      status: 200,
      body: {
        ok: true,
        sdp: {
          configured: sdpCfg.configured,
          mode: sdpCfg.mode,
          target: sdpCfg.apiUrl || (sdpCfg.spokeUrl ? 'sdp-spoke' : null),
        },
        policy: 'backlog.aggregation_and_sdp_federation',
        stats,
      },
    };
  }

  if (upperMethod === 'POST') {
    const fedSecret = getHeader(headers, 'x-synolic-federation-secret');
    const secretAuthed = Boolean(sdpCfg.secret && fedSecret && timingSafeSecretEqual(fedSecret, sdpCfg.secret));

    let actor = 'sdp-federation';
    if (!secretAuthed) {
      const caller = await verifyHubCaller(headers, cfg, appSlug, appDomain, fetchImpl);
      if (!caller.ok) return { status: caller.status, body: { ok: false, error: caller.error } };
      if (!isAdmin(caller)) {
        return { status: 403, body: { ok: false, error: 'Admin access or valid federation secret required.' } };
      }
      actor = caller.email;
    }

    const input = body && typeof body === 'object' ? body : {};
    const action = String(input.action || 'sync_now').trim().toLowerCase();

    if (action === 'disclose') {
      const res = await discloseSdpTaskIntoCloudBaud({
        cfg,
        appSlug,
        appDomain,
        incomingTask: input.task || input,
        actor,
        fetchImpl,
      });
      return { status: res.status || (res.ok ? 200 : 400), body: res };
    }

    if (action === 'disclose_batch') {
      const tasks = Array.isArray(input.tasks) ? input.tasks : [];
      const summary = { created: 0, updated: 0, unchanged: 0, linked_origin: 0, skipped: 0, failed: 0 };
      const results = [];
      for (const task of tasks) {
        const res = await discloseSdpTaskIntoCloudBaud({
          cfg,
          appSlug,
          appDomain,
          incomingTask: task,
          actor,
          fetchImpl,
        });
        results.push({ ok: res.ok, action: res.action || null, reason: res.reason || null, error: res.error || null });
        if (!res.ok) {
          if (res.skipped) summary.skipped += 1;
          else summary.failed += 1;
        } else if (res.action && res.action in summary) {
          summary[res.action] += 1;
        }
      }
      return { status: 200, body: { ok: true, summary, results } };
    }

    if (action === 'bubble_pending' || action === 'pull_from_sdp' || action === 'sync_now') {
      const bubbled = { attempted: 0, synced: 0, pendingSdpConfig: 0, failed: 0, skipped: 0 };
      const pulled = { attempted: 0, created: 0, updated: 0, unchanged: 0, linked_origin: 0, skipped: 0, failed: 0, error: null };

      if (action === 'bubble_pending' || action === 'sync_now') {
        const listRes = await fetchCloudBaudTaskEntities(cfg, appSlug, fetchImpl);
        if (!listRes.ok) {
          return { status: listRes.status, body: { ok: false, error: `Failed to read tasks: ${listRes.error}` } };
        }
        for (const row of listRes.items) {
          const fed = row?.data?.federation || {};
          if (fed.origin === 'sdp_disclosed') {
            bubbled.skipped += 1;
            continue;
          }
          if (fed.sdp_sync_status === 'synced') continue;
          bubbled.attempted += 1;
          const res = await bubbleTaskToSdp({
            cfg,
            env,
            appSlug,
            appDomain,
            taskRow: row,
            actor,
            fetchImpl,
          });
          if (res.status === 'synced') bubbled.synced += 1;
          else if (res.status === 'pending_sdp_config') bubbled.pendingSdpConfig += 1;
          else if (res.skipped) bubbled.skipped += 1;
          else bubbled.failed += 1;
        }
      }

      if (action === 'pull_from_sdp' || action === 'sync_now') {
        const pullRes = await pullTasksFromSdp({ sdpCfg, fetchImpl });
        if (!pullRes.ok) {
          pulled.error = pullRes.error;
        } else {
          for (const task of pullRes.tasks) {
            pulled.attempted += 1;
            const dRes = await discloseSdpTaskIntoCloudBaud({
              cfg,
              appSlug,
              appDomain,
              incomingTask: task,
              actor,
              fetchImpl,
            });
            if (!dRes.ok) {
              if (dRes.skipped) pulled.skipped += 1;
              else pulled.failed += 1;
            } else if (dRes.action && dRes.action in pulled) {
              pulled[dRes.action] += 1;
            }
          }
        }
      }

      return {
        status: 200,
        body: {
          ok: true,
          sdp: {
            configured: sdpCfg.configured,
            mode: sdpCfg.mode,
          },
          bubbled,
          pulled,
        },
      };
    }

    return { status: 400, body: { ok: false, error: `Unknown federation action "${action}".` } };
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
  const result = await handleBacklogFederationRequest({
    method: req.method,
    headers: req.headers,
    body,
    env: process.env,
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};
