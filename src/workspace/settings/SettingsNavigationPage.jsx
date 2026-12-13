import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, Check, Edit2, Plus, RefreshCw, X } from 'lucide-react';
import {
  readAllNavItems,
  softArchiveNavItem,
  upsertNavItem,
} from '@/shared/lib/synolicPrimitives';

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

export default function SettingsNavigationPage({ scopeFilter = 'All Menus' }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [levelFilter, setLevelFilter] = useState('all');
  const [notice, setNotice] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState(null);
  const [showAddForm, setShowAddForm] = useState(false);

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
      const data = await readAllNavItems({ includeAll: true });
      setItems(data);
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to load navigation primitives from Spoke saas.entities');
    } finally {
      setLoading(false);
    }
  }, []);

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

  const filtered = useMemo(() => {
    return items.filter((it) => {
      if (levelFilter !== 'all' && Number(it.level) !== Number(levelFilter)) return false;
      const inSettings = isInSettingsTree(it);
      if (scopeFilter === 'App Menu' && inSettings) return false;
      if (scopeFilter === 'Settings Menu' && !inSettings) return false;
      return true;
    });
  }, [items, levelFilter, scopeFilter, isInSettingsTree]);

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
      await softArchiveNavItem(id);
      setConfirmArchiveId(null);
      setNotice(`Archived nav item in Spoke saas.entities (${formatNowWithZone()})`);
      await load();
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to archive nav_item');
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
          <h2 className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
            Navigation Builder · {scopeFilter}
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Live Spoke saas.entities (entity_type = nav_item) · {filtered.length.toLocaleString()} shown of{' '}
            {items.length.toLocaleString()} active items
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
              return (
                <tr
                  key={item.id}
                  className="border-b"
                  style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}
                >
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
                      <span className="inline-flex items-center gap-2">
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
