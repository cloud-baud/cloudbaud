import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import './App.css';
import { ThemeProvider } from 'next-themes';
import DynamicMsalProvider from './components/auth/DynamicMsalProvider';
import DefaultLayout from './components/layout/DefaultLayout';
import WorkspaceLayout from './workspace/collaboration/WorkspaceLayout';
import ContextLayout from './workspace/ContextLayout';
import ConsultingDashboard from './workspace/consulting/ConsultingDashboard';
import PortalDashboard from './workspace/collaboration/WorkspaceDashboard';
import FinanceApp from './workspace/finance/FinanceApp';
import FabricDemo from './workspace/sales/FabricDemo';
import AuthConfirmPage from "./portal/pages/auth/AuthConfirmPage"
import HomePage from './portal/pages/HomePage';
import LoginPage from "./portal/pages/auth/LoginPage"
import { AuthProvider, useAuth } from '@/shared/contexts/AuthContext';
import { ContentProvider } from '@/shared/contexts/ContentContext';
import { ViewAsProvider } from './workspace/finance/ViewAsContext';
import { FontSizeProvider } from '@/shared/contexts/FontSizeContext';
import ProtectedRoute from './components/auth/ProtectedRoute';
import AuthRedirector from './components/auth/AuthRedirector';
import { Toaster } from './shared/ui/sonner';
import TeamsAuthorizationDashboard from './workspace/teams/TeamsAuthorizationDashboard';

// Human UI - thin wrapper that passes domain/folders/messages to core
import CloudBaudInboxPage from './collaboration/unifiedinbox/index.jsx';
import CloudBaudDirectoryPage from './collaboration/directory/index.jsx';

import CapabilityDetailPage from './portal/pages/capabilities/CapabilityDetailPage';
import AiEngineeringPage from './portal/pages/engineering/AiEngineeringPage';

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to="/collaboration" replace />;
  return <HomePage />;
}

function App() {
  const isFinanceHost = typeof window !== 'undefined' && window.location.hostname.includes('finance');
  return (
    <DynamicMsalProvider>
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
        <FontSizeProvider>
          <AuthProvider>
            <ContentProvider>
              <ViewAsProvider>
                <Router>
                  <Toaster />
                  <AuthRedirector />
              <Routes>
               <Route element={<DefaultLayout />}>
                  <Route path="/" element={<RootRedirect />} />
                  <Route path="/login" element={<LoginPage />} /> 
                  <Route path="/auth/confirm" element={<AuthConfirmPage />} />
                  <Route path="/fabric-demo" element={<FabricDemo />} />
                  <Route path="/sales/fabric-demo" element={<FabricDemo />} />
                  <Route path="/capabilities/:slug" element={<CapabilityDetailPage />} />
                  <Route path="/platforms" element={<Navigate to="/capabilities/devops-infrastructure" replace />} />
                  <Route path="/ai-engineering" element={<AiEngineeringPage />} />
                </Route>
                <Route element={<ProtectedRoute />}>
                  <Route path="/collaboration" element={<WorkspaceLayout />}>
                    <Route index element={<PortalDashboard />} />
                  
                    <Route path="teams" element={<TeamsAuthorizationDashboard />} />
                    <Route path="consulting" element={<ConsultingDashboard/>}/>
                    <Route path="teams/*" element={<TeamsAuthorizationDashboard />} />
                    <Route path="sites/consulting/team" element={<Navigate to="/collaboration/teams" replace />} />
                    <Route path="sites/consulting/teams" element={<Navigate to="/collaboration/teams" replace />} />
                    
                    {/* HUMAN UI - finished */}
                    <Route path="inbox" element={<CloudBaudInboxPage />} />
                    <Route path="unifiedinbox" element={<CloudBaudInboxPage />} />

   {/* PEOPLE DIRECTORY - IdP: cloudbaud-hub */}
                    <Route path="directory" element={<CloudBaudDirectoryPage />} />
                    <Route path="people" element={<CloudBaudDirectoryPage />} />
                    <Route element={<ContextLayout />}>
                      <Route path="finance/*" element={isFinanceHost ? <Navigate to="/" replace /> : <FinanceApp />} />
                    </Route>
                  </Route>
                  <Route path="/workspace" element={<Navigate to="/collaboration" replace />} />
                  <Route path="/workspace/*" element={<Navigate to="/collaboration" replace />} />
                  <Route path="/teams" element={<Navigate to="/collaboration/teams" replace />} />
                  <Route path="/teams/*" element={<Navigate to="/collaboration/teams" replace />} />
                  <Route path="/finance/*" element={<FinanceApp />} />
                  <Route path="/*" element={<FinanceApp />} />
                </Route>
                <Route path="*" element={<Navigate to="/collaboration" replace />} />
              </Routes>
              </Router>
              </ViewAsProvider>
            </ContentProvider>
          </AuthProvider>
        </FontSizeProvider>
      </ThemeProvider>
    </DynamicMsalProvider>
  );
}
export default App;
