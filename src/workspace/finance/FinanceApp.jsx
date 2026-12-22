import React from 'react';
import { Routes, Route, useParams, useLocation } from 'react-router-dom';
import { useAuth } from '@/shared/contexts/AuthContext';
import { isFinanceAuthorized } from '@/components/auth/FinanceGuard';
import { FINANCE_AUTHORIZED_ROLES } from '@/shared/lib/appConfig';
import FinanceThreePane from './FinanceThreePane';
import FinanceHomePage from './FinanceHomePage';
import BillingDashboardPage from './BillingDashboardPage';
import WorkspaceFinanceDashboard from './WorkspaceFinanceDashboard';
import TaxDashboard from './TaxDashboard';
import TaxChecklistsPage from './TaxChecklistsPage';
import TaxFilingPage from './TaxFilingPage';
import TaxByYearPage from './TaxByYearPage';
import Accounting from './Accounting';
import AccountingLandingPage from './AccountingLandingPage';
import Bookkeeping from './Bookkeeping';
import BharatBooksFinanceView from './BharatBooksFinanceView';
import RealEstateFeedPage from './RealEstateFeedPage';
import InvitePage from './pages/InvitePage';

const ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'client_admin', 'sys_admin', 'sysadmin']);

// Relative routes: mounted at /collaboration/finance/* in the portal
// (and at /finance/* on the standalone finance host).
export default function FinanceApp() {
  const { workspaceSlug } = useParams();
  const { user, effectiveRoles, viewAs } = useAuth();
  const isEffectiveAdmin = (effectiveRoles || []).some((r) =>
    ADMIN_ROLES.has(String(r || '').toLowerCase())
  );
  const activeWorkspace = String(workspaceSlug || viewAs?.workspace || '').trim().toLowerCase();
  const { pathname } = useLocation();
  const isScWorkspace = activeWorkspace.startsWith('sc-');
  const viewAsRole = String(viewAs?.role || '').trim().toLowerCase();
  const canAccessCloudBaudFinance =
    isFinanceAuthorized(user) &&
    (!viewAsRole || FINANCE_AUTHORIZED_ROLES.includes(viewAsRole));

  // Hard isolation: SC workspaces and non-CloudBaud-finance callers must NEVER mount CloudBaud Finance routes.
  if (isScWorkspace || (!canAccessCloudBaudFinance && activeWorkspace)) {
    return (
      <Routes>
        <Route path="*" element={<WorkspaceFinanceDashboard key={activeWorkspace} workspaceSlug={activeWorkspace} />} />
      </Routes>
    );
  }
  if (!canAccessCloudBaudFinance && !activeWorkspace) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] text-center p-8">
        <h1 className="text-xl font-bold mb-2">Access Restricted</h1>
        <p className="text-sm text-muted-foreground">
          You are not authorized to view CloudBaud corporate Finance data.
        </p>
      </div>
    );
  }

  const isIndiaWorkspace = /(^|[-_])(india|bharat|in|pvt|llp)($|[-_])/i.test(activeWorkspace);
  const isSynolicInMount = pathname.includes('/synolic-in');
  const forceIndiaBooks = isIndiaWorkspace || isSynolicInMount;
  const DefaultFinanceView = isScWorkspace ? WorkspaceFinanceDashboard : FinanceHomePage;
  const defaultFinanceElement = forceIndiaBooks ? (
    <BharatBooksFinanceView defaultModule="accounting" defaultArea="expenses" forceIndiaBooks />
  ) : (
    <DefaultFinanceView />
  );

  return (
    <Routes>
      <Route path="invite/:token" element={<InvitePage />} />
      <Route index element={defaultFinanceElement} />
      <Route
        path="billing"
        element={isScWorkspace ? <WorkspaceFinanceDashboard /> : <BillingDashboardPage defaultView="overview" />}
      />
      <Route
        path="billing/invoices"
        element={
          isScWorkspace ? (
            <WorkspaceFinanceDashboard />
          ) : (
            <BillingDashboardPage defaultView="invoices" defaultFilter="all" />
          )
        }
      />
      <Route
        path="billing/invoices/:filter"
        element={isScWorkspace ? <WorkspaceFinanceDashboard /> : <BillingDashboardPage defaultView="invoices" />}
      />
      <Route
        path="billing/subscriptions"
        element={
          isScWorkspace ? (
            <WorkspaceFinanceDashboard />
          ) : (
            <BillingDashboardPage defaultView="subscriptions" defaultFilter="all" />
          )
        }
      />
      <Route
        path="billing/subscriptions/:filter"
        element={isScWorkspace ? <WorkspaceFinanceDashboard /> : <BillingDashboardPage defaultView="subscriptions" />}
      />
      <Route
        path="billing/*"
        element={isScWorkspace ? <WorkspaceFinanceDashboard /> : <BillingDashboardPage defaultView="overview" />}
      />
      <Route
        path="subscriptions"
        element={
          isScWorkspace ? (
            <WorkspaceFinanceDashboard />
          ) : (
            <BillingDashboardPage defaultView="subscriptions" defaultFilter="all" />
          )
        }
      />
      <Route
        path="subscriptions/:filter"
        element={isScWorkspace ? <WorkspaceFinanceDashboard /> : <BillingDashboardPage defaultView="subscriptions" />}
      />
      <Route
        path="subscriptions/*"
        element={
          isScWorkspace ? (
            <WorkspaceFinanceDashboard />
          ) : (
            <BillingDashboardPage defaultView="subscriptions" defaultFilter="all" />
          )
        }
      />
      <Route
        path="taxes"
        element={isScWorkspace && !isEffectiveAdmin ? <WorkspaceFinanceDashboard /> : <TaxFilingPage />}
      />
      <Route
        path="taxes/filing"
        element={isScWorkspace && !isEffectiveAdmin ? <WorkspaceFinanceDashboard /> : <TaxFilingPage />}
      />
      <Route
        path="taxes/filing/*"
        element={isScWorkspace && !isEffectiveAdmin ? <WorkspaceFinanceDashboard /> : <TaxFilingPage />}
      />
      <Route
        path="taxes/checklist"
        element={isScWorkspace && !isEffectiveAdmin ? <WorkspaceFinanceDashboard /> : <TaxChecklistsPage />}
      />
      <Route
        path="taxes/checklist/*"
        element={isScWorkspace && !isEffectiveAdmin ? <WorkspaceFinanceDashboard /> : <TaxChecklistsPage />}
      />
      <Route
        path="taxes/by-year"
        element={isScWorkspace && !isEffectiveAdmin ? <WorkspaceFinanceDashboard /> : <TaxByYearPage />}
      />
      <Route
        path="taxes/by-year/*"
        element={isScWorkspace && !isEffectiveAdmin ? <WorkspaceFinanceDashboard /> : <TaxByYearPage />}
      />
      <Route
        path="taxes/multi-year"
        element={isScWorkspace && !isEffectiveAdmin ? <WorkspaceFinanceDashboard /> : <TaxByYearPage />}
      />
      <Route
        path="taxes/multi-year/*"
        element={isScWorkspace && !isEffectiveAdmin ? <WorkspaceFinanceDashboard /> : <TaxByYearPage />}
      />
      <Route
        path="taxes/taxpayer/*"
        element={isScWorkspace && !isEffectiveAdmin ? <WorkspaceFinanceDashboard /> : <TaxChecklistsPage />}
      />
      <Route
        path="taxes/cpa-lacerte/*"
        element={isScWorkspace && !isEffectiveAdmin ? <WorkspaceFinanceDashboard /> : <TaxChecklistsPage />}
      />
      <Route
        path="taxes/workbench"
        element={isScWorkspace && !isEffectiveAdmin ? <WorkspaceFinanceDashboard /> : <TaxFilingPage />}
      />
      <Route
        path="taxes/workbench/*"
        element={isScWorkspace && !isEffectiveAdmin ? <WorkspaceFinanceDashboard /> : <TaxFilingPage />}
      />
      <Route
        path="taxes/*"
        element={isScWorkspace && !isEffectiveAdmin ? <WorkspaceFinanceDashboard /> : <TaxFilingPage />}
      />
      <Route path="expenses" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="expenses" forceIndiaBooks={forceIndiaBooks} />} />
      <Route path="expenses/*" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="expenses" forceIndiaBooks={forceIndiaBooks} />} />
      <Route path="india-expenses/*" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="expenses" forceIndiaBooks />} />
      <Route path="india" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="expenses" forceIndiaBooks />} />
      <Route path="india/:module/:area" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="expenses" forceIndiaBooks />} />
      <Route path="india/:module/:area/:filter" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="expenses" forceIndiaBooks />} />
      <Route
        path="accounting"
        element={
          isIndiaWorkspace ? (
            <BharatBooksFinanceView defaultModule="accounting" defaultArea="expenses" forceIndiaBooks />
          ) : (
            <AccountingLandingPage />
          )
        }
      />
      <Route
        path="accounting/overview"
        element={
          isIndiaWorkspace ? (
            <BharatBooksFinanceView defaultModule="accounting" defaultArea="expenses" forceIndiaBooks />
          ) : (
            <AccountingLandingPage />
          )
        }
      />
      <Route path="accounting/dashboard" element={<AccountingLandingPage />} />
      <Route path="accounting/:area" element={<BharatBooksFinanceView defaultModule="accounting" forceIndiaBooks={forceIndiaBooks} />} />
      <Route path="accounting/:area/:filter" element={<BharatBooksFinanceView defaultModule="accounting" forceIndiaBooks={forceIndiaBooks} />} />
      <Route path="bookkeeping" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="journal" forceIndiaBooks={forceIndiaBooks} />} />
      <Route path="bookkeeping/:area" element={<BharatBooksFinanceView defaultModule="accounting" forceIndiaBooks={forceIndiaBooks} />} />
      <Route path="tax" element={<BharatBooksFinanceView defaultModule="tax" defaultArea="returns" forceIndiaBooks={forceIndiaBooks} />} />
      <Route path="tax/:area" element={<BharatBooksFinanceView defaultModule="tax" forceIndiaBooks={forceIndiaBooks} />} />
      <Route path="tax/:area/:filter" element={<BharatBooksFinanceView defaultModule="tax" forceIndiaBooks={forceIndiaBooks} />} />
      <Route path="synolic-in" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="expenses" forceIndiaBooks />} />
      <Route path="synolic-in/:module/:area" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="expenses" forceIndiaBooks />} />
      <Route path="synolic-in/:module/:area/:filter" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="expenses" forceIndiaBooks />} />
      <Route path="synolic-in/*" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="expenses" forceIndiaBooks />} />
      <Route path="bharatbooks/*" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="expenses" forceIndiaBooks />} />
      <Route path="investments" element={<BharatBooksFinanceView defaultModule="investments" defaultArea="holdings" />} />
      <Route path="investments/real-estate" element={<RealEstateFeedPage />} />
      <Route path="investments/real-estate/:filter" element={<RealEstateFeedPage />} />
      <Route path="investments/portfolio/real-estate" element={<RealEstateFeedPage defaultTab="properties" />} />
      <Route path="investments/:area" element={<BharatBooksFinanceView defaultModule="investments" />} />
      <Route path="investments/:area/:filter" element={<BharatBooksFinanceView defaultModule="investments" />} />
      <Route path="standalone/taxes" element={<TaxDashboard />} />
      <Route path="standalone/accounting" element={<Accounting />} />
      <Route path="standalone/bookkeeping" element={<Bookkeeping />} />
      {/* Unknown sub-paths stay inside finance instead of bouncing to the site root */}
      <Route path="*" element={defaultFinanceElement} />
    </Routes>
  );
}
