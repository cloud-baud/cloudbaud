/* global process */
// Shared Daily Plate ("What's on my plate") engine for CloudBaud.
// Policies: only_four_primitives, canonical_plural_primitives, db.no_public_schema,
// preserve_existing_content, events.immutable_append_only, idempotency_must_be_synolic_level,
// data.strict_entity_type_schema_validation, security.never_read_env_secrets_in_ide.

import crypto from 'crypto';
import dns from 'dns';
import { validateEntityWrite } from 'synolic.core/schemas';
import {
  TASK_ENTITY_TYPE_LIST,
  normalizeAggregatedTaskRow,
  normalizeTaskStatus,
} from './backlog-federation.js';

try {
  dns.setDefaultResultOrder('ipv4first');
} catch {
  // Ignore on runtimes where setDefaultResultOrder is unavailable.
}

export const DEFAULT_PLATE_TIMEZONE = 'America/Los_Angeles';
export const DEFAULT_PLATE_SCHEDULE_LABEL = 'Daily at 5:00 AM PT';
export const DAILY_PLATE_ENTITY_TYPE = 'daily_plate';
export const DAILY_PLATE_LATEST_SLUG = 'latest';
export const DAILY_PLATE_LATEST_NAME = "What's on my plate";

export function resolvePlateEnv(env = process.env) {
  return {
    appSlug: String(env.APP_SLUG || env.VITE_APP_SLUG || 'cloudbaud').trim().toLowerCase(),
    appDomain: String(env.APP_DOMAIN || env.VITE_APP_DOMAIN || 'cloudbaud.com').trim().toLowerCase(),
    hubUrl: String(env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || env.VITE_SUPABASE_HUB_URL || '')
      .trim()
      .replace(/\/$/, ''),
    hubKey: String(
      env.VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY || env.VITE_SUPABASE_HUB_PUBLISHABLE_KEY || ''
    ).trim(),
    hubServiceKey: String(
      env.CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY || env.SUPABASE_HUB_SERVICE_ROLE_KEY || ''
    ).trim(),
    spokeUrl: String(env.CLOUDBAUD_SUPABASE_SPOKE_URL || '')
      .trim()
      .replace(/\/$/, ''),
    spokeKey: String(env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY || '').trim(),
  };
}

function isThreePartJwt(key) {
  const k = String(key || '').trim();
  return k.startsWith('eyJ') && k.split('.').length === 3;
}

export function buildPostgrestHeaders(
  key,
  { schema = 'saas', write = false, prefer = 'return=representation' } = {}
) {
  const cleanKey = String(key || '').trim();
  const headers = {
    apikey: cleanKey,
    'Accept-Profile': schema,
  };
  if (isThreePartJwt(cleanKey)) {
    headers.Authorization = `Bearer ${cleanKey}`;
  }
  if (write) {
    headers['Content-Profile'] = schema;
    headers['Content-Type'] = 'application/json';
    headers.Prefer = prefer;
  }
  return headers;
}

export function getLocalDateIso(date = new Date(), timeZone = DEFAULT_PLATE_TIMEZONE) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function addCalendarDaysIso(dateIso, days) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateIso || ''));
  if (!m) return dateIso;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(days)));
  return dt.toISOString().slice(0, 10);
}

export function extractDueDateIso(data, timeZone = DEFAULT_PLATE_TIMEZONE) {
  if (!data || typeof data !== 'object') return null;
  const candidates = [
    data.due_date,
    data.target_date,
    data.deadline,
    data.due_at,
    data.end_date,
    data.scheduled_date,
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const str = String(raw).trim();
    if (!str) continue;
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const datePrefix = /^(\d{4}-\d{2}-\d{2})T00:00:00/.exec(str);
    if (datePrefix) return datePrefix[1];
    const parsed = new Date(str);
    if (!Number.isNaN(parsed.getTime())) {
      return getLocalDateIso(parsed, timeZone);
    }
  }
  return null;
}

export function classifyDueBucket(dueIso, todayIso) {
  if (!dueIso || !todayIso) return 'none';
  if (dueIso < todayIso) return 'overdue';
  if (dueIso === todayIso) return 'today';
  const soonLimit = addCalendarDaysIso(todayIso, 3);
  if (dueIso <= soonLimit) return 'soon';
  return 'none';
}

export function priorityRank(priority) {
  const p = String(priority || '').trim().toUpperCase();
  if (p === 'P0') return 0;
  if (p === 'P1') return 1;
  if (p === 'P2') return 2;
  if (p === 'P3') return 3;
  return 4;
}

function cleanTaskTitleAndSource(rawTitle, { sourceWorkspaceName = null, sourceAppName = null, sourceAppSlug = null } = {}) {
  const original = String(rawTitle || '').trim();
  let title = original;
  let bracketTag = null;
  const bracketMatch = original.match(/^\[([^\]]+)\]\s*(.+)$/);
  if (bracketMatch) {
    bracketTag = String(bracketMatch[1] || '').trim();
    title = String(bracketMatch[2] || '').trim();
    if (bracketTag) {
      const escTag = bracketTag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const compactTag = bracketTag.replace(/\s+/g, '\\s*');
      const repeatRe = new RegExp(`^(?:${escTag}|${compactTag})\\s*[:\\-–—]\\s*`, 'i');
      if (repeatRe.test(title)) {
        title = title.replace(repeatRe, '').trim();
      }
    }
  }
  const cleanSlug = String(sourceAppSlug || '').trim().toLowerCase();
  const fallbackAppLabel =
    cleanSlug && cleanSlug !== 'cloudbaud' ? sourceAppName || cleanSlug : 'CloudBaud';
  return {
    title: title || original || 'Untitled Task',
    sourceTag: bracketTag || sourceWorkspaceName || fallbackAppLabel,
  };
}

export function buildTaskHref(normalizedRow) {
  const wsSlug = String(normalizedRow?.data?.source_workspace_slug || '').trim().toLowerCase();
  if (wsSlug) {
    return `/collaboration/${wsSlug}/engineering/backlog`;
  }
  return '/collaboration/home/tasks?assignee=me';
}

function sha256Prefix32(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex').slice(0, 32);
}

function dueBucketSortRank(bucket) {
  if (bucket === 'overdue') return 0;
  if (bucket === 'today') return 1;
  if (bucket === 'soon') return 2;
  return 3;
}

function comparePlateItems(a, b) {
  const aBlocked = a.item_status === 'blocked' ? 0 : 1;
  const bBlocked = b.item_status === 'blocked' ? 0 : 1;
  if (aBlocked !== bBlocked) return aBlocked - bBlocked;

  const aOverdue = a.due_bucket === 'overdue' ? 0 : 1;
  const bOverdue = b.due_bucket === 'overdue' ? 0 : 1;
  if (aOverdue !== bOverdue) return aOverdue - bOverdue;
  if (aOverdue === 0 && a.due_date !== b.due_date) {
    return String(a.due_date || '').localeCompare(String(b.due_date || ''));
  }

  const aToday = a.due_bucket === 'today' ? 0 : 1;
  const bToday = b.due_bucket === 'today' ? 0 : 1;
  if (aToday !== bToday) return aToday - bToday;

  const aPrio = priorityRank(a.priority);
  const bPrio = priorityRank(b.priority);
  if (aPrio !== bPrio) return aPrio - bPrio;

  const aSoon = dueBucketSortRank(a.due_bucket);
  const bSoon = dueBucketSortRank(b.due_bucket);
  if (aSoon !== bSoon) return aSoon - bSoon;
  if (a.due_bucket === 'soon' && a.due_date !== b.due_date) {
    return String(a.due_date || '').localeCompare(String(b.due_date || ''));
  }

  const aInProg = a.item_status === 'in_progress' ? 0 : 1;
  const bInProg = b.item_status === 'in_progress' ? 0 : 1;
  if (aInProg !== bInProg) return aInProg - bInProg;

  const aTs = Date.parse(a.updated_at || a.created_at || '') || 0;
  const bTs = Date.parse(b.updated_at || b.created_at || '') || 0;
  return bTs - aTs;
}

export async function computeDailyPlateSnapshot({
  env = process.env,
  generatedBy = 'windows-task-scheduler',
  timeZone = DEFAULT_PLATE_TIMEZONE,
  allowedWorkspaceSlugs = null,
  allowedAppSlugs = null,
  fetchImpl = fetch,
} = {}) {
  const cfg = resolvePlateEnv(env);
  if (!cfg.spokeUrl || !cfg.spokeKey) {
    throw new Error('Spoke URL or service role key is not configured.');
  }

  const scopedWsSet = Array.isArray(allowedWorkspaceSlugs)
    ? new Set(allowedWorkspaceSlugs.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean))
    : null;
  const scopedAppSet = Array.isArray(allowedAppSlugs)
    ? new Set(allowedAppSlugs.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean))
    : null;

  const [wsRes, hubMetaRows] = await Promise.all([
    fetchImpl(
      `${cfg.spokeUrl}/rest/v1/entities?select=id,slug,name,data&app_slug=eq.${encodeURIComponent(cfg.appSlug)}&entity_type=eq.workspace&is_active=eq.true&order=name.asc&limit=200`,
      { headers: buildPostgrestHeaders(cfg.spokeKey, { schema: 'saas' }) }
    ),
    cfg.hubUrl && cfg.hubServiceKey
      ? fetchImpl(
          `${cfg.hubUrl}/rest/v1/entities?select=app_slug,entity_type,slug,name,data&entity_type=in.(app,workspace)&is_active=eq.true&limit=200`,
          { headers: buildPostgrestHeaders(cfg.hubServiceKey, { schema: 'udm' }) }
        )
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => [])
      : Promise.resolve([]),
  ]);

  if (!wsRes.ok) {
    const txt = await wsRes.text().catch(() => '');
    throw new Error(`Failed to fetch workspaces (HTTP ${wsRes.status}): ${txt.slice(0, 160)}`);
  }

  const rawWorkspaces = (await wsRes.json()) || [];
  const workspaceNameBySlug = new Map();
  const appNameBySlug = new Map([[cfg.appSlug, cfg.appSlug === 'cloudbaud' ? 'CloudBaud' : cfg.appSlug]]);
  const appDomainBySlug = new Map([[cfg.appSlug, cfg.appDomain]]);
  const productWorkspaceSlugs = new Set();
  const discoveredApps = new Set([cfg.appSlug]);

  for (const hRow of Array.isArray(hubMetaRows) ? hubMetaRows : []) {
    const hSlug = String(hRow?.slug || '').trim().toLowerCase();
    if (!hSlug) continue;
    if (hRow.entity_type === 'app') {
      if (hRow.name) appNameBySlug.set(hSlug, hRow.name);
      const dom = String(hRow.data?.domain || hRow.data?.target_domain || '').trim().toLowerCase();
      if (dom) appDomainBySlug.set(hSlug, dom);
    }
  }

  for (const ws of rawWorkspaces) {
    const wsSlug = String(ws?.slug || '').trim().toLowerCase();
    if (!wsSlug) continue;
    if (scopedWsSet && !scopedWsSet.has(wsSlug)) continue;
    workspaceNameBySlug.set(wsSlug, ws.name || wsSlug);

    const targetApp = String(ws.data?.target_app_slug || '').trim().toLowerCase();
    const targetDom = String(ws.data?.target_domain || '').trim().toLowerCase();
    const navMode = String(ws.data?.nav_mode || '').trim().toLowerCase();
    const wsKind = String(ws.data?.workspace_kind || '').trim().toLowerCase();
    if ((navMode === 'isolated' || navMode === 'app_owned') && wsKind !== 'cross_app') {
      productWorkspaceSlugs.add(wsSlug);
    }
    if (targetApp && (!scopedAppSet || scopedAppSet.has(targetApp))) {
      discoveredApps.add(targetApp);
      if (!appNameBySlug.has(targetApp) && ws.name) {
        appNameBySlug.set(targetApp, ws.name.replace(/\s+Workspace$/i, '').trim() || ws.name);
      }
      if (targetDom && !appDomainBySlug.has(targetApp)) {
        appDomainBySlug.set(targetApp, targetDom);
      }
    }
  }

  const queryApps = scopedAppSet
    ? [...new Set([...discoveredApps].filter((a) => a === cfg.appSlug || scopedAppSet.has(a)))]
    : [...discoveredApps];
  const validQueryApps = queryApps.filter((s) => /^[a-z0-9][a-z0-9_-]{1,63}$/i.test(s));
  const appFilter =
    validQueryApps.length === 1
      ? `app_slug=eq.${encodeURIComponent(validQueryApps[0])}`
      : `app_slug=in.(${validQueryApps.map((s) => encodeURIComponent(s)).join(',')})`;
  const typesFilter = `(${TASK_ENTITY_TYPE_LIST.join(',')})`;

  const taskRes = await fetchImpl(
    `${cfg.spokeUrl}/rest/v1/entities?select=id,app_slug,entity_type,slug,name,parent_id,status,is_active,data,created_at,updated_at&${appFilter}&entity_type=in.${encodeURIComponent(typesFilter)}&is_active=eq.true&order=updated_at.desc&limit=2000`,
    { headers: buildPostgrestHeaders(cfg.spokeKey, { schema: 'saas' }) }
  );
  if (!taskRes.ok) {
    const txt = await taskRes.text().catch(() => '');
    throw new Error(`Failed to fetch tasks (HTTP ${taskRes.status}): ${txt.slice(0, 160)}`);
  }
  const rawTasks = (await taskRes.json()) || [];

  const normalized = rawTasks.map((row) =>
    normalizeAggregatedTaskRow(row, {
      appSlug: cfg.appSlug,
      appDomain: cfg.appDomain,
      workspaceNameBySlug,
      appNameBySlug,
      appDomainBySlug,
      productWorkspaceSlugs,
    })
  );

  const dedupByKey = new Map();
  for (const row of normalized) {
    const key = row.data?.canonical_task_key || `${row.app_slug}|${row.entity_type}|${row.id}`;
    const existing = dedupByKey.get(key);
    if (!existing) {
      dedupByKey.set(key, row);
    } else if (
      existing.data?.origin_layer === 'sdp_disclosed' &&
      row.data?.origin_layer !== 'sdp_disclosed'
    ) {
      dedupByKey.set(key, row);
    }
  }

  const now = new Date();
  const plateDate = getLocalDateIso(now, timeZone);

  const openItems = [];
  for (const row of dedupByKey.values()) {
    const rd = row.data || {};
    const wsSlug = String(rd.source_workspace_slug || '').trim().toLowerCase() || null;
    if (scopedWsSet) {
      if (rd.origin_layer === 'sdp_disclosed') continue;
      if (!wsSlug || !scopedWsSet.has(wsSlug)) continue;
    }

    const itemStatus = normalizeTaskStatus(rd.item_status || rd.status || row.status);
    if (itemStatus === 'done') continue;

    const dueDate = extractDueDateIso(rd, timeZone);
    const dueBucket = classifyDueBucket(dueDate, plateDate);
    const priority = String(rd.priority || 'P2').toUpperCase();
    const cleaned = cleanTaskTitleAndSource(rd.title || row.name || row.slug || 'Untitled Task', {
      sourceWorkspaceName: rd.source_workspace_name ? String(rd.source_workspace_name) : null,
      sourceAppName: rd.source_app_name ? String(rd.source_app_name) : null,
      sourceAppSlug: rd.source_app_slug || row.app_slug || cfg.appSlug,
    });

    openItems.push({
      id: row.id,
      slug: row.slug,
      entity_type: row.entity_type,
      title: cleaned.title,
      priority,
      item_status: itemStatus,
      item_type: String(rd.item_type || 'Task'),
      due_date: dueDate,
      due_bucket: dueBucket,
      assignee: rd.assignee ? String(rd.assignee) : null,
      source_app_slug: String(rd.source_app_slug || row.app_slug || cfg.appSlug),
      source_app_name: String(rd.source_app_name || rd.source_app_slug || cfg.appSlug),
      source_workspace_slug: wsSlug,
      source_workspace_name: rd.source_workspace_name ? String(rd.source_workspace_name) : cleaned.sourceTag,
      origin_layer: String(rd.origin_layer || 'local'),
      canonical_task_key: String(rd.canonical_task_key || ''),
      href: buildTaskHref(row),
      updated_at: row.updated_at || null,
      created_at: row.created_at || null,
    });
  }

  const sortedOpen = [...openItems].sort(comparePlateItems);

  const blocked = sortedOpen.filter((i) => i.item_status === 'blocked');
  const overdueItems = sortedOpen.filter((i) => i.due_bucket === 'overdue');
  const dueTodayItems = sortedOpen.filter((i) => i.due_bucket === 'today');
  const dueSoonItems = sortedOpen.filter((i) => i.due_bucket === 'soon');
  const overdueAndDueToday = sortedOpen.filter(
    (i) => i.due_bucket === 'overdue' || i.due_bucket === 'today'
  );
  const highPriority = sortedOpen.filter((i) => i.priority === 'P0' || i.priority === 'P1');
  const inProgress = sortedOpen.filter((i) => i.item_status === 'in_progress');
  const readyCount = sortedOpen.filter((i) => i.item_status === 'ready').length;

  const highlightedIds = new Set([
    ...blocked.map((i) => i.id),
    ...overdueAndDueToday.map((i) => i.id),
    ...highPriority.map((i) => i.id),
    ...inProgress.map((i) => i.id),
  ]);
  const upNext = sortedOpen.filter((i) => !highlightedIds.has(i.id));

  const workspaceSet = new Set(sortedOpen.map((i) => i.source_workspace_slug).filter(Boolean));
  const appSet = new Set(sortedOpen.map((i) => i.source_app_slug).filter(Boolean));

  return {
    kind: DAILY_PLATE_ENTITY_TYPE,
    plate_date: plateDate,
    timezone: timeZone,
    schedule_label: DEFAULT_PLATE_SCHEDULE_LABEL,
    generated_at: now.toISOString(),
    generated_by: String(generatedBy || 'windows-task-scheduler'),
    summary: {
      total_open: sortedOpen.length,
      blocked: blocked.length,
      overdue: overdueItems.length,
      due_today: dueTodayItems.length,
      due_soon: dueSoonItems.length,
      high_priority: highPriority.length,
      in_progress: inProgress.length,
      ready: readyCount,
      workspaces_count: workspaceSet.size,
      apps_count: appSet.size,
    },
    sections: {
      blocked: blocked.slice(0, 20),
      overdue_and_due_today: overdueAndDueToday.slice(0, 20),
      high_priority: highPriority.slice(0, 25),
      in_progress: inProgress.slice(0, 25),
      up_next: upNext.slice(0, 20),
    },
    items: sortedOpen.slice(0, 60),
  };
}

async function upsertPlateEntity({ cfg, slug, name, data, nowIso, fetchImpl = fetch }) {
  const findRes = await fetchImpl(
    `${cfg.spokeUrl}/rest/v1/entities?select=id,slug,entity_type,name,data&app_slug=eq.${encodeURIComponent(cfg.appSlug)}&entity_type=eq.${encodeURIComponent(DAILY_PLATE_ENTITY_TYPE)}&slug=eq.${encodeURIComponent(slug)}&limit=1`,
    { headers: buildPostgrestHeaders(cfg.spokeKey, { schema: 'saas' }) }
  );
  if (!findRes.ok) {
    const txt = await findRes.text().catch(() => '');
    throw new Error(`Lookup daily_plate "${slug}" failed (HTTP ${findRes.status}): ${txt.slice(0, 160)}`);
  }
  const existing = ((await findRes.json()) || [])[0] || null;

  if (existing?.id) {
    const patchRes = await fetchImpl(
      `${cfg.spokeUrl}/rest/v1/entities?id=eq.${encodeURIComponent(existing.id)}&app_slug=eq.${encodeURIComponent(cfg.appSlug)}`,
      {
        method: 'PATCH',
        headers: buildPostgrestHeaders(cfg.spokeKey, { schema: 'saas', write: true }),
        body: JSON.stringify({
          name,
          status: 'ACTIVE',
          is_active: true,
          data,
          updated_at: nowIso,
        }),
      }
    );
    if (!patchRes.ok) {
      const txt = await patchRes.text().catch(() => '');
      throw new Error(`Update daily_plate "${slug}" failed (HTTP ${patchRes.status}): ${txt.slice(0, 160)}`);
    }
    const rows = (await patchRes.json().catch(() => [])) || [];
    return rows[0] || existing;
  }

  const postRes = await fetchImpl(`${cfg.spokeUrl}/rest/v1/entities`, {
    method: 'POST',
    headers: buildPostgrestHeaders(cfg.spokeKey, { schema: 'saas', write: true }),
    body: JSON.stringify({
      app_slug: cfg.appSlug,
      entity_type: DAILY_PLATE_ENTITY_TYPE,
      slug,
      name,
      status: 'ACTIVE',
      is_active: true,
      data,
    }),
  });
  if (!postRes.ok) {
    const txt = await postRes.text().catch(() => '');
    throw new Error(`Insert daily_plate "${slug}" failed (HTTP ${postRes.status}): ${txt.slice(0, 160)}`);
  }
  const rows = (await postRes.json().catch(() => [])) || [];
  return rows[0] || null;
}

export async function persistDailyPlateSnapshot({
  env = process.env,
  snapshot,
  actor = 'windows-task-scheduler',
  fetchImpl = fetch,
} = {}) {
  const cfg = resolvePlateEnv(env);
  if (!cfg.spokeUrl || !cfg.spokeKey) {
    throw new Error('Spoke URL or service role key is not configured.');
  }

  const validation = validateEntityWrite(DAILY_PLATE_ENTITY_TYPE, snapshot, { operation: 'update' });
  if (!validation.ok) {
    throw new Error(`daily_plate schema validation failed: ${validation.error}`);
  }

  const nowIso = new Date().toISOString();
  const latestRow = await upsertPlateEntity({
    cfg,
    slug: DAILY_PLATE_LATEST_SLUG,
    name: DAILY_PLATE_LATEST_NAME,
    data: snapshot,
    nowIso,
    fetchImpl,
  });

  const archiveSlug = `plate-${snapshot.plate_date}`;
  await upsertPlateEntity({
    cfg,
    slug: archiveSlug,
    name: `Daily Plate ${snapshot.plate_date}`,
    data: snapshot,
    nowIso,
    fetchImpl,
  });

  const runId = nowIso.replace(/[:.]/g, '-');
  const operationKey = sha256Prefix32(
    `synolic|operation|v1|${cfg.appDomain}|daily_plate|refresh|${snapshot.plate_date}`
  );
  const attemptKey = sha256Prefix32(`synolic|attempt|v1|${runId}|${operationKey}|1`);
  const eventKey = sha256Prefix32(`synolic|event|v1|${runId}|${operationKey}|daily_plate.refreshed|1`);

  await fetchImpl(`${cfg.spokeUrl}/rest/v1/events`, {
    method: 'POST',
    headers: buildPostgrestHeaders(cfg.spokeKey, {
      schema: 'saas',
      write: true,
      prefer: 'return=minimal',
    }),
    body: JSON.stringify({
      app_slug: cfg.appSlug,
      entity_id: latestRow?.id || null,
      entity_type: DAILY_PLATE_ENTITY_TYPE,
      entity_slug: DAILY_PLATE_LATEST_SLUG,
      event_type: 'daily_plate.refreshed',
      actor: String(actor || 'windows-task-scheduler'),
      payload: {
        kind: 'daily_plate_refresh',
        app_domain: cfg.appDomain,
        plate_date: snapshot.plate_date,
        timezone: snapshot.timezone,
        generated_by: snapshot.generated_by,
        summary: snapshot.summary,
        operation_key: operationKey,
        attempt_key: attemptKey,
        event_key: eventKey,
        timestamp: nowIso,
      },
    }),
  }).catch(() => {});

  return { ok: true, entity: latestRow, snapshot };
}

export async function readLatestDailyPlate({ env = process.env, fetchImpl = fetch } = {}) {
  const cfg = resolvePlateEnv(env);
  if (!cfg.spokeUrl || !cfg.spokeKey) {
    throw new Error('Spoke URL or service role key is not configured.');
  }
  const res = await fetchImpl(
    `${cfg.spokeUrl}/rest/v1/entities?select=id,slug,name,data,updated_at,created_at&app_slug=eq.${encodeURIComponent(cfg.appSlug)}&entity_type=eq.${encodeURIComponent(DAILY_PLATE_ENTITY_TYPE)}&slug=eq.${encodeURIComponent(DAILY_PLATE_LATEST_SLUG)}&is_active=eq.true&limit=1`,
    { headers: buildPostgrestHeaders(cfg.spokeKey, { schema: 'saas' }) }
  );
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Read daily_plate failed (HTTP ${res.status}): ${txt.slice(0, 160)}`);
  }
  const rows = (await res.json()) || [];
  return rows[0]?.data || null;
}

export async function refreshDailyPlate({
  env = process.env,
  generatedBy = 'windows-task-scheduler',
  actor = 'windows-task-scheduler',
  timeZone = DEFAULT_PLATE_TIMEZONE,
  fetchImpl = fetch,
} = {}) {
  const snapshot = await computeDailyPlateSnapshot({
    env,
    generatedBy,
    timeZone,
    fetchImpl,
  });
  return persistDailyPlateSnapshot({
    env,
    snapshot,
    actor,
    fetchImpl,
  });
}
