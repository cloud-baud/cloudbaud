import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Plus,
} from 'lucide-react';

const COLUMNS = [
  {
    key: 'ready',
    label: 'Ready',
    barColor: 'var(--text-muted)',
    headerBg: 'color-mix(in srgb, var(--text-muted) 12%, var(--bg-surface))',
    badgeColor: 'var(--text-secondary)',
  },
  {
    key: 'in_progress',
    label: 'In Progress',
    barColor: 'var(--accent)',
    headerBg: 'var(--accent-soft)',
    badgeColor: 'var(--accent)',
  },
  {
    key: 'blocked',
    label: 'Blocked',
    barColor: 'var(--status-error)',
    headerBg: 'color-mix(in srgb, var(--status-error) 12%, var(--bg-surface))',
    badgeColor: 'var(--status-error)',
  },
  {
    key: 'done',
    label: 'Done',
    barColor: 'var(--status-ok)',
    headerBg: 'color-mix(in srgb, var(--status-ok) 12%, var(--bg-surface))',
    badgeColor: 'var(--status-ok)',
  },
];

const COLUMN_ORDER = COLUMNS.map((c) => c.key);

function priorityStyle(prio) {
  const p = String(prio || 'P2').toUpperCase();
  if (p === 'P0') {
    return {
      background: 'color-mix(in srgb, var(--status-error) 15%, var(--bg-surface))',
      color: 'var(--status-error)',
      borderColor: 'var(--status-error)',
    };
  }
  if (p === 'P1') {
    return {
      background: 'color-mix(in srgb, var(--status-warn) 15%, var(--bg-surface))',
      color: 'var(--status-warn)',
      borderColor: 'var(--status-warn)',
    };
  }
  if (p === 'P2') {
    return {
      background: 'var(--accent-soft)',
      color: 'var(--accent)',
      borderColor: 'var(--accent)',
    };
  }
  return {
    background: 'var(--bg-elevated)',
    color: 'var(--text-muted)',
    borderColor: 'var(--border)',
  };
}

function normalizeStatus(raw) {
  const s = String(raw || 'ready').trim().toLowerCase().replace(/-/g, '_');
  if (COLUMN_ORDER.includes(s)) return s;
  if (s === 'resolved' || s === 'closed' || s === 'completed') return 'done';
  if (s === 'open' || s === 'todo') return 'ready';
  return 'ready';
}

function normalizeAssigneeName(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[.,]+/g, '')
    .replace(/\s+/g, ' ');
}

function resolveCardAssigneeKey(cd, people) {
  const rawEmail = String(cd?.assignee_email || '').trim().toLowerCase();
  const rawAssignee = String(cd?.assignee || '').trim();
  const rawLower = rawAssignee.toLowerCase();
  const normName = normalizeAssigneeName(rawAssignee);
  if (rawEmail) {
    const byEmail = people.find((p) => p.email && p.email === rawEmail);
    if (byEmail) return byEmail.key;
  }
  if (rawAssignee) {
    const byDirect = people.find(
      (p) =>
        (p.email && p.email === rawLower) ||
        normalizeAssigneeName(p.name) === normName
    );
    if (byDirect) return byDirect.key;
    return `custom:${rawAssignee}`;
  }
  return '';
}

export default function SprintKanbanBoard({
  sprint,
  workItems = [],
  availableSprints = [],
  onSelectSprint,
  onBack,
  onMoveItem,
  onCreateItem,
  assignablePeople = [],
  onAssignItem,
}) {
  const sd = sprint?.data || {};
  const [draggingId, setDraggingId] = useState(null);
  const [dragOverCol, setDragOverCol] = useState(null);
  const [title, setTitle] = useState('');
  const [itemType, setItemType] = useState('Story');
  const [priority, setPriority] = useState('P1');
  const [status, setStatus] = useState('ready');
  const [assignee, setAssignee] = useState('');
  const [adding, setAdding] = useState(false);

  const sprintItems = useMemo(() => {
    const slug = String(sprint?.slug || '').toLowerCase();
    const name = String(sprint?.name || '').toLowerCase();
    return workItems.filter((w) => {
      const ws = String(w.data?.sprint_slug || w.data?.sprint_name || '').toLowerCase();
      return ws && (ws === slug || ws === name);
    });
  }, [workItems, sprint?.slug, sprint?.name]);

  const grouped = useMemo(() => {
    const map = { ready: [], in_progress: [], blocked: [], done: [] };
    for (const item of sprintItems) {
      const st = normalizeStatus(item.data?.item_status || item.status);
      map[st].push(item);
    }
    return map;
  }, [sprintItems]);

  const totalCount = sprintItems.length;
  const doneCount = grouped.done.length;
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const handleDrop = async (targetCol) => {
    setDragOverCol(null);
    if (!draggingId) return;
    const item = sprintItems.find((x) => x.id === draggingId);
    setDraggingId(null);
    if (!item) return;
    const cur = normalizeStatus(item.data?.item_status || item.status);
    if (cur === targetCol) return;
    await onMoveItem?.(item, targetCol);
  };

  const handleQuickAdd = async (e) => {
    e.preventDefault();
    if (!title.trim() || adding) return;
    setAdding(true);
    try {
      await onCreateItem?.({
        title: title.trim(),
        item_type: itemType,
        priority,
        item_status: status,
        assignee: assignee.trim() || null,
        sprint_slug: sprint.slug,
      });
      setTitle('');
      setAssignee('');
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden" style={{ background: 'var(--bg-primary)' }}>
      {/* Sprint Board Header */}
      <div
        className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="h-7 px-2.5 rounded border text-xs flex items-center gap-1 cursor-pointer shrink-0"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Sprints</span>
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {availableSprints.length > 1 ? (
                <select
                  aria-label="Active sprint"
                  value={sprint.id}
                  onChange={(e) => onSelectSprint?.(e.target.value)}
                  className="h-7 px-2 rounded border text-xs font-semibold"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  {availableSprints.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name || sp.slug}
                    </option>
                  ))}
                </select>
              ) : (
                <h2 className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                  {sprint.name || sprint.slug}
                </h2>
              )}
              {sd.milestone && (
                <span
                  className="px-1.5 py-0.5 rounded font-mono text-xs font-semibold"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  {sd.milestone}
                </span>
              )}
              <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                {sd.start_date || 'TBD'} → {sd.end_date || 'TBD'}
                {sd.demo_date ? ` · Demo Tue ${sd.demo_date}` : ''}
              </span>
            </div>
            {sd.goal && (
              <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                {sd.goal}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
              {doneCount.toLocaleString()} / {totalCount.toLocaleString()} done ({pct}%)
            </span>
            <div className="w-24 h-2 rounded overflow-hidden" style={{ background: 'var(--bg-elevated)' }}>
              <div
                className="h-full rounded transition-all"
                style={{ width: `${pct}%`, background: 'var(--status-ok)' }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Inline Add Card to Sprint Bar */}
      <form
        onSubmit={handleQuickAdd}
        className="px-4 py-2 border-b flex flex-wrap items-center gap-2 shrink-0 text-xs"
        style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
      >
        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={`Add card to ${sprint.name || sprint.slug}...`}
          className="flex-1 min-w-[200px] h-7 px-2.5 rounded border text-xs"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
        />
        <select
          value={itemType}
          onChange={(e) => setItemType(e.target.value)}
          className="h-7 px-2 rounded border text-xs"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
        >
          <option value="Story">Story</option>
          <option value="Task">Task</option>
          <option value="Bug">Bug</option>
          <option value="Chore">Chore</option>
        </select>
        <select
          value={priority}
          onChange={(e) => setPriority(e.target.value)}
          className="h-7 px-2 rounded border text-xs font-mono"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
        >
          <option value="P0">P0</option>
          <option value="P1">P1</option>
          <option value="P2">P2</option>
          <option value="P3">P3</option>
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="h-7 px-2 rounded border text-xs"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
        >
          {COLUMNS.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </select>
        <input
          type="text"
          list="kanban-assignable-people"
          value={assignee}
          onChange={(e) => setAssignee(e.target.value)}
          placeholder="Assignee (optional)"
          className="w-40 h-7 px-2 rounded border text-xs"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
        />
        <datalist id="kanban-assignable-people">
          {assignablePeople.map((p) => (
            <option key={p.key} value={p.shortLabel || p.name || p.email}>
              {p.label}
            </option>
          ))}
        </datalist>
        <button
          type="submit"
          disabled={adding || !title.trim()}
          className="h-7 px-3 rounded border text-xs font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50"
          style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{adding ? 'Adding...' : 'Add Card'}</span>
        </button>
      </form>

      {/* 4-Column Colored Kanban Board */}
      <div className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden p-3">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 h-full min-w-[720px]">
          {COLUMNS.map((col, colIdx) => {
            const cards = grouped[col.key] || [];
            const isOver = dragOverCol === col.key;
            return (
              <div
                key={col.key}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverCol !== col.key) setDragOverCol(col.key);
                }}
                onDragLeave={() => {
                  if (dragOverCol === col.key) setDragOverCol(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleDrop(col.key);
                }}
                className="flex flex-col min-h-0 rounded border overflow-hidden transition-colors"
                style={{
                  background: 'var(--bg-secondary)',
                  borderColor: isOver ? col.barColor : 'var(--border)',
                }}
              >
                {/* Colored Top Bar + Column Header */}
                <div className="h-1 shrink-0" style={{ background: col.barColor }} />
                <div
                  className="px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0"
                  style={{ background: col.headerBg, borderColor: 'var(--border)' }}
                >
                  <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {col.label}
                  </span>
                  <span
                    className="px-1.5 py-0.5 rounded font-mono text-xs font-semibold"
                    style={{ background: 'var(--bg-surface)', color: col.badgeColor }}
                  >
                    {cards.length.toLocaleString()}
                  </span>
                </div>

                {/* Cards */}
                <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-2">
                  {cards.length === 0 ? (
                    <div
                      className="px-2.5 py-6 rounded border border-dashed text-center text-xs"
                      style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                    >
                      Drop card here
                    </div>
                  ) : (
                    cards.map((card) => {
                      const cd = card.data || {};
                      const prevCol = colIdx > 0 ? COLUMN_ORDER[colIdx - 1] : null;
                      const nextCol = colIdx < COLUMN_ORDER.length - 1 ? COLUMN_ORDER[colIdx + 1] : null;
                      return (
                        <div
                          key={card.id}
                          draggable
                          onDragStart={() => setDraggingId(card.id)}
                          onDragEnd={() => {
                            setDraggingId(null);
                            setDragOverCol(null);
                          }}
                          className="rounded border p-2.5 space-y-2 cursor-grab active:cursor-grabbing text-xs"
                          style={{
                            background: 'var(--bg-surface)',
                            borderColor: 'var(--border)',
                            borderLeftWidth: '3px',
                            borderLeftColor: col.barColor,
                            opacity: draggingId === card.id ? 0.5 : 1,
                          }}
                        >
                          <div className="flex items-start justify-between gap-1.5">
                            <span className="font-medium leading-snug" style={{ color: 'var(--text-primary)' }}>
                              {card.name || cd.title || card.slug}
                            </span>
                            <GripVertical className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className="px-1.5 py-0.5 rounded border font-mono text-[11px] font-semibold"
                              style={priorityStyle(cd.priority)}
                            >
                              {cd.priority || 'P2'}
                            </span>
                            <span
                              className="px-1.5 py-0.5 rounded font-mono text-[11px]"
                              style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                            >
                              {cd.item_type || 'Task'}
                            </span>
                            {cd.story_points !== undefined && cd.story_points !== null && (
                              <span
                                className="px-1.5 py-0.5 rounded font-mono text-[11px]"
                                style={{ background: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
                              >
                                {cd.story_points} pts
                              </span>
                            )}
                          </div>

                          <div className="pt-1 border-t flex items-center justify-between gap-2" style={{ borderColor: 'var(--border)' }}>
                            {onAssignItem ? (
                              (() => {
                                const cardKey = resolveCardAssigneeKey(cd, assignablePeople);
                                const hasCustom = cardKey.startsWith('custom:');
                                return (
                                  <select
                                    aria-label={`Assign ${card.name || cd.title || card.slug}`}
                                    value={cardKey}
                                    draggable={false}
                                    onMouseDown={(e) => e.stopPropagation()}
                                    onClick={(e) => e.stopPropagation()}
                                    onChange={(e) => void onAssignItem(card, e.target.value)}
                                    className="min-w-0 max-w-[165px] h-6 px-1.5 rounded border text-[11px] cursor-pointer"
                                    style={{
                                      background: 'var(--bg-elevated)',
                                      borderColor: 'var(--border)',
                                      color: cardKey ? 'var(--text-primary)' : 'var(--text-muted)',
                                    }}
                                  >
                                    <option value="">Unassigned</option>
                                    {assignablePeople.map((p) => (
                                      <option key={p.key} value={p.key}>
                                        {p.shortLabel || p.name || p.email}
                                      </option>
                                    ))}
                                    {hasCustom && <option value={cardKey}>{cardKey.slice(7)}</option>}
                                  </select>
                                );
                              })()
                            ) : (
                              <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                                {cd.assignee || 'Unassigned'}
                              </span>
                            )}
                            <div className="flex items-center gap-1 shrink-0">
                              {prevCol && (
                                <button
                                  type="button"
                                  title={`Move to ${COLUMNS[colIdx - 1].label}`}
                                  onClick={() => void onMoveItem?.(card, prevCol)}
                                  className="p-0.5 rounded border cursor-pointer"
                                  style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                                >
                                  <ChevronLeft className="w-3 h-3" />
                                </button>
                              )}
                              {nextCol && (
                                <button
                                  type="button"
                                  title={`Move to ${COLUMNS[colIdx + 1].label}`}
                                  onClick={() => void onMoveItem?.(card, nextCol)}
                                  className="p-0.5 rounded border cursor-pointer"
                                  style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                                >
                                  <ChevronRight className="w-3 h-3" />
                                </button>
                              )}
                            </div>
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
      </div>
    </div>
  );
}
