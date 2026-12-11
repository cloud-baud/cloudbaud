import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Briefcase, Check, ChevronDown, Home, Plus } from 'lucide-react';
import { useAuth } from '@/shared/contexts/AuthContext';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';
import { notifyNavUpdated } from '@/shared/lib/synolicPrimitives';

function initialFor(name) {
  const s = String(name || '').trim();
  return (s[0] || 'C').toUpperCase();
}

export default function WorkspaceSwitcher({
  activeWorkspace = null,
  collapsed = false,
  appName = 'CloudBaud',
  variant = 'sidebar',
  fallbackRoles = [],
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
  }, [activeWorkspace, open, viewAs?.role, viewAs?.workspace, user?.id]);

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
      setTimeout(() => notifyNavUpdated(), 0);
      return;
    }
    navigate(`/collaboration/${slug}`);
    setTimeout(() => notifyNavUpdated(), 0);
  };

  if (collapsed) {
    return (
      <div className="p-2 flex justify-center border-b" style={{ borderColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}>
        <button
          type="button"
          onClick={() => selectWorkspace(null)}
          title={`Workspace: ${currentLabel} (click for Home)`}
          className="w-7 h-7 rounded-md font-semibold text-xs flex items-center justify-center cursor-pointer"
          style={{ background: 'var(--accent)', color: 'var(--accent-fg, #ffffff)' }}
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
        title={`Workspace: ${currentLabel}`}
        className={
          isTopbar
            ? 'h-7 max-w-[180px] px-2 rounded-md border flex items-center gap-1.5 text-left cursor-pointer transition-colors'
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
                ? 'w-4 h-4 rounded font-semibold text-[10px] flex items-center justify-center shrink-0'
                : 'w-6 h-6 rounded-md font-semibold text-xs flex items-center justify-center shrink-0'
            }
            style={{ background: 'var(--accent)', color: 'var(--accent-fg, #ffffff)' }}
          >
            {initialFor(currentLabel)}
          </span>
          <span className={isTopbar ? 'text-xs font-medium truncate hidden md:inline' : 'text-xs font-semibold truncate'}>
            {currentLabel}
          </span>
        </span>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Switch workspace"
          className={
            isTopbar
              ? 'absolute right-0 top-full mt-1.5 w-60 rounded-lg border shadow-lg z-50 overflow-hidden text-xs'
              : 'absolute left-2.5 right-2.5 top-full mt-1 rounded-lg border shadow-lg z-50 overflow-hidden text-xs'
          }
          style={{
            background: 'var(--bg-surface)',
            borderColor: 'var(--border)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="px-2.5 py-1.5 border-b font-medium" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
            Switch workspace
          </div>

          <div className="py-1 max-h-64 overflow-y-auto">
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

            {regularWorkspaces.map((w) => {
              const selected = activeWorkspace === w.slug;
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
                      className="w-4 h-4 rounded text-[10px] font-semibold flex items-center justify-center shrink-0"
                      style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                    >
                      {initialFor(w.name || w.slug)}
                    </span>
                    <span className="truncate font-medium">{w.name || w.slug}</span>
                  </span>
                  {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}

            {jobWorkspaces.length > 0 && (
              <>
                <div
                  className="px-2.5 pt-2 pb-1 mt-1 border-t text-[10px] font-semibold uppercase tracking-wider"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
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
