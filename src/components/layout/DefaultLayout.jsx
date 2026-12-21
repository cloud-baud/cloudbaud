import React, { useMemo } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Building2, Home, Layers, LayoutDashboard, LogIn, Sparkles } from 'lucide-react';
import { MobileBottomActionBar, resolveDefaultBotName } from 'synolic.core/blueprints';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import { useAuth } from '@/shared/contexts/AuthContext';

const DefaultLayout = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const botName = useMemo(
    () => resolveDefaultBotName('cloudbaud', { domain: 'cloudbaud.com' }),
    []
  );

  const mobileBottomItems = useMemo(
    () => [
      { id: 'home', label: 'Home', href: '/', icon: Home },
      { id: 'capabilities', label: 'Capabilities', href: '/capabilities', icon: Layers },
      {
        id: 'bot',
        label: botName,
        href: user ? '/collaboration' : '/login',
        icon: Sparkles,
        isPrimary: true,
        isBot: true,
        onClick: user
          ? () => {
              if (typeof window !== 'undefined') {
                setTimeout(() => window.dispatchEvent(new CustomEvent('synolic:toggle_bot_pane')), 150);
              }
            }
          : undefined,
      },
      user
        ? { id: 'workspace', label: 'Workspace', href: '/collaboration', icon: LayoutDashboard }
        : { id: 'signin', label: 'Sign in', href: '/login', icon: LogIn },
      { id: 'more', label: 'More', isMore: true },
    ],
    [user, botName]
  );

  return (
    <div className="w-full min-h-dvh bg-background text-foreground flex flex-col justify-between overflow-x-hidden pb-[var(--mobile-bottom-bar-height,0px)] lg:pb-0">
      <Header />
      <main className="w-full flex-1 flex flex-col min-w-0">
        <Outlet />
      </main>
      <Footer />
      <MobileBottomActionBar
        items={mobileBottomItems}
        activePath={location.pathname}
        onNavigate={(href) => navigate(href)}
        breakpoint="lg"
        ariaLabel="Portal mobile navigation"
      />
    </div>
  );
};

export default DefaultLayout;
