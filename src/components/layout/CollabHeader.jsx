
import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Search, Bell, Plus, LogOut, User, ChevronDown, Menu, X } from 'lucide-react';
import { useTheme } from 'next-themes';
import CloudBaudLogo from '@/components/common/CloudBaudLogo';
import ThemeToggle from './ThemeToggle';
import { useAuth } from '@/shared/contexts/AuthContext';
import { readNavItems } from '@/shared/lib/synolicPrimitives';
import { cn } from '@/shared/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/shared/ui/dropdown-menu';
import { Button } from '@/shared/ui/button';

export default function CollabHeader({ onCreateWorkspace }) {
  const { resolvedTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [q, setQ] = useState('');
  const [menuItems, setMenuItems] = useState([]);

  useEffect(() => {
    let active = true;
    readNavItems('collaboration').then((items) => {
      if (active && items.length > 0) {
        setMenuItems(items.map((item) => ({ label: item.label, href: item.href })));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const isLight = resolvedTheme === 'light';

  const handleLogout = async () => {
    try {
      await signOut?.();
    } catch (err) {
      console.error('Logout error:', err);
    }
    navigate('/login');
  };

  return (
    <header
      className={cn(
        "sticky top-0 z-50 w-full border-b backdrop-blur",
        isLight
          ? "border-slate-200 bg-white/95"
          : "border-white/10 bg-steel-dark/90"
      )}
      style={{ boxShadow: isLight ? '0 1px 10px rgba(0,0,0,0.05)' : '0 4px 20px rgba(0,0,0,0.4)' }}
    >
      <div className="flex h-14 w-full items-center justify-between px-4 sm:px-6 lg:px-8 gap-4">
        
        {/* 1. THEME MATCHING LOGO + 2. SITE NAME */}
        <div className="flex items-center gap-3 shrink-0 min-w-0">
          <Link to="/collaboration" className="flex items-center gap-2.5 group">
            <div className="h-8 w-8 rounded-lg bg-brand-blue grid place-items-center group-hover:scale-105 transition-transform shadow-sm">
              {user?.user_metadata?.custom_logo_url ? (
                <img src={user.user_metadata.custom_logo_url} alt="Logo" className="h-6 w-6 object-contain" />
              ) : (
                <CloudBaudLogo className="h-5 w-5 text-black" />
              )}
            </div>
            <span className={cn("font-bold text-[15px] tracking-tight hidden sm:block", isLight ? "text-slate-900" : "text-white")}>
              Collaboration Workspace
            </span>
          </Link>
          <div className="h-5 w-px bg-border hidden lg:block" />
          <div className="relative">
           
         <div className="relative hidden md:block">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <input
              value={q}
              onChange={e=>setQ(e.target.value)}
              placeholder="Search workspace..."
              className={cn(
                "h-8 w-50 xl:w-65 pl-9 pr-3 rounded-full border text-[13px] outline-none focus:ring-2 focus:ring-primary/20",
                isLight ? "bg-slate-50 border-slate-200 focus:border-slate-900" : "bg-white/5 border-white/10 focus:border-white/20 text-white"
              )}
            />
          </div>
          </div>
          
        </div>

        {/* 4. MENU ITEMS — Center, like SharePoint global nav */}
        <nav className="hidden lg:flex items-center gap-1 xl:gap-2 absolute left-1/2 -translate-x-1/2">
          {menuItems.map(item => {
            const active = location.pathname.startsWith(item.href);
            return (
              <Link
                key={item.label}
                to={item.href}
                className={cn(
                  "px-3 py-2 rounded-full text-[12px] font-semibold transition-colors",
                  active
                    ? isLight ? "bg-slate-900 text-white" : "bg-white text-black"
                    : isLight ? "text-slate-600 hover:text-slate-900 hover:bg-slate-100" : "text-slate-400 hover:text-white hover:bg-white/10"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right cascade: 3. Searchbox + 5. Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {/* 3. Searchbox */}
          

          <div className="h-5 w-px bg-border hidden sm:block" />

          {/* 5. Actions: create new workspace, theme, notification, profile/logout */}
          <Button
            onClick={onCreateWorkspace || (() => navigate('/collaboration/new'))}
            size="sm"
            className="h-8 rounded-full bg-brand-blue hover:bg-brand-blue/90 text-white font-semibold text-[12px] px-3.5 hidden sm:flex"
          >
            <Plus className="size-4 mr-1" /> New Workspace
          </Button>

          <div className="hidden sm:block">
            <ThemeToggle />
          </div>

          <button className={cn("relative p-2 rounded-full transition-colors", isLight ? "hover:bg-slate-100 text-slate-600" : "hover:bg-white/10 text-slate-400 hover:text-white")}>
            <Bell className="size-4" />
            <span className="absolute top-1 right-1 size-2 bg-red-500 rounded-full border-2 border-card" />
          </button>

          {/* Profile / Logout */}
          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-2 pl-2 pr-1 py-1 rounded-full hover:bg-secondary outline-none">
              <div className="size-8 rounded-full bg-secondary border border-border grid place-items-center text-[11px] font-bold">
                {user?.email?.[0]?.toUpperCase() || 'J'}
              </div>
              <ChevronDown className="size-3 opacity-50 hidden sm:block" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 bg-card border-border">
              <div className="px-3 py-2">
                <div className="text-[12px] font-medium truncate">{user?.user_metadata?.full_name || user?.email?.split('@')[0]}</div>
                <div className="text-[11px] text-muted-foreground truncate">{user?.email}</div>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={()=> navigate('/settings')}>
                <User className="mr-2 size-4" /> Profile
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleLogout} className="text-red-500 focus:text-red-500">
                <LogOut className="mr-2 size-4" /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Mobile hamburger */}
          <button className={cn("lg:hidden p-2 rounded-lg", isLight ? "text-slate-600" : "text-slate-300")} onClick={()=>setIsMenuOpen(!isMenuOpen)}>
            {isMenuOpen ? <X className="h-5 w-5"/> : <Menu className="h-5 w-5"/>}
          </button>
        </div>
      </div>

      {/* Mobile menu cascade */}
      {isMenuOpen && (
        <div className={cn("lg:hidden border-t px-4 py-4 space-y-3", isLight ? "border-slate-200 bg-white" : "border-white/10 bg-[#0f172a]")}>
          
          <div className="flex items-center justify-between pt-3 border-t border-border">
            <Button size="sm" className="rounded-full" onClick={()=>{ setIsMenuOpen(false); (onCreateWorkspace || (()=>navigate('/collaboration/new')))(); }}>
              <Plus className="size-4 mr-1" /> New Workspace
            </Button>
            <ThemeToggle />
          </div>
        </div>
      )}
    </header>
  );
}
