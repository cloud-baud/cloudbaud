import React, { useMemo } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Cpu, Home, Layers, LayoutDashboard, LogIn } from 'lucide-react';
import { MobileBottomActionBar } from 'synolic.core/blueprints';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import { useAuth } from '@/shared/contexts/AuthContext';

const DefaultLayout = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const mobileBottomItems = useMemo(
    () => [
      { id: 'home', label: 'Home', href: '/', icon: Home },
      { id: 'ai', label: 'AI Eng', href: '/ai-engineering', icon: Cpu },
      {
        id: 'primary-portal-cta',
        label: user ? 'Workspace' : 'Sign In',
        href: user ? '/collaboration' : '/login',
        icon: user ? LayoutDashboard : LogIn,
        isPrimary: true,
      },
      { id: 'platforms', label: 'Platforms', href: '/capabilities/devops-infrastructure', icon: Layers },
      { id: 'more', label: 'More', isMore: true },
    ],
    [user]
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
