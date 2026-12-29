// Shared task title cleanup, source tag extraction, and urgency sorting helpers.
// Used by both My Tasks (BacklogWorkspace.jsx) and DailyPlateSection.jsx.

export function cleanTaskDisplay(
  rawTitle,
  { sourceWorkspaceName = null, sourceAppName = null, sourceAppSlug = null } = {}
) {
  const original = String(rawTitle || '').trim();
  let title = original;
  let bracketTag = null;

  // Match leading "[App Name] ..." prefix
  const bracketMatch = original.match(/^\[([^\]]+)\]\s*(.+)$/);
  if (bracketMatch) {
    bracketTag = String(bracketMatch[1] || '').trim();
    title = String(bracketMatch[2] || '').trim();

    // Strip repeated "App Name:" / "App Name -" / "App Name —" immediately after "[App Name]"
    if (bracketTag) {
      const escTag = bracketTag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const compactTag = bracketTag.replace(/\s+/g, '\\s*');
      const repeatRe = new RegExp(`^(?:${escTag}|${compactTag})\\s*[:\\-–—]\\s*`, 'i');
      if (repeatRe.test(title)) {
        title = title.replace(repeatRe, '').trim();
      }
    }
  }

  const cleanSlug = String(sourceAppSlug || '').trim().toLowerCase();
  const fallbackAppLabel =
    cleanSlug && cleanSlug !== 'cloudbaud' ? sourceAppName || cleanSlug : 'CloudBaud';
  const sourceTag = bracketTag || sourceWorkspaceName || fallbackAppLabel;

  return {
    title: title || original || 'Untitled Task',
    sourceTag: String(sourceTag || 'CloudBaud').trim(),
  };
}

export function extractTaskDueIso(data) {
  if (!data || typeof data !== 'object') return null;
  const candidates = [
    data.due_date,
    data.target_date,
    data.deadline,
    data.due_at,
    data.scheduled_date,
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const str = String(raw).trim();
    if (!str) continue;
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const prefix = /^(\d{4}-\d{2}-\d{2})/.exec(str);
    if (prefix) return prefix[1];
  }
  return null;
}

export function prioritySortRank(priority) {
  const p = String(priority || '').trim().toUpperCase();
  if (p === 'P0') return 0;
  if (p === 'P1') return 1;
  if (p === 'P2') return 2;
  if (p === 'P3') return 3;
  return 4;
}

export function getLocalTodayIso(timeZone = 'America/Los_Angeles') {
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

function normalizeStatusLocal(raw) {
  const s = String(raw || 'ready').trim().toLowerCase().replace(/-/g, '_');
  if (['ready', 'open', 'todo', 'draft', 'pending'].includes(s)) return 'ready';
  if (['in_progress', 'active', 'review'].includes(s)) return 'in_progress';
  if (s === 'blocked') return 'blocked';
  if (['done', 'completed', 'closed', 'resolved', 'approved'].includes(s)) return 'done';
  return 'ready';
}

export function compareTasksByUrgency(a, b, todayIso = getLocalTodayIso()) {
  const ad = a?.data || {};
  const bd = b?.data || {};
  const aStatus = normalizeStatusLocal(ad.item_status || a?.status);
  const bStatus = normalizeStatusLocal(bd.item_status || b?.status);

  const aDone = aStatus === 'done' ? 1 : 0;
  const bDone = bStatus === 'done' ? 1 : 0;
  if (aDone !== bDone) return aDone - bDone;

  const aBlocked = aStatus === 'blocked' ? 0 : 1;
  const bBlocked = bStatus === 'blocked' ? 0 : 1;
  if (aBlocked !== bBlocked) return aBlocked - bBlocked;

  const aDue = extractTaskDueIso(ad);
  const bDue = extractTaskDueIso(bd);
  const aDueRank = aDue ? (aDue < todayIso ? 0 : aDue === todayIso ? 1 : 2) : 3;
  const bDueRank = bDue ? (bDue < todayIso ? 0 : bDue === todayIso ? 1 : 2) : 3;
  if (aDueRank !== bDueRank) return aDueRank - bDueRank;
  if (aDueRank <= 1 && aDue !== bDue) {
    return String(aDue || '').localeCompare(String(bDue || ''));
  }

  const aPrio = prioritySortRank(ad.priority);
  const bPrio = prioritySortRank(bd.priority);
  if (aPrio !== bPrio) return aPrio - bPrio;

  const aInProg = aStatus === 'in_progress' ? 0 : 1;
  const bInProg = bStatus === 'in_progress' ? 0 : 1;
  if (aInProg !== bInProg) return aInProg - bInProg;

  const aTs = Date.parse(a?.updated_at || a?.created_at || '') || 0;
  const bTs = Date.parse(b?.updated_at || b?.created_at || '') || 0;
  return bTs - aTs;
}

export function classifyTaskGroup(row, todayIso = getLocalTodayIso()) {
  const rd = row?.data || {};
  const status = normalizeStatusLocal(rd.item_status || row?.status);
  if (status === 'done') return 'done';
  const priority = String(rd.priority || 'P2').trim().toUpperCase();
  const dueIso = extractTaskDueIso(rd);
  if (status === 'blocked' || priority === 'P0' || (dueIso && dueIso <= todayIso)) {
    return 'urgent';
  }
  if (priority === 'P1') return 'high';
  return 'backlog';
}

export function formatShortDueLabel(dueIso, todayIso = getLocalTodayIso()) {
  if (!dueIso || !/^\d{4}-\d{2}-\d{2}$/.test(String(dueIso))) return null;
  if (dueIso < todayIso) {
    const [y, m, d] = dueIso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    const short = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      month: 'short',
      day: 'numeric',
    }).format(dt);
    return { label: `Overdue · ${short}`, tone: 'error' };
  }
  if (dueIso === todayIso) {
    return { label: 'Due today', tone: 'warn' };
  }
  const [y, m, d] = dueIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const short = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  }).format(dt);
  return { label: `Due ${short}`, tone: 'muted' };
}

/**
 * Resolves the canonical workspace slug for a task row (or null for CloudBaud Root).
 * Checks explicit workspace fields, xref-<slug>-* slugs, leading [Bracket Tag], and non-cloudbaud source_app_slug.
 */
export function resolveTaskWorkspaceSlug(row, workspaces = []) {
  const rd = row?.data && typeof row.data === 'object' ? row.data : {};
  const explicit = String(rd.workspace_slug || rd.source_workspace_slug || '').trim().toLowerCase();
  if (explicit) return explicit;

  const slugSet = new Set();
  const compactToSlug = new Map();
  for (const ws of Array.isArray(workspaces) ? workspaces : []) {
    const s = String(ws?.slug || '').trim().toLowerCase();
    if (!s) continue;
    slugSet.add(s);
    const compactSlug = s.replace(/[^a-z0-9]/g, '');
    if (compactSlug && !compactToSlug.has(compactSlug)) compactToSlug.set(compactSlug, s);
    const nameCompact = String(ws?.name || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (nameCompact && !compactToSlug.has(nameCompact)) compactToSlug.set(nameCompact, s);
    const targetApp = String(ws?.target_app_slug || ws?.data?.target_app_slug || '').trim().toLowerCase();
    if (targetApp) {
      const targetCompact = targetApp.replace(/[^a-z0-9]/g, '');
      if (targetCompact && !compactToSlug.has(targetCompact)) compactToSlug.set(targetCompact, s);
    }
  }

  const rowSlug = String(row?.slug || '').trim();
  const xrefMatch = rowSlug.match(/^xref-([a-z0-9-]+?)-(?:task|item|work|bug)/i);
  if (xrefMatch) {
    const raw = String(xrefMatch[1] || '').toLowerCase();
    if (slugSet.has(raw)) return raw;
    const compact = raw.replace(/[^a-z0-9]/g, '');
    if (compactToSlug.has(compact)) return compactToSlug.get(compact);
  }

  const rawTitle = String(row?.name || rd.title || '').trim();
  const bracketMatch = rawTitle.match(/^\[([^\]]+)\]/);
  if (bracketMatch) {
    const compactTag = String(bracketMatch[1] || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (compactTag && compactToSlug.has(compactTag)) {
      return compactToSlug.get(compactTag);
    }
  }

  const sourceApp = String(rd.source_app_slug || row?.app_slug || '').trim().toLowerCase();
  if (sourceApp && sourceApp !== 'cloudbaud') {
    if (slugSet.has(sourceApp)) return sourceApp;
    const compactApp = sourceApp.replace(/[^a-z0-9]/g, '');
    if (compactToSlug.has(compactApp)) return compactToSlug.get(compactApp);
  }

  return null;
}
