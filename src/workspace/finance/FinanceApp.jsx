import React from 'react';
import { Routes, Route } from 'react-router-dom';
import FinanceThreePane from './FinanceThreePane';
import TaxDashboard from './TaxDashboard';
import Accounting from './Accounting';
import Bookkeeping from './Bookkeeping';
import InvitePage from './pages/InvitePage';
import SynolicSectionView from '../collaboration/SynolicSectionView';

// Relative routes: mounted at /collaboration/finance/* in the portal
// (and at /finance/* on the standalone finance host).
export default function FinanceApp() {
  return (
    <Routes>
      <Route path="invite/:token" element={<InvitePage />} />
      <Route index element={<FinanceThreePane />} />
      <Route path="taxes" element={<FinanceThreePane />} />
      <Route path="accounting" element={<FinanceThreePane />} />
      <Route path="bookkeeping" element={<FinanceThreePane />} />
      <Route path="investments/*" element={<SynolicSectionView />} />
      <Route path="standalone/taxes" element={<TaxDashboard />} />
      <Route path="standalone/accounting" element={<Accounting />} />
      {/* Unknown sub-paths stay inside finance instead of bouncing to the site root */}
      <Route path="*" element={<FinanceThreePane />} />
    </Routes>
  );
}
