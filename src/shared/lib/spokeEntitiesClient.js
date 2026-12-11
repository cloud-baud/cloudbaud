import { supabaseHub } from './supabase';
import { getViewAsHeaders } from './viewAs';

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
export async function listSpokeEntities(entityType, { slug, id, limit, publicRead = false, filters, ownerId, parentId } = {}) {
  const token = await getBearerToken();
  if (!token && !publicRead) return [];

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

  const res = await fetch(`/api/entities?${params.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}`, ...getViewAsHeaders() } : {},
    credentials: 'omit',
    cache: 'no-store',
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    throw new Error(json?.error || `Failed to list ${entityType} entities (HTTP ${res.status})`);
  }
  return (Array.isArray(json.items) ? json.items : []).map(normalizeSpokeEntity).filter(Boolean);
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

  const res = await fetch('/api/entities', {
    method: 'POST',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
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
  return normalizeSpokeEntity(json.item);
}

export async function updateSpokeEntity(id, entityType, updates) {
  const token = await getBearerToken();
  if (!token) throw new Error('Authentication required to update entity.');

  const res = await fetch('/api/entities', {
    method: 'PATCH',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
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
  return normalizeSpokeEntity(json.item);
}

export async function archiveSpokeEntity(id, entityType) {
  const token = await getBearerToken();
  if (!token) throw new Error('Authentication required to archive entity.');

  const res = await fetch('/api/entities', {
    method: 'PATCH',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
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

  const res = await fetch('/api/entities', {
    method: 'POST',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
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
