import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Download,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { supabaseHub } from '@/shared/lib/supabase';
import { getViewAsHeaders } from '@/shared/lib/viewAs';

const EVENT_FILTER_OPTIONS = [
  { id: 'logins_signups', label: 'Logins & Signups' },
  { id: 'login', label: 'Logins Only' },
  { id: 'all', label: 'All Auth Events' },
  { id: 'token_refreshed', label: 'Token Refreshes' },
  { id: 'signup_recovery', label: 'Signups & Recovery' },
];

function formatDateTime(iso) {
  if (!iso) return 'Never';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString([], {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'short',
    });
  } catch {
    return String(iso);
  }
}

function formatRelative(iso) {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '—';
  const diffSec = Math.round((Date.now() - ts) / 1000);
  if (diffSec < 60) return `${Math.max(1, diffSec)}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.round(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  const diffMonths = Math.round(diffDays / 30);
  return `${diffMonths}mo ago`;
}

function actionBadgeStyle(action) {
  switch (action) {
    case 'login':
    case 'user_signedup':
      return {
        background: 'color-mix(in srgb, var(--status-ok, #10b981) 14%, transparent)',
        color: 'var(--status-ok, #10b981)',
        borderColor: 'color-mix(in srgb, var(--status-ok, #10b981) 35%, transparent)',
      };
    case 'user_recovery_requested':
    case 'logout':
      return {
        background: 'color-mix(in srgb, var(--status-warn, #f59e0b) 14%, transparent)',
        color: 'var(--status-warn, #f59e0b)',
        borderColor: 'color-mix(in srgb, var(--status-warn, #f59e0b) 35%, transparent)',
      };
    case 'token_revoked':
      return {
        background: 'color-mix(in srgb, var(--status-error, #ef4444) 14%, transparent)',
        color: 'var(--status-error, #ef4444)',
        borderColor: 'color-mix(in srgb, var(--status-error, #ef4444) 35%, transparent)',
      };
    default:
      return {
        background: 'var(--bg-elevated)',
        color: 'var(--text-secondary)',
        borderColor: 'var(--border)',
      };
  }
}

function downloadCsv(filename, header, rows) {
  const csv = [header, ...rows]
    .map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function LoginActivityPanel() {
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [eventFilter, setEventFilter] = useState('logins_signups');
  const [selectedEmail, setSelectedEmail] = useState('');

  const loadActivity = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: sessionData } = await supabaseHub.auth.getSession();
      const token = sessionData?.session?.access_token || '';
      if (!token) {
        throw new Error('Sign in with an active Hub session to view Login Activity.');
      }
      const res = await fetch('/api/settings?section=login_activity', {
        headers: {
          Authorization: `Bearer ${token}`,
          ...getViewAsHeaders(),
        },
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.ok === false) {
        throw new Error(json?.error || `Failed to load login activity (HTTP ${res.status})`);
      }
      setPayload(json);
    } catch (err) {
      setError(err?.message || 'Failed to load login activity');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadActivity();
  }, [loadActivity]);

  const users = useMemo(() => (Array.isArray(payload?.users) ? payload.users : []), [payload]);
  const events = useMemo(() => (Array.isArray(payload?.events) ? payload.events : []), [payload]);
  const summary = payload?.summary || {
    totalUsers: users.length,
    active24h: 0,
    active7d: 0,
    recentLoginCount: 0,
    auditEntriesCount: events.length,
  };

  const normalizedSearch = search.trim().toLowerCase();

  const filteredUsers = useMemo(() => {
    if (!normalizedSearch) return users;
    return users.filter((u) => {
      const hay = [
        u.email,
        u.fullName,
        ...(Array.isArray(u.roles) ? u.roles : []),
        ...(Array.isArray(u.workspaces) ? u.workspaces.map((w) => `${w.name} ${w.slug}`) : []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(normalizedSearch);
    });
  }, [users, normalizedSearch]);

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (selectedEmail && String(ev.email || '').toLowerCase() !== selectedEmail.toLowerCase()) {
        return false;
      }
      if (eventFilter === 'logins_signups') {
        if (!['login', 'user_signedup', 'logout'].includes(ev.action)) return false;
      } else if (eventFilter === 'login') {
        if (ev.action !== 'login') return false;
      } else if (eventFilter === 'token_refreshed') {
        if (ev.action !== 'token_refreshed') return false;
      } else if (eventFilter === 'signup_recovery') {
        if (!['user_signedup', 'user_recovery_requested', 'user_invited'].includes(ev.action)) {
          return false;
        }
      }
      if (normalizedSearch) {
        const hay = [ev.email, ev.actorName, ev.action, ev.logType, ev.provider, ev.ipAddress]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(normalizedSearch)) return false;
      }
      return true;
    });
  }, [events, selectedEmail, eventFilter, normalizedSearch]);

  const handleExportCsv = () => {
    const today = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `cloudbaud-login-activity-${today}.csv`,
      ['Timestamp', 'Email', 'Name', 'Action', 'Category', 'Provider', 'IP Address'],
      filteredEvents.map((ev) => [
        ev.createdAt || '',
        ev.email || '',
        ev.actorName || '',
        ev.action || '',
        ev.logType || '',
        ev.provider || '',
        ev.ipAddress || '',
      ])
    );
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div
        className="p-3 rounded border flex flex-wrap items-center justify-between gap-2"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search
              className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user name, email, role, or workspace..."
              className="w-full h-8 pl-8 pr-7 rounded border text-xs"
              style={{
                background: 'var(--bg-elevated)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value)}
            className="h-8 px-2.5 rounded border text-xs"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
            aria-label="Filter auth events"
          >
            {EVENT_FILTER_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          {selectedEmail && (
            <button
              type="button"
              onClick={() => setSelectedEmail('')}
              className="h-8 px-2.5 rounded border text-xs flex items-center gap-1.5 cursor-pointer"
              style={{
                background: 'var(--accent-soft)',
                borderColor: 'var(--accent)',
                color: 'var(--accent)',
              }}
            >
              <span className="font-mono">{selectedEmail}</span>
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {payload?.checkedAt && (
            <span className="text-[11px] font-mono hidden sm:inline" style={{ color: 'var(--text-muted)' }}>
              Synced {formatRelative(payload.checkedAt)}
            </span>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredEvents.length === 0}
            className="h-8 px-2.5 rounded border text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => void loadActivity()}
            disabled={loading}
            className="h-8 px-2.5 rounded border text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          className="px-3 py-2.5 rounded border text-xs select-text"
          style={{
            borderColor: 'var(--status-error)',
            color: 'var(--status-error)',
            background: 'var(--bg-surface)',
          }}
        >
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div
          className="p-3.5 rounded border space-y-1"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
        >
          <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <span>Total Users</span>
            <Users className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
          </div>
          <div className="text-lg font-semibold font-mono" style={{ color: 'var(--text-primary)' }}>
            {Number(summary.totalUsers || 0).toLocaleString()}
          </div>
        </div>

        <div
          className="p-3.5 rounded border space-y-1"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
        >
          <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <span>Active (24h)</span>
            <CheckCircle2 className="w-3.5 h-3.5" style={{ color: 'var(--status-ok, #10b981)' }} />
          </div>
          <div className="text-lg font-semibold font-mono" style={{ color: 'var(--text-primary)' }}>
            {Number(summary.active24h || 0).toLocaleString()}
          </div>
        </div>

        <div
          className="p-3.5 rounded border space-y-1"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
        >
          <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <span>Active (7d)</span>
            <Clock className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
          </div>
          <div className="text-lg font-semibold font-mono" style={{ color: 'var(--text-primary)' }}>
            {Number(summary.active7d || 0).toLocaleString()}
          </div>
        </div>

        <div
          className="p-3.5 rounded border space-y-1"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
        >
          <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <span>Logins (Audit Window)</span>
            <Activity className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
          </div>
          <div className="text-lg font-semibold font-mono" style={{ color: 'var(--text-primary)' }}>
            {Number(summary.recentLoginCount || 0).toLocaleString()}
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            From latest {Number(summary.auditEntriesCount || 0).toLocaleString()} audit events
          </div>
        </div>
      </div>

      {/* Users Summary Table */}
      <div
        className="border rounded overflow-hidden"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div
          className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-2 font-semibold" style={{ color: 'var(--text-primary)' }}>
            <ShieldCheck className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            <span>Users Summary ({filteredUsers.length.toLocaleString()})</span>
          </div>
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Click a user row to filter the audit log below
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr
                className="border-b text-[11px]"
                style={{ borderColor: 'var(--border)', color: 'var(--text-muted)', background: 'var(--bg-elevated)' }}
              >
                <th className="px-3 py-2 font-medium">User</th>
                <th className="px-3 py-2 font-medium">Roles &amp; Workspaces</th>
                <th className="px-3 py-2 font-medium">Provider</th>
                <th className="px-3 py-2 font-medium">Last Sign-In</th>
                <th className="px-3 py-2 font-medium text-right">Logins</th>
                <th className="px-3 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
              {loading && filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center" style={{ color: 'var(--text-muted)' }}>
                    Loading Hub auth users...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center" style={{ color: 'var(--text-muted)' }}>
                    No users match the current filter.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const isSelected = selectedEmail && selectedEmail.toLowerCase() === String(u.email || '').toLowerCase();
                  const confirmed = Boolean(u.confirmedAt);
                  return (
                    <tr
                      key={u.id || u.email}
                      onClick={() => setSelectedEmail((prev) => (prev === u.email ? '' : u.email))}
                      className="cursor-pointer transition-colors"
                      style={
                        isSelected
                          ? { background: 'var(--accent-soft)' }
                          : undefined
                      }
                    >
                      <td className="px-3 py-2 align-top">
                        <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                          {u.fullName || u.email}
                        </div>
                        <div className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {u.email}
                        </div>
                      </td>
                      <td className="px-3 py-2 align-top">
                        <div className="flex flex-wrap gap-1">
                          {(u.roles || []).map((r) => (
                            <span
                              key={`role-${r}`}
                              className="px-1.5 py-0.5 rounded border text-[10px] font-mono"
                              style={{
                                background: 'var(--accent-soft)',
                                borderColor: 'color-mix(in srgb, var(--accent) 30%, transparent)',
                                color: 'var(--accent)',
                              }}
                            >
                              {r}
                            </span>
                          ))}
                          {(u.workspaces || []).map((w) => (
                            <span
                              key={`ws-${w.slug}`}
                              className="px-1.5 py-0.5 rounded border text-[10px] font-mono"
                              style={{
                                background: 'var(--bg-elevated)',
                                borderColor: 'var(--border)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              {w.slug} ({w.role})
                            </span>
                          ))}
                          {(!u.roles || u.roles.length === 0) && (!u.workspaces || u.workspaces.length === 0) && (
                            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              —
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 align-top font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        {(u.providers || []).join(', ') || 'email'}
                      </td>
                      <td className="px-3 py-2 align-top whitespace-nowrap">
                        <div style={{ color: 'var(--text-primary)' }}>{formatDateTime(u.lastSignInAt)}</div>
                        <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {u.lastSignInAt ? formatRelative(u.lastSignInAt) : 'No sign-in recorded'}
                        </div>
                      </td>
                      <td className="px-3 py-2 align-top text-right font-mono" style={{ color: 'var(--text-primary)' }}>
                        {Number(u.loginCount || 0).toLocaleString()}
                      </td>
                      <td className="px-3 py-2 align-top whitespace-nowrap">
                        <span
                          className="px-1.5 py-0.5 rounded border text-[10px] font-medium"
                          style={
                            confirmed
                              ? actionBadgeStyle('login')
                              : actionBadgeStyle('user_recovery_requested')
                          }
                        >
                          {confirmed ? 'Confirmed' : 'Pending'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Authentication Activity Log Table */}
      <div
        className="border rounded overflow-hidden"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div
          className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-2 font-semibold" style={{ color: 'var(--text-primary)' }}>
            <Activity className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            <span>Authentication Activity Log ({filteredEvents.length.toLocaleString()})</span>
          </div>
          {selectedEmail && (
            <button
              type="button"
              onClick={() => setSelectedEmail('')}
              className="text-[11px] cursor-pointer hover:underline"
              style={{ color: 'var(--accent)' }}
            >
              Show all users
            </button>
          )}
        </div>

        <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10">
              <tr
                className="border-b text-[11px]"
                style={{ borderColor: 'var(--border)', color: 'var(--text-muted)', background: 'var(--bg-elevated)' }}
              >
                <th className="px-3 py-2 font-medium">Timestamp</th>
                <th className="px-3 py-2 font-medium">User</th>
                <th className="px-3 py-2 font-medium">Event</th>
                <th className="px-3 py-2 font-medium">Category / Provider</th>
                <th className="px-3 py-2 font-medium">IP Address</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
              {loading && filteredEvents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center" style={{ color: 'var(--text-muted)' }}>
                    Loading authentication audit log...
                  </td>
                </tr>
              ) : filteredEvents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center" style={{ color: 'var(--text-muted)' }}>
                    No authentication events match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredEvents.map((ev) => (
                  <tr key={ev.id || `${ev.createdAt}-${ev.email}-${ev.action}`}>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <div style={{ color: 'var(--text-primary)' }}>{formatDateTime(ev.createdAt)}</div>
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {formatRelative(ev.createdAt)}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        {ev.actorName || ev.email || '—'}
                      </div>
                      {ev.email && (
                        <div className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {ev.email}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span
                        className="px-1.5 py-0.5 rounded border text-[10px] font-mono font-medium"
                        style={actionBadgeStyle(ev.action)}
                      >
                        {ev.action}
                      </span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {ev.logType || 'auth'}
                      {ev.provider ? ` · ${ev.provider}` : ''}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {ev.ipAddress || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
