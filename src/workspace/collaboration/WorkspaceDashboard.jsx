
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
import { getLocalGreeting } from 'synolic.core/footer';
import { Badge } from '@/shared/ui/badge';
import { useAuth } from '@/shared/contexts/AuthContext';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';
import { readAggregatedBacklog } from '@/shared/lib/synolicPrimitives';
import ScEducationHub from '@/workspace/education/ScEducationHub';
import WorkspaceDocumentsHub from './WorkspaceDocumentsHub';
import DailyPlateSection from './DailyPlateSection';


const QuickAction = ({ icon, label, sublabel, onClick }) => {
    const Icon = icon;
    return (
        <button
            type="button"
            onClick={onClick}
            className="flex items-center justify-between gap-3 group text-left px-2.5 py-2 rounded-md transition-colors w-full cursor-pointer border-b last:border-b-0"
            style={{ borderColor: 'var(--border)' }}
            onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--bg-elevated)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
        >
            <div className="flex items-center gap-2.5 min-w-0">
                <Icon className="size-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
                <span className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                    {label}
                </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs truncate hidden sm:inline" style={{ color: 'var(--text-muted)' }}>
                    {sublabel}
                </span>
                <ArrowRight className="size-3.5 opacity-0 group-hover:opacity-100 transition-opacity" style={{ color: 'var(--text-muted)' }} />
            </div>
        </button>
    );
};

const ContentCard = ({ title, status, date, category, icon = FileText, onClick }) => {
    const Icon = icon;
    return (
        <button
            type="button"
            onClick={onClick}
            className="text-left rounded-lg border overflow-hidden transition-colors cursor-pointer group flex flex-col w-full"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)' }}
            onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--bg-elevated)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'var(--bg-surface)'; }}
        >
            <div
                className="h-11 w-full flex items-end px-3 pb-1.5 border-b"
                style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
            >
                <div
                    className="w-6 h-6 rounded-md border flex items-center justify-center translate-y-2.5"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                    <Icon className="size-3.5" />
                </div>
            </div>
            <div className="px-3 pt-4 pb-3 flex flex-col gap-1 flex-1 min-w-0">
                <div className="font-semibold text-sm truncate" style={{ color: 'var(--text-primary)' }}>
                    {title}
                </div>
                <div className="flex items-center justify-between gap-2 mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                    <span className="truncate">{category}</span>
                    <span className="shrink-0">{date || status}</span>
                </div>
            </div>
        </button>
    );
};

const StatCard = ({ label, value, trend }) => {
    return (
        <div
            className="py-2.5 px-3 border-r last:border-r-0 flex flex-col gap-0.5 min-w-0"
            style={{ borderColor: 'var(--border)' }}
        >
            <span className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                {label}
            </span>
            <div className="flex items-baseline gap-2 min-w-0">
                <span className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    {value}
                </span>
                <span className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                    {trend}
                </span>
            </div>
        </div>
    );
};


const PortalDashboard = () => {
    const navigate = useNavigate();
    const { user, viewAs } = useAuth();
    const [greeting, setGreeting] = useState(() => getLocalGreeting());
    const [loadingData, setLoadingData] = useState(true);
    const [events, setEvents] = useState([]);
    const [deals, setDeals] = useState([]);
    const [communications, setCommunications] = useState([]);
    const [workspaces, setWorkspaces] = useState([]);
    const [myTasksSummary, setMyTasksSummary] = useState({ total: 0, open: 0 });

    useEffect(() => {
        const update = () => setGreeting(getLocalGreeting());
        update();
        const id = window.setInterval(update, 60_000);
        const onVis = () => {
            if (!document.hidden) update();
        };
        document.addEventListener('visibilitychange', onVis);
        return () => {
            window.clearInterval(id);
            document.removeEventListener('visibilitychange', onVis);
        };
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

    const refreshTaskSummary = () => {
        if (!user) return;
        readAggregatedBacklog({ assignee: 'me', limit: 200 })
            .then((taskRes) => {
                if (taskRes?.ok) {
                    const sum = taskRes.summary || {};
                    const bySt = sum.byStatus || {};
                    const total = typeof sum.total === 'number' ? sum.total : (taskRes.items || []).length;
                    const done = typeof bySt.done === 'number' ? bySt.done : 0;
                    setMyTasksSummary({ total, open: Math.max(0, total - done) });
                }
            })
            .catch(() => {});
    };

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

            {/* Daily Plate Briefing (Mobile) */}
            <DailyPlateSection compact onTasksChanged={refreshTaskSummary} />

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

        {/* Desktop Workspace Dashboard (>= 768px — Notion-inspired Home) */}
        <div
            className="hidden md:flex flex-col gap-9 px-8 py-10 max-w-4xl mx-auto w-full"
            style={{ color: 'var(--text-primary)' }}
        >
            {/* Greeting Header */}
            <div className="flex flex-col items-center text-center gap-2 pt-2">
                <h1 className="text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    {greeting}, {firstName}
                </h1>
                <div className="flex items-center gap-1.5 mt-1">
                    <button
                        type="button"
                        onClick={() => navigate('/collaboration/consulting')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors"
                        style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                    >
                        <Plus className="size-3.5" />
                        <span>New event</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => navigate('/collaboration/inbox')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium cursor-pointer transition-colors"
                        style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)', backgroundColor: 'var(--bg-surface)' }}
                    >
                        <Mail className="size-3.5" />
                        <span>Inbox</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => navigate('/settings')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium cursor-pointer transition-colors"
                        style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)', backgroundColor: 'var(--bg-surface)' }}
                    >
                        <Settings className="size-3.5" />
                        <span>Settings</span>
                    </button>
                </div>
            </div>

            {/* Daily Plate Briefing (Desktop Opening View) */}
            <DailyPlateSection onTasksChanged={refreshTaskSummary} />

            {/* Quiet Hairline Snapshot Row */}
            <div
                className="grid grid-cols-5 rounded-lg border overflow-hidden"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-secondary)' }}
            >
                <button
                    type="button"
                    onClick={() => navigate('/collaboration/home/tasks?assignee=me')}
                    className="text-left cursor-pointer border-r transition-colors"
                    style={{ borderColor: 'var(--border)' }}
                    onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--bg-elevated)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                >
                    <StatCard
                        label="My open tasks"
                        value={myTasksSummary.open.toLocaleString()}
                        trend={`${myTasksSummary.total.toLocaleString()} total`}
                    />
                </button>
                <StatCard label="Upcoming events" value={upcomingEvents.length.toLocaleString()} trend="Calendar" />
                <StatCard label="Open pipeline" value={formattedPipeline} trend={`${deals.length.toLocaleString()} deals`} />
                <StatCard label="Workspaces" value={workspaces.length.toLocaleString()} trend="Active" />
                <StatCard label="Inbox" value={communications.length.toLocaleString()} trend="Synced" />
            </div>

            {/* Recently Visited (Notion Page Tiles) */}
            <section className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                    <h2 className="text-xs font-medium flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                        <Clock className="size-3.5" />
                        Recently visited
                    </h2>
                    <button
                        type="button"
                        onClick={() => navigate('/collaboration/inbox')}
                        className="text-xs cursor-pointer hover:underline"
                        style={{ color: 'var(--text-muted)' }}
                    >
                        View inbox
                    </button>
                </div>

                {loadingData ? (
                    <div
                        className="py-8 px-4 rounded-lg border text-xs text-center"
                        style={{ borderColor: 'var(--border)', color: 'var(--text-muted)', backgroundColor: 'var(--bg-secondary)' }}
                    >
                        Loading workspace activity...
                    </div>
                ) : recentItems.length === 0 ? (
                    <div
                        className="py-8 px-4 rounded-lg border text-xs text-center"
                        style={{ borderColor: 'var(--border)', color: 'var(--text-muted)', backgroundColor: 'var(--bg-secondary)' }}
                    >
                        No recent activity yet.
                    </div>
                ) : (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {recentItems.map((item) => (
                            <ContentCard
                                key={item.id}
                                {...item}
                                onClick={() => navigate(item.href)}
                            />
                        ))}
                    </div>
                )}
            </section>

            {/* Two-column Jump To + Upcoming */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Jump To List */}
                <section className="lg:col-span-2 flex flex-col gap-2">
                    <h2 className="text-xs font-medium flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                        <LayoutTemplate className="size-3.5" />
                        Jump to
                    </h2>
                    <div
                        className="rounded-lg border overflow-hidden"
                        style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-surface)' }}
                    >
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
                            sublabel="Hostinger, Gmail & Resend"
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
                                    sublabel="Recruiter workspace"
                                    onClick={() => navigate(app.route || `/apply/${app.slug}`)}
                                />
                            ))}
                    </div>
                </section>

                {/* Upcoming Calendar */}
                <section className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                        <h2 className="text-xs font-medium flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                            <Clock className="size-3.5" />
                            Upcoming events
                        </h2>
                        <button
                            type="button"
                            onClick={() => navigate('/collaboration/consulting')}
                            className="text-xs cursor-pointer hover:underline"
                            style={{ color: 'var(--text-muted)' }}
                        >
                            Calendar
                        </button>
                    </div>
                    <div
                        className="rounded-lg border p-2.5 flex flex-col gap-1"
                        style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-surface)' }}
                    >
                        {upcomingEvents.length === 0 ? (
                            <p className="text-xs py-5 px-2 text-center" style={{ color: 'var(--text-muted)' }}>
                                No upcoming calendar events.
                            </p>
                        ) : (
                            upcomingEvents.map((ev) => {
                                const dt = new Date(ev.start_time || ev.date);
                                const monthLabel = Number.isNaN(dt.getTime()) ? 'TBD' : dt.toLocaleString('en-US', { month: 'short' });
                                const dayLabel = Number.isNaN(dt.getTime()) ? '--' : String(dt.getDate());
                                return (
                                    <button
                                        key={ev.id}
                                        type="button"
                                        onClick={() => navigate('/collaboration/consulting')}
                                        className="flex gap-2.5 items-center text-left p-2 rounded-md transition-colors cursor-pointer w-full"
                                        onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--bg-elevated)'; }}
                                        onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                                    >
                                        <div
                                            className="rounded px-2 py-1 text-center min-w-10 border"
                                            style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
                                        >
                                            <div className="text-xs leading-none" style={{ color: 'var(--text-muted)' }}>{monthLabel}</div>
                                            <div className="text-sm font-semibold leading-tight mt-0.5" style={{ color: 'var(--text-primary)' }}>{dayLabel}</div>
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <div className="font-medium text-xs truncate" style={{ color: 'var(--text-primary)' }}>
                                                {ev.title || ev.name || 'Scheduled Event'}
                                            </div>
                                            {ev.description && (
                                                <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                                                    {ev.description}
                                                </div>
                                            )}
                                        </div>
                                    </button>
                                );
                            })
                        )}
                    </div>
                </section>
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

