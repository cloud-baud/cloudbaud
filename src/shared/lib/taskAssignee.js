const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeToken(value) {
  const s = String(value || '').trim().toLowerCase();
  return s.length >= 3 ? s : '';
}

function normalizeNameToken(value) {
  const s = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[.,]+/g, '')
    .replace(/\s+/g, ' ');
  return s.length >= 3 ? s : '';
}

function addToken(set, value) {
  const norm = normalizeToken(value);
  if (norm) set.add(norm);
}

function addNameToken(set, value) {
  const exact = normalizeToken(value);
  const norm = normalizeNameToken(value);
  if (exact) set.add(exact);
  if (norm) set.add(norm);
}

/**
 * Builds a normalized identity descriptor for matching tasks assigned to the effective user
 * (honors View As person impersonation strictly without leaking the signed-in admin identity).
 */
export function buildClientTaskIdentity(user, serverIdentity = null, viewAs = null) {
  const emailSet = new Set();
  const nameSet = new Set();

  const hasViewAsPerson = Boolean(viewAs && (viewAs.personEmail || viewAs.personName));

  if (hasViewAsPerson) {
    addToken(emailSet, viewAs.personEmail);
    addNameToken(nameSet, viewAs.personName);
    addToken(emailSet, serverIdentity?.email);
    if (Array.isArray(serverIdentity?.emails)) {
      for (const e of serverIdentity.emails) addToken(emailSet, e);
    }
    if (Array.isArray(serverIdentity?.names)) {
      for (const n of serverIdentity.names) addNameToken(nameSet, n);
    }
    const userId = String(serverIdentity?.userId || '').trim().toLowerCase() || null;
    return {
      email: [...emailSet][0] || null,
      emails: [...emailSet],
      userId,
      names: [...nameSet],
      isViewAs: true,
    };
  }

  addToken(emailSet, user?.email);
  addToken(emailSet, serverIdentity?.email);
  if (Array.isArray(serverIdentity?.emails)) {
    for (const e of serverIdentity.emails) addToken(emailSet, e);
  }

  if (Array.isArray(serverIdentity?.names)) {
    for (const n of serverIdentity.names) addNameToken(nameSet, n);
  }
  addNameToken(nameSet, user?.user_metadata?.full_name);
  addNameToken(nameSet, user?.user_metadata?.name);

  const userId = String(user?.id || serverIdentity?.userId || '').trim().toLowerCase() || null;

  return {
    email: [...emailSet][0] || null,
    emails: [...emailSet],
    userId,
    names: [...nameSet],
    isViewAs: false,
  };
}

function collectCandidateValues(raw) {
  if (raw === undefined || raw === null) return [];
  if (Array.isArray(raw)) {
    const out = [];
    for (const item of raw) out.push(...collectCandidateValues(item));
    return out;
  }
  if (typeof raw === 'object') {
    const out = [];
    if (raw.id) out.push(raw.id);
    if (raw.user_id) out.push(raw.user_id);
    if (raw.email) out.push(raw.email);
    if (raw.name) out.push(raw.name);
    if (raw.full_name) out.push(raw.full_name);
    return out;
  }
  const str = String(raw).trim();
  return str ? [str] : [];
}

function getEffectiveAssigneeCandidates(d) {
  const explicitCandidates = [
    ...collectCandidateValues(d.assignee),
    ...collectCandidateValues(d.assigned_to),
    ...collectCandidateValues(d.assignee_email),
    ...collectCandidateValues(d.assignee_id),
    ...collectCandidateValues(d.assigned_to_id),
    ...collectCandidateValues(d.assignees),
  ];

  if (explicitCandidates.length > 0) return explicitCandidates;

  // Respect explicit unassignment (e.g. assignee cleared to null/'') instead of falling back to owner.
  const explicitlyCleared =
    Object.prototype.hasOwnProperty.call(d, 'assignee') &&
    (d.assignee === null || String(d.assignee).trim() === '');
  if (explicitlyCleared) return [];

  return [
    ...collectCandidateValues(d.owner),
    ...collectCandidateValues(d.owner_email),
  ];
}

/**
 * Returns true when a task row has no explicit assignee and no owner/owner_email fallback
 * (or when assignee was explicitly cleared).
 */
export function isTaskUnassigned(row) {
  if (!row) return true;
  const d = row?.data && typeof row.data === 'object' ? row.data : {};
  const candidates = getEffectiveAssigneeCandidates(d);

  return !candidates.some((raw) => {
    const clean = String(raw || '').trim().toLowerCase();
    return Boolean(clean) && clean !== 'unassigned';
  });
}

/**
 * Matches a task row against a normalized user identity.
 * Checks explicit assignee fields first; only falls back to owner/owner_email
 * when no explicit assignee field is populated (never owner_type or app_owner).
 */
export function isTaskAssignedToUser(row, identity) {
  if (!row || !identity) return false;
  const d = row?.data && typeof row.data === 'object' ? row.data : {};

  const emailSet = new Set(
    (Array.isArray(identity.emails) ? identity.emails : [identity.email])
      .map(normalizeToken)
      .filter(Boolean)
  );
  const nameSet = new Set();
  for (const rawName of Array.isArray(identity.names) ? identity.names : []) {
    addNameToken(nameSet, rawName);
  }
  const targetUserId = String(identity.userId || '').trim().toLowerCase() || null;

  if (!targetUserId && emailSet.size === 0 && nameSet.size === 0) return false;

  const candidates = getEffectiveAssigneeCandidates(d);

  if (candidates.length === 0) return false;

  for (const raw of candidates) {
    const trimmed = String(raw || '').trim().toLowerCase();
    if (!trimmed) continue;

    if (targetUserId && UUID_RE.test(trimmed) && trimmed === targetUserId) {
      return true;
    }
    const normTrimmed = normalizeNameToken(trimmed);
    if (emailSet.has(trimmed) || nameSet.has(trimmed) || (normTrimmed && nameSet.has(normTrimmed))) {
      return true;
    }

    const parts = trimmed.split(/[/,;&+|]+/);
    if (parts.length > 1) {
      for (const part of parts) {
        const clean = part.trim();
        if (!clean) continue;
        if (targetUserId && UUID_RE.test(clean) && clean === targetUserId) return true;
        const normClean = normalizeNameToken(clean);
        if (emailSet.has(clean) || nameSet.has(clean) || (normClean && nameSet.has(normClean))) return true;
      }
    }
  }

  return false;
}
