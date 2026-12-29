import React from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
} from 'lucide-react';
import { normalizeWorkItemStatus } from '@/shared/lib/backlogEpics';
import { extractTaskDueIso, formatShortDueLabel } from '@/shared/lib/taskDisplay';

function getPriorityStyle(prio) {
  const p = String(prio || 'P2').toUpperCase();
  if (p === 'P0') {
    return {
      color: 'var(--status-error)',
      background: 'color-mix(in srgb, var(--status-error) 14%, transparent)',
      borderColor: 'color-mix(in srgb, var(--status-error) 35%, transparent)',
    };
  }
  if (p === 'P1') {
    return {
      color: 'var(--status-warn)',
      background: 'color-mix(in srgb, var(--status-warn) 14%, transparent)',
      borderColor: 'color-mix(in srgb, var(--status-warn) 35%, transparent)',
    };
  }
  return {
    color: 'var(--text-muted)',
    background: 'var(--bg-secondary)',
    borderColor: 'var(--border)',
  };
}

export default function MyTasksCardView({
  groups = [],
  collapsedGroups = {},
  onToggleGroup,
  selectedId = null,
  saving = false,
  todayIso,
  getRowDisplay,
  onSelect,
  onToggleDone,
  onCycleStatus,
  statusMeta,
}) {
  return (
    <div className="pb-12">
      {groups.map((group) => {
        const isCollapsed = Boolean(collapsedGroups[group.key]);

        return (
          <div key={group.key}>
            <button
              type="button"
              onClick={() => onToggleGroup?.(group.key)}
              className="w-full px-4 py-2 border-b flex items-center justify-between gap-2 text-left cursor-pointer"
              style={{
                background: 'var(--bg-secondary)',
                borderColor: 'var(--border)',
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                {isCollapsed ? (
                  <ChevronRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                )}
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: group.dot }}
                />
                <span className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                  {group.label}
                </span>
              </div>
              <span
                className="px-1.5 py-0.5 rounded text-xs font-medium shrink-0"
                style={{ background: 'var(--bg-surface)', color: 'var(--text-muted)' }}
              >
                {group.items.length.toLocaleString()}
              </span>
            </button>

            {!isCollapsed && (
              <div
                className="p-4 border-b grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3"
                style={{ borderColor: 'var(--border)' }}
              >
                {group.items.map((row) => {
                  const rd = row?.data || {};
                  const isSel = selectedId === row.id;
                  const normSt = normalizeWorkItemStatus(rd.item_status || row.status);
                  const isDone = normSt === 'done';
                  const stMeta = (statusMeta && statusMeta[normSt]) || statusMeta?.ready || {
                    label: normSt,
                    dot: 'var(--text-muted)',
                    bg: 'var(--bg-secondary)',
                    color: 'var(--text-secondary)',
                    border: 'var(--border)',
                  };
                  const prio = String(rd.priority || 'P2').toUpperCase();
                  const disp = getRowDisplay(row);
                  const dueMeta = formatShortDueLabel(extractTaskDueIso(rd), todayIso);
                  const dueStyle =
                    dueMeta?.tone === 'error'
                      ? {
                          color: 'var(--status-error)',
                          background: 'color-mix(in srgb, var(--status-error) 12%, transparent)',
                        }
                      : dueMeta?.tone === 'warn'
                        ? {
                            color: 'var(--status-warn)',
                            background: 'color-mix(in srgb, var(--status-warn) 12%, transparent)',
                          }
                        : {
                            color: 'var(--text-muted)',
                            background: 'var(--bg-secondary)',
                          };

                  return (
                    <div
                      key={row.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelect?.(row.id)}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelect?.(row.id);
                        }
                      }}
                      className="rounded-lg border p-3.5 flex flex-col justify-between gap-3 cursor-pointer transition-colors"
                      style={{
                        background: isSel ? 'var(--accent-soft)' : 'var(--bg-surface)',
                        borderColor: isSel ? 'var(--accent)' : 'var(--border)',
                        color: 'var(--text-primary)',
                      }}
                      onMouseEnter={(e) => {
                        if (!isSel) e.currentTarget.style.background = 'var(--bg-elevated)';
                      }}
                      onMouseLeave={(e) => {
                        if (!isSel) e.currentTarget.style.background = 'var(--bg-surface)';
                      }}
                    >
                      {/* Top row: Complete toggle + Priority | Status cycle chip */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleDone?.(row, isDone);
                            }}
                            title={isDone ? 'Reopen task' : 'Mark done'}
                            aria-label={isDone ? `Reopen ${disp.title}` : `Mark ${disp.title} done`}
                            className="p-0.5 rounded-full shrink-0 cursor-pointer transition-opacity hover:opacity-80 disabled:opacity-50"
                            style={{ color: isDone ? 'var(--status-ok)' : 'var(--text-muted)' }}
                          >
                            {isDone ? <CheckCircle2 className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
                          </button>
                          <span
                            className="px-1.5 py-0.5 rounded border text-xs font-semibold shrink-0"
                            style={getPriorityStyle(prio)}
                          >
                            {prio}
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={saving}
                          onClick={(e) => {
                            e.stopPropagation();
                            onCycleStatus?.(row);
                          }}
                          title="Click to cycle status (Ready → In Progress → Blocked)"
                          className="px-2 py-0.5 rounded-full border inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer hover:opacity-85 disabled:opacity-50 shrink-0"
                          style={{
                            background: stMeta.bg,
                            borderColor: stMeta.border,
                            color: stMeta.color,
                          }}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ background: stMeta.dot }}
                          />
                          <span>{stMeta.label}</span>
                        </button>
                      </div>

                      {/* Middle: Title + optional description preview */}
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div
                          className={`text-[13px] font-semibold leading-snug line-clamp-2 ${isDone ? 'line-through opacity-65' : ''}`}
                          style={{ color: isDone ? 'var(--text-muted)' : 'var(--text-primary)' }}
                        >
                          {disp.title}
                        </div>
                        {rd.description && (
                          <p
                            className="text-xs leading-relaxed line-clamp-2"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {String(rd.description)}
                          </p>
                        )}
                      </div>

                      {/* Bottom row: Source tag + Due chip */}
                      <div
                        className="pt-2.5 border-t flex items-center justify-between gap-2"
                        style={{ borderColor: 'var(--border)' }}
                      >
                        <span
                          className="px-2 py-0.5 rounded border text-xs truncate max-w-[170px]"
                          style={{
                            background: 'var(--bg-secondary)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-secondary)',
                          }}
                          title={disp.sourceTag}
                        >
                          {disp.sourceTag}
                        </span>
                        {dueMeta && (
                          <span
                            className="px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap shrink-0"
                            style={dueStyle}
                          >
                            {dueMeta.label}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
