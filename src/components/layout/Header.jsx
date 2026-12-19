import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X, ChevronDown } from 'lucide-react';
import { Button } from '@/shared/ui/button';
import ThemeToggle from './ThemeToggle';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { listPortalNavItems, listIndustries } from '@/portal/lib/portalEntities';
import { useAuth } from '@/shared/contexts/AuthContext';
import CloudBaudLogo from '../common/CloudBaudLogo';

const Header = () => {
  const { user } = useAuth();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  useEffect(() => {
    const onOpenMobileMenu = () => setIsMenuOpen((prev) => !prev);
    window.addEventListener('open-mobile-menu', onOpenMobileMenu);
    return () => window.removeEventListener('open-mobile-menu', onOpenMobileMenu);
  }, []);
  const [industries, setIndustries] = useState([]);
  const [services, setServices] = useState([
    { name: 'Platforms Engineering', href: '/capabilities/platforms-engineering' },
    { name: 'Data Engineering', href: '/capabilities/data-engineering' },
    { name: 'App Development', href: '/capabilities/app-development' },
    { name: 'Cybersecurity', href: '/capabilities/cybersecurity' },
  ]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [navRes, indRes] = await Promise.allSettled([
          listPortalNavItems(),
          listIndustries()
        ]);
        if (navRes.status === 'fulfilled' && navRes.value.length) {
          const filtered = navRes.value.filter(i => {
            const l=(i.label||'').toLowerCase(); const p=(i.path||'').toLowerCase();
            return !l.includes('methodology') && !l.includes('metholody') && !l.includes('resource') && !p.includes('resource');
          });
          setServices(filtered.map(i=>({name:i.label, href:i.path})));
        }
        if (indRes.status === 'fulfilled') setIndustries(indRes.value);
        if (navRes.status === 'rejected') console.warn('portal_nav_item error:', navRes.reason);
        if (indRes.status === 'rejected') console.warn('industry error:', indRes.reason);
      } catch(e){ console.error(e); }
    };
    fetchData();
  }, []);

  return (
    <header
      className="surface-dark sticky top-0 z-50 w-full border-b border-[#4c1d95] bg-[#2b1240] text-white px-4 sm:px-6 lg:px-8"
      style={{ boxShadow: '0 4px 14px rgba(14, 7, 26, 0.55)' }}
    >
      <div className="relative flex h-14 sm:h-17.5 w-full max-w-7xl mx-auto items-center justify-between gap-2">
        <div className="flex items-center justify-start min-w-0">
          <Link to="/" className="flex items-center gap-2 sm:gap-3 group min-w-0">
            <div className="h-8 sm:h-12 w-auto flex items-center shrink-0 group-hover:scale-105 transition-transform">
              {user?.user_metadata?.custom_logo_url ? (
                <img src={user.user_metadata.custom_logo_url} alt="CloudBaud" className="h-full w-auto object-contain" style={{maxHeight:'48px'}} />
              ) : <CloudBaudLogo className="h-8 sm:h-11 w-auto" forceDark />}
            </div>
            <span className="font-semibold tracking-tight truncate text-lg sm:text-[length:var(--font-brand-size,21px)] text-white">CloudBaud</span>
          </Link>
        </div>

        <nav className="hidden lg:flex items-center justify-center gap-3 xl:gap-5 absolute left-1/2 -translate-x-1/2">
          {services.map(s=>(
            <Link key={s.name} to={s.href} className="font-semibold whitespace-nowrap transition-colors text-white hover:text-purple-200" style={{ fontSize: 'var(--font-portal-nav-size, 13px)' }}>{s.name}</Link>
          ))}
          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-1 font-semibold outline-none text-white hover:text-purple-200 transition-colors" style={{ fontSize: 'var(--font-portal-nav-size, 13px)' }}>
              Industries <ChevronDown className="w-4 h-4 opacity-60" />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="bg-[#200d30] border-[#4c1d95] text-slate-200 w-56">
              <DropdownMenuItem asChild><Link to="/industries" className="w-full font-bold text-white border-b border-[#4c1d95] mb-2 pb-2" style={{ fontSize: 'var(--font-l4-size, 12px)' }}>All Industries</Link></DropdownMenuItem>
              {industries.map(ind=>(
                <DropdownMenuItem key={ind.slug} asChild><Link to={`/industries/${ind.slug}`} className="w-full hover:bg-[#381850]" style={{ fontSize: 'var(--font-l4-size, 12px)' }}>{ind.name}</Link></DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>

        <div className="flex items-center justify-end gap-2 sm:gap-3 shrink-0">
          <div className="hidden sm:block"><ThemeToggle forceDark /></div>
          <Button asChild className="bg-[#5b21b6] hover:bg-[#4c1d95] text-white border border-white/20 font-bold rounded-full px-3.5 sm:px-5 h-8" style={{ fontSize: 'var(--font-portal-nav-size, 13px)' }}>
            <Link to="/login">Sign in</Link>
          </Button>
          <button
            type="button"
            aria-label="Toggle navigation menu"
            aria-expanded={isMenuOpen}
            className="lg:hidden p-2 rounded-md text-slate-300 hover:text-white"
            onClick={()=>setIsMenuOpen(!isMenuOpen)}
          >
            {isMenuOpen ? <X className="h-6 w-6"/> : <Menu className="h-6 w-6"/>}
          </button>
        </div>
      </div>

      {isMenuOpen && (
        <div className="lg:hidden border-t border-[#4c1d95] bg-[#200d30] py-4 max-h-[calc(100dvh-60px)] overflow-y-auto">
          <div className="mx-auto max-w-5xl flex flex-col gap-2">
            {services.map(s=>(
              <Link key={s.name} to={s.href} className="py-2 font-medium text-slate-300 hover:text-white" style={{ fontSize: 'var(--font-portal-nav-size, 13px)' }} onClick={()=>setIsMenuOpen(false)}>{s.name}</Link>
            ))}
            <div className="pt-3 mt-1 border-t border-[#2e1a47] flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-slate-400">Industries</span>
              <Link to="/industries" className="py-1.5 font-semibold text-white" style={{ fontSize: 'var(--font-portal-nav-size, 13px)' }} onClick={()=>setIsMenuOpen(false)}>All Industries</Link>
              {industries.map(ind=>(
                <Link key={ind.slug} to={`/industries/${ind.slug}`} className="py-1.5 pl-2 font-medium text-slate-300 hover:text-white" style={{ fontSize: 'var(--font-portal-nav-size, 13px)' }} onClick={()=>setIsMenuOpen(false)}>{ind.name}</Link>
              ))}
            </div>
            <div className="pt-4 mt-2 border-t border-[#2e1a47] flex justify-between items-center"><span className="text-xs text-slate-400">Appearance</span><ThemeToggle forceDark /></div>
          </div>
        </div>
      )}
    </header>
  );
};
export default Header;
