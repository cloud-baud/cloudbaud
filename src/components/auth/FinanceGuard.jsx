import React from 'react';
import { Outlet, useLocation, useParams } from 'react-router-dom';
import { useAuth } from "@/shared/contexts/AuthContext";
import { Loader2, ShieldAlert } from 'lucide-react';
import { FINANCE_AUTHORIZED_ROLES } from '@/shared/lib/appConfig';
import { getUserRole, ROLES } from '@/workspace/utils/rbac';

function parseEnvAllowedEmails() {
    const raw = String(import.meta.env.VITE_FINANCE_ALLOWED_EMAILS || '').trim();
    if (!raw) return [];
    return raw.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export const isFinanceAuthorized = (user) => {
    if (!user) return false;

    const roles = [
        ...(Array.isArray(user.roles) ? user.roles : []),
        ...(Array.isArray(user.app_metadata?.roles) ? user.app_metadata.roles : []),
        getUserRole(user),
    ].map((r) => String(r || '').trim().toLowerCase()).filter(Boolean);

    if (roles.some((r) => FINANCE_AUTHORIZED_ROLES.includes(r))) {
        return true;
    }
    const rbacRole = getUserRole(user);
    if (rbacRole === ROLES.CLIENT_ADMIN || rbacRole === ROLES.TENANT_ADMIN) {
        return true;
    }

    const email = String(user.email || '').trim().toLowerCase();
    if (email) {
        const envAllowlist = parseEnvAllowedEmails();
        if (envAllowlist.includes(email)) return true;
    }

    return false;
};

const FinanceGuard = () => {
    const { user, loading, rolesLoading, viewAs } = useAuth();
    const { workspaceSlug } = useParams();
    const { pathname } = useLocation();

    if (loading || rolesLoading) {
        return (
            <div className="flex flex-col items-center justify-center h-[60vh] text-center p-8">
                <Loader2 className="h-8 w-8 animate-spin text-primary mb-3" />
                <p className="text-sm text-muted-foreground">Verifying Finance access...</p>
            </div>
        );
    }

    const activeWs = String(workspaceSlug || '').trim().toLowerCase();
    const isSynolicInPath = String(pathname || '').toLowerCase().includes('/synolic-in');
    const viewAsRole = String(viewAs?.role || '').trim().toLowerCase();
    const viewAsBlocksFinance = Boolean(viewAsRole && !FINANCE_AUTHORIZED_ROLES.includes(viewAsRole));
    const hasCloudBaudFinanceAccess = isFinanceAuthorized(user) && !viewAsBlocksFinance;

    // Workspace-scoped Finance (/collaboration/:workspaceSlug/finance/*, excluding /synolic-in)
    // is permitted for authenticated users; FinanceApp strictly renders WorkspaceFinanceDashboard
    // and /api/nav + /api/entities enforce workspace membership and isolation server-side.
    const allowWorkspaceScopedFinance = Boolean(user && activeWs && !isSynolicInPath);

    if (!allowWorkspaceScopedFinance && !hasCloudBaudFinanceAccess) {
        return (
            <div className="flex flex-col items-center justify-center h-[60vh] text-center p-8 animate-in fade-in zoom-in duration-500">
                <div className="bg-red-100 dark:bg-red-900/30 p-4 rounded-full mb-6">
                    <ShieldAlert className="h-12 w-12 text-red-600 dark:text-red-400" />
                </div>
                <h1 className="text-2xl font-bold mb-2">Access Restricted</h1>
                <p className="text-muted-foreground max-w-md mb-6">
                    Values contained in this module are highly sensitive.
                    Your account <strong>{user?.email || 'Guest'}</strong> is not authorized to view Financial Data.
                </p>
                <div className="flex gap-4">
                    <a href="/collaboration" className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors">
                        Return to Dashboard
                    </a>
                </div>
            </div>
        );
    }

    return <Outlet />;
};

export default FinanceGuard;
