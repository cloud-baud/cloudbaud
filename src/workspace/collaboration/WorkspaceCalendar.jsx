import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  LogIn,
  MapPin,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import { formatTimeWithZone } from 'synolic.core/footer';
import { useAuth } from '@/shared/contexts/AuthContext';
import { useMsalBridge } from '@/components/auth/DynamicMsalProvider';
import { calendarWriteRequest } from '@/shared/lib/authConfig';
import {
  createOutlookCalendarEvent,
  downloadIcsEvent,
  fetchOutlookCalendarView,
} from '@/shared/lib/graphCalendarClient';
import { detectWorkspaceFromPath } from '@/shared/lib/synolicPrimitives';
import {
  listSpokeEntities,
  saveSpokeEntity,
} from '@/shared/lib/spokeEntitiesClient';

const CATEGORIES = [
  'Class Session',
  'Sprint Demo',
  'Office Hours',
  'Compliance / ETPL',
  'Meeting',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HOURS = Array.from({ length: 14 }, (_, i) => i + 7); // 7 AM .. 8 PM

function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseIsoDate(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d);
}

function addDays(date, n) {
  const next = new Date(date);
  next.setDate(next.getDate() + n);
  return next;
}

function startOfWeek(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - d.getDay());
  return d;
}

function formatHour(h) {
  if (h === 0) return '12 AM';
  if (h < 12) return `${h} AM`;
  if (h === 12) return '12 PM';
  return `${h - 12} PM`;
}

function parseHourFromTime(timeStr) {
  const m = String(timeStr || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]);
  return Number.isFinite(h) ? h : null;
}

function toneForSource(kind, category) {
  if (kind === 'outlook' || category === 'Outlook M365') {
    return {
      bg: 'color-mix(in srgb, #0078D4 12%, var(--bg-surface))',
      border: '#0078D4',
      color: '#0078D4',
    };
  }
  if (kind === 'sprint_demo') {
    return {
      bg: 'var(--accent-soft)',
      border: 'var(--accent)',
      color: 'var(--accent)',
    };
  }
  if (kind === 'deadline' || category === 'Compliance / ETPL') {
    return {
      bg: 'color-mix(in srgb, var(--status-warn) 14%, var(--bg-surface))',
      border: 'var(--status-warn)',
      color: 'var(--status-warn)',
    };
  }
  if (category === 'Class Session') {
    return {
      bg: 'color-mix(in srgb, var(--status-ok) 14%, var(--bg-surface))',
      border: 'var(--status-ok)',
      color: 'var(--status-ok)',
    };
  }
  return {
    bg: 'var(--bg-elevated)',
    border: 'var(--border)',
    color: 'var(--text-primary)',
  };
}

function expandRecurringItem(baseItem, rangeStartIso, rangeEndIso) {
  const recurrence = baseItem.recurrence || 'none';
  if (recurrence !== 'weekly' && recurrence !== 'biweekly') {
    return [baseItem];
  }
  const stepDays = recurrence === 'biweekly' ? 14 : 7;
  const start = parseIsoDate(baseItem.date);
  const rangeStart = parseIsoDate(rangeStartIso);
  const rangeEnd = parseIsoDate(rangeEndIso);
  const out = [];
  let cursor = new Date(start);
  // Advance until within or past rangeStart (cap iterations safely)
  let guard = 0;
  while (cursor < rangeStart && guard < 260) {
    cursor = addDays(cursor, stepDays);
    guard += 1;
  }
  while (cursor <= rangeEnd && guard < 360) {
    const iso = toIsoDate(cursor);
    out.push({
      ...baseItem,
      id: `${baseItem.id}-${iso}`,
      date: iso,
      isRecurringInstance: true,
    });
    cursor = addDays(cursor, stepDays);
    guard += 1;
  }
  return out;
}

export default function WorkspaceCalendar() {
  const location = useLocation();
  const { viewAs } = useAuth();
  const msal = useMsalBridge();
  const workspaceSlug = viewAs?.workspace || detectWorkspaceFromPath(location.pathname) || null;

  const [viewMode, setViewMode] = useState('month'); // 'day' | 'week' | 'month'
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const [calendarEvents, setCalendarEvents] = useState([]);
  const [outlookEvents, setOutlookEvents] = useState([]);
  const [sprints, setSprints] = useState([]);
  const [deadlines, setDeadlines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncingOutlook, setSyncingOutlook] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [syncedAt, setSyncedAt] = useState(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [showSprints, setShowSprints] = useState(true);
  const [showDeadlines, setShowDeadlines] = useState(true);
  const [showOutlook, setShowOutlook] = useState(true);

  const [form, setForm] = useState({
    title: '',
    event_date: toIsoDate(new Date()),
    start_time: '14:00',
    end_time: '14:30',
    category: 'Meeting',
    location: 'Microsoft Teams',
    attendees: '',
    recurrence: 'none',
    syncToOutlook: true,
    notes: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const filters = workspaceSlug ? { workspace_slug: workspaceSlug } : undefined;
      const [evRows, spRows, compRows] = await Promise.all([
        listSpokeEntities('calendar_event', { limit: 300, filters }).catch(() => []),
        listSpokeEntities('sprint', { limit: 60, filters }).catch(() => []),
        listSpokeEntities('c6951_compliance_item', { limit: 100, filters }).catch(() => []),
      ]);
      setCalendarEvents(Array.isArray(evRows) ? evRows : []);
      setSprints(Array.isArray(spRows) ? spRows : []);
      setDeadlines(Array.isArray(compRows) ? compRows : []);
      setSyncedAt(new Date().toISOString());
    } catch (err) {
      setError(err?.message || 'Failed to load calendar');
    } finally {
      setLoading(false);
    }
  }, [workspaceSlug]);

  const visibleRange = useMemo(() => {
    const first = new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1);
    const gridStart = startOfWeek(first);
    const gridEnd = addDays(gridStart, 41);
    return {
      startIso: toIsoDate(gridStart),
      endIso: toIsoDate(gridEnd),
    };
  }, [cursorDate]);

  const loadOutlook = useCallback(async () => {
    if (!msal.instance || !msal.account) {
      setOutlookEvents([]);
      return;
    }
    setSyncingOutlook(true);
    try {
      const items = await fetchOutlookCalendarView(
        msal.instance,
        msal.account,
        visibleRange.startIso,
        visibleRange.endIso
      );
      setOutlookEvents(items);
    } catch (err) {
      setError(err?.message || 'Failed to sync Microsoft 365 calendar');
    } finally {
      setSyncingOutlook(false);
    }
  }, [msal.instance, msal.account, visibleRange.startIso, visibleRange.endIso]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (msal.account) {
      void loadOutlook();
    }
  }, [msal.account, loadOutlook]);

  const handleConnectM365 = async () => {
    setError(null);
    try {
      await msal.signIn(calendarWriteRequest);
    } catch (err) {
      setError(err?.message || 'Microsoft 365 sign-in failed');
    }
  };

  // Unified normalized calendar items
  const allItems = useMemo(() => {
    const out = [];
    for (const e of calendarEvents) {
      const dateStr = String(e.event_date || e.start_time || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;
      const base = {
        id: e.id,
        kind: 'event',
        title: e.title || e.name || 'Event',
        date: dateStr,
        start_time: e.start_time && /^\d{2}:\d{2}/.test(e.start_time) ? e.start_time.slice(0, 5) : null,
        end_time: e.end_time && /^\d{2}:\d{2}/.test(e.end_time) ? e.end_time.slice(0, 5) : null,
        category: e.category || 'Meeting',
        location: e.location || '',
        notes: e.notes || '',
        recurrence: e.recurrence || 'none',
      };
      out.push(...expandRecurringItem(base, visibleRange.startIso, visibleRange.endIso));
    }
    if (showOutlook) {
      for (const o of outlookEvents) {
        out.push(o);
      }
    }
    if (showSprints) {
      for (const s of sprints) {
        const demoDate = String(s.demo_date || s.end_date || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(demoDate)) continue;
        out.push({
          id: `sprint-demo-${s.id}`,
          kind: 'sprint_demo',
          title: `${s.name || s.slug} Demo (Tue)`,
          date: demoDate,
          start_time: null,
          end_time: null,
          category: 'Sprint Demo',
          location: s.milestone ? `Milestone ${s.milestone}` : 'Sprint Demo',
          notes: s.goal || '',
        });
      }
    }
    if (showDeadlines) {
      for (const c of deadlines) {
        const due = String(c.due_date || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) continue;
        out.push({
          id: `deadline-${c.id}`,
          kind: 'deadline',
          title: c.title || c.name,
          date: due,
          start_time: null,
          end_time: null,
          category: c.category || 'Compliance / ETPL',
          location: 'Due date',
          notes: c.notes || '',
        });
      }
    }
    return out;
  }, [calendarEvents, outlookEvents, sprints, deadlines, showOutlook, showSprints, showDeadlines, visibleRange.startIso, visibleRange.endIso]);

  const itemsByDate = useMemo(() => {
    const map = new Map();
    for (const it of allItems) {
      const list = map.get(it.date) || [];
      list.push(it);
      map.set(it.date, list);
    }
    return map;
  }, [allItems]);

  const navigatePeriod = (dir) => {
    setCursorDate((prev) => {
      const d = new Date(prev);
      if (viewMode === 'day') d.setDate(d.getDate() + dir);
      else if (viewMode === 'week') d.setDate(d.getDate() + dir * 7);
      else d.setMonth(d.getMonth() + dir);
      return d;
    });
  };

  const handleCreateEvent = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || saving) return;
    setSaving(true);
    setError(null);
    const attendeesList = form.attendees
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await saveSpokeEntity(
        'calendar_event',
        {
          ...(workspaceSlug ? { workspace_slug: workspaceSlug } : {}),
          title: form.title.trim(),
          event_date: form.event_date,
          start_time: form.start_time || null,
          end_time: form.end_time || null,
          category: form.category,
          location: form.location.trim() || null,
          notes: form.notes.trim() || null,
          recurrence: form.recurrence || 'none',
          attendees: attendeesList,
        },
        { name: form.title.trim() }
      );
      if (form.syncToOutlook && msal.instance && msal.account) {
        await createOutlookCalendarEvent(msal.instance, msal.account, {
          title: form.title.trim(),
          event_date: form.event_date,
          start_time: form.start_time || '14:00',
          end_time: form.end_time || '14:30',
          location: form.location.trim() || 'Microsoft Teams',
          notes: form.notes.trim(),
          attendees: attendeesList,
          recurrence: form.recurrence || 'none',
          isOnlineMeeting: true,
        });
        await loadOutlook();
      }
      setForm((p) => ({ ...p, title: '', notes: '', attendees: '' }));
      setShowAddForm(false);
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Failed to save calendar event');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadIcs = () => {
    if (!form.title.trim()) return;
    const attendeesList = form.attendees
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const slug = form.title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'event';
    downloadIcsEvent(
      {
        title: form.title.trim(),
        event_date: form.event_date,
        start_time: form.start_time || '14:00',
        end_time: form.end_time || '14:30',
        location: form.location.trim() || 'Microsoft Teams',
        notes: form.notes.trim(),
        attendees: attendeesList,
        recurrence: form.recurrence || 'none',
      },
      `${slug}.ics`
    );
  };

  const todayIso = toIsoDate(new Date());
  const cursorIso = toIsoDate(cursorDate);

  // Month grid dates (6 rows × 7 cols = 42 days)
  const monthDays = useMemo(() => {
    const first = new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1);
    const gridStart = startOfWeek(first);
    return Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  }, [cursorDate]);

  // Week grid dates (7 days)
  const weekDays = useMemo(() => {
    const start = startOfWeek(cursorDate);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [cursorDate]);

  const headerLabel = useMemo(() => {
    if (viewMode === 'day') {
      return cursorDate.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      });
    }
    if (viewMode === 'week') {
      const s = weekDays[0];
      const e = weekDays[6];
      return `${s.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${e.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })}`;
    }
    return cursorDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }, [viewMode, cursorDate, weekDays]);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden" style={{ background: 'var(--bg-primary)' }}>
      {/* Header Toolbar */}
      <div
        className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <CalendarIcon className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                {headerLabel}
              </h1>
              {workspaceSlug && (
                <span
                  className="px-1.5 py-0.5 rounded font-mono text-xs"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  {workspaceSlug}
                </span>
              )}
            </div>
            <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
              {allItems.length.toLocaleString()} scheduled items
              {syncedAt ? ` · synced ${formatTimeWithZone(syncedAt)}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Date navigation */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => navigatePeriod(-1)}
              className="h-7 px-2 rounded border cursor-pointer"
              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              aria-label="Previous"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setCursorDate(new Date())}
              className="h-7 px-2.5 rounded border cursor-pointer font-medium"
              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => navigatePeriod(1)}
              className="h-7 px-2 rounded border cursor-pointer"
              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              aria-label="Next"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Daily / Weekly / Monthly Switcher */}
          <div className="flex items-center rounded border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            {[
              { id: 'day', label: 'Daily' },
              { id: 'week', label: 'Weekly' },
              { id: 'month', label: 'Monthly' },
            ].map((m) => {
              const active = viewMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setViewMode(m.id)}
                  className="h-7 px-2.5 text-xs font-medium cursor-pointer"
                  style={
                    active
                      ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
                      : { background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                  }
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {/* Overlay toggles */}
          {msal.account ? (
            <button
              type="button"
              onClick={() => setShowOutlook((v) => !v)}
              className="h-7 px-2 rounded border cursor-pointer"
              style={
                showOutlook
                  ? { background: 'color-mix(in srgb, #0078D4 12%, var(--bg-surface))', borderColor: '#0078D4', color: '#0078D4' }
                  : { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-muted)' }
              }
              title={`Connected as ${msal.account.username}`}
            >
              Outlook M365 {syncingOutlook ? '…' : `(${outlookEvents.length})`}
            </button>
          ) : msal.isConfigured ? (
            <button
              type="button"
              onClick={() => void handleConnectM365()}
              className="h-7 px-2.5 rounded border font-medium flex items-center gap-1 cursor-pointer"
              style={{ borderColor: '#0078D4', color: '#0078D4', background: 'var(--bg-elevated)' }}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Connect M365</span>
            </button>
          ) : (
            <Link
              to="/portal/settings"
              className="h-7 px-2.5 rounded border font-medium flex items-center gap-1"
              style={{ borderColor: 'var(--border)', color: 'var(--text-muted)', background: 'var(--bg-elevated)' }}
              title="Add Entra App Client ID & Tenant Domain in Settings > Integrations"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Setup M365</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setShowSprints((v) => !v)}
            className="h-7 px-2 rounded border cursor-pointer"
            style={
              showSprints
                ? { background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }
                : { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-muted)' }
            }
          >
            Sprint Demos
          </button>
          <button
            type="button"
            onClick={() => setShowDeadlines((v) => !v)}
            className="h-7 px-2 rounded border cursor-pointer"
            style={
              showDeadlines
                ? { background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }
                : { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-muted)' }
            }
          >
            Deadlines
          </button>

          <button
            type="button"
            onClick={() => {
              setForm((p) => ({ ...p, event_date: cursorIso }));
              setShowAddForm((v) => !v);
            }}
            className="h-7 px-2.5 rounded border font-medium flex items-center gap-1 cursor-pointer"
            style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Event</span>
          </button>

          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="h-7 px-2 rounded border cursor-pointer disabled:opacity-50"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            aria-label="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Inline Add Event Form (zero modals) */}
      {showAddForm && (
        <form
          onSubmit={handleCreateEvent}
          className="px-4 py-2.5 border-b grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-8 gap-2 items-end text-xs shrink-0"
          style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
        >
          <label className="space-y-1 lg:col-span-2">
            <span style={{ color: 'var(--text-muted)' }}>Event Title</span>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="e.g. Rachael & Jish 1:1"
              className="w-full h-7 px-2 rounded border text-xs"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            />
          </label>
          <label className="space-y-1">
            <span style={{ color: 'var(--text-muted)' }}>Date</span>
            <input
              type="date"
              required
              value={form.event_date}
              onChange={(e) => setForm((p) => ({ ...p, event_date: e.target.value }))}
              className="w-full h-7 px-2 rounded border text-xs font-mono"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            />
          </label>
          <label className="space-y-1">
            <span style={{ color: 'var(--text-muted)' }}>Start (PST)</span>
            <input
              type="time"
              value={form.start_time}
              onChange={(e) => setForm((p) => ({ ...p, start_time: e.target.value }))}
              className="w-full h-7 px-2 rounded border text-xs font-mono"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            />
          </label>
          <label className="space-y-1">
            <span style={{ color: 'var(--text-muted)' }}>End (PST)</span>
            <input
              type="time"
              value={form.end_time}
              onChange={(e) => setForm((p) => ({ ...p, end_time: e.target.value }))}
              className="w-full h-7 px-2 rounded border text-xs font-mono"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            />
          </label>
          <label className="space-y-1">
            <span style={{ color: 'var(--text-muted)' }}>Recurrence</span>
            <select
              value={form.recurrence}
              onChange={(e) => setForm((p) => ({ ...p, recurrence: e.target.value }))}
              className="w-full h-7 px-2 rounded border text-xs"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              <option value="none">One-time</option>
              <option value="weekly">Weekly</option>
              <option value="biweekly">Biweekly</option>
            </select>
          </label>
          <label className="space-y-1">
            <span style={{ color: 'var(--text-muted)' }}>Category</span>
            <select
              value={form.category}
              onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
              className="w-full h-7 px-2 rounded border text-xs"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-1.5">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 h-7 px-2 rounded border font-medium cursor-pointer disabled:opacity-50"
              style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
            <button
              type="button"
              onClick={handleDownloadIcs}
              disabled={!form.title.trim()}
              title="Download .ics for Outlook / Google Calendar"
              className="h-7 px-2 rounded border cursor-pointer disabled:opacity-40"
              style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="h-7 px-1.5 rounded border cursor-pointer"
              style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
              aria-label="Close form"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <label className="space-y-1 lg:col-span-3">
            <span style={{ color: 'var(--text-muted)' }}>Attendees (comma-separated emails)</span>
            <input
              type="text"
              value={form.attendees}
              onChange={(e) => setForm((p) => ({ ...p, attendees: e.target.value }))}
              placeholder="e.g. Rachael.stclair@seattlecolleges.edu"
              className="w-full h-7 px-2 rounded border text-xs"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            />
          </label>
          <label className="space-y-1 lg:col-span-3">
            <span style={{ color: 'var(--text-muted)' }}>Location</span>
            <input
              type="text"
              value={form.location}
              onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
              placeholder="Microsoft Teams or room"
              className="w-full h-7 px-2 rounded border text-xs"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            />
          </label>
          <label className="flex items-center gap-2 h-7 lg:col-span-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.syncToOutlook}
              onChange={(e) => setForm((p) => ({ ...p, syncToOutlook: e.target.checked }))}
              disabled={!msal.account}
            />
            <span style={{ color: msal.account ? 'var(--text-primary)' : 'var(--text-muted)' }}>
              {msal.account ? 'Also push to Outlook (Teams)' : 'Outlook sync (connect M365)'}
            </span>
          </label>
        </form>
      )}

      {error && (
        <div
          className="mx-4 mt-3 px-3 py-2 rounded border text-xs select-text"
          style={{ borderColor: 'var(--status-error)', color: 'var(--status-error)', background: 'var(--bg-surface)' }}
        >
          {error}
        </div>
      )}

      {/* ── MONTHLY VIEW ───────────────────────────────────────────────────── */}
      {viewMode === 'month' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="grid grid-cols-7 border-b shrink-0" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="px-2 py-1.5 text-xs font-semibold text-center border-r last:border-r-0" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                {wd}
              </div>
            ))}
          </div>
          <div className="flex-1 min-h-0 grid grid-cols-7 grid-rows-6 overflow-y-auto">
            {monthDays.map((day) => {
              const iso = toIsoDate(day);
              const inMonth = day.getMonth() === cursorDate.getMonth();
              const isToday = iso === todayIso;
              const dayItems = itemsByDate.get(iso) || [];
              return (
                <div
                  key={iso}
                  onClick={() => {
                    setCursorDate(day);
                    setViewMode('day');
                  }}
                  className="border-r border-b p-1.5 flex flex-col gap-1 cursor-pointer min-h-[92px] overflow-hidden"
                  style={{
                    borderColor: 'var(--border)',
                    background: isToday
                      ? 'color-mix(in srgb, var(--accent) 6%, var(--bg-surface))'
                      : inMonth
                        ? 'var(--bg-surface)'
                        : 'var(--bg-primary)',
                    opacity: inMonth ? 1 : 0.55,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-mono font-semibold"
                      style={
                        isToday
                          ? { background: 'var(--accent)', color: 'var(--accent-fg, #ffffff)' }
                          : { color: 'var(--text-primary)' }
                      }
                    >
                      {day.getDate()}
                    </span>
                    {dayItems.length > 0 && (
                      <span className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                        {dayItems.length}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1 overflow-hidden">
                    {dayItems.slice(0, 3).map((it) => {
                      const tone = toneForSource(it.kind, it.category);
                      return (
                        <div
                          key={it.id}
                          title={`${it.title}${it.start_time ? ` (${it.start_time})` : ''}`}
                          className="px-1.5 py-0.5 rounded border text-[11px] truncate font-medium"
                          style={{ background: tone.bg, borderColor: tone.border, color: tone.color }}
                        >
                          {it.start_time ? `${it.start_time} ` : ''}
                          {it.title}
                        </div>
                      );
                    })}
                    {dayItems.length > 3 && (
                      <div className="text-[11px] px-1" style={{ color: 'var(--text-muted)' }}>
                        +{dayItems.length - 3} more
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── WEEKLY VIEW ────────────────────────────────────────────────────── */}
      {viewMode === 'week' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
          {/* Week Day Headers + All-Day Row */}
          <div className="grid grid-cols-[64px_repeat(7,1fr)] border-b shrink-0" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
            <div className="p-2 border-r" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
              All-day
            </div>
            {weekDays.map((day) => {
              const iso = toIsoDate(day);
              const isToday = iso === todayIso;
              const allDay = (itemsByDate.get(iso) || []).filter((it) => !it.start_time);
              return (
                <div
                  key={iso}
                  onClick={() => {
                    setCursorDate(day);
                    setViewMode('day');
                  }}
                  className="p-1.5 border-r last:border-r-0 space-y-1 cursor-pointer"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center justify-between">
                    <span style={{ color: 'var(--text-muted)' }}>{WEEKDAYS[day.getDay()]}</span>
                    <span
                      className="w-6 h-6 rounded-full flex items-center justify-center font-mono font-semibold"
                      style={
                        isToday
                          ? { background: 'var(--accent)', color: 'var(--accent-fg, #ffffff)' }
                          : { color: 'var(--text-primary)' }
                      }
                    >
                      {day.getDate()}
                    </span>
                  </div>
                  {allDay.map((it) => {
                    const tone = toneForSource(it.kind, it.category);
                    return (
                      <div
                        key={it.id}
                        className="px-1.5 py-0.5 rounded border text-[11px] truncate font-medium"
                        style={{ background: tone.bg, borderColor: tone.border, color: tone.color }}
                      >
                        {it.title}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>

          {/* Hourly Rows */}
          <div className="flex-1 min-h-0 overflow-y-auto">
            {HOURS.map((h) => (
              <div key={h} className="grid grid-cols-[64px_repeat(7,1fr)] border-b min-h-[48px]" style={{ borderColor: 'var(--border)' }}>
                <div className="px-2 py-1 text-right font-mono border-r" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                  {formatHour(h)}
                </div>
                {weekDays.map((day) => {
                  const iso = toIsoDate(day);
                  const timed = (itemsByDate.get(iso) || []).filter((it) => parseHourFromTime(it.start_time) === h);
                  return (
                    <div key={`${iso}-${h}`} className="p-1 border-r last:border-r-0 space-y-1" style={{ borderColor: 'var(--border)', background: 'var(--bg-surface)' }}>
                      {timed.map((it) => {
                        const tone = toneForSource(it.kind, it.category);
                        return (
                          <div
                            key={it.id}
                            className="px-1.5 py-1 rounded border text-[11px] font-medium"
                            style={{ background: tone.bg, borderColor: tone.border, color: tone.color }}
                          >
                            <div className="truncate">{it.title}</div>
                            <div className="font-mono opacity-80">
                              {it.start_time}{it.end_time ? `–${it.end_time}` : ''}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── DAILY VIEW ─────────────────────────────────────────────────────── */}
      {viewMode === 'day' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
          {/* All-day items for cursorDate */}
          {(() => {
            const dayAll = itemsByDate.get(cursorIso) || [];
            const allDay = dayAll.filter((it) => !it.start_time);
            return (
              <>
                <div className="px-4 py-2 border-b shrink-0 space-y-1.5" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
                  <div className="font-semibold" style={{ color: 'var(--text-muted)' }}>
                    All-day Milestones, Demos &amp; Deadlines ({allDay.length.toLocaleString()})
                  </div>
                  {allDay.length === 0 ? (
                    <div style={{ color: 'var(--text-muted)' }}>No all-day items on {cursorIso}.</div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {allDay.map((it) => {
                        const tone = toneForSource(it.kind, it.category);
                        return (
                          <div
                            key={it.id}
                            className="px-2.5 py-1 rounded border font-medium"
                            style={{ background: tone.bg, borderColor: tone.border, color: tone.color }}
                          >
                            {it.title} {it.location ? `· ${it.location}` : ''}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Hourly schedule */}
                <div className="flex-1 min-h-0 overflow-y-auto">
                  {HOURS.map((h) => {
                    const slotItems = dayAll.filter((it) => parseHourFromTime(it.start_time) === h);
                    return (
                      <div key={h} className="grid grid-cols-[76px_1fr] border-b min-h-[52px]" style={{ borderColor: 'var(--border)' }}>
                        <div className="px-3 py-2 text-right font-mono border-r" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                          {formatHour(h)}
                        </div>
                        <div className="p-1.5 space-y-1.5" style={{ background: 'var(--bg-surface)' }}>
                          {slotItems.map((it) => {
                            const tone = toneForSource(it.kind, it.category);
                            return (
                              <div
                                key={it.id}
                                className="px-3 py-2 rounded border flex flex-wrap items-center justify-between gap-2"
                                style={{ background: tone.bg, borderColor: tone.border, color: tone.color }}
                              >
                                <div className="space-y-0.5">
                                  <div className="font-semibold">{it.title}</div>
                                  <div className="flex items-center gap-3 opacity-85">
                                    <span className="flex items-center gap-1 font-mono">
                                      <Clock className="w-3 h-3" />
                                      {it.start_time}{it.end_time ? ` – ${it.end_time}` : ''}
                                    </span>
                                    {it.location && (
                                      <span className="flex items-center gap-1">
                                        <MapPin className="w-3 h-3" />
                                        {it.location}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <span className="px-2 py-0.5 rounded border text-[11px]" style={{ borderColor: tone.border }}>
                                  {it.category}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
}
