import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ListChecks,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { formatDateTimeWithZone } from 'synolic.core/footer';
import { supabaseHub } from '@/shared/lib/supabase';
import { getViewAsHeaders } from '@/shared/lib/viewAs';
import { updateEntity } from '@/shared/lib/synolicPrimitives';
import { cleanTaskDisplay } from '@/shared/lib/taskDisplay';
import { useAuth } from '@/shared/contexts/AuthContext';
import { Circle } from 'lucide-react';

const FILTER_TABS = [
  { id: 'all', label: 'All' },
  { id: 'blocked', label: 'Blocked' },
  { id: 'due', label: 'Due & Overdue' },
  { id: 'high_priority', label: 'High Priority' },
  { id: 'in_progress', label: 'In Progress' },
];

const DEFAULT_VISIBLE_ROWS = 8;

function getLocalTodayIso(timeZone = 'America/Los_Angeles') {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatReadableDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate))) {
    return '';
  }
  const [y, m, d] = String(isoDate).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(dt);
}

function formatShortDueDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate))) {
    return String(isoDate || '');
  }
  const [y, m, d] = String(isoDate).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  }).format(dt);
}

function getPriorityStyle(priority) {
  const p = String(priority || 'P2').toUpperCase();
  if (p === 'P0') {
    return {
      color: 'var(--status-error)',
      backgroundColor: 'color-mix(in srgb, var(--status-error) 14%, transparent)',
      borderColor: 'color-mix(in srgb, var(--status-error) 35%, transparent)',
    };
  }
  if (p === 'P1') {
    return {
      color: 'var(--status-warn)',
      backgroundColor: 'color-mix(in srgb, var(--status-warn) 14%, transparent)',
      borderColor: 'color-mix(in srgb, var(--status-warn) 35%, transparent)',
    };
  }
  return {
    color: 'var(--text-secondary)',
    backgroundColor: 'var(--bg-secondary)',
    borderColor: 'var(--border)',
  };
}

function getStatusBadge(status) {
  if (status === 'blocked') {
    return {
      label: 'Blocked',
      style: {
        color: 'var(--status-error)',
        backgroundColor: 'color-mix(in srgb, var(--status-error) 12%, transparent)',
        borderColor: 'color-mix(in srgb, var(--status-error) 30%, transparent)',
      },
    };
  }
  if (status === 'in_progress') {
    return {
      label: 'In Progress',
      style: {
        color: 'var(--accent)',
        backgroundColor: 'var(--accent-soft)',
        borderColor: 'color-mix(in srgb, var(--accent) 30%, transparent)',
      },
    };
  }
  return {
    label: 'Ready',
    style: {
      color: 'var(--text-muted)',
      backgroundColor: 'var(--bg-secondary)',
      borderColor: 'var(--border)',
    },
  };
}

function recomputeSummaryFromItems(items, prevSummary = {}) {
  const blocked = items.filter((i) => i.item_status === 'blocked').length;
  const overdue = items.filter((i) => i.due_bucket === 'overdue').length;
  const dueToday = items.filter((i) => i.due_bucket === 'today').length;
  const dueSoon = items.filter((i) => i.due_bucket === 'soon').length;
  const highPriority = items.filter((i) => i.priority === 'P0' || i.priority === 'P1').length;
  const inProgress = items.filter((i) => i.item_status === 'in_progress').length;
  const ready = items.filter((i) => i.item_status === 'ready').length;
  return {
    ...prevSummary,
    total_open: items.length,
    blocked,
    overdue,
    due_today: dueToday,
    due_soon: dueSoon,
    high_priority: highPriority,
    in_progress: inProgress,
    ready,
  };
}

const DailyPlateSection = ({ compact = false, onTasksChanged }) => {
  const navigate = useNavigate();
  const { user, viewAs } = useAuth();
  const [plate, setPlate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [completingId, setCompletingId] = useState(null);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('all');
  const [showAll, setShowAll] = useState(false);

  const loadPlate = useCallback(
    async ({ isBackground = false } = {}) => {
      if (!user) {
        setPlate(null);
        setLoading(false);
        return;
      }
      if (!isBackground) setLoading(true);
      setError('');
      try {
        const { data: sessionData } = await supabaseHub.auth.getSession();
        const token = sessionData?.session?.access_token || '';
        if (!token) {
          setPlate(null);
          setLoading(false);
          return;
        }
        const res = await fetch('/api/daily-plate', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            ...getViewAsHeaders(),
          },
          credentials: 'omit',
          cache: 'no-store',
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json?.ok === false) {
          throw new Error(json?.error || `HTTP ${res.status}`);
        }
        setPlate(json.plate || null);
      } catch (err) {
        setError(err?.message || 'Unable to load daily briefing.');
      } finally {
        setLoading(false);
      }
    },
    [user]
  );

  const handleRefresh = useCallback(async () => {
    if (!user || refreshing) return;
    setRefreshing(true);
    setError('');
    try {
      const { data: sessionData } = await supabaseHub.auth.getSession();
      const token = sessionData?.session?.access_token || '';
      if (!token) return;
      const res = await fetch('/api/daily-plate', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          ...getViewAsHeaders(),
        },
        credentials: 'omit',
        cache: 'no-store',
      });
      if (res.status === 403) {
        await loadPlate({ isBackground: true });
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.ok === false) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      setPlate(json.plate || null);
      onTasksChanged?.();
    } catch (err) {
      setError(err?.message || 'Unable to refresh daily briefing.');
    } finally {
      setRefreshing(false);
    }
  }, [user, refreshing, loadPlate, onTasksChanged]);

  useEffect(() => {
    void loadPlate();
  }, [loadPlate, viewAs?.role, viewAs?.workspace, viewAs?.personEmail]);

  useEffect(() => {
    const onUpdated = () => {
      void loadPlate({ isBackground: true });
    };
    window.addEventListener('synolic:primitives-updated', onUpdated);
    return () => window.removeEventListener('synolic:primitives-updated', onUpdated);
  }, [loadPlate]);

  const allItems = useMemo(() => {
    if (!plate) return [];
    if (Array.isArray(plate.items)) return plate.items;
    return [];
  }, [plate]);

  const summary = useMemo(() => {
    if (plate?.summary && typeof plate.summary === 'object') return plate.summary;
    return recomputeSummaryFromItems(allItems);
  }, [plate, allItems]);

  const filteredItems = useMemo(() => {
    if (activeTab === 'blocked') {
      return allItems.filter((i) => i.item_status === 'blocked');
    }
    if (activeTab === 'due') {
      return allItems.filter((i) => i.due_bucket === 'overdue' || i.due_bucket === 'today');
    }
    if (activeTab === 'high_priority') {
      return allItems.filter((i) => i.priority === 'P0' || i.priority === 'P1');
    }
    if (activeTab === 'in_progress') {
      return allItems.filter((i) => i.item_status === 'in_progress');
    }
    return allItems;
  }, [allItems, activeTab]);

  const visibleLimit = showAll ? filteredItems.length : compact ? 5 : DEFAULT_VISIBLE_ROWS;
  const visibleItems = filteredItems.slice(0, visibleLimit);
  const remainingCount = Math.max(0, filteredItems.length - visibleItems.length);

  const isStale = useMemo(() => {
    if (!plate?.plate_date) return false;
    const todayIso = getLocalTodayIso(plate.timezone || 'America/Los_Angeles');
    return String(plate.plate_date) < todayIso;
  }, [plate]);

  const tabCounts = useMemo(
    () => ({
      all: Number(summary.total_open || 0),
      blocked: Number(summary.blocked || 0),
      due: Number(summary.overdue || 0) + Number(summary.due_today || 0),
      high_priority: Number(summary.high_priority || 0),
      in_progress: Number(summary.in_progress || 0),
    }),
    [summary]
  );

  const handleComplete = useCallback(
    async (item) => {
      if (!item?.id || completingId) return;
      setCompletingId(item.id);
      setError('');

      const prevPlate = plate;
      setPlate((cur) => {
        if (!cur) return cur;
        const nextItems = (Array.isArray(cur.items) ? cur.items : []).filter((i) => i.id !== item.id);
        return {
          ...cur,
          items: nextItems,
          summary: recomputeSummaryFromItems(nextItems, cur.summary),
        };
      });

      const dataPatch = {
        item_status: 'done',
        ...(String(item.entity_type || '').startsWith('c6951_') ? { status: 'done' } : {}),
      };
      const res = await updateEntity(item.id, {
        entity_type: item.entity_type || 'work_item',
        data: dataPatch,
      });

      if (!res.ok) {
        setPlate(prevPlate);
        setError(res.error || 'Could not mark task complete.');
        setCompletingId(null);
        return;
      }

      onTasksChanged?.();
      window.dispatchEvent(new CustomEvent('synolic:primitives-updated'));
      setCompletingId(null);

      // Persist updated global snapshot in the background for admin sessions.
      void (async () => {
        try {
          const { data: sessionData } = await supabaseHub.auth.getSession();
          const token = sessionData?.session?.access_token || '';
          if (!token) return;
          const postRes = await fetch('/api/daily-plate', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              ...getViewAsHeaders(),
            },
            credentials: 'omit',
            cache: 'no-store',
          });
          if (postRes.ok) {
            const json = await postRes.json().catch(() => null);
            if (json?.ok && json.plate) {
              setPlate(json.plate);
            }
          }
        } catch {
          // Non-fatal background sync.
        }
      })();
    },
    [plate, completingId, onTasksChanged]
  );

  const readableDate = formatReadableDate(plate?.plate_date || getLocalTodayIso());
  const updatedLabel = plate?.generated_at ? formatDateTimeWithZone(plate.generated_at) : '';

  return (
    <section
      aria-label="What's on my plate"
      className="rounded-lg border overflow-hidden w-full"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border)',
        color: 'var(--text-primary)',
      }}
    >
      {/* Header Bar */}
      <div
        className={`flex ${compact ? 'flex-col gap-2 px-3 py-2.5' : 'flex-wrap items-center justify-between gap-3 px-4 py-3'} border-b`}
        style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className="w-7 h-7 rounded-md border flex items-center justify-center shrink-0 mt-0.5"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'color-mix(in srgb, var(--accent) 28%, transparent)',
              color: 'var(--accent)',
            }}
          >
            <ListChecks className="size-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                What's on my plate
              </h2>
              {readableDate && (
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {readableDate}
                </span>
              )}
              {isStale && (
                <span
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-xs font-medium"
                  style={{
                    color: 'var(--status-warn)',
                    backgroundColor: 'color-mix(in srgb, var(--status-warn) 12%, transparent)',
                    borderColor: 'color-mix(in srgb, var(--status-warn) 32%, transparent)',
                  }}
                >
                  <CalendarClock className="size-3" />
                  <span>Previous snapshot</span>
                </span>
              )}
            </div>
            <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
              {updatedLabel
                ? `Updated ${updatedLabel} · ${plate?.schedule_label || 'Daily at 5:00 AM PT'}`
                : plate?.schedule_label || 'Daily at 5:00 AM PT'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer transition-colors disabled:opacity-60"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border)',
              color: 'var(--text-secondary)',
            }}
          >
            <RefreshCw className={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/collaboration/home/tasks?assignee=me')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors"
            style={{
              color: 'var(--accent)',
              backgroundColor: 'var(--accent-soft)',
            }}
          >
            <span>All tasks</span>
            <ArrowRight className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Inline Filter Tabs (Flat Underline Tabs) */}
      <div
        className="flex items-center gap-1 px-3 border-b overflow-x-auto"
        style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-surface)' }}
        role="tablist"
        aria-label="Filter daily plate tasks"
      >
        {FILTER_TABS.map((tab) => {
          const count = tabCounts[tab.id] || 0;
          const isActive = activeTab === tab.id;
          let countStyle = {
            color: isActive ? 'var(--accent)' : 'var(--text-muted)',
            backgroundColor: isActive ? 'var(--accent-soft)' : 'var(--bg-secondary)',
          };
          if (tab.id === 'blocked' && count > 0) {
            countStyle = {
              color: 'var(--status-error)',
              backgroundColor: 'color-mix(in srgb, var(--status-error) 12%, transparent)',
            };
          } else if (tab.id === 'due' && count > 0) {
            countStyle = {
              color: 'var(--status-warn)',
              backgroundColor: 'color-mix(in srgb, var(--status-warn) 12%, transparent)',
            };
          } else if (tab.id === 'high_priority' && count > 0) {
            countStyle = {
              color: 'var(--accent)',
              backgroundColor: 'var(--accent-soft)',
            };
          }

          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                setActiveTab(tab.id);
                setShowAll(false);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 border-b-2 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors"
              style={{
                borderBottomColor: isActive ? 'var(--accent)' : 'transparent',
                color: isActive ? 'var(--accent)' : 'var(--text-secondary)',
                backgroundColor: 'transparent',
              }}
            >
              <span>{tab.label}</span>
              <span
                className="px-1.5 py-0.5 rounded text-xs leading-none"
                style={countStyle}
              >
                {count.toLocaleString()}
              </span>
            </button>
          );
        })}
      </div>

      {/* Inline Error Banner */}
      {error && (
        <div
          className="flex items-center gap-2 px-4 py-2 border-b text-xs"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--status-error) 10%, transparent)',
            borderColor: 'color-mix(in srgb, var(--status-error) 28%, transparent)',
            color: 'var(--status-error)',
          }}
        >
          <AlertCircle className="size-3.5 shrink-0" />
          <span className="truncate">{error}</span>
        </div>
      )}

      {/* Task Rows */}
      {loading ? (
        <div
          className="flex items-center justify-center gap-2 py-8 px-4 text-xs"
          style={{ color: 'var(--text-muted)' }}
        >
          <Loader2 className="size-4 animate-spin" />
          <span>Loading your daily plate...</span>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="py-7 px-4 text-center flex flex-col items-center gap-2">
          <CheckCircle2 className="size-5" style={{ color: 'var(--status-ok)' }} />
          <p className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
            {activeTab === 'all'
              ? 'Your plate is clear — no blocked, due, or open tasks right now.'
              : 'No matching tasks in this filter right now.'}
          </p>
          <button
            type="button"
            onClick={() => navigate('/collaboration/home/tasks?assignee=me')}
            className="text-xs font-medium cursor-pointer hover:underline"
            style={{ color: 'var(--accent)' }}
          >
            Open backlog workspace
          </button>
        </div>
      ) : (
        <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
          {visibleItems.map((item) => {
            const statusMeta = getStatusBadge(item.item_status);
            const prioStyle = getPriorityStyle(item.priority);
            const cleaned = cleanTaskDisplay(item.title, {
              sourceWorkspaceName: item.source_workspace_name,
              sourceAppName: item.source_app_name,
              sourceAppSlug: item.source_app_slug,
            });
            const custodianLabel = cleaned.sourceTag;
            const dueText =
              item.due_bucket === 'overdue'
                ? `Overdue · ${formatShortDueDate(item.due_date)}`
                : item.due_bucket === 'today'
                  ? 'Due today'
                  : item.due_date
                    ? `Due ${formatShortDueDate(item.due_date)}`
                    : '';
            const dueStyle =
              item.due_bucket === 'overdue'
                ? {
                    color: 'var(--status-error)',
                    backgroundColor: 'color-mix(in srgb, var(--status-error) 12%, transparent)',
                  }
                : item.due_bucket === 'today'
                  ? {
                      color: 'var(--status-warn)',
                      backgroundColor: 'color-mix(in srgb, var(--status-warn) 12%, transparent)',
                    }
                  : {
                      color: 'var(--text-muted)',
                      backgroundColor: 'var(--bg-secondary)',
                    };

            return (
              <div
                key={item.id}
                className={`flex items-center gap-2.5 ${compact ? 'px-3 py-2' : 'px-4 py-2.5'} transition-colors`}
                style={{ borderColor: 'var(--border)' }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = 'var(--bg-elevated)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'transparent';
                }}
              >
                <button
                  type="button"
                  onClick={() => void handleComplete(item)}
                  disabled={completingId === item.id}
                  title="Mark done"
                  aria-label={`Mark "${cleaned.title}" done`}
                  className="p-0.5 rounded-full shrink-0 cursor-pointer transition-colors disabled:opacity-50"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {completingId === item.id ? (
                    <Loader2 className="size-4 animate-spin" style={{ color: 'var(--accent)' }} />
                  ) : (
                    <Circle className="size-4" />
                  )}
                </button>

                <span
                  className="px-1.5 py-0.5 rounded border text-xs font-semibold shrink-0"
                  style={prioStyle}
                >
                  {item.priority || 'P2'}
                </span>

                <button
                  type="button"
                  onClick={() => navigate(item.href || '/collaboration/home/tasks?assignee=me')}
                  className="flex-1 min-w-0 text-left cursor-pointer group"
                >
                  <div
                    className="text-xs font-medium truncate group-hover:underline"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {cleaned.title}
                  </div>
                  {compact && (custodianLabel || dueText) && (
                    <div className="flex items-center gap-1.5 mt-0.5 text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                      {custodianLabel && <span className="truncate">{custodianLabel}</span>}
                      {dueText && <span className="shrink-0">{dueText}</span>}
                    </div>
                  )}
                </button>

                {!compact && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {dueText && (
                      <span className="px-1.5 py-0.5 rounded text-xs font-medium whitespace-nowrap" style={dueStyle}>
                        {dueText}
                      </span>
                    )}
                    {item.item_status === 'blocked' || item.item_status === 'in_progress' ? (
                      <span
                        className="px-1.5 py-0.5 rounded border text-xs font-medium whitespace-nowrap"
                        style={statusMeta.style}
                      >
                        {statusMeta.label}
                      </span>
                    ) : null}
                    {custodianLabel && (
                      <span
                        className="px-1.5 py-0.5 rounded border text-xs max-w-[140px] truncate"
                        style={{
                          color: 'var(--text-secondary)',
                          backgroundColor: 'var(--bg-secondary)',
                          borderColor: 'var(--border)',
                        }}
                        title={custodianLabel}
                      >
                        {custodianLabel}
                      </span>
                    )}
                    {item.origin_layer === 'sdp_disclosed' && (
                      <span
                        className="px-1.5 py-0.5 rounded border text-xs font-medium whitespace-nowrap"
                        style={{
                          color: 'var(--accent)',
                          backgroundColor: 'var(--accent-soft)',
                          borderColor: 'color-mix(in srgb, var(--accent) 28%, transparent)',
                        }}
                      >
                        From SDP
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Expand / Collapse Footer */}
      {!loading && (remainingCount > 0 || (showAll && filteredItems.length > (compact ? 5 : DEFAULT_VISIBLE_ROWS))) && (
        <div
          className="px-4 py-2 border-t flex items-center justify-between"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-secondary)' }}
        >
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Showing {visibleItems.length.toLocaleString()} of {filteredItems.length.toLocaleString()}
          </span>
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="text-xs font-medium cursor-pointer hover:underline"
            style={{ color: 'var(--accent)' }}
          >
            {showAll ? 'Show less' : `Show all ${filteredItems.length.toLocaleString()} items`}
          </button>
        </div>
      )}
    </section>
  );
};

export default DailyPlateSection;
