
import React, { useState, useEffect } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
    FileText,
    CheckSquare,
    Share2,
    MessageCircle,
    MoreHorizontal,
    ThumbsUp,
    MessageSquare as CommentIcon,
    Smile,
    Link as LinkIcon,
    Upload,
    Download,
    Globe,
    LayoutTemplate,
    Clock,
    ArrowRight,
    Loader2,
    CheckCircle2,
    Star,
    Lock,
    Users,
    Activity,
    Bell,
    Settings,
    Grid,
    Search,
    Plus,
    Mail,
    ListChecks
} from 'lucide-react';
import { MobileKpiRing, MobileSnapCarousel, MobileVisualTile } from 'synolic.core/blueprints';
import { Badge } from '@/shared/ui/badge';
import { useAuth } from '@/shared/contexts/AuthContext';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';
import { readAggregatedBacklog } from '@/shared/lib/synolicPrimitives';
import ScEducationHub from '@/workspace/education/ScEducationHub';
import WorkspaceDocumentsHub from './WorkspaceDocumentsHub';


const QuickAction = ({ icon, label, sublabel, onClick }) => {
    const Icon = icon;
    return (
        <button onClick={onClick} className="flex items-center gap-2.5 group text-left hover:bg-accent/40 p-2 rounded-lg transition-colors w-full cursor-pointer">
            <div className="p-2 bg-background border border-border rounded-lg shadow-sm group-hover:border-primary/50 group-hover:shadow-md transition-all shrink-0">
                <Icon className="size-4 text-foreground/80 group-hover:text-primary" />
            </div>
            <div className="flex flex-col min-w-0">
                <div className="font-semibold text-xs group-hover:text-primary transition-colors truncate">{label}</div>
                <div className="text-[10px] text-muted-foreground truncate">{sublabel}</div>
            </div>
        </button>
    );
};

const ContentCard = ({ title, status, date, category, icon = FileText, onClick }) => {
    const Icon = icon;
    return (
        <div onClick={onClick} className="p-3.5 bg-card border border-border rounded-xl hover:shadow-md transition-all cursor-pointer group hover:border-primary/20">
            <div className="flex items-start justify-between mb-2">
                <div className="p-1.5 rounded-lg bg-brand-primary/10 text-brand-primary">
                    <Icon className="size-4" />
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-brand-surface text-brand-muted border border-brand-border">
                    {status}
                </span>
            </div>
            <h3 className="font-semibold text-xs text-foreground group-hover:text-primary transition-colors mb-1 truncate">{title}</h3>
            <div className="flex items-center justify-between mt-3 text-[10px] text-muted-foreground">
                <span>{category}</span>
                <span>{date}</span>
            </div>
        </div>
    );
};

const StatCard = ({ label, value, trend, icon }) => {
    const Icon = icon;
    return (
        <div className="p-3.5 bg-card border border-border rounded-xl">
            <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs text-muted-foreground">{label}</span>
                <Icon className="size-3.5 text-muted-foreground" />
            </div>
            <div className="flex items-end justify-between">
                <div className="text-lg font-bold tracking-tight">{value}</div>
                <div className="text-[10px] font-medium flex items-center gap-1 text-brand-muted">
                    {trend}
                    <Activity className="size-3" />
                </div>
            </div>
        </div>
    );
};


const PortalDashboard = () => {
    const navigate = useNavigate();
    const { user, viewAs } = useAuth();
    const [greeting, setGreeting] = useState('');
    const [loadingData, setLoadingData] = useState(true);
    const [events, setEvents] = useState([]);
    const [deals, setDeals] = useState([]);
    const [communications, setCommunications] = useState([]);
    const [workspaces, setWorkspaces] = useState([]);
    const [myTasksSummary, setMyTasksSummary] = useState({ total: 0, open: 0 });

    useEffect(() => {
        const hour = new Date().getHours();
        if (hour < 12) setGreeting('Good morning');
        else if (hour < 18) setGreeting('Good afternoon');
        else setGreeting('Good evening');
    }, []);

    useEffect(() => {
        if (!user) {
            setEvents([]);
            setDeals([]);
            setCommunications([]);
            setWorkspaces([]);
            setMyTasksSummary({ total: 0, open: 0 });
            setLoadingData(false);
            return;
        }
        let active = true;
        setLoadingData(true);
        Promise.allSettled([
            listSpokeEntities('calendar_event', { limit: 20 }),
            listSpokeEntities('deal', { limit: 50 }),
            listSpokeEntities('communication', { limit: 20 }),
            listSpokeEntities('workspace', { limit: 20 }),
            readAggregatedBacklog({ assignee: 'me', limit: 200 }),
        ])
            .then(([evRes, dealRes, commRes, wsRes, taskRes]) => {
                if (!active) return;
                setEvents(evRes.status === 'fulfilled' && Array.isArray(evRes.value) ? evRes.value : []);
                setDeals(dealRes.status === 'fulfilled' && Array.isArray(dealRes.value) ? dealRes.value : []);
                setCommunications(commRes.status === 'fulfilled' && Array.isArray(commRes.value) ? commRes.value : []);
                setWorkspaces(wsRes.status === 'fulfilled' && Array.isArray(wsRes.value) ? wsRes.value : []);
                if (taskRes.status === 'fulfilled' && taskRes.value?.ok) {
                    const sum = taskRes.value.summary || {};
                    const bySt = sum.byStatus || {};
                    const total = typeof sum.total === 'number' ? sum.total : (taskRes.value.items || []).length;
                    const done = typeof bySt.done === 'number' ? bySt.done : 0;
                    setMyTasksSummary({ total, open: Math.max(0, total - done) });
                } else {
                    setMyTasksSummary({ total: 0, open: 0 });
                }
            })
            .finally(() => {
                if (active) setLoadingData(false);
            });
        return () => {
            active = false;
        };
    }, [user, viewAs?.role, viewAs?.workspace, viewAs?.personEmail, viewAs?.personName]);

    const pipelineTotal = deals.reduce((sum, d) => sum + Number(d.value || 0), 0);
    const formattedPipeline = pipelineTotal > 0 ? `$${pipelineTotal.toLocaleString()}` : '$0';

    const upcomingEvents = events
        .filter((ev) => ev.start_time || ev.date)
        .sort((a, b) => new Date(a.start_time || a.date || 0) - new Date(b.start_time || b.date || 0))
        .slice(0, 5);

    const recentItems = [
        ...communications.slice(0, 2).map((c) => ({
            id: `comm-${c.id}`,
            title: c.subject || c.title || 'Inbox Message',
            status: c.status || 'Received',
            date: c.created_at ? new Date(c.created_at).toLocaleDateString() : '',
            category: 'Inbox',
            icon: Mail,
            href: '/collaboration/inbox',
        })),
        ...deals.slice(0, 2).map((d) => ({
            id: `deal-${d.id}`,
            title: d.name || d.title || 'Pipeline Deal',
            status: d.stage || d.status || 'Active',
            date: d.updated_at ? new Date(d.updated_at).toLocaleDateString() : '',
            category: 'Sales Pipeline',
            icon: Grid,
            href: '/collaboration/sales',
        })),
    ].slice(0, 4);

    const firstName =
        (viewAs?.personName ? String(viewAs.personName).trim().split(/\s+/)[0] : '') ||
        user?.user_metadata?.full_name?.split(' ')[0] ||
        user?.email?.split('@')[0] ||
        'User';
    const mobileLauncherTiles = [
        { id: 'tasks', label: 'My Tasks', icon: ListChecks, href: '/collaboration/home/tasks?assignee=me', badge: myTasksSummary.open || null },
        { id: 'inbox', label: 'Inbox', icon: Mail, href: '/collaboration/inbox', badge: communications.length || null },
        { id: 'finance', label: 'Finance', icon: Activity, href: '/collaboration/finance' },
        { id: 'calendar', label: 'Calendar', icon: Clock, href: '/collaboration/consulting', badge: upcomingEvents.length || null },
        { id: 'directory', label: 'Directory', icon: Users, href: '/collaboration/directory' },
        { id: 'settings', label: 'Settings', icon: Settings, href: '/settings' },
        ...workspaces
            .filter((w) => w.workspace_kind === 'job_application')
            .map((app) => ({
                id: `app-${app.id || app.slug}`,
                label: app.company || app.name || app.slug,
                icon: Share2,
                href: app.route || `/apply/${app.slug}`,
            })),
    ];

    const upNextCards = [
        ...upcomingEvents.slice(0, 3).map((ev) => {
            const dt = new Date(ev.start_time || ev.date);
            const dateBadge = Number.isNaN(dt.getTime())
                ? 'TBD'
                : `${dt.toLocaleString('en-US', { month: 'short' })} ${dt.getDate()}`;
            return {
                id: `ev-${ev.id}`,
                title: ev.title || ev.name || 'Event',
                badge: dateBadge,
                icon: Clock,
                href: '/collaboration/consulting',
            };
        }),
        ...recentItems.slice(0, 3).map((item) => ({
            id: item.id,
            title: item.title,
            badge: item.status,
            icon: item.icon || FileText,
            href: item.href,
        })),
    ];

    return (
        <>
        {/* Visual-First Mobile Workspace Dashboard (< 768px) */}
        <div className="md:hidden flex flex-col gap-4 px-3.5 pt-3 pb-6 w-full animate-in fade-in duration-300">
            {/* Greeting Row */}
            <div className="flex items-center justify-between gap-2">
                <h1 className="text-lg font-bold tracking-tight truncate" style={{ color: 'var(--text-primary)' }}>
                    {greeting}, <span style={{ color: 'var(--accent)' }}>{firstName}</span>
                </h1>
                <div className="flex items-center gap-1.5 shrink-0">
                    <button
                        type="button"
                        onClick={() => navigate('/collaboration/inbox')}
                        aria-label="Inbox"
                        className="w-9 h-9 rounded-full border flex items-center justify-center cursor-pointer"
                        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                    >
                        <Bell className="w-4 h-4" />
                    </button>
                    <button
                        type="button"
                        onClick={() => navigate('/collaboration/consulting')}
                        aria-label="New event"
                        className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
                        style={{ background: 'var(--accent)', color: 'var(--accent-fg, #ffffff)' }}
                    >
                        <Plus className="w-4 h-4" />
                    </button>
                </div>
            </div>

            {/* 3-Column Visual KPI Rings */}
            <div className="grid grid-cols-3 gap-2.5">
                <MobileKpiRing
                    value={upcomingEvents.length}
                    max={Math.max(5, upcomingEvents.length)}
                    centerText={upcomingEvents.length.toLocaleString()}
                    label="Events"
                    tone="accent"
                    size={54}
                />
                <MobileKpiRing
                    value={deals.length}
                    max={Math.max(5, deals.length)}
                    centerText={pipelineTotal > 0 ? formattedPipeline : deals.length.toLocaleString()}
                    label="Deals"
                    tone="ok"
                    size={54}
                />
                <MobileKpiRing
                    value={communications.length}
                    max={Math.max(10, communications.length)}
                    centerText={communications.length.toLocaleString()}
                    label="Inbox"
                    tone="warn"
                    size={54}
                />
            </div>

            {/* 2×3 Visual App Launcher Grid */}
            <section className="space-y-2" aria-label="Workspace launcher">
                <h2 className="text-xs font-bold px-0.5" style={{ color: 'var(--text-primary)' }}>
                    Quick Launch
                </h2>
                <div className="grid grid-cols-2 gap-2.5">
                    {mobileLauncherTiles.map((tile) => (
                        <MobileVisualTile
                            key={tile.id}
                            title={tile.label}
                            icon={tile.icon}
                            badge={tile.badge ? String(tile.badge) : undefined}
                            onClick={() => navigate(tile.href)}
                        >
                            <ArrowRight className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                        </MobileVisualTile>
                    ))}
                </div>
            </section>

            {/* Up Next Carousel */}
            {upNextCards.length > 0 && (
                <MobileSnapCarousel
                    title="Up Next"
                    ariaLabel="Upcoming events and recent activity"
                    action={
                        <button
                            type="button"
                            onClick={() => navigate('/collaboration/inbox')}
                            className="text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                            style={{ color: 'var(--accent)' }}
                        >
                            <span>Inbox</span>
                            <ArrowRight className="w-3 h-3" />
                        </button>
                    }
                >
                    {upNextCards.map((card) => (
                        <div key={card.id} className="w-[74%] shrink-0 snap-center">
                            <MobileVisualTile
                                title={card.title}
                                icon={card.icon}
                                badge={card.badge}
                                onClick={() => navigate(card.href)}
                            >
                                <ArrowRight className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                            </MobileVisualTile>
                        </div>
                    ))}
                </MobileSnapCarousel>
            )}
        </div>

        {/* Desktop Workspace Dashboard (>= 768px — untouched) */}
        <div className="hidden md:flex flex-col gap-4 sm:gap-5 p-3 sm:p-4 md:p-6 max-w-7xl mx-auto w-full animate-in fade-in duration-500">
            {/* Header Section */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-lg sm:text-xl font-bold tracking-tight mb-0.5">
                        {greeting}, <span className="text-brand-primary">
                            {user?.user_metadata?.full_name?.split(' ')[0] || user?.email?.split('@')[0] || 'User'}
                        </span>
                    </h1>
                    <p className="text-[11px] sm:text-xs text-muted-foreground">Live workspace overview sourced from Spoke primitives.</p>
                </div>
                
                <div className="flex items-center gap-2">
                    <button onClick={() => navigate('/collaboration/inbox')} className="p-1.5 hover:bg-accent rounded-full transition-colors relative cursor-pointer text-brand-muted hover:text-brand-text" title="Inbox">
                        <Bell className="size-4" />
                    </button>
                    <button onClick={() => navigate('/settings')} className="p-1.5 hover:bg-accent rounded-full transition-colors cursor-pointer text-brand-muted hover:text-brand-text" title="Settings">
                        <Settings className="size-4" />
                    </button>
                    <button onClick={() => navigate('/collaboration/consulting')} className="flex items-center gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors shadow-sm cursor-pointer">
                        <Plus className="size-3.5" />
                        <span>New Event</span>
                    </button>
                </div>
            </div>

            {/* Stats Overview */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3">
                <button
                    type="button"
                    onClick={() => navigate('/collaboration/home/tasks?assignee=me')}
                    className="text-left cursor-pointer rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40"
                >
                    <StatCard
                        label="My Open Tasks"
                        value={myTasksSummary.open.toLocaleString()}
                        trend={`${myTasksSummary.total.toLocaleString()} assigned`}
                        icon={ListChecks}
                    />
                </button>
                <StatCard label="Upcoming Events" value={upcomingEvents.length.toLocaleString()} trend="Calendar" icon={Clock} />
                <StatCard label="Open Pipeline" value={formattedPipeline} trend={`${deals.length.toLocaleString()} deals`} icon={Grid} />
                <StatCard label="Workspaces" value={workspaces.length.toLocaleString()} trend="Active" icon={Users} />
                <StatCard label="Inbox Messages" value={communications.length.toLocaleString()} trend="Synced" icon={Mail} />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* Main Content Area */}
                <div className="lg:col-span-2 flex flex-col gap-5">
                    {/* Recent Activity Section */}
                    <div className="flex flex-col gap-3">
                        <div className="flex items-center justify-between">
                            <h2 className="text-sm font-semibold flex items-center gap-2 text-brand-text">
                                <Clock className="size-4 text-primary" />
                                Recent Activity
                            </h2>
                            <button onClick={() => navigate('/collaboration/inbox')} className="text-xs text-primary hover:underline cursor-pointer">Open inbox</button>
                        </div>
                        
                        {loadingData ? (
                            <div className="p-6 bg-card border border-border rounded-xl text-xs text-muted-foreground">
                                Loading workspace activity...
                            </div>
                        ) : recentItems.length === 0 ? (
                            <div className="p-6 bg-card border border-border rounded-xl text-xs text-muted-foreground">
                                No recent activity recorded yet.
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {recentItems.map((item) => (
                                    <ContentCard 
                                        key={item.id}
                                        {...item}
                                        onClick={() => navigate(item.href)}
                                    />
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Quick Launch Section */}
                    <div className="bg-card border border-border rounded-xl p-4">
                         <div className="flex items-center justify-between mb-3">
                            <h2 className="text-sm font-semibold text-brand-text">Quick Launch</h2>
                        </div>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
                            <QuickAction 
                                icon={ListChecks} 
                                label="My Tasks" 
                                sublabel="All workspaces & products" 
                                onClick={() => navigate('/collaboration/home/tasks?assignee=me')}
                            />
                            <QuickAction 
                                icon={Activity} 
                                label="Finance & Tax" 
                                sublabel="Ledger & returns" 
                                onClick={() => navigate('/collaboration/finance')}
                            />
                            <QuickAction 
                                icon={Mail} 
                                label="Unified Inbox" 
                                sublabel="Workspace mail" 
                                onClick={() => navigate('/collaboration/inbox')}
                            />
                            <QuickAction 
                                icon={Users} 
                                label="Directory" 
                                sublabel="People & access" 
                                onClick={() => navigate('/collaboration/directory')}
                            />
                             <QuickAction 
                                icon={Users} 
                                label="Teams" 
                                sublabel="Authorizations" 
                                onClick={() => navigate('/collaboration/teams')}
                            />
                             <QuickAction 
                                icon={LayoutTemplate} 
                                label="Consulting" 
                                sublabel="Engagements & calendar" 
                                onClick={() => navigate('/collaboration/consulting')}
                            />
                             <QuickAction 
                                icon={Settings} 
                                label="Settings" 
                                sublabel="Shell & primitives" 
                                onClick={() => navigate('/settings')}
                            />
                            {workspaces
                                .filter((w) => w.workspace_kind === 'job_application')
                                .map((app) => (
                                    <QuickAction
                                        key={app.id || app.slug}
                                        icon={Share2}
                                        label={app.name || `${app.company} — ${app.roleTitle}`}
                                        sublabel="Recruiter workspace & resume"
                                        onClick={() => navigate(app.route || `/apply/${app.slug}`)}
                                    />
                                ))}
                        </div>
                    </div>
                </div>

                {/* Sidebar / Secondary Area */}
                <div className="flex flex-col gap-4">
                    {/* Workspace Summary */}
                    <div className="bg-gradient-to-br from-primary/5 to-primary/10 border border-primary/10 rounded-xl p-4">
                        <h3 className="font-semibold text-xs mb-1.5 text-brand-text">Workspace Status</h3>
                        <p className="text-xs text-muted-foreground mb-2 leading-relaxed">
                            {user?.email ? `Signed in as ${user.email}` : 'Not signed in'}
                        </p>
                        <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span>Spoke Sync</span>
                            <span>{loadingData ? 'Syncing...' : `${workspaces.length.toLocaleString()} workspaces`}</span>
                        </div>
                    </div>

                     {/* Upcoming Events (Unified Calendar) */}
                     <div className="bg-card border border-border rounded-xl p-4">
                        <h3 className="font-semibold text-xs mb-3 flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-brand-text"><Clock className="size-3.5" /> Unified Calendar</span>
                            <span className="text-[10px] text-muted-foreground font-normal truncate">{user?.email || ''}</span>
                        </h3>
                        {upcomingEvents.length === 0 ? (
                            <p className="text-xs text-muted-foreground py-3">
                                No upcoming calendar events.
                            </p>
                        ) : (
                            <div className="space-y-2.5">
                                {upcomingEvents.map((ev) => {
                                    const dt = new Date(ev.start_time || ev.date);
                                    const monthLabel = Number.isNaN(dt.getTime()) ? 'TBD' : dt.toLocaleString('en-US', { month: 'short' });
                                    const dayLabel = Number.isNaN(dt.getTime()) ? '--' : String(dt.getDate());
                                    return (
                                        <div
                                            key={ev.id}
                                            onClick={() => navigate('/collaboration/consulting')}
                                            className="flex gap-2.5 items-start group hover:bg-brand-surface p-2 rounded-lg transition-colors cursor-pointer border border-transparent hover:border-brand-border"
                                        >
                                            <div className="bg-brand-primary/10 text-brand-primary p-1.5 rounded-md text-[10px] font-bold text-center min-w-[2.5rem]">
                                                <div>{monthLabel}</div>
                                                <div className="text-sm">{dayLabel}</div>
                                            </div>
                                            <div className="min-w-0">
                                                <h4 className="font-medium text-xs truncate">{ev.title || ev.name || 'Scheduled Event'}</h4>
                                                {ev.description && (
                                                    <p className="text-[10px] text-muted-foreground truncate">{ev.description}</p>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                        <button 
                            onClick={() => navigate('/collaboration/consulting')}
                            className="w-full mt-3 text-[10px] text-muted-foreground hover:text-brand-primary transition-colors flex items-center justify-center gap-1 cursor-pointer"
                        >
                            <LinkIcon className="size-2.5" /> Open Calendar & Bookings
                        </button>
                    </div>
                </div>
            </div>
        </div>
        </>
    );
};

const APP_ADMIN_ROLE_SET = new Set(['app_admin', 'app_owner', 'sys_admin', 'sysadmin']);

const NonAdminWorkspaceRedirect = () => {
    const { signOut } = useAuth();
    const [loading, setLoading] = useState(true);
    const [targetSlug, setTargetSlug] = useState(null);

    useEffect(() => {
        let alive = true;
        listSpokeEntities('workspace', { limit: 20 })
            .then((rows) => {
                if (!alive) return;
                const first = Array.isArray(rows) && rows.length > 0 ? String(rows[0]?.slug || '').trim().toLowerCase() : '';
                setTargetSlug(first || null);
            })
            .catch(() => {
                if (alive) setTargetSlug(null);
            })
            .finally(() => {
                if (alive) setLoading(false);
            });
        return () => {
            alive = false;
        };
    }, []);

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[60vh]">
                <Loader2 className="w-5 h-5 animate-spin" style={{ color: 'var(--text-muted)' }} />
            </div>
        );
    }
    if (targetSlug) {
        return <Navigate to={`/collaboration/${targetSlug}`} replace />;
    }
    return (
        <div className="flex items-center justify-center min-h-[60vh] p-6">
            <div
                className="w-full max-w-sm rounded-xl border p-6 text-center space-y-3"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)' }}
            >
                <Lock className="w-6 h-6 mx-auto" style={{ color: 'var(--text-muted)' }} />
                <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    No workspace assigned to your account
                </h2>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Contact your workspace administrator if you believe this is an error.
                </p>
                {typeof signOut === 'function' && (
                    <button
                        type="button"
                        onClick={() => void signOut()}
                        className="mt-2 px-4 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
                        style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                    >
                        Sign out
                    </button>
                )}
            </div>
        </div>
    );
};

const WorkspaceDashboardEntry = () => {
    const { user, viewAs } = useAuth();
    const effectiveRole = String(viewAs?.role || '').toLowerCase();
    const userRoles = Array.isArray(user?.roles) ? user.roles.map((r) => String(r || '').toLowerCase()) : [];
    const isAdminReal = userRoles.some((r) => APP_ADMIN_ROLE_SET.has(r));
    const isEffectiveAdmin = effectiveRole ? APP_ADMIN_ROLE_SET.has(effectiveRole) : isAdminReal;

    if (effectiveRole === 'recruiter' || (!effectiveRole && userRoles.includes('recruiter') && !isAdminReal)) {
        const targetSlug = viewAs?.workspace || 'wtw-ai-architect';
        return <Navigate to={`/apply/${targetSlug}`} replace />;
    }

    if (!isEffectiveAdmin) {
        return <NonAdminWorkspaceRedirect />;
    }

    const activeWs = String(viewAs?.workspace || '').toLowerCase();
    if (activeWs.startsWith('sc-')) {
        return <ScEducationHub mode="executive" />;
    }
    if (activeWs && !activeWs.startsWith('sc-')) {
        return <WorkspaceDocumentsHub key={activeWs} workspaceSlug={activeWs} />;
    }
    return <PortalDashboard />;
};

export default WorkspaceDashboardEntry;

