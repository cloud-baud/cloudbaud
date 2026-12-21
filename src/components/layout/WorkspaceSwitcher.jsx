import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { WorkspaceSwitcher } from 'synolic.core/blueprints';
import { useAuth } from '@/shared/contexts/AuthContext';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';

function formatRoleBadge(role) {
  const r = String(role || '').trim().toLowerCase();
  if (!r) return '';
  if (r === 'app_admin' || r === 'app_owner') return 'App Admin';
  if (r === 'client_admin') return 'Client Admin';
  if (r === 'sys_admin' || r === 'sysadmin') return 'Sys Admin';
  if (r === 'recruiter') return 'Recruiter';
  if (r === 'spouse_cofiler') return 'Spouse / Co-Filer';
  if (r === 'cpa_external') return 'External CPA';
  if (r === 'finance_admin') return 'Finance Admin';
  return r
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

const FINANCE_DOMAIN_ROLES = new Set(['spouse_cofiler', 'cpa_external', 'accountant', 'finance_admin', 'cfo']);

export function CloudBaudWorkspaceSwitcher({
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
  const [workspaces, setWorkspaces] = useState([]);
  const [jobApps, setJobApps] = useState([]);

  const APP_ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'sys_admin', 'sysadmin']);
  const userRealRoles =
    Array.isArray(user?.roles) && user.roles.length > 0
      ? user.roles
      : Array.isArray(fallbackRoles)
        ? fallbackRoles
        : [];
  const effectiveRoles = viewAs?.role
    ? [String(viewAs.role).trim().toLowerCase()]
    : userRealRoles.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean);
  const isEffectiveAdmin = effectiveRoles.some((r) => APP_ADMIN_ROLES.has(r));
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
    const refreshWorkspaces = () => {
      Promise.all([
        listSpokeEntities('workspace', { limit: 50 }).catch(() => []),
        isEffectiveAdmin || isRecruiterView
          ? listSpokeEntities('job_application', { publicRead: !user, limit: 50 }).catch(() => [])
          : Promise.resolve([]),
      ]).then(([wsRows, appRows]) => {
        if (!alive) return;
        setWorkspaces(Array.isArray(wsRows) ? wsRows : []);
        setJobApps(Array.isArray(appRows) ? appRows : []);
      });
    };
    refreshWorkspaces();
    if (typeof window === 'undefined') {
      return () => {
        alive = false;
      };
    }
    window.addEventListener('synolic:workspaces-updated', refreshWorkspaces);
    window.addEventListener('synolic:primitives-updated', refreshWorkspaces);
    return () => {
      alive = false;
      window.removeEventListener('synolic:workspaces-updated', refreshWorkspaces);
      window.removeEventListener('synolic:primitives-updated', refreshWorkspaces);
    };
  }, [user?.id, viewAs?.role, viewAs?.workspace, isEffectiveAdmin, isRecruiterView]);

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

  const workspaceOptions = useMemo(() => {
    const list = [];
    for (const w of containerWorkspaces) {
      list.push({
        id: String(w.id || w.slug),
        slug: String(w.slug),
        name: String(w.name || w.slug),
        group: 'Workspaces',
        kind: 'workspace',
        href: `/collaboration/${w.slug}`,
      });
    }
    for (const w of crossAppWorkspaces) {
      list.push({
        id: String(w.id || w.slug),
        slug: String(w.slug),
        name: String(w.name || w.slug),
        group: 'Cross-App Workspaces',
        kind: 'cross_app',
        custodianAppSlug: w.custodian_app_slug || w.target_app_slug || undefined,
        href: `/collaboration/${w.slug}`,
      });
    }
    for (const w of productWorkspaces) {
      list.push({
        id: String(w.id || w.slug),
        slug: String(w.slug),
        name: String(w.name || w.slug),
        group: 'Product Workspaces',
        kind: 'product',
        href: `/collaboration/${w.slug}`,
      });
    }
    for (const app of jobWorkspaces) {
      list.push({
        id: String(app.id || app.slug),
        slug: String(app.slug),
        name: String(app.name || `${app.company} — ${app.roleTitle}`),
        group: 'Job Workspaces',
        kind: 'job_application',
        href: app.route || `/apply/${app.slug}`,
      });
    }
    return list;
  }, [containerWorkspaces, crossAppWorkspaces, productWorkspaces, jobWorkspaces]);

  const activeId = activeJobApp?.slug || activeWorkspace || undefined;

  const isFinanceDomainOnly =
    !isEffectiveAdmin &&
    !isRecruiterView &&
    regularWorkspaces.length === 0 &&
    jobWorkspaces.length === 0 &&
    effectiveRoles.some((r) => FINANCE_DOMAIN_ROLES.has(r));

  if (isFinanceDomainOnly) {
    if (collapsed) return null;
    return (
      <div
        className="flex items-center gap-2 px-2.5 py-1 rounded-md text-xs font-semibold truncate select-none"
        style={{
          color: variant === 'topbar' ? 'var(--text-topbar, #f1f5f9)' : 'var(--text-primary)',
          backgroundColor:
            variant === 'topbar'
              ? 'var(--bg-topbar-elevated, rgba(255,255,255,0.06))'
              : 'var(--bg-elevated)',
        }}
        title={roleBadgeLabel ? `Finance — ${roleBadgeLabel}` : 'Finance'}
      >
        <span className="truncate">Finance</span>
        {roleBadgeLabel && (
          <span
            className="text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent)',
            }}
          >
            {roleBadgeLabel}
          </span>
        )}
      </div>
    );
  }

  // Never mount synolic.core's WorkspaceSwitcher for single-workspace non-admins,
  // because it unconditionally injects a "Home Workspace" option and dropdown trigger.
  if (!isEffectiveAdmin && !isRecruiterView && workspaceOptions.length <= 1) {
    const solo = workspaceOptions[0];
    if (!solo && !activeWorkspace) return null;
    if (collapsed) return null;
    const label = solo?.name || activeWorkspace;
    return (
      <div
        className="flex items-center gap-2 px-2.5 py-1 rounded-md text-xs font-semibold truncate select-none"
        style={{
          color: variant === 'topbar' ? 'var(--text-topbar, #f1f5f9)' : 'var(--text-primary)',
          backgroundColor:
            variant === 'topbar'
              ? 'var(--bg-topbar-elevated, rgba(255,255,255,0.06))'
              : 'var(--bg-elevated)',
        }}
        title={label}
      >
        <span className="truncate">{label}</span>
      </div>
    );
  }

  return (
    <WorkspaceSwitcher
      variant={variant}
      surfaceTone={variant === 'topbar' ? 'dark-chrome' : 'auto'}
      collapsed={collapsed}
      workspaces={workspaceOptions}
      activeWorkspaceId={activeId}
      appName={appName}
      roleBadge={roleBadgeLabel || undefined}
      homeOption={
        isEffectiveAdmin
          ? {
              label: `${appName} (Home)`,
              href: '/collaboration',
            }
          : undefined
      }
      onSelectWorkspace={(ws) => {
        if (!ws) {
          navigate('/collaboration');
          if (viewAs?.role) stopViewAs();
          return;
        }
        if (ws.kind === 'job_application' && ws.href) {
          navigate(ws.href);
          return;
        }
        navigate(`/collaboration/${ws.slug}`);
      }}
      footerAction={
        isEffectiveAdmin
          ? {
              label: 'Create workspace',
              icon: <Plus className="w-3.5 h-3.5" />,
              onClick: () => navigate('/settings/profile/account-info'),
            }
          : undefined
      }
    />
  );
}

export default CloudBaudWorkspaceSwitcher;
