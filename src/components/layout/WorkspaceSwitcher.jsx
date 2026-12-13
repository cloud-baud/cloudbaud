import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Briefcase, Check, ChevronDown, Home, Plus } from 'lucide-react';
import { useAuth } from '@/shared/contexts/AuthContext';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';

function initialFor(name) {
  const s = String(name || '').trim();
  return (s[0] || 'C').toUpperCase();
}

function formatRoleBadge(role) {
  const r = String(role || '').trim().toLowerCase();
  if (!r) return '';
  if (r === 'app_admin' || r === 'app_owner') return 'App Admin';
  if (r === 'client_admin') return 'Client Admin';
  if (r === 'sys_admin' || r === 'sysadmin') return 'Sys Admin';
  if (r === 'recruiter') return 'Recruiter';
  return r
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export default function WorkspaceSwitcher({
  activeWorkspace = null,
  collapsed = false,
  appName = 'CloudBaud',
  variant = 'sidebar',
  fallbackRoles = [],
  activeRoles = [],
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, viewAs, stopViewAs } = useAuth();
  const [open, setOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState([]);
  const [jobApps, setJobApps] = useState([]);
  const boxRef = useRef(null);

  const ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'client_admin', 'sys_admin', 'sysadmin']);
  const userRealRoles =
    Array.isArray(user?.roles) && user.roles.length > 0
      ? user.roles
      : Array.isArray(fallbackRoles)
        ? fallbackRoles
        : [];
  const effectiveRoles = viewAs?.role
    ? [String(viewAs.role).trim().toLowerCase()]
    : userRealRoles.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean);
  const isEffectiveAdmin = effectiveRoles.some((r) => ADMIN_ROLES.has(r));
  const isRecruiterView =
    effectiveRoles.includes('recruiter') || (!user && location.pathname.startsWith('/apply'));
  const scopedRoles = Array.isArray(activeRoles)
    ? activeRoles.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean)
    : [];
  const primaryRole = viewAs?.role
    ? String(viewAs.role).trim().toLowerCase()
    : scopedRoles[0] || effectiveRoles[0] || '';
  const roleBadgeLabel = formatRoleBadge(primaryRole);

  useEffect(() => {
    let alive = true;
    Promise.all([
      listSpokeEntities('workspace', { limit: 50 }).catch(() => []),
      listSpokeEntities('job_application', { publicRead: true, limit: 50 }).catch(() => []),
    ]).then(([wsRows, appRows]) => {
      if (!alive) return;
      setWorkspaces(Array.isArray(wsRows) ? wsRows : []);
      setJobApps(Array.isArray(appRows) ? appRows : []);
    });
    return () => {
      alive = false;
    };
  }, [user?.id, viewAs?.role, viewAs?.workspace]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const regularWorkspaces = isRecruiterView
    ? []
    : workspaces.filter((w) => w.workspace_kind !== 'job_application');
  const isCrossAppWs = (w) =>
    String(w?.workspace_kind || '').trim().toLowerCase() === 'cross_app' ||
    (Array.isArray(w?.mounted_apps) && w.mounted_apps.length > 1);
  const isProductWs = (w) => {
    const mode = String(w?.nav_mode || '').trim().toLowerCase();
    return mode === 'isolated' || mode === 'app_owned';
  };
  const containerWorkspaces = regularWorkspaces.filter((w) => !isCrossAppWs(w) && !isProductWs(w));
  const crossAppWorkspaces = regularWorkspaces
    .filter(isCrossAppWs)
    .sort((a, b) => String(a.name || a.slug).localeCompare(String(b.name || b.slug)));
  const productWorkspaces = regularWorkspaces
    .filter((w) => !isCrossAppWs(w) && isProductWs(w))
    .sort((a, b) => String(a.name || a.slug).localeCompare(String(b.name || b.slug)));
  const allJobWorkspaces =
    workspaces.filter((w) => w.workspace_kind === 'job_application').length > 0
      ? workspaces.filter((w) => w.workspace_kind === 'job_application')
      : jobApps;
  const jobWorkspaces =
    isRecruiterView && viewAs?.workspace
      ? allJobWorkspaces.filter((w) => w.slug === viewAs.workspace)
      : allJobWorkspaces;

  const activeJobApp =
    jobWorkspaces.find((app) => location.pathname === (app.route || `/apply/${app.slug}`)) ||
    (isRecruiterView ? jobWorkspaces[0] || null : null);
  const currentWs = regularWorkspaces.find((w) => w.slug === activeWorkspace) || null;
  const currentLabel = activeJobApp
    ? activeJobApp.name || `${activeJobApp.company} — ${activeJobApp.roleTitle}`
    : currentWs
    ? currentWs.name || currentWs.slug
    : isEffectiveAdmin
    ? `${appName} (Home)`
    : (regularWorkspaces[0]?.name || appName);

  const selectWorkspace = (slug) => {
    setOpen(false);
    if (!slug) {
      navigate('/collaboration');
      if (viewAs?.role) stopViewAs();
      return;
    }
    navigate(`/collaboration/${slug}`);
  };

  if (collapsed) {
    return (
      <div className="p-2 flex justify-center border-b" style={{ borderColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}>
        <button
          type="button"
          onClick={() => selectWorkspace(null)}
          title={`Workspace: ${currentLabel} (click for Home)`}
          className="w-7 h-7 rounded-md font-semibold flex items-center justify-center cursor-pointer"
          style={{ fontSize: 'var(--font-l3-size, 13px)', background: 'var(--accent)', color: 'var(--accent-fg, #ffffff)' }}
        >
          {initialFor(currentLabel)}
        </button>
      </div>
    );
  }

  const isTopbar = variant === 'topbar';

  return (
    <div
      ref={boxRef}
      className={isTopbar ? 'relative shrink-0' : 'relative px-2.5 pt-2.5 pb-1.5 border-b'}
      style={isTopbar ? undefined : { borderColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={roleBadgeLabel ? `Workspace: ${currentLabel} (${roleBadgeLabel})` : `Workspace: ${currentLabel}`}
        className={
          isTopbar
            ? 'h-7 max-w-[260px] px-2 rounded-md border flex items-center gap-1.5 text-left cursor-pointer transition-colors'
            : 'w-full px-2 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left cursor-pointer transition-colors'
        }
        style={
          isTopbar
            ? {
                background: open ? 'var(--accent-soft)' : 'var(--bg-secondary)',
                borderColor: open ? 'var(--accent)' : 'var(--border)',
                color: 'var(--text-primary)',
              }
            : {
                background: open ? 'color-mix(in srgb, currentColor 10%, transparent)' : 'transparent',
                color: 'inherit',
              }
        }
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <span
            className={
              isTopbar
                ? 'w-4 h-4 rounded font-semibold flex items-center justify-center shrink-0'
                : 'w-6 h-6 rounded-md font-semibold flex items-center justify-center shrink-0'
            }
            style={{ fontSize: 'var(--font-meta-size, 10px)', background: 'var(--accent)', color: 'var(--accent-fg, #ffffff)' }}
          >
            {initialFor(currentLabel)}
          </span>
          <span
            className={isTopbar ? 'font-medium truncate hidden md:inline' : 'font-semibold truncate'}
            style={{ fontSize: 'var(--font-l3-size, 13px)' }}
          >
            {currentLabel}
          </span>
          {isTopbar && roleBadgeLabel && (
            <span
              className="hidden xl:inline-flex items-center px-1.5 py-0.5 rounded font-mono font-medium shrink-0"
              style={{
                fontSize: 'var(--font-meta-size, 10px)',
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
              }}
            >
              {roleBadgeLabel}
            </span>
          )}
        </span>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Switch workspace"
          className={
            isTopbar
              ? 'absolute right-0 top-full mt-1.5 w-60 rounded-lg border shadow-lg z-50 overflow-hidden'
              : 'absolute left-2.5 right-2.5 top-full mt-1 rounded-lg border shadow-lg z-50 overflow-hidden'
          }
          style={{
            fontSize: 'var(--font-l4-size, 12px)',
            background: 'var(--bg-surface)',
            borderColor: 'var(--border)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="px-2.5 py-1.5 border-b font-medium flex items-center justify-between gap-2" style={{ fontSize: 'var(--font-meta-size, 10px)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
            <span>Switch workspace</span>
            {roleBadgeLabel && (
              <span
                className="px-1.5 py-0.5 rounded font-mono font-medium"
                style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {roleBadgeLabel}
              </span>
            )}
          </div>

          <div className="py-1 max-h-72 overflow-y-auto">
            {isEffectiveAdmin && (
              <button
                type="button"
                onClick={() => selectWorkspace(null)}
                className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer"
                style={{
                  background: !activeWorkspace && !activeJobApp ? 'var(--accent-soft)' : 'transparent',
                  color: !activeWorkspace && !activeJobApp ? 'var(--accent)' : 'var(--text-primary)',
                }}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Home className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate font-medium">{appName} (Home)</span>
                </span>
                {!activeWorkspace && !activeJobApp && <Check className="w-3.5 h-3.5 shrink-0" />}
              </button>
            )}

            {[
              ...containerWorkspaces,
              ...(crossAppWorkspaces.length > 0 ? [{ __header: 'Cross-App Workspaces' }, ...crossAppWorkspaces] : []),
              ...(productWorkspaces.length > 0 ? [{ __header: 'Product Workspaces' }, ...productWorkspaces] : []),
            ].map((w) => {
              if (w.__header) {
                return (
                  <div
                    key={w.__header}
                    className="px-2.5 pt-2 pb-1 mt-1 border-t font-semibold"
                    style={{ fontSize: 'var(--font-meta-size, 10px)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                  >
                    {w.__header}
                  </div>
                );
              }
              const selected = activeWorkspace === w.slug;
              const custodianBadge = isCrossAppWs(w) ? (w.custodian_app_slug || w.target_app_slug || null) : null;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => selectWorkspace(w.slug)}
                  className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer"
                  style={{
                    background: selected ? 'var(--accent-soft)' : 'transparent',
                    color: selected ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-4 h-4 rounded font-semibold flex items-center justify-center shrink-0"
                      style={{ fontSize: 'var(--font-meta-size, 10px)', background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                    >
                      {initialFor(w.name || w.slug)}
                    </span>
                    <span className="truncate font-medium">{w.name || w.slug}</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {custodianBadge && (
                      <span
                        className="px-1.5 py-0.5 rounded font-mono"
                        style={{
                          fontSize: 'var(--font-meta-size, 10px)',
                          background: 'var(--bg-elevated)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {custodianBadge}
                      </span>
                    )}
                    {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </span>
                </button>
              );
            })}

            {jobWorkspaces.length > 0 && (
              <>
                <div
                  className="px-2.5 pt-2 pb-1 mt-1 border-t font-semibold"
                  style={{ fontSize: 'var(--font-meta-size, 10px)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                >
                  Job Workspaces
                </div>
                {jobWorkspaces.map((app) => {
                  const targetRoute = app.route || `/apply/${app.slug}`;
                  const selected = activeJobApp?.slug === app.slug;
                  return (
                    <button
                      key={app.id || app.slug}
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        navigate(targetRoute);
                      }}
                      className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer"
                      style={{
                        background: selected ? 'var(--accent-soft)' : 'transparent',
                        color: selected ? 'var(--accent)' : 'var(--text-primary)',
                      }}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Briefcase className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate font-medium">
                          {app.name || `${app.company} — ${app.roleTitle}`}
                        </span>
                      </span>
                      {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </>
            )}
          </div>

          {isEffectiveAdmin && (
            <div className="border-t p-1" style={{ borderColor: 'var(--border)' }}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate('/settings/profile/account-info');
                }}
                className="w-full px-2 py-1.5 rounded flex items-center gap-1.5 text-left cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="font-medium">Create workspace</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
