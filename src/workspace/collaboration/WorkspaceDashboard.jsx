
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
    Mail
} from 'lucide-react';
import { Badge } from '@/shared/ui/badge';
import { useAuth } from '@/shared/contexts/AuthContext';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';
import ScEducationHub from '@/workspace/education/ScEducationHub';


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
    const { user } = useAuth();
    const [greeting, setGreeting] = useState('');
    const [loadingData, setLoadingData] = useState(true);
    const [events, setEvents] = useState([]);
    const [deals, setDeals] = useState([]);
    const [communications, setCommunications] = useState([]);
    const [workspaces, setWorkspaces] = useState([]);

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
        ])
            .then(([evRes, dealRes, commRes, wsRes]) => {
                if (!active) return;
                setEvents(evRes.status === 'fulfilled' && Array.isArray(evRes.value) ? evRes.value : []);
                setDeals(dealRes.status === 'fulfilled' && Array.isArray(dealRes.value) ? dealRes.value : []);
                setCommunications(commRes.status === 'fulfilled' && Array.isArray(commRes.value) ? commRes.value : []);
                setWorkspaces(wsRes.status === 'fulfilled' && Array.isArray(wsRes.value) ? wsRes.value : []);
            })
            .finally(() => {
                if (active) setLoadingData(false);
            });
        return () => {
            active = false;
        };
    }, [user]);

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

    return (
        <div className="flex flex-col gap-4 sm:gap-5 p-3 sm:p-4 md:p-6 max-w-7xl mx-auto w-full animate-in fade-in duration-500">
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
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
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
    );
};

const WorkspaceDashboardEntry = () => {
    const { user, viewAs } = useAuth();
    const effectiveRole = String(viewAs?.role || '').toLowerCase();
    const userRoles = Array.isArray(user?.roles) ? user.roles.map((r) => String(r || '').toLowerCase()) : [];
    const isAdminReal = userRoles.some((r) => ['app_admin', 'app_owner', 'client_admin', 'sys_admin', 'sysadmin'].includes(r));

    if (effectiveRole === 'recruiter' || (!effectiveRole && userRoles.includes('recruiter') && !isAdminReal)) {
        const targetSlug = viewAs?.workspace || 'wtw-ai-architect';
        return <Navigate to={`/apply/${targetSlug}`} replace />;
    }

    const activeWs = String(viewAs?.workspace || '').toLowerCase();
    if (activeWs.startsWith('sc-')) {
        return <ScEducationHub mode="executive" />;
    }
    return <PortalDashboard />;
};

export default WorkspaceDashboardEntry;

