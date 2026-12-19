import { supabaseHub } from './supabase';
import { getViewAsHeaders } from './viewAs';
import { fileToBase64 } from './jdFileExtractor';

const ENTITY_CACHE_TTL_MS = 45_000;
const ENTITY_CACHE_MAX = 150;
const entityListCache = new Map();
const inflightEntityGets = new Map();
let entityCacheGeneration = 0;
let lastTokenFingerprint = '';
let entityCacheListenersAttached = false;

function getTokenFingerprint(token) {
  if (!token) return 'anon';
  return `${token.length}:${token.slice(-16)}`;
}

function serializeHeadersKey(hdrs) {
  if (!hdrs || typeof hdrs !== 'object') return '';
  return Object.keys(hdrs)
    .sort()
    .map((k) => `${k.toLowerCase()}=${String(hdrs[k] ?? '')}`)
    .join('&');
}

function buildEntityQueryParams(entityType, { slug, id, limit, ownerId, parentId, filters } = {}) {
  const params = new URLSearchParams({ entity_type: entityType });
  if (slug) params.set('slug', slug);
  if (id) params.set('id', id);
  if (limit) params.set('limit', String(limit));
  if (ownerId) params.set('owner_id', ownerId);
  if (parentId) params.set('parent_id', parentId);
  if (filters && typeof filters === 'object') {
    for (const [k, v] of Object.entries(filters)) {
      if (v !== undefined && v !== null && v !== '') params.set(`filter.${k}`, String(v));
    }
  }
  return params;
}

const RESERVED_COLLAB_SEGMENTS = new Set([
  'app', 'home', 'engineering', 'curriculum', 'finance', 'sales-marketing', 'operations',
  'settings', 'inbox', 'calendar', 'directory', 'people', 'teams', 'consulting', 'sites',
]);

function resolveWorkspaceHeader(explicitWs = null) {
  const cleanExplicit = String(explicitWs || '').trim().toLowerCase();
  if (cleanExplicit) return cleanExplicit;
  if (typeof window === 'undefined') return '';
  const p = String(window.location?.pathname || '');
  const applyMatch = p.match(/^\/apply\/([a-z0-9][a-z0-9_-]{1,63})(?:\/|$)/i);
  if (applyMatch) return applyMatch[1].toLowerCase();
  const collabMatch = p.match(/^\/collaboration\/([a-z0-9][a-z0-9_-]{1,63})(?:\/|$)/i);
  if (!collabMatch) return '';
  const seg = collabMatch[1].toLowerCase();
  return RESERVED_COLLAB_SEGMENTS.has(seg) ? '' : seg;
}

function buildEntityCacheKey(url, { publicRead, tokenFp, viewAsHeaders, workspaceSlug = '' }) {
  return `${url}|ws:${workspaceSlug || ''}|${publicRead ? 'pub' : `auth:${tokenFp}`}|${serializeHeadersKey(viewAsHeaders)}`;
}

export function invalidateSpokeEntitiesCache(entityType = null) {
  entityCacheGeneration += 1;
  if (!entityType) {
    entityListCache.clear();
    return;
  }
  const needle = `entity_type=${encodeURIComponent(String(entityType))}`;
  for (const key of entityListCache.keys()) {
    if (key.includes(needle)) {
      entityListCache.delete(key);
    }
  }
}

export function peekSpokeEntitiesCache(
  entityType,
  { slug, id, limit, publicRead = false, filters, ownerId, parentId } = {}
) {
  const params = buildEntityQueryParams(entityType, { slug, id, limit, ownerId, parentId, filters });
  const url = `/api/entities?${params.toString()}`;
  const viewAsHeaders = publicRead ? {} : getViewAsHeaders();
  const workspaceSlug = publicRead ? '' : resolveWorkspaceHeader(filters?.workspace_slug);
  const tokenFp = publicRead ? 'public' : lastTokenFingerprint || 'anon';
  const cacheKey = buildEntityCacheKey(url, { publicRead, tokenFp, viewAsHeaders, workspaceSlug });
  const cached = entityListCache.get(cacheKey);
  if (!cached) return null;
  if (Date.now() >= cached.expiresAt) {
    entityListCache.delete(cacheKey);
    return null;
  }
  return [...cached.items];
}

function ensureEntityCacheListeners() {
  if (entityCacheListenersAttached || typeof window === 'undefined') return;
  entityCacheListenersAttached = true;
  const clearAll = () => invalidateSpokeEntitiesCache();
  window.addEventListener('synolic:primitives-updated', clearAll);
  window.addEventListener('synolic:nav_updated', clearAll);
  if (typeof supabaseHub?.auth?.onAuthStateChange === 'function') {
    supabaseHub.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        lastTokenFingerprint = '';
        invalidateSpokeEntitiesCache();
      }
    });
  }
}

ensureEntityCacheListeners();

async function getBearerToken() {
  try {
    const { data: { session } } = await supabaseHub.auth.getSession();
    return session?.access_token || '';
  } catch {
    return '';
  }
}

export function normalizeSpokeEntity(row) {
  if (!row || typeof row !== 'object') return null;
  const data = row.data && typeof row.data === 'object' ? row.data : {};
  return {
    ...data,
    id: row.id,
    slug: row.slug,
    name: data.name ?? row.name ?? row.slug,
    entity_type: row.entity_type,
    parent_id: row.parent_id ?? data.parent_id ?? null,
    status: data.status ?? row.status ?? null,
    is_active: row.is_active !== false,
    created_at: data.created_at ?? row.created_at ?? null,
    updated_at: data.updated_at ?? row.updated_at ?? null,
    _raw: row,
  };
}

// filters: { field: value } -> data->>field = value (server-side). ownerId: admin-only "view as" for owner-scoped types.
export async function listSpokeEntities(
  entityType,
  { slug, id, limit, publicRead = false, filters, ownerId, parentId, forceRefresh = false } = {}
) {
  const token = publicRead ? '' : await getBearerToken();
  if (!token && !publicRead) return [];
  if (!publicRead) {
    lastTokenFingerprint = getTokenFingerprint(token);
  }

  const params = buildEntityQueryParams(entityType, { slug, id, limit, ownerId, parentId, filters });
  const url = `/api/entities?${params.toString()}`;
  const viewAsHeaders = publicRead ? {} : getViewAsHeaders();
  const workspaceSlug = publicRead ? '' : resolveWorkspaceHeader(filters?.workspace_slug);
  const tokenFp = publicRead ? 'public' : getTokenFingerprint(token);
  const cacheKey = buildEntityCacheKey(url, { publicRead, tokenFp, viewAsHeaders, workspaceSlug });

  if (!forceRefresh) {
    const cached = entityListCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return [...cached.items];
    }
    if (cached) entityListCache.delete(cacheKey);

    const inflight = inflightEntityGets.get(cacheKey);
    if (inflight) {
      const items = await inflight;
      return [...items];
    }
  }

  const startGeneration = entityCacheGeneration;
  const reqPromise = (async () => {
    const res = await fetch(url, {
      headers:
        !publicRead && token
          ? {
              Authorization: `Bearer ${token}`,
              ...viewAsHeaders,
              ...(workspaceSlug ? { 'X-Synolic-Workspace': workspaceSlug } : {}),
            }
          : {},
      credentials: 'omit',
      cache: 'no-store',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.ok === false) {
      throw new Error(json?.error || `Failed to list ${entityType} entities (HTTP ${res.status})`);
    }
    const normalized = (Array.isArray(json.items) ? json.items : []).map(normalizeSpokeEntity).filter(Boolean);
    if (startGeneration === entityCacheGeneration) {
      const now = Date.now();
      if (entityListCache.size >= ENTITY_CACHE_MAX) {
        for (const [k, v] of entityListCache.entries()) {
          if (now >= v.expiresAt) entityListCache.delete(k);
        }
        while (entityListCache.size >= ENTITY_CACHE_MAX) {
          const oldestKey = entityListCache.keys().next().value;
          if (oldestKey === undefined) break;
          entityListCache.delete(oldestKey);
        }
      }
      entityListCache.set(cacheKey, { items: normalized, expiresAt: now + ENTITY_CACHE_TTL_MS });
    }
    return normalized;
  })().finally(() => {
    if (inflightEntityGets.get(cacheKey) === reqPromise) {
      inflightEntityGets.delete(cacheKey);
    }
  });

  inflightEntityGets.set(cacheKey, reqPromise);
  const items = await reqPromise;
  return [...items];
}

export async function getSpokeEntity(entityType, { id, slug, publicRead = false } = {}) {
  const items = await listSpokeEntities(entityType, { id, slug, limit: 1, publicRead });
  return items[0] || null;
}

export async function saveSpokeEntity(entityType, record, { slug, name, parent_id, publicSubmission = false } = {}) {
  const token = await getBearerToken();
  if (!token && !publicSubmission) {
    throw new Error('Authentication required to save entity.');
  }

  const workspaceSlug = resolveWorkspaceHeader(record?.workspace_slug);
  const res = await fetch('/api/entities', {
    method: 'POST',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(workspaceSlug ? { 'X-Synolic-Workspace': workspaceSlug } : {}),
    },
    body: JSON.stringify({
      entity_type: entityType,
      slug,
      name,
      parent_id,
      publicSubmission,
      data: record || {},
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    throw new Error(json?.error || `Failed to save ${entityType} entity (HTTP ${res.status})`);
  }
  invalidateSpokeEntitiesCache(entityType);
  return normalizeSpokeEntity(json.item);
}

export async function updateSpokeEntity(id, entityType, updates) {
  const token = await getBearerToken();
  if (!token) throw new Error('Authentication required to update entity.');

  const workspaceSlug = resolveWorkspaceHeader(updates?.workspace_slug);
  const res = await fetch('/api/entities', {
    method: 'PATCH',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(workspaceSlug ? { 'X-Synolic-Workspace': workspaceSlug } : {}),
    },
    body: JSON.stringify({
      id,
      entity_type: entityType,
      action: 'update',
      data: updates || {},
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    throw new Error(json?.error || `Failed to update ${entityType} entity (HTTP ${res.status})`);
  }
  invalidateSpokeEntitiesCache(entityType);
  return normalizeSpokeEntity(json.item);
}

export async function archiveSpokeEntity(id, entityType) {
  const token = await getBearerToken();
  if (!token) throw new Error('Authentication required to archive entity.');

  const workspaceSlug = resolveWorkspaceHeader();
  const res = await fetch('/api/entities', {
    method: 'PATCH',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(workspaceSlug ? { 'X-Synolic-Workspace': workspaceSlug } : {}),
    },
    body: JSON.stringify({
      id,
      entity_type: entityType,
      action: 'archive',
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    throw new Error(json?.error || `Failed to archive ${entityType} entity (HTTP ${res.status})`);
  }
  invalidateSpokeEntitiesCache(entityType);
  return normalizeSpokeEntity(json.item);
}

export async function listSpokeEvents(eventType, { limit = 100 } = {}) {
  const token = await getBearerToken();
  if (!token) return [];

  const params = new URLSearchParams({ kind: 'events', limit: String(limit) });
  if (eventType) params.set('event_type', eventType);

  const res = await fetch(`/api/entities?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
    credentials: 'omit',
    cache: 'no-store',
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    throw new Error(json?.error || `Failed to list events (HTTP ${res.status})`);
  }
  return Array.isArray(json.items) ? json.items : [];
}

export async function appendSpokeEvent({ event_type, entity_type = 'event', entity_slug = null, entity_id = null, payload = {}, publicEvent = false } = {}) {
  const token = await getBearerToken();
  if (!token && !publicEvent) {
    throw new Error('Authentication required to append event.');
  }

  const workspaceSlug = resolveWorkspaceHeader(payload?.workspace_slug);
  const res = await fetch('/api/entities', {
    method: 'POST',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(workspaceSlug ? { 'X-Synolic-Workspace': workspaceSlug } : {}),
    },
    body: JSON.stringify({
      kind: 'event',
      event_type,
      entity_type,
      entity_slug,
      entity_id,
      payload,
      publicEvent,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    throw new Error(json?.error || `Failed to append event ${event_type}`);
  }
  return json;
}

export async function uploadJobDescriptionFile({
  entityId,
  roleSlug,
  file,
  extractedText = '',
  extractedHtml = '',
  sourceFormat = '',
  fontFamily = '',
  jobDescriptionUrl,
}) {
  const token = await getBearerToken();
  if (!token) {
    throw new Error('Authentication required to upload job description.');
  }
  if (!file) {
    throw new Error('No file selected.');
  }
  const base64 = await fileToBase64(file);
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), 30000);

  let res;
  try {
    res = await fetch('/api/entities', {
      method: 'POST',
      credentials: 'omit',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        kind: 'upload_jd',
        entity_id: entityId,
        role_slug: roleSlug,
        filename: file.name || 'job-description.pdf',
        content_type: file.type || 'application/octet-stream',
        content_base64: base64,
        extracted_text: extractedText,
        extracted_html: extractedHtml,
        source_format: sourceFormat,
        font_family: fontFamily,
        ...(jobDescriptionUrl !== undefined ? { job_description_url: jobDescriptionUrl } : {}),
      }),
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Upload timed out after 30 seconds. Please retry or check the server connection.');
    }
    throw err;
  } finally {
    clearTimeout(timerId);
  }

  const rawText = await res.text().catch(() => '');
  let json = {};
  try {
    json = rawText ? JSON.parse(rawText) : {};
  } catch {
    json = {};
  }
  if (!res.ok || json?.ok === false) {
    const errMsg = json?.error || rawText.slice(0, 200) || `HTTP ${res.status}`;
    if (res.status === 400 && /entity_type is required/i.test(errMsg)) {
      throw new Error('Upload API handler is out of date on the local dev server. Please refresh or restart `npm run dev:main`.');
    }
    throw new Error(`Failed to upload job description (HTTP ${res.status}): ${errMsg}`);
  }
  invalidateSpokeEntitiesCache('job_application');
  return {
    item: normalizeSpokeEntity(json.item),
    fileUrl: json.fileUrl,
    filename: json.filename,
  };
}
