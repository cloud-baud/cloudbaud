import React, { useCallback, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import './App.css';
import { ThemeProvider } from 'next-themes';
import { AppearanceProvider, createHttpThemePersistenceAdapter, useAppearance } from 'synolic.core/blueprints';
import { getLocalCopyrightYear } from 'synolic.core/footer';
import { PlaidOAuthCallback } from 'synolic.core/finance';
import {
  CANONICAL_MENU_FONT_SIZES,
  sanitizeCachedThemeStorage,
  sanitizeThemeConfig,
} from '@/shared/lib/sanitizeMenuTypography';
import { supabaseHub } from '@/shared/lib/supabase';
import logoDarkPurpleForLightBg from '@/assets/images/CB_transparent_dark_purple.png';
import logoWhiteForDarkBg from '@/assets/images/CB_transparent_white_cropped.png';
import DynamicMsalProvider from './components/auth/DynamicMsalProvider';
import DefaultLayout from './components/layout/DefaultLayout';
import WorkspaceLayout from './workspace/collaboration/WorkspaceLayout';
import ContextLayout from './workspace/ContextLayout';
import ConsultingDashboard from './workspace/consulting/ConsultingDashboard';
import PortalDashboard from './workspace/collaboration/WorkspaceDashboard';
import WorkspaceCalendar from './workspace/collaboration/WorkspaceCalendar';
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
import FinanceGuard from './components/auth/FinanceGuard';
import InvitePage from './workspace/finance/pages/InvitePage';
import WorkspaceInviteAcceptPage from './pages/WorkspaceInviteAcceptPage';
import AuthRedirector from './components/auth/AuthRedirector';
import CloudBaudLocalhostEmulator from './components/layout/CloudBaudLocalhostEmulator';
import { Toaster } from './shared/ui/sonner';
import TeamsAuthorizationDashboard from './workspace/teams/TeamsAuthorizationDashboard';
import CloudBaudSettingsPage from './workspace/settings/CloudBaudSettingsPage';
import SynolicSectionView from './workspace/collaboration/SynolicSectionView';
import { EmbeddedAppRoutePage } from './workspace/collaboration/EmbeddedAppFrame';

// Human UI - thin wrapper that passes domain/folders/messages to core
import CloudBaudInboxPage from './collaboration/unifiedinbox/index.jsx';
import CloudBaudDirectoryPage from './collaboration/directory/index.jsx';

import CapabilityDetailPage from './portal/pages/capabilities/CapabilityDetailPage';
import CapabilitiesPage from './portal/pages/capabilities/CapabilitiesPage';
import TechnologyDetailPage from './portal/pages/capabilities/TechnologyDetailPage';
import CompetencyLandingPage from './portal/pages/competencies/CompetencyLandingPage';
import AiEngineeringPage from './portal/pages/engineering/AiEngineeringPage';
import RecruiterWorkspacePage from './portal/pages/RecruiterWorkspacePage';
import IndustriesPage from './portal/pages/industries/IndustriesPage';
import IndustryDetail from './portal/pages/industries/IndustryDetail';
import ContactPage from './portal/pages/ContactPage';
import PortfolioPage from './portal/pages/PortfolioPage';
import AboutPage from './portal/pages/AboutPage';
import ServicesPage from './portal/pages/ServicesPage';
import SystemStatus from './portal/pages/SystemStatus';
import BookingPage from './portal/pages/BookingPage';
import CareersPage from './portal/pages/careers/CareersPage';
import AgentsPage from './portal/pages/agents/AgentsPage';
import AgentDetail from './portal/pages/agents/AgentDetail';
import BlogPage from './portal/pages/blog/BlogPage';
import BlogPost from './portal/pages/blog/BlogPost';
import ResourcePlaceholderPage from './portal/pages/ResourcePlaceholderPage';
import PrivacyPolicyPage from './portal/pages/legal/PrivacyPolicyPage';
import TermsPage from './portal/pages/legal/TermsPage';
import SalesPage from './portal/pages/SalesPage';
import LegalPage from './portal/pages/legal/LegalPage';
import SiteMapPage from './portal/pages/legal/SiteMapPage';

// Legacy /finance/* links (old subdomain URLs, invite "continue" button) →
// the in-portal finance workspace, preserving sub-path and query (?year=...).
function LegacyFinanceRedirect() {
  const { pathname, search } = useLocation();
  const subPath = pathname.replace(/^\/finance/, '');
  return <Navigate to={`/collaboration/finance${subPath}${search}`} replace />;
}

function LegacySynolicInRedirect() {
  const { pathname, search } = useLocation();
  const subPath = pathname.replace(/^\/synolic-in/, '');
  return <Navigate to={`/collaboration/finance/synolic-in${subPath}${search}`} replace />;
}

const LEGACY_SETTINGS_FILTER_ALIASES = {
  'all-studio': 'all',
  'brand-identity': 'branding',
  'color-theme': 'colors',
  'layout-shell': 'layout',
  'all-menus': 'all',
};

// Workspace-embedded wrapper for reusable Engineering / Demo pages (stays inside WorkspaceLayout)
function EmbeddedAiEngineeringView() {
  const { roleSlug, section } = useParams();
  const scheduleHref = roleSlug ? `/apply/${roleSlug}?tab=schedule` : '/contact';
  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <AiEngineeringPage embedded section={section || 'overview'} scheduleHref={scheduleHref} />
    </div>
  );
}

function EmbeddedFabricDemoView() {
  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <FabricDemo />
    </div>
  );
}

function EmbeddedCapabilityView({ defaultSlug = 'devops-infrastructure' }) {
  const { roleSlug, slug, subSlug } = useParams();
  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <CapabilityDetailPage
        embedded
        slugOverride={slug || defaultSlug}
        subSlugOverride={subSlug || null}
        basePath={roleSlug ? `/apply/${roleSlug}` : ''}
      />
    </div>
  );
}

// Redirect legacy /collaboration/settings* URLs to canonical root /settings/* (Policy: nav.route_and_page_mapping)
function LegacySettingsRedirect() {
  const { pathname, search } = useLocation();
  const suffix = pathname.replace(/^\/collaboration\/settings/, '');
  const parts = suffix.split('/').filter(Boolean);
  if (parts.length >= 2) {
    parts[1] = LEGACY_SETTINGS_FILTER_ALIASES[parts[1].toLowerCase()] || parts[1];
  }
  const canonicalPath = parts.length > 0 ? `/settings/${parts.join('/')}` : '/settings';
  return <Navigate to={`${canonicalPath}${search}`} replace />;
}

function CloudBaudPlaidOAuthPage() {
  const navigate = useNavigate();
  const getAuthHeaders = useCallback(async () => {
    const { data } = await supabaseHub.auth.getSession();
    const token = data?.session?.access_token || '';
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);
  return (
    <PlaidOAuthCallback
      endpoint="/api/finance/bank-feeds"
      getAuthHeaders={getAuthHeaders}
      returnTo="/collaboration/finance/accounting/bank"
      onNavigate={(path) => navigate(path, { replace: true })}
    />
  );
}

sanitizeCachedThemeStorage();

const CLOUDBAUD_DEFAULT_THEME = {
  brand: {
    name: 'CloudBaud',
    shortCode: 'CBDC',
    tagline: 'Enterprise Architecture & Collaboration Studio',
    footerBrand: `© ${getLocalCopyrightYear()} CloudBaud.com`,
    logoDarkUrl: logoWhiteForDarkBg,
    logoLightUrl: logoDarkPurpleForLightBg,
    faviconUrl: '',
    logoColorMode: 'accent-tint',
  },
  mode: 'dark',
  preset: 'monochrome-ink',
  accent: '#6d28d9',
  statusColors: {
    ok: '#10b981',
    info: '#6d28d9',
    warn: '#fbbf24',
    error: '#f87171',
    syncOkWithAccent: false,
    syncInfoWithAccent: true,
  },
  typography: { ...CANONICAL_MENU_FONT_SIZES },
};

const rawCloudbaudThemePersistence = createHttpThemePersistenceAdapter({
  endpoint: '/api/theme',
  appSlug: 'cloudbaud',
  getToken: async () => {
    const { data } = await supabaseHub.auth.getSession();
    return data?.session?.access_token || '';
  },
});

const cloudbaudThemePersistence = {
  ...rawCloudbaudThemePersistence,
  load: async () => {
    const res = await rawCloudbaudThemePersistence.load();
    return res?.config ? { ...res, config: sanitizeThemeConfig(res.config) } : res;
  },
  save: async (cfg, actorEmail) =>
    rawCloudbaudThemePersistence.save(sanitizeThemeConfig(cfg), actorEmail),
};

function parseColorToRgb(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
      ];
    }
    if (hex.length >= 6) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
      ];
    }
    return null;
  }
  const m = s.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
  if (m) {
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  return null;
}

function relativeLuminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    const c = Math.max(0, Math.min(255, v)) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatioRgb(rgbA, rgbB) {
  const la = relativeLuminance(rgbA);
  const lb = relativeLuminance(rgbB);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function toHexChannel(n) {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
}

function DarkAccentContrastGuard() {
  const { config } = useAppearance();

  useEffect(() => {
    if (typeof document === 'undefined' || config?.mode !== 'dark') return undefined;

    const applyGuard = () => {
      const root = document.documentElement;
      const cs = getComputedStyle(root);
      const accentRgb = parseColorToRgb(cs.getPropertyValue('--accent'));
      const surfaceRgb = parseColorToRgb(cs.getPropertyValue('--bg-surface')) || [28, 29, 36];
      if (!accentRgb) return;

      let ratio = contrastRatioRgb(accentRgb, surfaceRgb);
      if (ratio >= 5.5) return;

      let lifted = [...accentRgb];
      for (let t = 0.04; t <= 0.65; t += 0.04) {
        const candidate = accentRgb.map((c) => c + (255 - c) * t);
        const nextRatio = contrastRatioRgb(candidate, surfaceRgb);
        lifted = candidate;
        ratio = nextRatio;
        if (nextRatio >= 5.8) break;
      }

      const [r, g, b] = lifted.map((v) => Math.max(0, Math.min(255, Math.round(v))));
      const liftedHex = `#${toHexChannel(r)}${toHexChannel(g)}${toHexChannel(b)}`;
      const useDarkInk = relativeLuminance([r, g, b]) > 0.35;

      root.style.setProperty('--accent', liftedHex);
      root.style.setProperty('--tw-accent', `${r} ${g} ${b}`);
      root.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.16)`);
      root.style.setProperty('--accent-fg', useDarkInk ? '#09090b' : '#ffffff');
      root.style.setProperty('--tw-accent-fg', useDarkInk ? '9 9 11' : '255 255 255');
    };

    applyGuard();
    const rafId = window.requestAnimationFrame(applyGuard);
    return () => window.cancelAnimationFrame(rafId);
  }, [config?.mode, config?.accent, config?.preset, config?.surfaceContrast]);

  return null;
}

function App() {
  const onAuthRefreshSubscribe = useCallback((reload) => {
    const { data: sub } = supabaseHub.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session) reload();
    });
    return () => sub?.subscription?.unsubscribe();
  }, []);

  return (
    <DynamicMsalProvider>
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
        <FontSizeProvider>
          <AuthProvider>
            <ContentProvider>
              <ViewAsProvider>
                <AppearanceProvider
                  appId="cloudbaud"
                  defaultAccent="#6d28d9"
                  defaultConfig={CLOUDBAUD_DEFAULT_THEME}
                  persistence={cloudbaudThemePersistence}
                  onAuthRefreshSubscribe={onAuthRefreshSubscribe}
                >
                  <DarkAccentContrastGuard />
                  <Router>
                  <Toaster />
                  <AuthRedirector />
                  <CloudBaudLocalhostEmulator />
              <Routes>
               <Route path="/login" element={<LoginPage />} />
               <Route path="/auth/confirm" element={<AuthConfirmPage />} />
               <Route path="/auth/confirm/*" element={<AuthConfirmPage />} />
               <Route element={<DefaultLayout />}>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/portal" element={<HomePage />} />
                  <Route path="/industries" element={<IndustriesPage />} />
                  <Route path="/industries/:slug" element={<IndustryDetail />} />
                  <Route path="/capabilities" element={<CapabilitiesPage />} />
                  <Route path="/capabilities/:slug" element={<CapabilityDetailPage />} />
                  <Route path="/capabilities/:slug/:techSlug" element={<TechnologyDetailPage />} />
                  <Route path="/competencies/:slug" element={<CompetencyLandingPage />} />
                  <Route path="/platforms" element={<Navigate to="/capabilities/platforms-engineering" replace />} />
                  <Route path="/platforms-engineering" element={<Navigate to="/capabilities/platforms-engineering" replace />} />
                  <Route path="/data-engineering" element={<Navigate to="/capabilities/data-engineering" replace />} />
                  <Route path="/app-development" element={<Navigate to="/capabilities/app-development" replace />} />
                  <Route path="/cybersecurity" element={<Navigate to="/capabilities/cybersecurity" replace />} />
                  <Route path="/ai-engineering" element={<AiEngineeringPage />} />
                  <Route path="/fabric-demo" element={<FabricDemo />} />
                  <Route path="/sales/fabric-demo" element={<FabricDemo />} />
                  <Route path="/contact" element={<ContactPage />} />
                  <Route path="/portfolio" element={<PortfolioPage />} />
                  <Route path="/about" element={<AboutPage />} />
                  <Route path="/services" element={<ServicesPage />} />
                  <Route path="/status" element={<SystemStatus />} />
                  <Route path="/booking" element={<BookingPage />} />
                  <Route path="/careers" element={<CareersPage />} />
                  <Route path="/agents" element={<AgentsPage />} />
                  <Route path="/agents/:slug" element={<AgentDetail />} />
                  <Route path="/blog" element={<BlogPage />} />
                  <Route path="/blog/:slug" element={<BlogPost />} />
                  <Route path="/docs" element={<ResourcePlaceholderPage title="Documentation" category="Documentation" documentType="Docs" description="CloudBaud technical documentation, architecture guides, and platform references." />} />
                  <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
                  <Route path="/terms-and-conditions" element={<TermsPage />} />
                  <Route path="/sales" element={<SalesPage />} />
                  <Route path="/legal" element={<LegalPage />} />
                  <Route path="/site-map" element={<SiteMapPage />} />
                </Route>
                {/* Public: CPA invite links must work before the invitee has portal access */}
                <Route path="/finance/invite/:token" element={<InvitePage />} />
                {/* Public: Universal workspace invitation acceptance */}
                <Route path="/workspace-invite/:token" element={<WorkspaceInviteAcceptPage />} />
                {/* Single persistent WorkspaceLayout across /apply/*, /collaboration/*, and /settings/* (nav.persistent_spa_shell_no_blade_reload) */}
                <Route element={<WorkspaceLayout />}>
                  {/* Public unlisted recruiter workspace (keeps menu rails visible, no login required) */}
                  <Route path="/apply/:roleSlug" element={<RecruiterWorkspacePage />} />
                  <Route path="/apply/:roleSlug/ai-engineering" element={<EmbeddedAiEngineeringView />} />
                  <Route path="/apply/:roleSlug/ai-engineering/:section" element={<EmbeddedAiEngineeringView />} />
                  <Route path="/apply/:roleSlug/fabric-demo" element={<EmbeddedFabricDemoView />} />
                  <Route path="/apply/:roleSlug/cloud-devops" element={<EmbeddedCapabilityView defaultSlug="devops-infrastructure" />} />
                  <Route path="/apply/:roleSlug/capabilities/:slug" element={<EmbeddedCapabilityView />} />
                  <Route path="/apply/:roleSlug/capabilities/:slug/:subSlug" element={<EmbeddedCapabilityView />} />
                  <Route element={<ProtectedRoute />}>
                    <Route path="/collaboration">
                      <Route index element={<PortalDashboard />} />
                    
                      <Route path="teams" element={<TeamsAuthorizationDashboard />} />
                      <Route path="consulting" element={<ConsultingDashboard/>}/>
                      <Route path="teams/*" element={<TeamsAuthorizationDashboard />} />
                      <Route path="sites/consulting/team" element={<Navigate to="/collaboration/teams" replace />} />
                      <Route path="sites/consulting/teams" element={<Navigate to="/collaboration/teams" replace />} />
                      
                      {/* HUMAN UI - finished */}
                      <Route path="inbox" element={<CloudBaudInboxPage />} />
                      <Route path=":workspaceSlug/inbox" element={<CloudBaudInboxPage />} />
                      <Route path="unifiedinbox" element={<Navigate to="/collaboration/inbox" replace />} />
                      <Route path="calendar" element={<WorkspaceCalendar />} />
                      <Route path=":workspaceSlug/calendar" element={<WorkspaceCalendar />} />

                      {/* Embedded sibling / external apps inside unsplit center editor pane */}
                      <Route path="app" element={<EmbeddedAppRoutePage />} />
                      <Route path=":workspaceSlug/app" element={<EmbeddedAppRoutePage />} />

                      {/* PEOPLE DIRECTORY - IdP: cloudbaud-hub */}
                      <Route path="directory" element={<CloudBaudDirectoryPage />} />
                      <Route path="people" element={<CloudBaudDirectoryPage />} />
                      <Route path="workspace-access" element={<CloudBaudDirectoryPage />} />
                      <Route path="invites" element={<CloudBaudDirectoryPage />} />
                      <Route path="settings" element={<LegacySettingsRedirect />} />
                      <Route path="settings/:blade" element={<LegacySettingsRedirect />} />
                      <Route path="settings/:blade/:filter" element={<LegacySettingsRedirect />} />
                      {/* FINANCE: L1-L4 shell navigation (SynolicWorkspaceShell, Supabase-backed) -> ContextLayout (ViewAs remount) -> FinanceApp.
                          Rendered natively via <Outlet />, no iframe. FinanceGuard restricts to allowlisted users. */}
                      <Route element={<FinanceGuard />}>
                        <Route element={<ContextLayout />}>
                          <Route path="finance/*" element={<FinanceApp />} />
                          <Route path=":workspaceSlug/finance/*" element={<FinanceApp />} />
                          <Route path="synolic-in/*" element={<FinanceApp />} />
                          <Route path=":workspaceSlug/synolic-in/*" element={<FinanceApp />} />
                        </Route>
                      </Route>
                      <Route path="*" element={<SynolicSectionView />} />
                    </Route>
                    {/* Canonical root Settings routes (nav.route_and_page_mapping) */}
                    <Route path="/settings">
                      <Route index element={<CloudBaudSettingsPage />} />
                      <Route path=":blade" element={<CloudBaudSettingsPage />} />
                      <Route path=":blade/:filter" element={<CloudBaudSettingsPage />} />
                    </Route>
                    <Route path="/workspace" element={<Navigate to="/collaboration" replace />} />
                    <Route path="/workspace/*" element={<Navigate to="/collaboration" replace />} />
                    <Route path="/teams" element={<Navigate to="/collaboration/teams" replace />} />
                    <Route path="/teams/*" element={<Navigate to="/collaboration/teams" replace />} />
                    <Route path="/finance" element={<LegacyFinanceRedirect />} />
                    <Route path="/finance/*" element={<LegacyFinanceRedirect />} />
                    <Route path="/synolic-in" element={<LegacySynolicInRedirect />} />
                    <Route path="/synolic-in/*" element={<LegacySynolicInRedirect />} />
                    <Route path="/plaid/oauth" element={<CloudBaudPlaidOAuthPage />} />
                  </Route>
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              </Router>
              </AppearanceProvider>
              </ViewAsProvider>
            </ContentProvider>
          </AuthProvider>
        </FontSizeProvider>
      </ThemeProvider>
    </DynamicMsalProvider>
  );
}
export default App;
