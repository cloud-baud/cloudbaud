import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  GripVertical,
} from 'lucide-react';
import { normalizeWorkItemStatus } from '@/shared/lib/backlogEpics';
import { extractTaskDueIso, formatShortDueLabel } from '@/shared/lib/taskDisplay';

const KANBAN_COLUMNS = [
  { key: 'ready', label: 'Ready', dot: 'var(--text-muted)' },
  { key: 'in_progress', label: 'In Progress', dot: 'var(--accent)' },
  { key: 'blocked', label: 'Blocked', dot: 'var(--status-error)' },
  { key: 'done', label: 'Done', dot: 'var(--status-ok)' },
];

const COLUMN_KEYS = KANBAN_COLUMNS.map((c) => c.key);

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

export default function MyTasksKanbanView({
  items = [],
  selectedId = null,
  saving = false,
  todayIso,
  getRowDisplay,
  onSelect,
  onMoveStatus,
  onToggleDone,
}) {
  const [draggingId, setDraggingId] = useState(null);
  const [dragOverCol, setDragOverCol] = useState(null);

  const buckets = useMemo(() => {
    const map = { ready: [], in_progress: [], blocked: [], done: [] };
    for (const row of items) {
      const st = normalizeWorkItemStatus(row?.data?.item_status || row?.status);
      const colKey = COLUMN_KEYS.includes(st) ? st : 'ready';
      map[colKey].push(row);
    }
    return map;
  }, [items]);

  const handleDragStart = (e, row) => {
    setDraggingId(row.id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(row.id));
  };

  const handleDragEnd = () => {
    setDraggingId(null);
    setDragOverCol(null);
  };

  const handleDragOver = (e, colKey) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverCol !== colKey) setDragOverCol(colKey);
  };

  const handleDrop = (e, colKey) => {
    e.preventDefault();
    const droppedId = draggingId || e.dataTransfer.getData('text/plain');
    setDraggingId(null);
    setDragOverCol(null);
    if (!droppedId || saving) return;
    const row = items.find((r) => String(r.id) === String(droppedId));
    if (!row) return;
    const curStatus = normalizeWorkItemStatus(row?.data?.item_status || row?.status);
    if (curStatus === colKey) return;
    onMoveStatus?.(row, colKey);
  };

  return (
    <div className="p-3 flex-1 min-h-0 h-full grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 items-stretch">
      {KANBAN_COLUMNS.map((col, colIdx) => {
        const colItems = buckets[col.key] || [];
        const isOver = dragOverCol === col.key;

        return (
          <div
            key={col.key}
            onDragOver={(e) => handleDragOver(e, col.key)}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) {
                setDragOverCol((cur) => (cur === col.key ? null : cur));
              }
            }}
            onDrop={(e) => handleDrop(e, col.key)}
            className="rounded-lg border flex flex-col h-full min-h-65 md:min-h-0 overflow-hidden transition-colors"
            style={{
              background: isOver ? 'var(--accent-soft)' : 'var(--bg-secondary)',
              borderColor: isOver ? 'var(--accent)' : 'var(--border)',
            }}
          >
            {/* Column Header */}
            <div
              className="px-3 py-2.5 border-b flex items-center justify-between gap-2 shrink-0"
              style={{ borderColor: 'var(--border)' }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: col.dot }}
                />
                <span className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                  {col.label}
                </span>
              </div>
              <span
                className="px-1.5 py-0.5 rounded text-xs font-medium shrink-0"
                style={{ background: 'var(--bg-surface)', color: 'var(--text-muted)' }}
              >
                {colItems.length.toLocaleString()}
              </span>
            </div>

            {/* Column Cards */}
            <div className="p-2.5 space-y-2 flex-1 min-h-0 overflow-y-auto flex flex-col">
              {colItems.length === 0 ? (
                <div
                  className="flex-1 rounded-md border border-dashed flex items-center justify-center p-4 text-center text-xs"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                >
                  Drop tasks here
                </div>
              ) : (
                colItems.map((row) => {
                  const rd = row?.data || {};
                  const isSel = selectedId === row.id;
                  const isDragging = draggingId === row.id;
                  const isDone = col.key === 'done';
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

                  const prevColKey = colIdx > 0 ? KANBAN_COLUMNS[colIdx - 1].key : null;
                  const nextColKey = colIdx < KANBAN_COLUMNS.length - 1 ? KANBAN_COLUMNS[colIdx + 1].key : null;

                  return (
                    <div
                      key={row.id}
                      draggable={!saving}
                      onDragStart={(e) => handleDragStart(e, row)}
                      onDragEnd={handleDragEnd}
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
                      className={`rounded-lg border p-3 cursor-pointer space-y-2 transition-colors ${isDragging ? 'opacity-50' : ''}`}
                      style={{
                        background: isSel ? 'var(--accent-soft)' : 'var(--bg-surface)',
                        borderColor: isSel ? 'var(--accent)' : 'var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {/* Top row: Priority + Source + Drag grip */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="px-1.5 py-0.5 rounded border text-xs font-semibold shrink-0"
                            style={getPriorityStyle(prio)}
                          >
                            {prio}
                          </span>
                          <span
                            className="px-1.5 py-0.5 rounded border text-xs truncate max-w-35"
                            style={{
                              background: 'var(--bg-secondary)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-secondary)',
                            }}
                            title={disp.sourceTag}
                          >
                            {disp.sourceTag}
                          </span>
                        </div>
                        <GripVertical className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                      </div>

                      {/* Title */}
                      <div
                        className={`text-[13px] font-medium leading-snug line-clamp-2 ${isDone ? 'line-through opacity-65' : ''}`}
                        style={{ color: isDone ? 'var(--text-muted)' : 'var(--text-primary)' }}
                      >
                        {disp.title}
                      </div>

                      {/* Due chip */}
                      {dueMeta && (
                        <div>
                          <span
                            className="inline-flex px-1.5 py-0.5 rounded text-xs font-medium"
                            style={dueStyle}
                          >
                            {dueMeta.label}
                          </span>
                        </div>
                      )}

                      {/* Footer: Quick move arrows + Done toggle */}
                      <div
                        className="pt-2 border-t flex items-center justify-between gap-2"
                        style={{ borderColor: 'var(--border)' }}
                      >
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={!prevColKey || saving}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (prevColKey) onMoveStatus?.(row, prevColKey);
                            }}
                            title={prevColKey ? `Move to ${KANBAN_COLUMNS[colIdx - 1].label}` : undefined}
                            aria-label={prevColKey ? `Move ${disp.title} to ${KANBAN_COLUMNS[colIdx - 1].label}` : 'First column'}
                            className="p-1 rounded border cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                            style={{
                              borderColor: 'var(--border)',
                              background: 'var(--bg-secondary)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            <ChevronLeft className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={!nextColKey || saving}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (nextColKey) onMoveStatus?.(row, nextColKey);
                            }}
                            title={nextColKey ? `Move to ${KANBAN_COLUMNS[colIdx + 1].label}` : undefined}
                            aria-label={nextColKey ? `Move ${disp.title} to ${KANBAN_COLUMNS[colIdx + 1].label}` : 'Last column'}
                            className="p-1 rounded border cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                            style={{
                              borderColor: 'var(--border)',
                              background: 'var(--bg-secondary)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            <ChevronRight className="w-3 h-3" />
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={saving}
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleDone?.(row, isDone);
                          }}
                          title={isDone ? 'Reopen task' : 'Mark done'}
                          aria-label={isDone ? `Reopen ${disp.title}` : `Mark ${disp.title} done`}
                          className="p-1 rounded-full cursor-pointer transition-opacity hover:opacity-80 disabled:opacity-50"
                          style={{ color: isDone ? 'var(--status-ok)' : 'var(--text-muted)' }}
                        >
                          {isDone ? <CheckCircle2 className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
