import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X, ChevronDown } from 'lucide-react';
import { Button } from '@/shared/ui/button';
import ThemeToggle from './ThemeToggle';
import { useTheme } from 'next-themes';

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
  const { resolvedTheme } = useTheme();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  useEffect(() => {
    const onOpenMobileMenu = () => setIsMenuOpen((prev) => !prev);
    window.addEventListener('open-mobile-menu', onOpenMobileMenu);
    return () => window.removeEventListener('open-mobile-menu', onOpenMobileMenu);
  }, []);
  const [industries, setIndustries] = useState([]);
  const [services, setServices] = useState([
    { name: 'Data Engineering', href: '/capabilities/data-engineering' },
    { name: 'AI Engineering', href: '/ai-engineering' },
    { name: 'App Dev', href: '/capabilities/custom-applications' },
    { name: 'Platforms', href: '/capabilities/devops-infrastructure' },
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

  const isLight = resolvedTheme === 'light';

  return (
    <header 
      className={`sticky top-0 z-50 w-full border-b px-4 sm:px-6 lg:px-8 ${
        isLight 
          ? 'border-slate-200 bg-white/95 backdrop-blur' 
          : 'border-[#222] bg-[#0a0a0a]'
      }`} 
      style={{boxShadow: isLight ? '0 1px 10px rgba(0,0,0,0.05)' : '0 4px 10px rgba(0,0,0,0.5)'}}
    >
      <div className="relative flex h-14 sm:h-17.5 w-full max-w-7xl mx-auto items-center justify-between gap-2">
        <div className="flex items-center justify-start min-w-0">
          <Link to="/" className="flex items-center gap-2 sm:gap-3 group min-w-0">
            <div className="h-8 sm:h-12 w-auto flex items-center shrink-0 group-hover:scale-105 transition-transform">
              {user?.user_metadata?.custom_logo_url ? (
                <img src={user.user_metadata.custom_logo_url} alt="CloudBaud" className="h-full w-auto object-contain" style={{maxHeight:'48px'}} />
              ) : <CloudBaudLogo className="h-8 sm:h-11 w-auto" />}
            </div>
            <span className={`font-semibold tracking-tight truncate text-lg sm:text-[length:var(--font-brand-size,21px)] ${isLight ? 'text-slate-900' : 'text-white'}`}>CloudBaud</span>
          </Link>
        </div>

        <nav className="hidden lg:flex items-center justify-center gap-3 xl:gap-5 absolute left-1/2 -translate-x-1/2">
          {services.map(s=>(
            <Link key={s.name} to={s.href} className={`font-semibold whitespace-nowrap transition-colors ${isLight ?'text-slate-700 hover:text-slate-900':'text-white hover:text-cyan-200'}`} style={{ fontSize: 'var(--font-portal-nav-size, 13px)' }}>{s.name}</Link>
          ))}
          <DropdownMenu>
            <DropdownMenuTrigger className={`flex items-center gap-1 font-semibold outline-none ${isLight ?'text-slate-700':'text-white'}`} style={{ fontSize: 'var(--font-portal-nav-size, 13px)' }}>
              Industries <ChevronDown className="w-4 h-4 opacity-60" />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="bg-slate-900 border-slate-800 text-slate-200 w-56">
              <DropdownMenuItem asChild><Link to="/industries" className="w-full font-bold text-white border-b border-slate-700 mb-2 pb-2" style={{ fontSize: 'var(--font-l4-size, 12px)' }}>All Industries</Link></DropdownMenuItem>
              {industries.map(ind=>(
                <DropdownMenuItem key={ind.slug} asChild><Link to={`/industries/${ind.slug}`} className="w-full hover:bg-slate-800" style={{ fontSize: 'var(--font-l4-size, 12px)' }}>{ind.name}</Link></DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>

        <div className="flex items-center justify-end gap-2 sm:gap-3 shrink-0">
          <div className="hidden sm:block"><ThemeToggle /></div>
          <Button asChild className="bg-[#00d1ff] hover:bg-[#00b8e6] text-black font-bold rounded-full px-3.5 sm:px-5 h-8" style={{ fontSize: 'var(--font-portal-nav-size, 13px)' }}>
            <Link to="/login">Login</Link>
          </Button>
          <button
            type="button"
            aria-label="Toggle navigation menu"
            aria-expanded={isMenuOpen}
            className={`lg:hidden p-2 rounded-md ${isLight ? 'text-slate-600' : 'text-slate-300'}`}
            onClick={()=>setIsMenuOpen(!isMenuOpen)}
          >
            {isMenuOpen ? <X className="h-6 w-6"/> : <Menu className="h-6 w-6"/>}
          </button>
        </div>
      </div>

      {isMenuOpen && (
        <div className={`lg:hidden border-t py-4 max-h-[calc(100dvh-60px)] overflow-y-auto ${isLight ? 'border-slate-200 bg-white' : 'border-slate-800 bg-[#0f0f0f]'}`}>
          <div className="mx-auto max-w-5xl flex flex-col gap-2">
            {services.map(s=>(
              <Link key={s.name} to={s.href} className={`py-2 font-medium ${isLight ? 'text-slate-700' : 'text-slate-300'}`} style={{ fontSize: 'var(--font-portal-nav-size, 13px)' }} onClick={()=>setIsMenuOpen(false)}>{s.name}</Link>
            ))}
            <div className={`pt-3 mt-1 border-t flex flex-col gap-1.5 ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Industries</span>
              <Link to="/industries" className={`py-1.5 font-semibold ${isLight ? 'text-slate-800' : 'text-white'}`} style={{ fontSize: 'var(--font-portal-nav-size, 13px)' }} onClick={()=>setIsMenuOpen(false)}>All Industries</Link>
              {industries.map(ind=>(
                <Link key={ind.slug} to={`/industries/${ind.slug}`} className={`py-1.5 pl-2 font-medium ${isLight ? 'text-slate-700' : 'text-slate-300'}`} style={{ fontSize: 'var(--font-portal-nav-size, 13px)' }} onClick={()=>setIsMenuOpen(false)}>{ind.name}</Link>
              ))}
            </div>
            <div className={`pt-4 mt-2 border-t flex justify-between items-center ${isLight ?'border-slate-200':'border-slate-800'}`}><span className="text-xs text-slate-500">Appearance</span><ThemeToggle/></div>
          </div>
        </div>
      )}
    </header>
  );
};
export default Header;
