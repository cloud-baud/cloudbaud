import { supabaseHub } from '@/shared/lib/supabase';
import { getViewAsHeaders } from '@/shared/lib/viewAs';

export const APP_SLUG = 'cloudbaud';
export const CLOUDBAUD_FINANCE_WORKSPACE_ID = '3b632c8c-849a-463f-88f6-1e9cceb050c9';

async function getBearerToken() {
  try {
    const { data: { session } } = await supabaseHub.auth.getSession();
    return session?.access_token || '';
  } catch {
    return '';
  }
}

export function normalizeFinanceEntity(row) {
  if (!row || typeof row !== 'object') return null;
  const data = row.data && typeof row.data === 'object' ? row.data : {};
  return {
    ...data,
    id: row.id,
    slug: row.slug,
    name: data.name ?? row.name ?? row.slug,
    entity_type: row.entity_type,
    parent_id: row.parent_id ?? data.parent_id ?? null,
    status: data.status ?? row.status ?? 'ACTIVE',
    is_active: row.is_active !== false,
    workspace_id: row.workspace_id ?? CLOUDBAUD_FINANCE_WORKSPACE_ID,
    created_at: data.created_at ?? row.created_at ?? null,
    updated_at: data.updated_at ?? row.updated_at ?? null,
    _raw: row,
  };
}

function buildFinanceQuery(entityType, { slug, id, filters, limit = 1000, includeGlobal = false } = {}) {
  const params = new URLSearchParams();
  if (!includeGlobal) {
    params.set('app_slug', `eq.${APP_SLUG}`);
    params.set('workspace_id', `eq.${CLOUDBAUD_FINANCE_WORKSPACE_ID}`);
  }
  if (entityType) params.set('entity_type', `eq.${entityType}`);
  params.set('is_active', 'eq.true');
  if (slug) params.set('slug', `eq.${slug}`);
  if (id) params.set('id', `eq.${id}`);
  if (limit) params.set('limit', String(limit));
  if (filters && typeof filters === 'object') {
    for (const [k, v] of Object.entries(filters)) {
      if (v !== undefined && v !== null && v !== '') {
        params.set(`data->>${k}`, `eq.${String(v)}`);
      }
    }
  }
  return params.toString();
}

export async function listFinanceEntities(
  entityType,
  { slug, id, filters, limit = 1000, includeGlobal = false } = {}
) {
  const token = await getBearerToken();
  if (!token) return [];
  const qs = buildFinanceQuery(entityType, { slug, id, filters, limit, includeGlobal });
  const viewAsHeaders = getViewAsHeaders();
  const res = await fetch(`/api/finance/entities?${qs}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      ...viewAsHeaders,
    },
    credentials: 'omit',
    cache: 'no-store',
  });
  if (!res.ok) return [];
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) ? rows.map(normalizeFinanceEntity).filter(Boolean) : [];
}

export async function saveFinanceEntity(
  entityType,
  data = {},
  { slug, name, status = 'ACTIVE', parentId } = {}
) {
  const token = await getBearerToken();
  if (!token) throw new Error('Not authenticated');
  if (!entityType || !slug) throw new Error('entityType and slug are required');

  const viewAsHeaders = getViewAsHeaders();
  const authHeaders = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
    ...viewAsHeaders,
  };

  // Look up existing row scoped to (app_slug, workspace_id, entity_type, slug)
  const lookupQs = new URLSearchParams({
    app_slug: `eq.${APP_SLUG}`,
    workspace_id: `eq.${CLOUDBAUD_FINANCE_WORKSPACE_ID}`,
    entity_type: `eq.${entityType}`,
    slug: `eq.${slug}`,
    select: 'id,slug,name,parent_id,status,is_active',
    limit: '1',
  }).toString();

  const existingRes = await fetch(`/api/finance/entities?${lookupQs}`, {
    headers: { Authorization: `Bearer ${token}`, ...viewAsHeaders },
    credentials: 'omit',
    cache: 'no-store',
  });
  const existingRows = existingRes.ok ? await existingRes.json().catch(() => []) : [];
  const existing = Array.isArray(existingRows) ? existingRows[0] || null : null;

  const nowIso = new Date().toISOString();
  const cleanName = name || data?.name || existing?.name || slug;

  if (existing?.id) {
    const patchBody = {
      name: cleanName,
      status,
      is_active: true,
      ...(parentId !== undefined ? { parent_id: parentId } : {}),
      data,
      updated_at: nowIso,
    };
    const res = await fetch(`/api/finance/entities?id=eq.${encodeURIComponent(existing.id)}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify(patchBody),
      credentials: 'omit',
    });
    const rows = await res.json().catch(() => []);
    if (!res.ok) {
      throw new Error(rows?.message || `Finance entity update failed (HTTP ${res.status})`);
    }
    const saved = Array.isArray(rows) ? rows[0] : rows;
    return normalizeFinanceEntity(saved);
  }

  const insertBody = {
    app_slug: APP_SLUG,
    workspace_id: CLOUDBAUD_FINANCE_WORKSPACE_ID,
    entity_type: entityType,
    slug,
    name: cleanName,
    parent_id: parentId ?? null,
    status,
    is_active: true,
    version: '1.0',
    data,
  };

  const res = await fetch('/api/finance/entities', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify(insertBody),
    credentials: 'omit',
  });
  const rows = await res.json().catch(() => []);
  if (!res.ok) {
    throw new Error(rows?.message || `Finance entity create failed (HTTP ${res.status})`);
  }
  const saved = Array.isArray(rows) ? rows[0] : rows;
  return normalizeFinanceEntity(saved);
}

export async function patchFinanceEntityData(id, patch = {}) {
  const token = await getBearerToken();
  if (!token) throw new Error('Not authenticated');
  if (!id) throw new Error('Entity id is required');
  const viewAsHeaders = getViewAsHeaders();

  const existingRes = await fetch(
    `/api/finance/entities?id=eq.${encodeURIComponent(id)}&select=id,data&limit=1`,
    {
      headers: { Authorization: `Bearer ${token}`, ...viewAsHeaders },
      credentials: 'omit',
      cache: 'no-store',
    }
  );
  const existingRows = existingRes.ok ? await existingRes.json().catch(() => []) : [];
  const existing = Array.isArray(existingRows) ? existingRows[0] || null : null;
  const mergedData = {
    ...(existing?.data && typeof existing.data === 'object' ? existing.data : {}),
    ...patch,
    updated_at: new Date().toISOString(),
  };

  const res = await fetch(`/api/finance/entities?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...viewAsHeaders,
    },
    body: JSON.stringify({
      data: mergedData,
      updated_at: new Date().toISOString(),
    }),
    credentials: 'omit',
  });
  const rows = await res.json().catch(() => []);
  if (!res.ok) {
    throw new Error(rows?.message || `Finance entity patch failed (HTTP ${res.status})`);
  }
  const saved = Array.isArray(rows) ? rows[0] : rows;
  return normalizeFinanceEntity(saved);
}

export async function archiveFinanceEntity(id) {
  const token = await getBearerToken();
  if (!token) throw new Error('Not authenticated');
  if (!id) throw new Error('Entity id is required');
  const viewAsHeaders = getViewAsHeaders();
  const res = await fetch(`/api/finance/entities?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...viewAsHeaders,
    },
    body: JSON.stringify({
      is_active: false,
      status: 'ARCHIVED',
      updated_at: new Date().toISOString(),
    }),
    credentials: 'omit',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.message || `Finance entity archive failed (HTTP ${res.status})`);
  }
  return true;
}
