// Client-side helper for audited "View As" (Role + Workspace preview).
// Server endpoints (/api/nav, /api/entities) honor these headers only for app_admin, sys_admin,
// or workspace owners (scoped strictly to non-admin roles inside a workspace they own).

export const VIEW_AS_STORAGE_KEY = 'synolic_cbdc_view_as';
export const VIEW_AS_CHANGED_EVENT = 'synolic:view_as_changed';

export function getViewAs() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(VIEW_AS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.role !== 'string' || !parsed.role.trim()) return null;
    return {
      role: parsed.role.trim().toLowerCase(),
      workspace: parsed.workspace ? String(parsed.workspace).trim().toLowerCase() : null,
      workspaceName: parsed.workspaceName ? String(parsed.workspaceName).trim() : null,
      personId: parsed.personId ? String(parsed.personId).trim() : null,
      personName: parsed.personName ? String(parsed.personName).trim() : null,
      personEmail: parsed.personEmail ? String(parsed.personEmail).trim() : null,
      personStatus: parsed.personStatus ? String(parsed.personStatus).trim().toLowerCase() : null,
    };
  } catch {
    return null;
  }
}

export function setViewAs({
  role,
  workspace = null,
  workspaceName = null,
  personId = null,
  personName = null,
  personEmail = null,
  personStatus = null,
}) {
  if (typeof window === 'undefined') return null;
  const cleanRole = String(role || '').trim().toLowerCase();
  if (!cleanRole) return clearViewAs();
  const next = {
    role: cleanRole,
    workspace: workspace ? String(workspace).trim().toLowerCase() : null,
    workspaceName: workspaceName ? String(workspaceName).trim() : null,
    personId: personId ? String(personId).trim() : null,
    personName: personName ? String(personName).trim() : null,
    personEmail: personEmail ? String(personEmail).trim() : null,
    personStatus: personStatus ? String(personStatus).trim().toLowerCase() : null,
  };
  try {
    window.sessionStorage.setItem(VIEW_AS_STORAGE_KEY, JSON.stringify(next));
  } catch {}
  window.dispatchEvent(new CustomEvent(VIEW_AS_CHANGED_EVENT, { detail: next }));
  window.dispatchEvent(new CustomEvent('synolic:nav_updated'));
  return next;
}

export function clearViewAs() {
  if (typeof window === 'undefined') return null;
  try {
    window.sessionStorage.removeItem(VIEW_AS_STORAGE_KEY);
  } catch {}
  window.dispatchEvent(new CustomEvent(VIEW_AS_CHANGED_EVENT, { detail: null }));
  window.dispatchEvent(new CustomEvent('synolic:nav_updated'));
  return null;
}

export function getViewAsHeaders() {
  const va = getViewAs();
  if (!va?.role) return {};
  return {
    'X-Synolic-View-As-Role': va.role,
    ...(va.workspace ? { 'X-Synolic-View-As-Workspace': va.workspace } : {}),
    ...(va.personEmail ? { 'X-Synolic-View-As-Email': va.personEmail } : {}),
    ...(va.personName ? { 'X-Synolic-View-As-Name': va.personName } : {}),
  };
}
