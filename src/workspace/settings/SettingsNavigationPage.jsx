import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, ArrowDown, ArrowUp, Check, Edit2, GripVertical, Plus, RefreshCw, X } from 'lucide-react';
import {
  computeDropPlacement,
  endNavDrag,
  readNavDragFromDrop,
  startNavDrag,
} from 'synolic.core/blueprints';
import {
  applyReorderedRanksToNavList,
  computeReorderedSiblings,
  readAllNavItems,
  reorderNavItems,
  softArchiveNavItem,
  upsertNavItem,
} from '@/shared/lib/synolicPrimitives';
import { supabaseHub } from '@/shared/lib/supabase';
import { getViewAsHeaders } from '@/shared/lib/viewAs';

const LEVEL_OPTIONS = [1, 2, 3, 4];

function formatNowWithZone() {
  try {
    return new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'short',
    });
  } catch {
    return new Date().toISOString();
  }
}

export default function SettingsNavigationPage({
  scopeFilter = 'All Menus',
  isAdmin = true,
  workspaceSlug = null,
  isViewAsReadOnly = false,
}) {
  const [items, setItems] = useState([]);
  const [userOverrides, setUserOverrides] = useState({});
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [levelFilter, setLevelFilter] = useState('all');
  const [notice, setNotice] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const dragRowMetaRef = useRef(null);
  const [draggingRowId, setDraggingRowId] = useState(null);
  const [dropTargetRow, setDropTargetRow] = useState(null);

  const [formState, setFormState] = useState({
    label: '',
    slug: '',
    landing_page: '',
    level: 2,
    parent_id: '',
    sort_order: 10,
    rolesText: 'app_admin, sys_admin, client_admin, architect',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      if (isAdmin) {
        const data = await readAllNavItems({ includeAll: true });
        setItems(data);
        setUserOverrides({});
      } else {
        const { data: sessionData } = await supabaseHub.auth.getSession();
        const token = sessionData?.session?.access_token || '';
        const qs = new URLSearchParams({ includeUserHidden: '1' });
        if (workspaceSlug) qs.set('workspace', workspaceSlug);
        const res = await fetch(`/api/nav?${qs.toString()}`, {
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...getViewAsHeaders(),
          },
          cache: 'no-store',
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json?.ok === false) {
          throw new Error(json?.error || `HTTP ${res.status}`);
        }
        const rows = (Array.isArray(json?.items) ? json.items : []).map((r) => ({
          id: r.id,
          slug: r.slug,
          name: r.name,
          ...(r.data || {}),
          label: r.data?.label || r.name || r.slug,
        }));
        setItems(rows);
        setUserOverrides(json?.userNavPrefs?.overrides || {});
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to load navigation primitives from Spoke saas.entities');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, workspaceSlug]);

  const persistUserOverrides = useCallback(
    async (nextOverrides, action = 'save_user_prefs') => {
      if (isViewAsReadOnly) {
        setErrorMsg('Navigation editing is read-only during View As preview.');
        return;
      }
      const { data: sessionData } = await supabaseHub.auth.getSession();
      const token = sessionData?.session?.access_token || '';
      const res = await fetch('/api/nav', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...getViewAsHeaders(),
        },
        body: JSON.stringify({
          action,
          workspace_slug: workspaceSlug || null,
          overrides: nextOverrides,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.ok === false) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      setUserOverrides(json?.overrides || {});
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('synolic:nav_updated'));
      }
    },
    [isViewAsReadOnly, workspaceSlug]
  );

  useEffect(() => {
    load();
  }, [load]);

  const byKey = useMemo(() => {
    const m = new Map();
    for (const it of items) {
      if (it.nav_key) m.set(it.nav_key, it);
      if (it.id) m.set(it.id, it);
    }
    return m;
  }, [items]);

  const isInSettingsTree = useCallback(
    (item) => {
      let cur = item;
      const seen = new Set();
      while (cur && !seen.has(cur.nav_key || cur.id)) {
        seen.add(cur.nav_key || cur.id);
        if (cur.nav_key === 'hub_settings' || cur.slug === 'settings' || cur.slug === '/settings') {
          return true;
        }
        cur = cur.parent_id ? byKey.get(cur.parent_id) : null;
      }
      return false;
    },
    [byKey]
  );

  const siblingsByGroup = useMemo(() => {
    const map = new Map();
    const sortedAll = [...items].sort(
      (a, b) =>
        Number(a.level ?? 1) - Number(b.level ?? 1) ||
        Number(a.rank ?? 100) - Number(b.rank ?? 100) ||
        String(a.label || '').localeCompare(String(b.label || ''))
    );
    for (const it of sortedAll) {
      const groupKey = `${Number(it.level ?? 1)}::${String(it.parent_id || '')}`;
      const list = map.get(groupKey);
      if (list) list.push(it);
      else map.set(groupKey, [it]);
    }
    return map;
  }, [items]);

  const filtered = useMemo(() => {
    const list = items.filter((it) => {
      if (levelFilter !== 'all' && Number(it.level) !== Number(levelFilter)) return false;
      const inSettings = isInSettingsTree(it);
      if (scopeFilter === 'App Menu' && inSettings) return false;
      if (scopeFilter === 'Settings Menu' && !inSettings) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      const lvlDiff = Number(a.level ?? 1) - Number(b.level ?? 1);
      if (lvlDiff !== 0) return lvlDiff;
      const pA = a.parent_id ? (byKey.get(a.parent_id)?.label || a.parent_id) : '';
      const pB = b.parent_id ? (byKey.get(b.parent_id)?.label || b.parent_id) : '';
      const pDiff = String(pA).localeCompare(String(pB));
      if (pDiff !== 0) return pDiff;
      const pKeyDiff = String(a.parent_id || '').localeCompare(String(b.parent_id || ''));
      if (pKeyDiff !== 0) return pKeyDiff;
      return (
        Number(a.rank ?? 100) - Number(b.rank ?? 100) ||
        String(a.label || '').localeCompare(String(b.label || ''))
      );
    });
  }, [items, levelFilter, scopeFilter, isInSettingsTree, byKey]);

  const clearRowDrag = useCallback(() => {
    dragRowMetaRef.current = null;
    setDraggingRowId(null);
    setDropTargetRow(null);
    endNavDrag();
  }, []);

  const persistSiblingReorder = useCallback(async (siblings, sourceId, targetId, placement) => {
    const { changed, updates } = computeReorderedSiblings(siblings, sourceId, targetId, placement);
    if (!changed || updates.length === 0) return;

    const snapshot = itemsRef.current;
    const optimistic = applyReorderedRanksToNavList(snapshot, updates);
    itemsRef.current = optimistic;
    setItems(optimistic);
    setErrorMsg(null);
    setReordering(true);

    try {
      if (isAdmin) {
        const first = siblings[0];
        await reorderNavItems({
          level: Number(first?.level ?? 1),
          parent_id: first?.parent_id || null,
          items: updates,
          notify: true,
        });
        setNotice(`Reordered ${updates.length} menu item(s) in Spoke saas.entities (${formatNowWithZone()})`);
      } else {
        const nextOv = { ...userOverrides };
        for (const u of updates) {
          const item = snapshot.find((x) => x.id === u.id);
          const key = item?.nav_key || item?.slug;
          if (!key) continue;
          nextOv[key] = { ...(nextOv[key] || {}), rank: Number(u.rank ?? u.sort_order ?? 10) };
        }
        await persistUserOverrides(nextOv);
        setNotice(`Saved personal order for ${updates.length} menu item(s) (${formatNowWithZone()})`);
      }
    } catch (err) {
      itemsRef.current = snapshot;
      setItems(snapshot);
      setErrorMsg(err?.message || 'Failed to reorder navigation items');
    } finally {
      setReordering(false);
    }
  }, [isAdmin, persistUserOverrides, userOverrides]);

  const resetForm = () => {
    setEditingId(null);
    setShowAddForm(false);
    setFormState({
      label: '',
      slug: '',
      landing_page: '',
      level: 2,
      parent_id: '',
      sort_order: 10,
      rolesText: 'app_admin, sys_admin, client_admin, architect',
    });
  };

  const startEdit = (item) => {
    setShowAddForm(true);
    setEditingId(item.id);
    setConfirmArchiveId(null);
    setFormState({
      label: item.label || '',
      slug: item.slug || '',
      landing_page: item.landing_page || item.href || '',
      level: Number(item.level || 1),
      parent_id: item.parent_id || '',
      sort_order: Number(item.rank ?? item.sort_order ?? 10),
      rolesText: (item.roles || ['app_admin', 'sys_admin']).join(', '),
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!formState.label.trim()) {
      setErrorMsg('Label is required.');
      return;
    }
    const lp = formState.landing_page.trim();
    if (!lp || !/^(\/|https?:\/\/)/i.test(lp)) {
      setErrorMsg(
        'Landing Page is required and must start with "/" or "http(s)://" (Policy: nav.every_item_requires_landing_page — landing pages may be shared, never left blank).'
      );
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      if (isAdmin) {
        const roles = formState.rolesText
          .split(',')
          .map((r) => r.trim().toLowerCase())
          .filter(Boolean);
        await upsertNavItem({
          id: editingId || undefined,
          label: formState.label,
          slug: formState.slug || formState.label,
          landing_page: lp,
          level: Number(formState.level),
          parent_id: formState.parent_id || null,
          rank: Number(formState.sort_order),
          roles,
        });
        setNotice(
          `${editingId ? 'Updated' : 'Created'} "${formState.label}" in Spoke saas.entities (${formatNowWithZone()})`
        );
      } else {
        const target = items.find((it) => it.id === editingId);
        const key = target?.nav_key || target?.slug;
        if (!key) throw new Error('Select an existing menu item to customize.');
        const nextOv = {
          ...userOverrides,
          [key]: {
            ...(userOverrides[key] || {}),
            label: formState.label.trim(),
            level: Number(formState.level),
            parent_id: formState.parent_id || null,
            rank: Number(formState.sort_order),
          },
        };
        await persistUserOverrides(nextOv);
        setNotice(`Saved personal override for "${formState.label}" (${formatNowWithZone()})`);
      }
      resetForm();
      await load();
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to save nav_item');
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (id) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      if (isAdmin) {
        await softArchiveNavItem(id);
        setConfirmArchiveId(null);
        setNotice(`Archived nav item in Spoke saas.entities (${formatNowWithZone()})`);
      } else {
        const target = items.find((it) => it.id === id);
        const key = target?.nav_key || target?.slug;
        if (!key) return;
        const nextHidden = !target?.user_hidden;
        const nextOv = {
          ...userOverrides,
          [key]: { ...(userOverrides[key] || {}), hidden: nextHidden },
        };
        await persistUserOverrides(nextOv);
        setConfirmArchiveId(null);
        setNotice(
          `${nextHidden ? 'Hid' : 'Restored'} "${target.label}" in your personal navigation (${formatNowWithZone()})`
        );
      }
      await load();
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to update nav_item');
    } finally {
      setSaving(false);
    }
  };

  const handleResetUserPrefs = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await persistUserOverrides({}, 'reset_user_prefs');
      setNotice(`Reset your navigation back to default (${formatNowWithZone()})`);
      await load();
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to reset navigation preferences');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col" style={{ background: 'var(--bg-primary)' }}>
      {/* Dense Office-Flush Header Bar */}
      <div
        className="px-4 py-2 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div>
          <h2 className="text-xs font-semibold flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
            <span>Navigation Builder · {scopeFilter}</span>
            <span
              className="px-1.5 py-0.5 rounded text-[10px] font-mono"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              {isAdmin ? 'Global Admin' : 'My Navigation'}
            </span>
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {isAdmin
              ? `Live Spoke saas.entities (entity_type = nav_item) · ${filtered.length.toLocaleString()} shown of ${items.length.toLocaleString()} active items`
              : `Personal view overrides (user_nav_preference) · ${filtered.length.toLocaleString()} shown of ${items.length.toLocaleString()} authorized items${isViewAsReadOnly ? ' · Read-only during View As' : ''}`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="h-7 px-2 rounded border text-xs"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">All Levels</option>
            {LEVEL_OPTIONS.map((lvl) => (
              <option key={lvl} value={lvl}>
                Level {lvl}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="h-7 px-2.5 rounded border text-xs flex items-center gap-1 cursor-pointer"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          {isAdmin ? (
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowAddForm(true);
              }}
              className="h-7 px-2.5 rounded text-xs font-medium flex items-center gap-1 cursor-pointer"
              style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Item</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleResetUserPrefs}
              disabled={saving || isViewAsReadOnly || Object.keys(userOverrides).length === 0}
              className="h-7 px-2.5 rounded border text-xs font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50"
              style={{
                background: 'var(--bg-elevated)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reset to Default</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Status / Error Banner */}
      {(notice || errorMsg) && (
        <div
          className="px-4 py-2 border-b text-xs flex items-center justify-between"
          style={{
            background: errorMsg ? 'rgba(220,38,38,0.08)' : 'var(--accent-soft)',
            borderColor: 'var(--border)',
            color: errorMsg ? 'var(--status-error)' : 'var(--accent)',
          }}
        >
          <span>{errorMsg || notice}</span>
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setErrorMsg(null);
            }}
            className="p-0.5 rounded cursor-pointer"
            aria-label="Dismiss banner"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Inline Create / Reparent Editor Pane (Zero modals) */}
      {showAddForm && (
        <form
          onSubmit={handleSave}
          className="px-4 py-3 border-b space-y-2.5 shrink-0"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">
              {editingId ? 'Edit & Reparent Navigation Item' : 'Add Navigation Item (Any Level L1–L4)'}
            </span>
            <button
              type="button"
              onClick={resetForm}
              className="p-1 rounded cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Close editor"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
            <label className="block text-xs">
              <span className="block mb-1" style={{ color: 'var(--text-muted)' }}>
                Label
              </span>
              <input
                type="text"
                value={formState.label}
                onChange={(e) => setFormState((s) => ({ ...s, label: e.target.value }))}
                className="w-full h-7 px-2 rounded border text-xs"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              />
            </label>

            <label className="block text-xs">
              <span className="block mb-1" style={{ color: 'var(--text-muted)' }}>
                Slug
              </span>
              <input
                type="text"
                value={formState.slug}
                onChange={(e) => setFormState((s) => ({ ...s, slug: e.target.value }))}
                className="w-full h-7 px-2 rounded border text-xs font-mono"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              />
            </label>

            <label className="block text-xs">
              <span className="block mb-1" style={{ color: 'var(--text-muted)' }}>
                Landing Page *
              </span>
              <input
                type="text"
                required
                value={formState.landing_page}
                onChange={(e) => setFormState((s) => ({ ...s, landing_page: e.target.value }))}
                placeholder="/collaboration/... (required; may be shared)"
                className="w-full h-7 px-2 rounded border text-xs font-mono"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              />
            </label>

            <label className="block text-xs">
              <span className="block mb-1" style={{ color: 'var(--text-muted)' }}>
                Level
              </span>
              <select
                value={formState.level}
                onChange={(e) => setFormState((s) => ({ ...s, level: Number(e.target.value) }))}
                className="w-full h-7 px-2 rounded border text-xs"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              >
                {LEVEL_OPTIONS.map((l) => (
                  <option key={l} value={l}>
                    L{l}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs md:col-span-2">
              <span className="block mb-1" style={{ color: 'var(--text-muted)' }}>
                Parent / Grandparent (Reparent freely)
              </span>
              <select
                value={formState.parent_id}
                onChange={(e) => setFormState((s) => ({ ...s, parent_id: e.target.value }))}
                className="w-full h-7 px-2 rounded border text-xs"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="">None (Root)</option>
                {items
                  .filter((p) => p.id !== editingId)
                  .map((p) => (
                    <option key={p.id} value={p.nav_key}>
                      L{p.level} · {p.label} ({p.nav_key})
                    </option>
                  ))}
              </select>
            </label>

            <label className="block text-xs">
              <span className="block mb-1" style={{ color: 'var(--text-muted)' }}>
                Rank
              </span>
              <input
                type="number"
                value={formState.sort_order}
                onChange={(e) => setFormState((s) => ({ ...s, sort_order: Number(e.target.value) }))}
                className="w-full h-7 px-2 rounded border text-xs"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              />
            </label>

            <label className="block text-xs">
              <span className="block mb-1" style={{ color: 'var(--text-muted)' }}>
                Allowed Roles (comma-separated)
              </span>
              <input
                type="text"
                value={formState.rolesText}
                onChange={(e) => setFormState((s) => ({ ...s, rolesText: e.target.value }))}
                className="w-full h-7 px-2 rounded border text-xs"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="submit"
              disabled={saving}
              className="h-7 px-3 rounded text-xs font-medium flex items-center gap-1 cursor-pointer"
              style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save to saas.entities'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Single-Row Hairline Hierarchy Table */}
      <div className="flex-1 min-h-0 overflow-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr
              className="border-b text-left sticky top-0"
              style={{
                background: 'var(--bg-secondary)',
                borderColor: 'var(--border)',
                color: 'var(--text-muted)',
              }}
            >
              <th className="py-2 px-2 w-8 font-medium" aria-label="Drag handle" />
              <th className="py-2 px-3 font-medium">Level</th>
              <th className="py-2 px-3 font-medium">Label</th>
              <th className="py-2 px-3 font-medium">Nav Key</th>
              <th className="py-2 px-3 font-medium">Parent</th>
              <th className="py-2 px-3 font-medium">Landing Page</th>
              <th className="py-2 px-3 font-medium">Href</th>
              <th className="py-2 px-3 font-medium">Rank</th>
              <th className="py-2 px-3 font-medium">Roles</th>
              <th className="py-2 px-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item) => {
              const parent = item.parent_id ? byKey.get(item.parent_id) : null;
              const groupKey = `${Number(item.level ?? 1)}::${String(item.parent_id || '')}`;
              const siblings = siblingsByGroup.get(groupKey) || [];
              const sibIdx = siblings.findIndex((s) => String(s.id) === String(item.id));
              const canDragRow = siblings.length > 1 && !saving && !reordering;
              const canMoveUp = sibIdx > 0 && !saving && !reordering;
              const canMoveDown = sibIdx >= 0 && sibIdx < siblings.length - 1 && !saving && !reordering;
              const itemId = String(item.id);
              const isDragging = draggingRowId === itemId;
              const dropPlacement = dropTargetRow?.id === itemId ? dropTargetRow.placement : null;
              const dropShadow =
                dropPlacement === 'before'
                  ? 'inset 0 2px 0 0 var(--accent)'
                  : dropPlacement === 'after'
                    ? 'inset 0 -2px 0 0 var(--accent)'
                    : undefined;
              return (
                <tr
                  key={item.id}
                  draggable={canDragRow}
                  onDragStart={
                    canDragRow
                      ? (e) => {
                          dragRowMetaRef.current = { id: itemId, groupKey, siblings };
                          setDraggingRowId(itemId);
                          startNavDrag(e, {
                            nodeId: itemId,
                            label: String(item.label || 'Menu Item'),
                            level: Math.max(1, Math.min(4, Number(item.level || 1))),
                            parentId: item.parent_id || null,
                            scope: isInSettingsTree(item) ? 'settings' : 'app',
                          });
                        }
                      : undefined
                  }
                  onDragOver={
                    canDragRow
                      ? (e) => {
                          const meta = dragRowMetaRef.current;
                          if (!meta || meta.groupKey !== groupKey || meta.id === itemId) return;
                          e.preventDefault();
                          if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                          const placement = computeDropPlacement(e, 'vertical', false);
                          setDropTargetRow((prev) =>
                            prev?.id === itemId && prev.placement === placement
                              ? prev
                              : { id: itemId, placement }
                          );
                        }
                      : undefined
                  }
                  onDragLeave={
                    canDragRow
                      ? (e) => {
                          if (e.currentTarget.contains(e.relatedTarget)) return;
                          setDropTargetRow((prev) => (prev?.id === itemId ? null : prev));
                        }
                      : undefined
                  }
                  onDrop={
                    canDragRow
                      ? (e) => {
                          const meta = dragRowMetaRef.current;
                          const dropped = readNavDragFromDrop(e);
                          const srcId = meta?.id || dropped?.nodeId;
                          if (!meta || meta.groupKey !== groupKey || !srcId || srcId === itemId) {
                            clearRowDrag();
                            return;
                          }
                          e.preventDefault();
                          const placement = computeDropPlacement(e, 'vertical', false);
                          const targetSiblings = meta.siblings;
                          clearRowDrag();
                          void persistSiblingReorder(targetSiblings, srcId, itemId, placement);
                        }
                      : undefined
                  }
                  onDragEnd={canDragRow ? clearRowDrag : undefined}
                  className={`border-b transition-opacity ${isDragging ? 'opacity-50' : ''}`}
                  style={{
                    borderColor: 'var(--border)',
                    background: 'var(--bg-surface)',
                    boxShadow: dropShadow,
                  }}
                >
                  <td
                    className={`py-1.5 px-2 whitespace-nowrap ${
                      canDragRow ? 'cursor-grab active:cursor-grabbing' : 'opacity-30'
                    }`}
                    style={{ color: 'var(--text-muted)' }}
                    title={canDragRow ? 'Drag up/down to reorder among siblings' : 'Only item in this group'}
                  >
                    <GripVertical className="w-3.5 h-3.5" />
                  </td>
                  <td className="py-1.5 px-3 whitespace-nowrap">
                    <span
                      className="px-1.5 py-0.5 rounded font-medium"
                      style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      L{item.level}
                    </span>
                  </td>
                  <td className="py-1.5 px-3 font-medium whitespace-nowrap">{item.label}</td>
                  <td className="py-1.5 px-3 font-mono whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                    {item.nav_key}
                  </td>
                  <td className="py-1.5 px-3 whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                    {parent ? `L${parent.level} · ${parent.label}` : '—'}
                  </td>
                  <td className="py-1.5 px-3 font-mono whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>
                    {item.landing_page ? (
                      <span>{item.landing_page}</span>
                    ) : (
                      <span
                        className="px-1.5 py-0.5 rounded font-sans text-xs"
                        style={{
                          background: 'color-mix(in srgb, var(--status-warn) 15%, transparent)',
                          color: 'var(--status-warn)',
                        }}
                        title="Policy nav.every_item_requires_landing_page: explicit landing_page missing"
                      >
                        Missing landing_page
                      </span>
                    )}
                  </td>
                  <td className="py-1.5 px-3 font-mono whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                    {item.href}
                  </td>
                  <td className="py-1.5 px-3 whitespace-nowrap">{item.rank}</td>
                  <td className="py-1.5 px-3 whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                    {(item.roles || []).join(', ')}
                  </td>
                  <td className="py-1.5 px-3 text-right whitespace-nowrap">
                    {confirmArchiveId === item.id ? (
                      <span className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleArchive(item.id)}
                          disabled={saving}
                          className="px-2 py-0.5 rounded text-xs font-medium cursor-pointer"
                          style={{ background: 'var(--status-error)', color: 'var(--accent-fg)' }}
                        >
                          Confirm Archive
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmArchiveId(null)}
                          className="p-0.5 rounded cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                          aria-label="Cancel archive"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!canMoveUp}
                          onClick={() =>
                            void persistSiblingReorder(siblings, item.id, siblings[sibIdx - 1].id, 'before')
                          }
                          className="p-1 rounded hover:opacity-80 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                          style={{ color: 'var(--text-secondary)' }}
                          title="Move up"
                          aria-label={`Move ${item.label} up`}
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!canMoveDown}
                          onClick={() =>
                            void persistSiblingReorder(siblings, item.id, siblings[sibIdx + 1].id, 'after')
                          }
                          className="p-1 rounded hover:opacity-80 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                          style={{ color: 'var(--text-secondary)' }}
                          title="Move down"
                          aria-label={`Move ${item.label} down`}
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(item)}
                          className="p-1 rounded hover:opacity-80 cursor-pointer"
                          style={{ color: 'var(--text-secondary)' }}
                          title="Edit / Reparent"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmArchiveId(item.id)}
                          className="p-1 rounded hover:opacity-80 cursor-pointer"
                          style={{ color: 'var(--status-error)' }}
                          title="Soft-archive item"
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
