import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Outlet, Link, useNavigate, useLocation, useParams } from 'react-router-dom';
import {
    Plus, FileText, Users, MessageSquare, Calendar, Settings, ChevronRight,
    PieChart, Megaphone, Rocket, Server, PanelLeftClose, PanelLeftOpen,
    PanelRightClose, PanelRightOpen, Bot, Sparkles, X, Video
} from 'lucide-react';
import { cn } from '@/shared/lib/utils';
import { supabase } from '@/shared/lib/supabase';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';
import { useAuth } from '@/shared/contexts/AuthContext';
import { DisplaySettingsDialog } from '@/shared/components/DisplaySettingsDialog';
import CollabHeader from "@/components/layout/CollabHeader";
import OllamaChatPanel from './OllamaChatPanel';
import WorkspaceChat from './WorkspaceChat';

const favoritesStatic = [
    { icon: FileText, label: 'My tasks', href: '/collaboration/tasks' },
    { icon: Users, label: 'Pitch Deck (Series A)', href: '/collaboration/deck' },
];
const suggested = [
    { icon: Calendar, label: 'Interview Cara Bina', href: '/collaboration/interview' },
    { icon: Users, label: 'Fundraising', href: '/collaboration/fundraising' },
    { icon: Settings, label: 'Engineering', href: '/collaboration/engineering' },
];
const operationsApps = [
    { icon: MessageSquare, label: 'Inbox', href: '/collaboration/inbox' },
    { icon: PieChart, label: 'Finance', href: '/collaboration/finance' },
    { icon: Megaphone, label: 'Marketing', href: '/collaboration/marketing' },
    { icon: Rocket, label: 'Sales', href: '/collaboration/sales' },
    { icon: Users, label: 'HR', href: '/collaboration/hr' },
    { icon: Server, label: 'IT', href: '/collaboration/it' }
];

// --- Vidur Right Pane (hardcore) ---
const VidurRightPane = ({ workspaceId, isCollapsed, onToggle, width, contextData }) => {
    const [activeTab, setActiveTab] = useState('vidur'); // vidur | team
    const [isOnline, setIsOnline] = useState(null);
    const resolveQwenModel = () => {
        const stored = localStorage.getItem('ai_model');
        return !stored || stored === 'llama3.1:8b' ? 'qwen2.5:7b' : stored;
    };
    const [model, setModel] = useState(resolveQwenModel);

    useEffect(() => {
        const check = async () => {
            try {
                const res = await fetch('http://localhost:11434/api/tags', { signal: AbortSignal.timeout(2000) });
                setIsOnline(res.ok);
            } catch { setIsOnline(false); }
        };
        check();
        const id = setInterval(check, 15000);
        const onStorage = () => setModel(resolveQwenModel());
        window.addEventListener('storage', onStorage);
        return () => { clearInterval(id); window.removeEventListener('storage', onStorage); };
    }, []);

    const enrichedContext = useMemo(() => ({
        ...contextData,
        workspaceId,
        collaboration: {
            route: `/collaboration/${workspaceId || 'general'}`,
            timestamp: new Date().toISOString(),
        },
        vidur: { model, isOnline, endpoint: 'http://localhost:11434' }
    }), [contextData, workspaceId, model, isOnline]);

    if (isCollapsed) {
        return (
            <div className="absolute top-20 right-0 z-30 animate-in fade-in slide-in-from-right-2">
                <button
                    onClick={onToggle}
                    className="flex items-center gap-2 pl-3 pr-3.5 py-2.5 bg-gradient-to-r from-indigo-600 to-brand-blue text-white shadow-lg rounded-l-xl hover:shadow-xl hover:scale-[1.02] transition-all group border border-indigo-500/30 border-r-0"
                    title="Open Vidur - Ollama Local AI"
                >
                    <div className="relative">
                        <Bot className="size-4" />
                        <span className={cn("absolute -top-1 -right-1 size-2 rounded-full border border-white", isOnline ? "bg-emerald-400" : "bg-red-400")} />
                    </div>
                    <span className="text-xs font-bold tracking-wide">Vidur</span>
                    <PanelRightOpen className="size-3.5 opacity-70 group-hover:opacity-100 ml-0.5" />
                </button>
            </div>
        );
    }

    return (
        <div 
            className="flex flex-col h-full bg-card border-l border-border shadow-[-8px_0_32px_rgba(0,0,0,0.06)] dark:shadow-[-8px_0_32px_rgba(0,0,0,0.3)] overflow-hidden"
            style={{ width }}
        >
            {/* Header */}
            <div className="h-[57px] shrink-0 border-b border-border bg-slate-50/70 dark:bg-slate-900/40 backdrop-blur-sm flex items-center justify-between px-3">
                <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                    <button
                        onClick={() => setActiveTab('vidur')}
                        className={cn(
                            "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all",
                            activeTab === 'vidur' ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                        )}
                    >
                        <Bot className="size-3.5" /> Vidur
                        <span className={cn("ml-1 size-1.5 rounded-full", isOnline ? "bg-emerald-500" : "bg-red-500")} />
                    </button>
                    <button
                        onClick={() => setActiveTab('team')}
                        className={cn(
                            "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all",
                            activeTab === 'team' ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                        )}
                    >
                        <Users className="size-3.5" /> Team
                    </button>
                </div>
                <div className="flex items-center gap-1">
                    <div className="hidden lg:flex items-center gap-2 mr-1">
                        <span className="text-[10px] font-mono bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 rounded text-slate-600 dark:text-slate-400 truncate max-w-[110px]">{model}</span>
                    </div>
                    <button onClick={onToggle} className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors" title="Collapse Vidur">
                        <PanelRightClose className="size-4 text-slate-500" />
                    </button>
                </div>
            </div>

            {/* Sub-header for Vidur tab only */}
            {activeTab === 'vidur' && (
                <div className="px-3 py-2.5 flex items-center justify-between border-b border-border/50 bg-white dark:bg-[#0f0f0f] shrink-0">
                    <div className="flex items-center gap-2">
                        <div className="size-7 rounded-lg bg-gradient-to-br from-indigo-600 to-brand-blue flex items-center justify-center shadow-sm">
                            <Sparkles className="size-3.5 text-white" />
                        </div>
                        <div>
                            <p className="text-xs font-bold leading-none">Vidur • Ollama Local</p>
                            <p className="text-[10px] text-muted-foreground leading-none mt-1">No cloud • Balls to walls hardcore</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <Video className="size-3 text-muted-foreground" />
                        <span className="text-[10px] text-muted-foreground font-mono">{isOnline ? '● Live' : '○ Offline'}</span>
                    </div>
                </div>
            )}

            {/* Content */}
            <div className="flex-1 overflow-hidden min-h-0 bg-white dark:bg-[#0f0f0f]">
                {activeTab === 'vidur' ? (
                    <OllamaChatPanel
                        isOpen={true}
                        variant="embedded"
                        contextData={enrichedContext}
                    />
                ) : (
                    <WorkspaceChat workspaceId={workspaceId} className="h-full" />
                )}
            </div>
        </div>
    );
};

export default function WorkspaceLayout() {
    const { user } = useAuth();
    const [isDisplaySettingsOpen, setIsDisplaySettingsOpen] = useState(false);
    const location = useLocation();
    const navigate = useNavigate();
    const params = useParams();
    const workspaceId = params.workspaceId || params.id || location.pathname.split('/')[2] || 'general';
    const containerRef = useRef(null);

    // Left sidebar
    const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => localStorage.getItem('portal_sidebar_collapsed') === 'true');
    const [sidebarWidth, setSidebarWidth] = useState(() => {
        const saved = localStorage.getItem('portal_sidebar_width');
        return saved ? Math.max(180, Math.min(500, parseInt(saved, 10))) : 280;
    });

    // Right Vidur sidebar
    const [isRightCollapsed, setIsRightCollapsed] = useState(() => localStorage.getItem('portal_vidur_collapsed') === 'true');
    const [rightWidth, setRightWidth] = useState(() => {
        const saved = localStorage.getItem('portal_vidur_width');
        return saved ? Math.max(320, Math.min(600, parseInt(saved, 10))) : 400;
    });
    const [isDragging, setIsDragging] = useState(null); // 'left' | 'right' | null
    const [peopleFavorites, setPeopleFavorites] = useState([]);
    const [loadingFav, setLoadingFav] = useState(true);

    const loadFavorites = async () => {
        setLoadingFav(true);
        try {
            const [accessRows, profs] = await Promise.all([
                listSpokeEntities('allowed_access', { limit: 200 }),
                listSpokeEntities('profile', { limit: 200 }),
            ]);
            const favs = (accessRows || [])
                .filter((d) => d.is_favorite === true && d.is_active !== false)
                .sort((a, b) => Number(a.favorite_order ?? 0) - Number(b.favorite_order ?? 0));
            const profMap = new Map((profs || []).map((p) => [p.allowed_access_id || p.id, p]));
            setPeopleFavorites(favs.map((d) => ({ ...d, profile: profMap.get(d.id) || null })));
        } catch {
            setPeopleFavorites([]);
        } finally {
            setLoadingFav(false);
        }
    };
    useEffect(() => { loadFavorites(); }, []);
    useEffect(() => {
        const handler = () => loadFavorites();
        window.addEventListener('favorites-updated', handler);
        return () => window.removeEventListener('favorites-updated', handler);
    }, []);

    // Drag logic for both sidebars
    useEffect(() => {
        const onMove = (e) => {
            if (!isDragging || !containerRef.current) return;
            const rect = containerRef.current.getBoundingClientRect();
            if (isDragging === 'left') {
                const newWidth = Math.max(180, Math.min(500, e.clientX - rect.left));
                setSidebarWidth(newWidth);
                localStorage.setItem('portal_sidebar_width', String(newWidth));
            } else if (isDragging === 'right') {
                const newWidth = Math.max(320, Math.min(600, rect.right - e.clientX));
                setRightWidth(newWidth);
                localStorage.setItem('portal_vidur_width', String(newWidth));
            }
        };
        const onUp = () => {
            if (isDragging) {
                setIsDragging(null);
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
            }
        };
        if (isDragging) {
            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';
            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
        }
        return () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
        };
    }, [isDragging]);

    useEffect(() => {
        localStorage.setItem('portal_sidebar_collapsed', String(isSidebarCollapsed));
    }, [isSidebarCollapsed]);
    useEffect(() => {
        localStorage.setItem('portal_vidur_collapsed', String(isRightCollapsed));
    }, [isRightCollapsed]);

    const toggleSidebar = () => setIsSidebarCollapsed(v => !v);

    return (
        <div className="min-h-screen bg-background flex flex-col">
            <CollabHeader
                showLogo={true}
                showTitle={true}
                showBreadcrumb={false}
                showSearch={true}
                showActions={true}
                onCreate={() => navigate('/collaboration/tasks')}
            />

            <div ref={containerRef} className="flex-1 flex overflow-hidden relative">
                {isDragging && <div className="fixed inset-0 z-50 cursor-col-resize bg-transparent select-none" />}

                {/* LEFT SIDEBAR */}
                <aside
                    className={cn("hidden md:flex flex-shrink-0 flex-col pt-6 pb-4 pl-4 lg:pl-6 bg-transparent h-full overflow-y-auto transition-[width] duration-150 ease-out")}
                    style={{ width: isSidebarCollapsed ? 88 : sidebarWidth }}
                >
                    <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden mb-4 mr-2 flex flex-col shrink-0">
                        <div className={cn("p-4 pb-2 flex items-center gap-2", isSidebarCollapsed && "flex-col-reverse px-2")}>
                            <button onClick={toggleSidebar} className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 rounded-lg">
                                {isSidebarCollapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
                            </button>
                            <button className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-brand-blue rounded-lg"><Plus className="size-4" />{!isSidebarCollapsed && <span>Create New</span>}</button>
                        </div>
                        <div className="px-2 pb-4 pt-2 space-y-6">
                            <Section title="Overview" collapsed={isSidebarCollapsed}>
                                <SidebarLink icon={FileText} label="My Feed" href="/portal" collapsed={isSidebarCollapsed} />
                                <SidebarLink icon={Calendar} label="Calendar" href="/collaboration/calendar" collapsed={isSidebarCollapsed} />
                                <SidebarLink icon={Users} label="My Network" href="/portal/network" collapsed={isSidebarCollapsed} />
                            </Section>
                            <Section title="Operations" collapsed={isSidebarCollapsed}>
                                {operationsApps.map(item => <SidebarLink key={item.label} {...item} collapsed={isSidebarCollapsed} />)}
                            </Section>
                        </div>
                    </div>

                    <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden mb-4 mr-2 flex flex-col shrink-0">
                        <div className="px-2 py-4 space-y-6">
                            <Section title="Favorites" collapsed={isSidebarCollapsed}>
                                {favoritesStatic.map(item => <SidebarLink key={item.label} {...item} collapsed={isSidebarCollapsed} />)}
                            </Section>
                            <Section title="People" collapsed={isSidebarCollapsed} href="/collaboration/directory">
                                {loadingFav ? <div className="px-3 py-2 text-[11px] text-slate-400">Loading...</div> :
                                    peopleFavorites.length === 0 ? <div className="px-3 py-2 text-[11px] text-slate-500">No favorites. Star in Directory.</div> :
                                        peopleFavorites.map(person => (
                                            <div key={person.id} onClick={() => navigate('/collaboration/directory')} className={cn("flex items-center gap-3 py-2 px-3 text-sm text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5 rounded-lg cursor-pointer", isSidebarCollapsed && "justify-center px-1")}>
                                                <div className="size-7 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0 bg-zinc-800 grid place-items-center text-[11px] text-white">
                                                    {person.profile?.avatar_url ? <img src={person.profile.avatar_url} alt={person.full_name} className="h-full w-full object-cover" /> : (person.full_name?.[0] || 'U')}
                                                </div>
                                                {!isSidebarCollapsed && <span className="truncate font-medium">{person.full_name || person.email_pattern}</span>}
                                            </div>
                                        ))}
                            </Section>
                            <Section title="Suggested" collapsed={isSidebarCollapsed}>
                                {suggested.map(item => <SidebarLink key={item.label} {...item} collapsed={isSidebarCollapsed} />)}
                            </Section>
                        </div>
                    </div>
                </aside>

                {/* LEFT DRAG HANDLE */}
                {!isSidebarCollapsed && (
                    <div
                        onMouseDown={(e) => { e.preventDefault(); setIsDragging('left'); }}
                        className={cn("hidden md:flex w-2 hover:w-2.5 h-full cursor-col-resize z-20 items-center justify-center group shrink-0 bg-transparent hover:bg-brand-blue/20 transition-all", isDragging === 'left' && "bg-brand-blue/30 w-2.5")}
                    >
                        <div className="w-0.5 h-10 rounded-full bg-border group-hover:bg-brand-blue transition-colors" />
                    </div>
                )}

                {/* CENTER - Main Content */}
                <main className="flex-1 flex flex-col overflow-hidden p-2.5 sm:p-4 lg:p-6 min-w-0">
                    <div className="flex-1 bg-card rounded-xl border border-border shadow-sm overflow-hidden flex flex-col min-h-0">
                        <Outlet />
                    </div>
                </main>

                {/* RIGHT DRAG HANDLE */}
                {!isRightCollapsed && (
                    <div
                        onMouseDown={(e) => { e.preventDefault(); setIsDragging('right'); }}
                        className={cn("hidden lg:flex w-2 hover:w-2.5 h-full cursor-col-resize z-20 items-center justify-center group shrink-0 bg-transparent hover:bg-indigo-500/20 transition-all", isDragging === 'right' && "bg-indigo-500/30 w-2.5")}
                        title="Drag to resize Vidur"
                    >
                        <div className="w-0.5 h-10 rounded-full bg-border group-hover:bg-indigo-500 transition-colors" />
                    </div>
                )}

                {/* RIGHT SIDEBAR - Vidur Bot (Ollama) */}
                <aside className={cn("hidden lg:flex shrink-0 h-full overflow-hidden relative", isRightCollapsed ? "w-0" : "")}>
                    <VidurRightPane
                        workspaceId={workspaceId}
                        isCollapsed={isRightCollapsed}
                        onToggle={() => setIsRightCollapsed(v => !v)}
                        width={rightWidth}
                        contextData={{}}
                    />
                </aside>

                {/* Mobile floating Vidur button is rendered inside VidurRightPane when collapsed */}
            </div>

            <DisplaySettingsDialog open={isDisplaySettingsOpen} onOpenChange={setIsDisplaySettingsOpen} />
        </div>
    );
}

const SidebarLink = ({ icon: Icon, label, href, collapsed }) => {
    const location = useLocation();
    const isActive = location.pathname === href;
    return (
        <Link to={href} className={cn("flex items-center gap-3 py-2 px-3 text-sm rounded-lg transition-colors", isActive ? "bg-brand-blue/10 text-brand-blue font-medium" : "text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5", collapsed && "justify-center px-1")} title={collapsed ? label : undefined}>
            {Icon && <Icon className="size-4 shrink-0" />}
            {!collapsed && <span className="truncate">{label}</span>}
        </Link>
    );
};

const Section = ({ title, children, collapsed, href }) => (
    <div className="space-y-1">
        <h3 className={cn("px-3 text-xs font-semibold text-slate-400 dark:text-slate-500 mb-2 font-mono opacity-80", collapsed &&"text-center text-[10px] px-0")}>
            {href ? (<Link to={href} className="flex items-center justify-between hover:text-slate-900 dark:hover:text-white group"><span>{collapsed ? title.slice(0, 3) : title}</span><ChevronRight className="size-3 opacity-0 group-hover:opacity-100" /></Link>) : (collapsed ? title.slice(0, 3) : title)}
        </h3>
        {children}
    </div>
);
