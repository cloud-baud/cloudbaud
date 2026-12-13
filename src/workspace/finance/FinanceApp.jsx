import React from 'react';
import { Routes, Route, useParams } from 'react-router-dom';
import { useAuth } from '@/shared/contexts/AuthContext';
import FinanceThreePane from './FinanceThreePane';
import FinanceHomePage from './FinanceHomePage';
import WorkspaceFinanceDashboard from './WorkspaceFinanceDashboard';
import TaxDashboard from './TaxDashboard';
import TaxChecklistsPage from './TaxChecklistsPage';
import TaxFilingPage from './TaxFilingPage';
import TaxByYearPage from './TaxByYearPage';
import Accounting from './Accounting';
import Bookkeeping from './Bookkeeping';
import BharatBooksFinanceView from './BharatBooksFinanceView';
import InvitePage from './pages/InvitePage';

const ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'client_admin', 'sys_admin', 'sysadmin']);

// Relative routes: mounted at /collaboration/finance/* in the portal
// (and at /finance/* on the standalone finance host).
export default function FinanceApp() {
  const { workspaceSlug } = useParams();
  const { effectiveRoles, viewAs } = useAuth();
  const isEffectiveAdmin = (effectiveRoles || []).some((r) =>
    ADMIN_ROLES.has(String(r || '').toLowerCase())
  );
  const activeWorkspace = String(workspaceSlug || viewAs?.workspace || '').toLowerCase();
  const isScWorkspace = activeWorkspace.startsWith('sc-');
  const isIndiaWorkspace = /(^|[-_])(india|bharat|in|pvt|llp)($|[-_])/i.test(activeWorkspace);
  const DefaultFinanceView = isScWorkspace ? WorkspaceFinanceDashboard : FinanceHomePage;
  const defaultFinanceElement = isIndiaWorkspace ? (
    <BharatBooksFinanceView defaultModule="accounting" defaultArea="expenses" />
  ) : (
    <DefaultFinanceView />
  );

  return (
    <Routes>
      <Route path="invite/:token" element={<InvitePage />} />
      <Route index element={defaultFinanceElement} />
      <Route path="billing" element={<WorkspaceFinanceDashboard />} />
      <Route path="billing/*" element={<WorkspaceFinanceDashboard />} />
      <Route path="subscriptions/*" element={<WorkspaceFinanceDashboard />} />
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
      <Route path="expenses" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="expenses" />} />
      <Route path="expenses/*" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="expenses" />} />
      <Route path="india-expenses/*" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="expenses" />} />
      <Route path="accounting" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="chart" />} />
      <Route path="accounting/:area" element={<BharatBooksFinanceView defaultModule="accounting" />} />
      <Route path="accounting/:area/:filter" element={<BharatBooksFinanceView defaultModule="accounting" />} />
      <Route path="bookkeeping" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="journal" />} />
      <Route path="bookkeeping/:area" element={<BharatBooksFinanceView defaultModule="accounting" />} />
      <Route path="tax" element={<BharatBooksFinanceView defaultModule="tax" defaultArea="returns" />} />
      <Route path="tax/:area" element={<BharatBooksFinanceView defaultModule="tax" />} />
      <Route path="tax/:area/:filter" element={<BharatBooksFinanceView defaultModule="tax" />} />
      <Route path="synolic-in/*" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="journal" />} />
      <Route path="bharatbooks/*" element={<BharatBooksFinanceView defaultModule="accounting" defaultArea="journal" />} />
      <Route path="investments" element={<BharatBooksFinanceView defaultModule="investments" defaultArea="holdings" />} />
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
