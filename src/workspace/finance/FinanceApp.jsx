import React from 'react';
import { Routes, Route } from 'react-router-dom';
import { useAuth } from '@/shared/contexts/AuthContext';
import FinanceThreePane from './FinanceThreePane';
import WorkspaceFinanceDashboard from './WorkspaceFinanceDashboard';
import TaxDashboard from './TaxDashboard';
import Accounting from './Accounting';
import Bookkeeping from './Bookkeeping';
import InvitePage from './pages/InvitePage';
import SynolicSectionView from '../collaboration/SynolicSectionView';

const ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'client_admin', 'sys_admin', 'sysadmin']);

// Relative routes: mounted at /collaboration/finance/* in the portal
// (and at /finance/* on the standalone finance host).
export default function FinanceApp() {
  const { effectiveRoles } = useAuth();
  const isEffectiveAdmin = (effectiveRoles || []).some((r) =>
    ADMIN_ROLES.has(String(r || '').toLowerCase())
  );
  const DefaultFinanceView = isEffectiveAdmin ? FinanceThreePane : WorkspaceFinanceDashboard;

  return (
    <Routes>
      <Route path="invite/:token" element={<InvitePage />} />
      <Route index element={<DefaultFinanceView />} />
      <Route path="billing" element={<WorkspaceFinanceDashboard />} />
      <Route path="billing/*" element={<WorkspaceFinanceDashboard />} />
      <Route path="subscriptions/*" element={<WorkspaceFinanceDashboard />} />
      <Route path="taxes" element={isEffectiveAdmin ? <FinanceThreePane /> : <WorkspaceFinanceDashboard />} />
      <Route path="accounting" element={isEffectiveAdmin ? <FinanceThreePane /> : <WorkspaceFinanceDashboard />} />
      <Route path="bookkeeping" element={isEffectiveAdmin ? <FinanceThreePane /> : <WorkspaceFinanceDashboard />} />
      <Route path="investments/*" element={<SynolicSectionView />} />
      <Route path="standalone/taxes" element={<TaxDashboard />} />
      <Route path="standalone/accounting" element={<Accounting />} />
      {/* Unknown sub-paths stay inside finance instead of bouncing to the site root */}
      <Route path="*" element={<DefaultFinanceView />} />
    </Routes>
  );
}
