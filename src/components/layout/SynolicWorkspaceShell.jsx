import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  Bot,
  Boxes,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Database,
  DollarSign,
  ExternalLink,
  Eye,
  FileText,
  FlaskConical,
  GitBranch,
  Home,
  Inbox,
  Key,
  LayoutDashboard,
  LogOut,
  Mail,
  MailOpen,
  MessageSquare,
  MessagesSquare,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Send,
  Settings,
  SlidersHorizontal,
  Sun,
  Target,
  Terminal,
  Trash2,
  User,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import {
  AI_SETTINGS_ENTITY_SLUG,
  AI_SETTINGS_ENTITY_TYPE,
  AI_SETTINGS_UPDATED_EVENT,
  BrandLogo,
  RecruiterChatWidget,
  ShellFooterStatusBar,
  SynolicChatPanel,
  resolveDefaultBotName,
  useAppearance,
} from 'synolic.core/blueprints';
import { ensureTimeZoneSuffix } from 'synolic.core/footer';
import { GlobalSearchBox } from 'synolic.core/search';
import CloudBaudLogo from '@/components/common/CloudBaudLogo';
import { useAuth } from '@/shared/contexts/AuthContext';
import {
  DEFAULT_TOPBAR_SEARCH_SPEC,
  L4_COUNTS_EVENT,
  NAV_UPDATED_EVENT,
  TOPBAR_BRAND_SCREEN_SLUG,
  detectWorkspaceFromPath,
  extractTopbarSearchSpec,
  readAppBranding,
  readAvatarMenuPolicy,
  readNavContext,
} from '@/shared/lib/synolicPrimitives';
import OllamaChatPanel from '@/workspace/collaboration/OllamaChatPanel';
import WorkspaceChat from '@/workspace/collaboration/WorkspaceChat';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';
import HomeL3Rail from './HomeL3Rail';
import WorkspaceSwitcher from './WorkspaceSwitcher';

const L3_COLLAPSED_KEY = 'synolic_cbdc_l3_collapsed';
const L4_COLLAPSED_KEY = 'synolic_cbdc_l4_collapsed';

const L4_ICONS = {
  mail: Mail,
  inbox: Inbox,
  'mail-open': MailOpen,
  send: Send,
  target: Target,
  'dollar-sign': DollarSign,
  'file-text': FileText,
  calendar: Calendar,
  'flask-conical': FlaskConical,
  'check-circle-2': CheckCircle2,
  'x-circle': XCircle,
  'trash-2': Trash2,
};

const SETTINGS_BLADE_ICONS = {
  profile: User,
  company: Building2,
  theme: Palette,
  navigation: GitBranch,
  channels: MessagesSquare,
  primitives: Boxes,
  env: Key,
  llm: Bot,
  storage: Database,
  cli: Terminal,
};

const ADMIN_ONLY_BLADES = new Set(['channels', 'primitives', 'env', 'llm', 'cli']);
const ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'client_admin', 'sys_admin', 'sysadmin']);

const SETTINGS_CATEGORIES_FALLBACK = [
  {
    key: 'settings_cat_general',
    label: 'General',
    items: [
      {
        key: 'profile',
        label: 'Profile & Roles',
        filters: [
          { label: 'Account Info', slug: 'account-info' },
          { label: 'Credentials', slug: 'credentials' },
          { label: 'Session History', slug: 'session-history' },
        ],
      },
      {
        key: 'company',
        label: 'Company Profile',
        filters: [
          { label: 'Legal Entity', slug: 'legal-entity' },
          { label: 'Tax IDs (UBI & EIN)', slug: 'tax-ids' },
          { label: 'Officers & Signatories', slug: 'officers' },
          { label: 'All Owned Entities', slug: 'owned-entities' },
        ],
      },
      {
        key: 'theme',
        label: 'Theme & Branding',
        filters: [
          { label: 'All Studio', slug: 'all' },
          { label: 'Brand Identity', slug: 'branding' },
          { label: 'Color & Theme', slug: 'colors' },
          { label: 'Typography', slug: 'typography' },
          { label: 'Layout & Shell', slug: 'layout' },
        ],
      },
    ],
  },
  {
    key: 'settings_cat_shell',
    label: 'Shell',
    items: [
      {
        key: 'navigation',
        label: 'Navigation Builder',
        filters: [
          { label: 'All Menus', slug: 'all' },
          { label: 'App Menu', slug: 'app-menu' },
          { label: 'Settings Menu', slug: 'settings-menu' },
        ],
      },
    ],
  },
  {
    key: 'settings_cat_integrations',
    label: 'Integrations',
    items: [
      {
        key: 'channels',
        label: 'Communication Channels',
        filters: [
          { label: 'Email', slug: 'email' },
          { label: 'SMS', slug: 'sms' },
          { label: 'WhatsApp', slug: 'whatsapp' },
          { label: 'Slack', slug: 'slack' },
          { label: 'Telegram', slug: 'telegram' },
        ],
      },
    ],
  },
  {
    key: 'settings_cat_admin',
    label: 'Admin',
    items: [
      {
        key: 'primitives',
        label: 'Primitives (Core)',
        filters: [
          { label: 'Entities', slug: 'entities' },
          { label: 'Relationships', slug: 'relationships' },
          { label: 'Policies', slug: 'policies' },
          { label: 'Events', slug: 'events' },
        ],
      },
      {
        key: 'env',
        label: 'Environment (.env)',
        filters: [
          { label: 'Hub Keys', slug: 'hub-keys' },
          { label: 'Spoke Proxy', slug: 'spoke-proxy' },
          { label: 'Application Identity', slug: 'application-identity' },
        ],
      },
      {
        key: 'llm',
        label: 'LLM & Bots',
        filters: [
          { label: 'Gemini Model', slug: 'gemini-model' },
          { label: 'Temperature', slug: 'temperature' },
          { label: 'Token Limits', slug: 'token-limits' },
          { label: 'Tools', slug: 'tools' },
        ],
      },
      {
        key: 'storage',
        label: 'Storage & DB',
        filters: [
          { label: 'Buckets', slug: 'buckets' },
          { label: 'Schemas', slug: 'schemas' },
          { label: 'Replication', slug: 'replication' },
          { label: 'Backups', slug: 'backups' },
        ],
      },
      {
        key: 'cli',
        label: 'CLI Connect',
        filters: [
          { label: 'Access Tokens', slug: 'access-tokens' },
          { label: 'API Keys', slug: 'api-keys' },
          { label: 'Provisioning Scripts', slug: 'provisioning-scripts' },
        ],
      },
    ],
  },
];

function toFilterSlug(label) {
  return String(label || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function formatTimeWithZone(date = new Date()) {
  try {
    return date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'short',
    });
  } catch {
    return date.toISOString();
  }
}

function getInitials(user) {
  const name = user?.user_metadata?.full_name || user?.email || 'AO';
  const parts = String(name).trim().split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return String(name).slice(0, 2).toUpperCase() || 'AO';
}

function normalizePath(raw) {
  if (!raw) return '/collaboration';
  return raw.split('?')[0].replace(/\/+$/, '') || '/';
}

function matchesRoute(pathname, href) {
  const cur = normalizePath(pathname);
  const target = normalizePath(href);
  if (target === '/collaboration') return cur === '/collaboration' || cur.startsWith('/collaboration/home/');
  return cur === target || cur.startsWith(target + '/');
}

const EngagementTimelineMiniPane = ({ roleSlug }) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    const onUpdated = () => setReloadNonce((n) => n + 1);
    window.addEventListener('synolic:workspace-timeline-updated', onUpdated);
    return () => window.removeEventListener('synolic:workspace-timeline-updated', onUpdated);
  }, []);

  useEffect(() => {
    if (!roleSlug) return undefined;
    let cancelled = false;
    setLoading(true);
    fetch(`/api/entities?kind=workspace_timeline&workspace=${encodeURIComponent(roleSlug)}`, {
      credentials: 'omit',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (cancelled) return;
        if (payload?.ok) {
          setData({
            milestones: Array.isArray(payload.milestones) ? payload.milestones : [],
            contacts: Array.isArray(payload.contacts) ? payload.contacts : [],
            activities: Array.isArray(payload.activities) ? payload.activities : [],
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [roleSlug, reloadNonce]);

  const milestones = data?.milestones || [];
  const contacts = data?.contacts || [];
  const activities = data?.activities || [];

  const fmtTime = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · ${d.toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    })}`;
  };

  if (loading && !data) {
    return (
      <div className="p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
        Loading engagement timeline...
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto p-3 space-y-3" style={{ color: 'var(--text-primary)' }}>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
            Milestones
          </span>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {milestones.filter((m) => m.status === 'Completed').length.toLocaleString()}/
            {milestones.length.toLocaleString()}
          </span>
        </div>
        <div className="space-y-1">
          {milestones.map((m) => (
            <div
              key={m.id}
              className="rounded border px-2.5 py-1.5 text-xs flex items-center justify-between gap-2"
              style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
            >
              <span className="truncate font-medium">{m.title}</span>
              <span
                className="px-1.5 py-0.5 rounded text-xs shrink-0"
                style={
                  m.status === 'Completed'
                    ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
                    : { background: 'var(--bg-surface)', color: 'var(--text-muted)' }
                }
              >
                {m.status}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
            Stakeholders
          </span>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {contacts.length.toLocaleString()}
          </span>
        </div>
        <div className="space-y-1">
          {contacts.map((c) => (
            <div
              key={c.id || c.name}
              className="rounded border px-2.5 py-1.5 text-xs flex items-center justify-between gap-2"
              style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
            >
              <span className="truncate font-medium">{c.name}</span>
              <span className="text-xs shrink-0" style={{ color: 'var(--text-muted)' }}>
                {c.roleLabel}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
            Activity Log
          </span>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {activities.length.toLocaleString()}
          </span>
        </div>
        {activities.length > 0 ? (
          <div className="space-y-1">
            {activities.map((a) => (
              <div
                key={a.id}
                className="rounded border px-2.5 py-1.5 text-xs space-y-0.5"
                style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
              >
                <div className="font-medium leading-snug">{a.title}</div>
                {a.detail && (
                  <div className="truncate" style={{ color: 'var(--text-muted)' }}>
                    {a.detail}
                  </div>
                )}
                {a.timestamp && (
                  <div style={{ color: 'var(--text-muted)' }}>{fmtTime(a.timestamp)}</div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            No recorded activities yet.
          </div>
        )}
      </div>
    </div>
  );
};

const VidurRightPane = ({
  workspaceId,
  botName = 'cloudbaudBOT',
  onBotNameChange,
  onMutationsApplied,
  onClose,
  width,
  isRecruiterWorkspace = false,
  isApplyRoute = false,
  roleSlug = '',
  roleContextLabel = '',
  getAuthToken,
  onNavigate,
}) => {
  const [activeTab, setActiveTab] = useState('bot');

  const effectiveRoleSlug = roleSlug || (isRecruiterWorkspace ? workspaceId : '');
  const recruiterEndpoint = effectiveRoleSlug
    ? `/api/ai/recruiter-chat?roleSlug=${encodeURIComponent(effectiveRoleSlug)}`
    : '/api/ai/recruiter-chat';

  const recruiterQuickPrompts = [
    'Role alignment summary',
    'Key architecture strengths',
    'Availability & contact',
    'How does Jishnu fit this role?',
  ];

  return (
    <div
      className="flex flex-col h-full shrink-0 border-l"
      style={{
        width,
        background: 'var(--bg-surface)',
        borderColor: 'var(--border)',
      }}
    >
      <div
        className="h-10 flex items-center justify-between px-3 border-b shrink-0"
        style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
      >
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={() => setActiveTab('bot')}
            className="px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            style={
              activeTab === 'bot'
                ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
                : { color: 'var(--text-muted)' }
            }
          >
            <Bot className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{botName}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('team')}
            className="px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            style={
              activeTab === 'team'
                ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
                : { color: 'var(--text-muted)' }
            }
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
            <span>Team Chat</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('timeline')}
            className="px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            style={
              activeTab === 'timeline'
                ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
                : { color: 'var(--text-muted)' }
            }
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>Timeline</span>
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:opacity-80 cursor-pointer shrink-0"
          style={{ color: 'var(--text-muted)' }}
          title="Collapse right pane"
          aria-label="Collapse right pane"
        >
          <PanelRightClose className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-hidden">
        {activeTab === 'bot' ? (
          isRecruiterWorkspace ? (
            <RecruiterChatWidget
              variant="inline"
              appSlug="cloudbaud"
              title={botName}
              welcomeMessage={`Hi, I'm ${botName}. Ask me about Jishnu's fit for this role, architecture experience, resume highlights, or availability.`}
              showScopeBar={false}
              contextLabel={roleContextLabel || effectiveRoleSlug}
              apiEndpoint={recruiterEndpoint}
              quickPrompts={recruiterQuickPrompts}
            />
          ) : (
            <SynolicChatPanel
              appSlug="cloudbaud"
              title={botName}
              contextLabel={roleContextLabel || workspaceId}
              apiEndpoint="/api/ai/chat"
              getAuthToken={getAuthToken}
              onBotNameChange={onBotNameChange}
              onMutationsApplied={onMutationsApplied}
            />
          )
        ) : activeTab === 'timeline' ? (
          <EngagementTimelineMiniPane roleSlug={effectiveRoleSlug} />
        ) : (
          <WorkspaceChat workspaceId={workspaceId} className="h-full" />
        )}
      </div>
    </div>
  );
};

export default function SynolicWorkspaceShell() {
  const { user, session, viewAs, stopViewAs, signOut } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const appearance = useAppearance();
  const location = useLocation();
  const navigate = useNavigate();
  const params = useParams();
  const workspaceId = params.workspaceId || params.id || location.pathname.split('/')[2] || 'general';

  const [navItems, setNavItems] = useState([]);
  const [navUserRoles, setNavUserRoles] = useState([]);
  const [navRealRoles, setNavRealRoles] = useState([]);
  const [workspaceTargetRole, setWorkspaceTargetRole] = useState(null);
  const [navLoading, setNavLoading] = useState(true);
  const [lastSyncedLabel, setLastSyncedLabel] = useState(() => formatTimeWithZone());
  const [avatarMenuItems, setAvatarMenuItems] = useState([]);
  const [branding, setBranding] = useState({ name: 'CloudBaud', domain: 'cloudbaud.com' });
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [liveProfile, setLiveProfile] = useState(() => ({
    avatar_url:
      user?.user_metadata?.avatar_url ||
      (typeof window !== 'undefined' ? localStorage.getItem('cbdc_user_avatar_url') : null) ||
      null,
    full_name:
      user?.user_metadata?.display_name ||
      user?.user_metadata?.full_name ||
      user?.full_name ||
      (typeof window !== 'undefined' ? localStorage.getItem('cbdc_user_display_name') : null) ||
      null,
  }));

  useEffect(() => {
    setLiveProfile((prev) => ({
      avatar_url: user?.user_metadata?.avatar_url ?? prev.avatar_url,
      full_name:
        user?.user_metadata?.display_name ||
        user?.user_metadata?.full_name ||
        user?.full_name ||
        prev.full_name,
    }));
  }, [user?.user_metadata?.avatar_url, user?.user_metadata?.display_name, user?.user_metadata?.full_name, user?.full_name]);

  useEffect(() => {
    if (!user?.id || user?.user_metadata?.avatar_url) return undefined;
    let active = true;
    listSpokeEntities('profile', { slug: `profile-${user.id}`, limit: 1 })
      .then((rows) => {
        if (!active) return;
        const spokeAvatar = rows?.[0]?.avatar_url;
        if (!spokeAvatar) return;
        setLiveProfile((prev) => ({ ...prev, avatar_url: spokeAvatar }));
        try {
          if (typeof window !== 'undefined') {
            localStorage.setItem('cbdc_user_avatar_url', spokeAvatar);
          }
        } catch {}
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.id, user?.user_metadata?.avatar_url]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onProfileUpdated = (e) => {
      const detail = e?.detail || {};
      setLiveProfile((prev) => ({
        avatar_url: 'avatar_url' in detail ? detail.avatar_url : prev.avatar_url,
        full_name: 'full_name' in detail && detail.full_name ? detail.full_name : prev.full_name,
      }));
    };
    window.addEventListener('synolic:profile_updated', onProfileUpdated);
    return () => window.removeEventListener('synolic:profile_updated', onProfileUpdated);
  }, []);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchBoxSpec, setSearchBoxSpec] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem(`synolic_screen_${TOPBAR_BRAND_SCREEN_SLUG}`);
        if (cached) return extractTopbarSearchSpec(JSON.parse(cached));
      } catch {}
    }
    return DEFAULT_TOPBAR_SEARCH_SPEC;
  });

  const [l3Collapsed, setL3Collapsed] = useState(
    () => typeof window !== 'undefined' && localStorage.getItem(L3_COLLAPSED_KEY) === 'true'
  );
  const [l4Collapsed, setL4Collapsed] = useState(
    () => typeof window !== 'undefined' && localStorage.getItem(L4_COLLAPSED_KEY) === 'true'
  );
  const [rightOpen, setRightOpen] = useState(
    () => typeof window !== 'undefined' && window.location.pathname.startsWith('/apply/')
  );
  const readWidth = (key, fallback, min, max) => {
    if (typeof window === 'undefined') return fallback;
    const raw = Number(localStorage.getItem(key));
    return Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : fallback;
  };
  const [l3Width, setL3Width] = useState(() => readWidth('synolic_cbdc_l3_width', 210, 160, 420));
  const [l4Width, setL4Width] = useState(() => readWidth('synolic_cbdc_l4_width', 208, 160, 420));
  const [rightWidth, setRightWidth] = useState(() => readWidth('synolic_cbdc_right_width', 380, 220, 560));
  const [resizingPane, setResizingPane] = useState(null); // null | 'l3' | 'l4' | 'right'
  const resizeOriginRef = useRef({ x: 0, width: 0 });
  const [footerVisible, setFooterVisible] = useState(false);

  const startPaneResize = useCallback((pane, e) => {
    e.preventDefault();
    const startW = pane === 'l3' ? l3Width : pane === 'l4' ? l4Width : rightWidth;
    resizeOriginRef.current = { x: e.clientX, width: startW };
    setResizingPane(pane);
  }, [l3Width, l4Width, rightWidth]);

  useEffect(() => {
    if (!resizingPane) return;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    const onMove = (e) => {
      const dx = e.clientX - resizeOriginRef.current.x;
      if (resizingPane === 'l3') {
        const next = Math.min(420, Math.max(160, resizeOriginRef.current.width + dx));
        setL3Width(next);
        try { localStorage.setItem('synolic_cbdc_l3_width', String(next)); } catch {}
      } else if (resizingPane === 'l4') {
        const next = Math.min(420, Math.max(160, resizeOriginRef.current.width + dx));
        setL4Width(next);
        try { localStorage.setItem('synolic_cbdc_l4_width', String(next)); } catch {}
      } else if (resizingPane === 'right') {
        const next = Math.min(560, Math.max(220, resizeOriginRef.current.width - dx));
        setRightWidth(next);
        try { localStorage.setItem('synolic_cbdc_right_width', String(next)); } catch {}
      }
    };
    const onUp = () => setResizingPane(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [resizingPane]);

  const avatarMenuRef = useRef(null);

  const applyWorkspaceSlug = useMemo(() => {
    const m = normalizePath(location.pathname).match(/^\/apply\/([^/]+)/i);
    return m ? m[1] : null;
  }, [location.pathname]);
  const activeWorkspaceSlug = useMemo(
    () => applyWorkspaceSlug || viewAs?.workspace || detectWorkspaceFromPath(location.pathname) || null,
    [applyWorkspaceSlug, viewAs?.workspace, location.pathname]
  );

  const navLoadedOnceRef = useRef(false);
  const navRequestSeqRef = useRef(0);

  const loadPrimitives = useCallback(async () => {
    const reqSeq = ++navRequestSeqRef.current;
    if (!navLoadedOnceRef.current) setNavLoading(true);
    try {
      const [navCtx, avatarPol, brand] = await Promise.all([
        readNavContext({ workspaceSlug: activeWorkspaceSlug }),
        readAvatarMenuPolicy(),
        readAppBranding(),
      ]);
      if (reqSeq !== navRequestSeqRef.current) return;
      setNavItems(navCtx.items || []);
      navLoadedOnceRef.current = true;
      setNavUserRoles(Array.isArray(navCtx.user?.roles) ? navCtx.user.roles : []);
      setNavRealRoles(Array.isArray(navCtx.user?.realRoles) ? navCtx.user.realRoles : []);
      setWorkspaceTargetRole(navCtx.workspaceTargetRole || null);
      if (navCtx.topbarScreen) {
        setSearchBoxSpec(extractTopbarSearchSpec(navCtx.topbarScreen));
        try {
          localStorage.setItem(
            `synolic_screen_${TOPBAR_BRAND_SCREEN_SLUG}`,
            JSON.stringify(navCtx.topbarScreen)
          );
        } catch {}
      }
      setAvatarMenuItems(avatarPol.items || []);
      setBranding(brand);
      setLastSyncedLabel(formatTimeWithZone());
    } finally {
      if (reqSeq === navRequestSeqRef.current) {
        setNavLoading(false);
      }
    }
  }, [session?.access_token, user?.id, activeWorkspaceSlug]);

  useEffect(() => {
    const onNavUpdated = () => void loadPrimitives();
    window.addEventListener(NAV_UPDATED_EVENT, onNavUpdated);
    return () => window.removeEventListener(NAV_UPDATED_EVENT, onNavUpdated);
  }, [loadPrimitives]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (avatarMenuRef.current && !avatarMenuRef.current.contains(e.target)) {
        setAvatarOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const toggleL3 = () => {
    setL3Collapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(L3_COLLAPSED_KEY, String(next));
      } catch {}
      return next;
    });
  };

  const toggleL4 = () => {
    setL4Collapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(L4_COLLAPSED_KEY, String(next));
      } catch {}
      return next;
    });
  };

  const byKey = useMemo(() => {
    const m = new Map();
    for (const item of navItems) {
      if (item.nav_key) m.set(item.nav_key, item);
      if (item.id) m.set(item.id, item);
    }
    return m;
  }, [navItems]);

  const isHomeRootNode = (n) =>
    n.nav_key === 'hub_home' ||
    n.slug === '/' ||
    String(n.label || '').trim().toLowerCase() === 'home';

  const isSettingsMenuNode = (n) =>
    n.nav_key === 'hub_settings' ||
    n.slug === 'settings' ||
    n.slug === '/settings';

  const isInSettingsTree = useCallback(
    (node) => {
      let cur = node;
      const seen = new Set();
      while (cur && !seen.has(cur.nav_key || cur.id)) {
        seen.add(cur.nav_key || cur.id);
        if (isSettingsMenuNode(cur)) return true;
        cur = cur.parent_id ? byKey.get(cur.parent_id) : null;
      }
      return false;
    },
    [byKey]
  );

  const appNavItems = useMemo(
    () => navItems.filter((n) => !isInSettingsTree(n)),
    [navItems, isInSettingsTree]
  );

  const l1Items = useMemo(
    () => appNavItems.filter((n) => n.level === 1 || n.kind === 'hub_item'),
    [appNavItems]
  );
  // Policy: nav.home_root_menu_governance & settings.shell_housing — Home (hub_home) and Settings (hub_settings) are excluded from Tier 1 topbar tabs.
  const topbarL1Items = useMemo(
    () => l1Items.filter((n) => !isHomeRootNode(n) && !isSettingsMenuNode(n)),
    [l1Items]
  );
  const l2All = useMemo(
    () => appNavItems.filter((n) => n.level === 2 || n.kind === 'app_nav_item'),
    [appNavItems]
  );
  const l3All = useMemo(
    () => appNavItems.filter((n) => n.level === 3 || n.kind === 'left_nav_item'),
    [appNavItems]
  );
  const l4All = useMemo(
    () => appNavItems.filter((n) => n.level === 4 || n.kind === 'filter_nav_item'),
    [appNavItems]
  );

  const isApplyRoute = location.pathname.startsWith('/apply/');
  const isRecruiterWorkspace = isApplyRoute || viewAs?.role === 'recruiter' || workspaceTargetRole === 'recruiter';
  const defaultBotForRoute = isRecruiterWorkspace
    ? 'Recruiter Assistant'
    : resolveDefaultBotName('cloudbaud', { domain: 'cloudbaud.com' });
  const [activeBotName, setActiveBotName] = useState(defaultBotForRoute);
  const [activeWorkspaceName, setActiveWorkspaceName] = useState('');

  useEffect(() => {
    void loadPrimitives();
  }, [activeWorkspaceSlug, loadPrimitives]);

  useEffect(() => {
    if (isApplyRoute) {
      setRightOpen(true);
    }
  }, [isApplyRoute, applyWorkspaceSlug]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onAiSettingsUpdated = (event) => {
      const nextName = String(
        event?.detail?.botName || event?.detail?.config?.capabilities?.chat?.botName || ''
      ).trim();
      if (nextName) {
        setActiveBotName(nextName);
      }
    };
    const onPrimitivesUpdated = () => {
      void loadPrimitives();
    };
    window.addEventListener(AI_SETTINGS_UPDATED_EVENT, onAiSettingsUpdated);
    window.addEventListener('synolic:primitives-updated', onPrimitivesUpdated);
    return () => {
      window.removeEventListener(AI_SETTINGS_UPDATED_EVENT, onAiSettingsUpdated);
      window.removeEventListener('synolic:primitives-updated', onPrimitivesUpdated);
    };
  }, [loadPrimitives]);

  useEffect(() => {
    const targetWs = activeWorkspaceSlug;
    let alive = true;
    const resolveDisplayName = (row) => {
      if (!row) return viewAs?.workspaceName || '';
      if (row.name && String(row.name).trim()) return String(row.name).trim();
      const company = String(row.company || '').trim();
      const roleTitle = String(row.roleTitle || row.role_title || '').trim();
      if (company && roleTitle) return `${company} — ${roleTitle}`;
      return roleTitle || company || viewAs?.workspaceName || targetWs || '';
    };
    const wsFetch = !targetWs
      ? Promise.resolve([])
      : isApplyRoute
        ? listSpokeEntities('job_application', { publicRead: true, slug: targetWs, limit: 1 })
        : user
          ? listSpokeEntities('workspace', { slug: targetWs, limit: 1 })
          : Promise.resolve([]);
    const aiProfileFetch =
      !isRecruiterWorkspace && user
        ? listSpokeEntities(AI_SETTINGS_ENTITY_TYPE, { slug: AI_SETTINGS_ENTITY_SLUG, limit: 1 }).catch(() => [])
        : Promise.resolve([]);

    Promise.all([wsFetch, aiProfileFetch])
      .then(([rows, aiRows]) => {
        if (!alive) return;
        const row = rows?.[0] || null;
        const aiRow = aiRows?.[0] || null;
        const wsCustomBot = String(row?.bot_name || '').trim();
        const profileBot = String(aiRow?.capabilities?.chat?.botName || aiRow?.bot_name || '').trim();
        setActiveBotName(wsCustomBot || profileBot || defaultBotForRoute);
        setActiveWorkspaceName(resolveDisplayName(row));
      })
      .catch(() => {
        if (alive) {
          setActiveBotName(defaultBotForRoute);
          setActiveWorkspaceName(viewAs?.workspaceName || '');
        }
      });
    return () => {
      alive = false;
    };
  }, [activeWorkspaceSlug, defaultBotForRoute, isApplyRoute, isRecruiterWorkspace, user, viewAs?.workspaceName]);

  const isSettingsRoute = matchesRoute(location.pathname, '/settings');
  const settingsSegments = normalizePath(location.pathname).split('/').filter(Boolean);
  const activeSettingsBladeKey = settingsSegments[1] || 'profile';
  const activeSettingsFilterSlug = settingsSegments[2] || '';
  const isAdminCaller = navUserRoles.some((r) => ADMIN_ROLES.has(String(r).toLowerCase()));

  const settingsCategories = useMemo(() => {
    const root = navItems.find((n) => n.level === 1 && isSettingsMenuNode(n));
    const allowedCats = root
      ? navItems
          .filter((n) => n.level === 2 && (n.parent_id === root.nav_key || n.parent_id === root.id))
          .map((cat) => {
            const catKey = cat.nav_key || cat.id;
            const blades = navItems
              .filter((b) => b.level === 3 && (b.parent_id === catKey || b.parent_id === cat.id))
              .map((b) => {
                const bladeKey = String(b.slug || '').toLowerCase();
                const bKey = b.nav_key || b.id;
                const filters = navItems
                  .filter((f) => f.level === 4 && (f.parent_id === bKey || f.parent_id === b.id))
                  .map((f) => ({ label: f.label, slug: f.slug || toFilterSlug(f.label) }));
                return { key: bladeKey, label: b.label, filters };
              });
            return { key: catKey, label: cat.label, items: blades };
          })
          .filter((c) => c.items.length > 0)
      : [];

    const source =
      allowedCats.length > 0
        ? allowedCats
        : SETTINGS_CATEGORIES_FALLBACK.map((c) => ({
            key: c.key,
            label: c.label,
            items: c.items.map((b) => ({
              key: b.key,
              label: b.label,
              filters: b.filters.map((f) => ({ label: f.label, slug: f.slug || toFilterSlug(f.label) })),
            })),
          }));

    return source
      .map((cat) => ({
        ...cat,
        items: cat.items.filter((b) => !ADMIN_ONLY_BLADES.has(b.key) || isAdminCaller),
      }))
      .filter((cat) => cat.items.length > 0);
  }, [navItems, isAdminCaller]);

  const activeSettingsBladeMeta = useMemo(() => {
    for (const cat of settingsCategories) {
      const hit = cat.items.find((b) => b.key === activeSettingsBladeKey);
      if (hit) return hit;
    }
    return settingsCategories[0]?.items[0] || { key: 'profile', label: 'Profile & Roles', filters: [] };
  }, [settingsCategories, activeSettingsBladeKey]);

  const fullPath = `${location.pathname}${location.search || ''}`;

  const scopeApplyHref = useCallback(
    (href) => {
      if (!href || !applyWorkspaceSlug) return href;
      return String(href).replace(/^\/apply\/[^/?#]+/i, `/apply/${applyWorkspaceSlug}`);
    },
    [applyWorkspaceSlug]
  );

  const matchedNode = useMemo(() => {
    const candidates = appNavItems.filter((n) => matchesRoute(location.pathname, scopeApplyHref(n.href)));
    if (candidates.length === 0) return null;
    const currentSearchParams = new URLSearchParams(location.search || '');
    const hasSearch = Boolean(location.search && location.search.replace(/^\?/, '').length > 0);
    const isApplyPath = normalizePath(location.pathname).startsWith('/apply/');
    const queryScore = (href) => {
      if (!href) return 0;
      if (href === fullPath) return 3;
      const qIdx = href.indexOf('?');
      if (qIdx === -1) return 1;
      const targetParams = new URLSearchParams(href.slice(qIdx + 1));
      const entries = Array.from(targetParams.entries());
      if (entries.length === 0) return 1;
      if (!hasSearch && isApplyPath && targetParams.get('tab') === 'alignment' && !targetParams.get('section')) {
        return 2;
      }
      if (entries.every(([k, v]) => currentSearchParams.get(k) === v)) {
        return 2;
      }
      return 0;
    };
    candidates.sort((a, b) => {
      const aHref = scopeApplyHref(a.href);
      const bHref = scopeApplyHref(b.href);
      const qDiff = queryScore(bHref) - queryScore(aHref);
      if (qDiff !== 0) return qDiff;
      const lenDiff = normalizePath(bHref).length - normalizePath(aHref).length;
      if (lenDiff !== 0) return lenDiff;
      return b.level - a.level;
    });
    return candidates[0];
  }, [appNavItems, location.pathname, location.search, fullPath, scopeApplyHref]);

  const resolveAncestorAtLevel = useCallback(
    (node, targetLevel) => {
      let cur = node;
      const seen = new Set();
      while (cur && !seen.has(cur.nav_key || cur.id)) {
        seen.add(cur.nav_key || cur.id);
        if (cur.level === targetLevel) return cur;
        cur = cur.parent_id ? byKey.get(cur.parent_id) : null;
      }
      return null;
    },
    [byKey]
  );

  const activeL1 = useMemo(() => {
    if (isSettingsRoute) return null;
    const fromMatched = resolveAncestorAtLevel(matchedNode, 1);
    if (fromMatched) return fromMatched;
    return l1Items.find(isHomeRootNode) || l1Items[0] || null;
  }, [isSettingsRoute, matchedNode, resolveAncestorAtLevel, l1Items]);

  const activeL2Items = useMemo(() => {
    if (!activeL1) return l2All;
    const key = activeL1.nav_key || activeL1.id;
    return l2All.filter((item) => item.parent_id === key || item.parent_id === activeL1.id);
  }, [activeL1, l2All]);

  const activeL2 = useMemo(() => {
    const fromMatched = resolveAncestorAtLevel(matchedNode, 2);
    if (fromMatched) return fromMatched;
    return activeL2Items[0] || null;
  }, [matchedNode, resolveAncestorAtLevel, activeL2Items]);

  const activeL3Items = useMemo(() => {
    if (!activeL2) return [];
    const key = activeL2.nav_key || activeL2.id;
    return l3All.filter((item) => item.parent_id === key || item.parent_id === activeL2.id);
  }, [activeL2, l3All]);

  const activeL3 = useMemo(() => {
    const fromMatched = resolveAncestorAtLevel(matchedNode, 3);
    if (fromMatched) return fromMatched;
    return activeL3Items[0] || null;
  }, [matchedNode, resolveAncestorAtLevel, activeL3Items]);

  const activeL4Items = useMemo(() => {
    if (!activeL3) return [];
    const key = activeL3.nav_key || activeL3.id;
    return l4All.filter((item) => item.parent_id === key || item.parent_id === activeL3.id);
  }, [activeL3, l4All]);

  const [lastClickedL4Label, setLastClickedL4Label] = useState('');
  const [l4Counts, setL4Counts] = useState({});

  useEffect(() => {
    const onL4Counts = (e) => {
      const counts = e?.detail?.counts;
      if (counts && typeof counts === 'object') {
        setL4Counts((prev) => ({ ...prev, ...counts }));
      }
    };
    window.addEventListener(L4_COUNTS_EVENT, onL4Counts);
    return () => window.removeEventListener(L4_COUNTS_EVENT, onL4Counts);
  }, []);

  const getL4ItemCount = useCallback(
    (item) => {
      if (!item) return undefined;
      const fromLive =
        l4Counts[item.nav_key] ??
        (item.data?.folder ? l4Counts[item.data.folder] : undefined) ??
        l4Counts[item.slug];
      if (typeof fromLive === 'number') return fromLive;
      const raw = item.count ?? item.meta?.count ?? item.data?.count;
      return typeof raw === 'number' ? raw : undefined;
    },
    [l4Counts]
  );

  useEffect(() => {
    setLastClickedL4Label('');
  }, [activeL3?.id, activeSettingsBladeMeta?.key]);

  const collapsedL4Label = useMemo(() => {
    const formatItem = (item) => {
      if (!item) return '';
      const base = String(item.label || item.name || '').trim();
      if (!base) return '';
      const count = getL4ItemCount(item);
      return typeof count === 'number' && !base.endsWith(String(count))
        ? `${base} ${count.toLocaleString()}`
        : base;
    };

    if (lastClickedL4Label) return lastClickedL4Label;

    if (isSettingsRoute) {
      const filters = activeSettingsBladeMeta.filters || [];
      const selected =
        filters.find((f) => activeSettingsFilterSlug && f.slug === activeSettingsFilterSlug) ||
        filters[0];
      return formatItem(selected) || activeSettingsBladeMeta.label || 'Filters';
    }

    if (activeL4Items.length > 0) {
      const currentSearchParams = new URLSearchParams(location.search || '');
      const matchesHref = (href) => {
        if (!href) return false;
        if (href.includes('?')) {
          if (fullPath === href) return true;
          const [, rawQs] = href.split('?');
          const entries = Array.from(new URLSearchParams(rawQs).entries());
          return entries.length > 0 && entries.every(([k, v]) => currentSearchParams.get(k) === v);
        }
        return normalizePath(location.pathname) === normalizePath(href);
      };
      const selected = activeL4Items.find((item) => matchesHref(item.href)) || activeL4Items[0];
      return formatItem(selected) || activeL3?.label || activeL2?.label || 'Filters';
    }

    return activeL3?.label || activeL2?.label || 'Filters';
  }, [
    lastClickedL4Label,
    isSettingsRoute,
    activeSettingsBladeMeta,
    activeSettingsFilterSlug,
    activeL4Items,
    location.search,
    location.pathname,
    fullPath,
    activeL3,
    activeL2,
  ]);

  const filteredL3Rail = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeL3Items.length > 0 ? activeL3Items : activeL2Items;
    return appNavItems.filter(
      (item) =>
        (item.level === 2 || item.level === 3) &&
        (item.label.toLowerCase().includes(q) || String(item.href || '').toLowerCase().includes(q))
    );
  }, [activeL3Items, activeL2Items, appNavItems, searchQuery]);

  const globalSearchItems = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const item of appNavItems) {
      if (!item?.href) continue;
      const key = `${item.id || ''}:${item.href}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        id: item.id || item.nav_key || item.href,
        label: item.label || item.href,
        group: item.level === 1 ? 'Domains' : item.level === 2 ? 'Sections' : 'Views',
        href: item.href,
        description: item.href,
        keywords: [item.slug || '', item.nav_key || ''].filter(Boolean),
      });
    }
    for (const cat of settingsCategories) {
      for (const blade of cat.items || []) {
        const defaultFilter = blade.filters?.[0]?.slug || 'all';
        const href = `/settings/${blade.key}/${defaultFilter}`;
        out.push({
          id: `settings:${blade.key}`,
          label: blade.label,
          group: 'Settings',
          href,
          description: `${cat.label} · ${href}`,
          keywords: ['settings', blade.key, cat.label],
        });
      }
    }
    return out;
  }, [appNavItems, settingsCategories]);

  const handleAvatarAction = async (action) => {
    setAvatarOpen(false);
    if (action === 'open_settings') {
      navigate('/settings/profile/account-info');
    } else if (action === 'go_portal') {
      navigate('/portal');
    } else if (action === 'sign_out') {
      try {
        await signOut?.();
      } catch {}
      navigate('/login');
    }
  };

  const isDark = appearance.config.mode !== 'light';

  return (
    <div
      className="synolic-shell h-screen w-screen overflow-hidden flex flex-col"
      style={{
        background: 'var(--bg-primary)',
        color: 'var(--text-primary)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      {/* TIER 1 TOPBAR (59px, theme-adapting SDP parity, 1fr auto 1fr centered L1) */}
      {viewAs?.role && (
        <div
          className="shrink-0 px-4 py-1 border-b flex items-center justify-between gap-2 text-xs"
          style={{
            background: 'var(--accent-soft)',
            borderColor: 'var(--accent)',
            color: 'var(--accent)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate font-medium">
              Viewing as role <span className="font-mono">{viewAs.role}</span>
              {viewAs.workspace ? (
                <>
                  {' '}
                  in workspace <span className="font-mono">{viewAs.workspaceName || viewAs.workspace}</span>
                </>
              ) : null}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              navigate('/collaboration');
              stopViewAs();
            }}
            className="px-2 py-0.5 rounded border text-xs font-medium cursor-pointer shrink-0 flex items-center gap-1"
            style={{
              background: 'var(--bg-surface)',
              borderColor: 'var(--accent)',
              color: 'var(--accent)',
            }}
          >
            <X className="w-3 h-3" />
            <span>Exit View As</span>
          </button>
        </div>
      )}
      <header
        className="synolic-shell-header shrink-0 border-b z-50 sticky top-0 grid items-center gap-3"
        style={{
          height: 'var(--tier1-height, 59px)',
          paddingLeft: '16px',
          paddingRight: '16px',
          gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
          background: 'var(--bg-surface)',
          color: 'var(--text-primary)',
          borderColor: 'rgb(var(--tw-border))',
        }}
      >
        {/* Left: Brand Identity + Quick Search (shell.logo_brand_navigation, shell.searchbox) */}
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to={
              viewAs?.role === 'recruiter' || (!user && location.pathname.startsWith('/apply'))
                ? `/apply/${viewAs?.workspace || 'wtw-ai-architect'}`
                : '/collaboration'
            }
            title={viewAs?.role === 'recruiter' ? 'Candidate Workspace' : 'Go to Home'}
            aria-label={viewAs?.role === 'recruiter' ? 'Candidate Workspace' : 'Go to Home'}
            className="flex items-center gap-2 shrink-0 hover:opacity-80 active:opacity-70 transition-opacity group text-left"
          >
            <BrandLogo useConfiguredSize className="rounded shrink-0 object-contain" />
            <span
              className="font-semibold tracking-tight truncate"
              style={{
                fontSize: 'var(--font-brand-size, 21px)',
                lineHeight: 1.25,
                color: 'var(--text-primary)',
              }}
            >
              {appearance.config.brand.name || branding.name}
            </span>
          </Link>

          <div className="hidden lg:flex flex-1 min-w-28 max-w-56">
            <GlobalSearchBox
              items={globalSearchItems}
              value={searchQuery}
              onQueryChange={setSearchQuery}
              onNavigate={(href) => navigate(href)}
              spec={searchBoxSpec}
              surfaceTone="auto"
              fullWidth
            />
          </div>
        </div>

        {/* Center: Canonical L1 Navigation from Spoke saas.entities (Home & Settings excluded per nav.home_root_menu_governance & settings.shell_housing) */}
        <nav className="synolic-shell-nav flex items-center justify-center gap-1 overflow-x-auto py-1 no-scrollbar min-w-0">
          {topbarL1Items.map((item) => {
            const isActive = activeL1?.id === item.id;
            return (
              <Link
                key={item.id}
                to={scopeApplyHref(item.href)}
                className="px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap"
                style={
                  isActive
                    ? {
                        fontSize: 'var(--font-l1-size, 16px)',
                        background: 'var(--bg-elevated)',
                        color: 'var(--text-primary)',
                        border: '1px solid rgb(var(--tw-border))',
                      }
                    : {
                        fontSize: 'var(--font-l1-size, 16px)',
                        color: 'var(--text-muted)',
                      }
                }
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right: Workspace Switcher (right of L1, left of action icons per shell.workspace_switcher_placement) + Utilities + Avatar */}
        <div className="flex items-center justify-end gap-2 relative min-w-0">
          {!isSettingsRoute && (
            <>
              <WorkspaceSwitcher
                variant="topbar"
                activeWorkspace={activeWorkspaceSlug}
                appName={branding.name}
                fallbackRoles={navRealRoles.length > 0 ? navRealRoles : navUserRoles}
              />
              <span
                className="h-4 w-px shrink-0"
                style={{ background: 'var(--border)' }}
                aria-hidden="true"
              />
            </>
          )}
          <button
            type="button"
            onClick={() => {
              const nextMode = appearance.config.mode === 'dark' ? 'light' : 'dark';
              appearance.toggleMode();
              setTheme(nextMode);
            }}
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer hover:opacity-80"
            style={{ color: 'var(--text-muted)' }}
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label="Toggle color theme"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => navigate('/settings/profile/account-info')}
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer hover:opacity-80"
            style={{ color: 'var(--text-muted)' }}
            title="Invite Members & User Actions"
            aria-label="Invite members and user actions"
          >
            <UserPlus className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setRightOpen(true)}
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer relative hover:opacity-80"
            style={{ color: 'var(--text-muted)' }}
            title="Notifications & Activity"
            aria-label="Open notifications pane"
          >
            <Bell className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setRightOpen((v) => !v)}
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer hover:opacity-80"
            style={
              rightOpen
                ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
                : { color: 'var(--text-muted)' }
            }
            title="Toggle AI Assistant Pane"
            aria-label="Toggle AI Assistant Pane"
          >
            <Bot className="w-3.5 h-3.5" />
          </button>

          <div
            className="w-px h-4 mx-0.5"
            style={{ background: 'rgb(var(--tw-border))' }}
            aria-hidden="true"
          />

          <div className="relative" ref={avatarMenuRef}>
            <button
              type="button"
              onClick={() => setAvatarOpen((v) => !v)}
              className="flex h-6 w-6 items-center justify-center rounded-full border text-xs font-bold cursor-pointer hover:opacity-90 transition-all overflow-hidden"
              style={{
                background: 'var(--bg-primary)',
                color: 'var(--text-primary)',
                borderColor: 'rgb(var(--tw-border))',
              }}
              title={
                user?.email
                  ? `${user.email} (${navUserRoles[0] || 'member'})`
                  : 'User Account'
              }
              aria-label="Open avatar menu"
            >
              {liveProfile.avatar_url ? (
                <img
                  src={liveProfile.avatar_url}
                  alt="User avatar"
                  className="h-full w-full object-cover"
                />
              ) : (
                getInitials(liveProfile.full_name ? { ...user, user_metadata: { ...user?.user_metadata, full_name: liveProfile.full_name } } : user)
              )}
            </button>

            {avatarOpen && (
              <div
                className="absolute top-9 right-0 w-64 border rounded-xl shadow-sm py-1.5 z-50 text-xs"
                style={{
                  background: 'var(--bg-surface)',
                  borderColor: 'rgb(var(--tw-border))',
                  color: 'var(--text-primary)',
                }}
              >
                <div
                  className="px-3.5 py-2.5 border-b rounded-t-xl"
                  style={{
                    background: 'var(--bg-secondary)',
                    borderColor: 'rgb(var(--tw-border))',
                  }}
                >
                  <p className="font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                    {liveProfile.full_name || user?.user_metadata?.full_name || user?.full_name || branding.name}
                  </p>
                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <p
                      className="text-xs font-mono truncate min-w-0"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {user?.email || 'Not signed in'}
                    </p>
                    {navUserRoles[0] && (
                      <span
                        className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold"
                        style={{
                          background: 'var(--accent-soft)',
                          color: 'var(--accent)',
                        }}
                      >
                        {navUserRoles[0]}
                      </span>
                    )}
                  </div>
                </div>
                <div className="py-1">
                  {avatarMenuItems.map((mi) => (
                    <button
                      key={mi.key}
                      type="button"
                      onClick={() => handleAvatarAction(mi.action)}
                      className="w-full text-left px-3.5 py-2 transition-colors flex items-center justify-between cursor-pointer font-medium hover:opacity-80"
                      style={{
                        color:
                          mi.action === 'sign_out'
                            ? 'var(--text-muted)'
                            : 'var(--text-primary)',
                      }}
                    >
                      <span>{mi.label}</span>
                      {mi.action === 'open_settings' && (
                        <Settings className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                      )}
                      {mi.action === 'go_portal' && (
                        <ExternalLink className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                      )}
                      {mi.action === 'sign_out' && (
                        <LogOut className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* TIER 2 SUB-HEADER (40px, clean L2 domain tabs parity with SDP AppDashboardMasterPage) */}
      {!isSettingsRoute && (
        <header
          className="synolic-shell-header shrink-0 border-b flex items-center justify-between px-3 relative z-30 transition-colors"
          style={{
            height: 'var(--tier2-height, 40px)',
            background: 'var(--bg-surface)',
            borderColor: 'rgb(var(--tw-border))',
          }}
        >
          <nav className="synolic-shell-nav flex items-center gap-1 overflow-x-auto no-scrollbar">
            {isApplyRoute && applyWorkspaceSlug && (() => {
              const isOnWorkspaceHome = activeL1?.nav_key === 'hub_home';
              const hasOtherL2 = activeL2Items.some(
                (item) => item.nav_key !== 'app_home_portal' && item.label !== 'Home Workspace'
              );
              return (
                <>
                  <Link
                    to={`/apply/${applyWorkspaceSlug}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-semibold transition-all whitespace-nowrap"
                    style={
                      isOnWorkspaceHome
                        ? {
                            fontSize: 'var(--font-l2-size, 14px)',
                            color: 'var(--accent)',
                            background: 'var(--accent-soft)',
                            border: '1px solid color-mix(in srgb, var(--accent) 30%, transparent)',
                          }
                        : {
                            fontSize: 'var(--font-l2-size, 14px)',
                            color: 'var(--text-muted)',
                          }
                    }
                    title={activeWorkspaceName ? `Back to ${activeWorkspaceName} Home` : 'Back to Workspace Home'}
                  >
                    <Home className="w-3.5 h-3.5 shrink-0" />
                    <span>Home</span>
                  </Link>
                  {hasOtherL2 && (
                    <span
                      className="h-4 w-px mx-1 shrink-0"
                      style={{ background: 'var(--border)' }}
                      aria-hidden="true"
                    />
                  )}
                </>
              );
            })()}
            {activeL2Items
              .filter(
                (l2) =>
                  !(
                    isApplyRoute &&
                    applyWorkspaceSlug &&
                    (l2.nav_key === 'app_home_portal' || l2.label === 'Home Workspace')
                  )
              )
              .map((l2) => {
              const isActive = activeL2?.id === l2.id;
              const isHomePortalTab = l2.nav_key === 'app_home_portal' || l2.label === 'Home Workspace';
              const tabLabel = isHomePortalTab && activeWorkspaceName ? activeWorkspaceName : l2.label;
              const tabHref =
                isHomePortalTab && isApplyRoute && applyWorkspaceSlug
                  ? `/apply/${applyWorkspaceSlug}`
                  : scopeApplyHref(l2.href);
              return (
                <Link
                  key={l2.id}
                  to={tabHref}
                  className="px-3 py-1 rounded-md font-semibold transition-all whitespace-nowrap"
                  style={
                    isActive
                      ? {
                          fontSize: 'var(--font-l2-size, 14px)',
                          color: 'var(--accent)',
                          background: 'var(--accent-soft)',
                          border: '1px solid color-mix(in srgb, var(--accent) 30%, transparent)',
                        }
                      : {
                          fontSize: 'var(--font-l2-size, 14px)',
                          color: 'var(--text-muted)',
                        }
                  }
                >
                  {tabLabel}
                </Link>
              );
            })}
          </nav>
        </header>
      )}

      {/* BODY: L3 Dark Rail (or Settings Left Rail Substitution) + L4 Filter Pane + Office-Flush Center Canvas + Optional Right Pane */}
      <div
        className={`flex-1 min-h-0 flex overflow-hidden transition-[padding] duration-200 ${
          footerVisible ? 'pb-10' : 'pb-1.5'
        }`}
      >
        {/* COLUMN 1: DARK LEFT RAIL */}
        {l3Collapsed ? (
          <button
            type="button"
            onClick={toggleL3}
            className="synolic-shell-aside nav-dark-surface w-8 shrink-0 border-r flex flex-col items-center justify-center gap-2 cursor-pointer transition-[width] duration-150 select-none"
            style={{
              borderColor: 'color-mix(in srgb, currentColor 12%, transparent)',
            }}
            title={`Expand ${isSettingsRoute ? activeSettingsBladeMeta?.label || 'Settings' : activeL3?.label || (activeL2?.nav_key === 'app_home_portal' && activeWorkspaceName ? activeWorkspaceName : activeL2?.label) || activeL1?.label || 'Workspace'}`}
            aria-label="Expand navigation rail"
          >
            <PanelLeftOpen className="w-3.5 h-3.5 shrink-0" />
            <span
              className="font-sans font-medium leading-none tracking-normal whitespace-nowrap"
              style={{
                fontFamily: 'var(--font-sans)',
                fontSize: 'var(--font-l4-size, 12px)',
                fontWeight: 500,
                writingMode: 'vertical-rl',
                transform: 'rotate(180deg)',
              }}
            >
              {isSettingsRoute
                ? activeSettingsBladeMeta?.label || 'Settings'
                : activeL3?.label || (activeL2?.nav_key === 'app_home_portal' && activeWorkspaceName ? activeWorkspaceName : activeL2?.label) || activeL1?.label || 'Workspace'}
            </span>
          </button>
        ) : (
        <aside
          className="synolic-shell-aside nav-dark-surface shrink-0 border-r flex flex-col overflow-y-auto"
          style={{ width: l3Width }}
        >
          <div
            className="h-9 px-2 border-b flex items-center justify-between shrink-0"
            style={{ borderColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}
          >
            {!l3Collapsed && (
              <span className="px-1 font-semibold truncate" style={{ fontSize: 'var(--font-l3-size, 13px)' }}>
                {isSettingsRoute
                  ? 'Settings'
                  : activeL3Items.length === 0 && activeL2Items.length > 0
                    ? activeL1?.label || 'Workspace'
                    : (activeL2?.nav_key === 'app_home_portal' && activeWorkspaceName ? activeWorkspaceName : activeL2?.label) ||
                      activeWorkspaceName ||
                      activeL1?.label ||
                      'Workspace'}
              </span>
            )}
            <button
              type="button"
              onClick={toggleL3}
              className="p-1 rounded cursor-pointer hover:opacity-80"
              title={l3Collapsed ? 'Expand navigation rail' : 'Collapse navigation rail'}
              aria-label={l3Collapsed ? 'Expand navigation rail' : 'Collapse navigation rail'}
            >
              {l3Collapsed ? (
                <PanelLeftOpen className="w-3.5 h-3.5" />
              ) : (
                <PanelLeftClose className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
          {isSettingsRoute ? (
            <>
              <div
                className="p-2 border-b"
                style={{ borderColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}
              >
                <Link
                  to="/collaboration"
                  className={`flex items-center gap-2 px-2 py-1.5 rounded font-semibold ${
                    l3Collapsed ? 'justify-center' : ''
                  }`}
                  style={{
                    fontSize: 'var(--font-l3-size, 13px)',
                    color: 'color-mix(in srgb, currentColor 82%, transparent)',
                  }}
                  title="Back to Workspace"
                >
                  <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                  {!l3Collapsed && <span className="truncate">Back to Workspace</span>}
                </Link>
              </div>

              {!l3Collapsed && (
                <div
                  className="px-3 pt-2.5 pb-1 font-semibold"
                  style={{
                    fontSize: 'var(--font-meta-size, 10px)',
                    color: 'color-mix(in srgb, currentColor 60%, transparent)',
                  }}
                >
                  Settings Blades
                </div>
              )}

              <div className="p-2 space-y-3 flex-1 overflow-y-auto">
                {settingsCategories.map((cat) => (
                  <div key={cat.key} className="space-y-0.5">
                    {!l3Collapsed && (
                      <div
                        className="px-2 py-0.5 font-semibold"
                        style={{
                          fontSize: 'var(--font-meta-size, 10px)',
                          color: 'color-mix(in srgb, currentColor 60%, transparent)',
                        }}
                      >
                        {cat.label}
                      </div>
                    )}
                    {cat.items.map((blade) => {
                      const BladeIcon = SETTINGS_BLADE_ICONS[blade.key] || SlidersHorizontal;
                      const isActive = blade.key === activeSettingsBladeMeta.key;
                      const defaultFilterSlug = blade.filters?.[0]?.slug || 'all';
                      return (
                        <Link
                          key={blade.key}
                          to={`/settings/${blade.key}/${defaultFilterSlug}`}
                          className={`flex items-center gap-2 px-2 py-1.5 rounded font-medium ${
                            l3Collapsed ? 'justify-center' : ''
                          }`}
                          style={
                            isActive
                              ? {
                                  fontSize: 'var(--font-l3-size, 13px)',
                                  background: 'var(--accent-soft)',
                                  color: 'var(--accent)',
                                }
                              : {
                                  fontSize: 'var(--font-l3-size, 13px)',
                                  color: 'color-mix(in srgb, currentColor 82%, transparent)',
                                }
                          }
                          title={l3Collapsed ? blade.label : undefined}
                        >
                          <BladeIcon className="w-3.5 h-3.5 shrink-0" />
                          {!l3Collapsed && <span className="truncate">{blade.label}</span>}
                        </Link>
                      );
                    })}
                  </div>
                ))}
              </div>
            </>
          ) : activeL1?.nav_key === 'hub_home' ? (
            <HomeL3Rail
              l3Collapsed={l3Collapsed}
              onToggleL3={toggleL3}
              navItems={navItems}
              activeWorkspace={activeWorkspaceSlug}
              effectiveRoles={navUserRoles}
              workspaceTargetRole={workspaceTargetRole}
            />
          ) : (
            <>
              <div className="p-2 space-y-1 flex-1">
                {filteredL3Rail.length === 0 && !l3Collapsed ? (
                  <div
                    className="px-2 py-1.5"
                    style={{
                      fontSize: 'var(--font-l3-size, 13px)',
                      color: 'color-mix(in srgb, currentColor 55%, transparent)',
                    }}
                  >
                    No items in this section.
                  </div>
                ) : (
                  filteredL3Rail.map((item) => {
                    const isActive = activeL3?.id === item.id || activeL2?.id === item.id;
                    return (
                      <Link
                        key={item.id}
                        to={scopeApplyHref(item.href)}
                        className={`flex items-center gap-2 px-2 py-1.5 rounded font-medium ${
                          l3Collapsed ? 'justify-center' : ''
                        }`}
                        style={
                          isActive
                            ? {
                                fontSize: 'var(--font-l3-size, 13px)',
                                background: 'var(--accent-soft)',
                                color: 'var(--accent)',
                              }
                            : {
                                fontSize: 'var(--font-l3-size, 13px)',
                                color: 'color-mix(in srgb, currentColor 82%, transparent)',
                              }
                        }
                        title={l3Collapsed ? item.label : undefined}
                      >
                        <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                        {!l3Collapsed && <span className="truncate">{item.label}</span>}
                      </Link>
                    );
                  })
                )}
              </div>

              <div
                className="p-2 border-t"
                style={{ borderColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}
              >
                <Link
                  to="/settings/profile/account-info"
                  className={`flex items-center gap-2 px-2 py-1.5 rounded ${
                    l3Collapsed ? 'justify-center' : ''
                  }`}
                  style={
                    isSettingsRoute
                      ? {
                          fontSize: 'var(--font-l3-size, 13px)',
                          background: 'var(--accent-soft)',
                          color: 'var(--accent)',
                        }
                      : {
                          fontSize: 'var(--font-l3-size, 13px)',
                          color: 'color-mix(in srgb, currentColor 62%, transparent)',
                        }
                  }
                  title="Settings"
                >
                  <Settings className="w-3.5 h-3.5 shrink-0" />
                  {!l3Collapsed && <span className="truncate">Settings</span>}
                </Link>
              </div>
            </>
          )}

          {/* Persistent Left-Rail Footer: always displays Invite Others + Logout at the bottom */}
          <div
            className="p-2 border-t space-y-1 shrink-0"
            style={{ borderColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}
          >
            <button
              type="button"
              onClick={() => navigate('/settings/profile/account-info')}
              className={`w-full flex items-center gap-2 px-2 py-1.5 rounded font-medium cursor-pointer hover:opacity-90 ${
                l3Collapsed ? 'justify-center' : ''
              }`}
              style={{
                fontSize: 'var(--font-l3-size, 13px)',
                color: 'color-mix(in srgb, currentColor 82%, transparent)',
              }}
              title="Invite Others"
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              {!l3Collapsed && <span className="truncate">Invite Others</span>}
            </button>
            <button
              type="button"
              onClick={() => void handleAvatarAction('sign_out')}
              className={`w-full flex items-center gap-2 px-2 py-1.5 rounded font-medium cursor-pointer hover:opacity-90 ${
                l3Collapsed ? 'justify-center' : ''
              }`}
              style={{
                fontSize: 'var(--font-l3-size, 13px)',
                color: 'color-mix(in srgb, currentColor 70%, transparent)',
              }}
              title="Logout"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              {!l3Collapsed && <span className="truncate">Logout</span>}
            </button>
          </div>
        </aside>
        )}
        {!l3Collapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize left navigation rail"
            title="Drag to resize left menu (double-click to reset)"
            onMouseDown={(e) => startPaneResize('l3', e)}
            onDoubleClick={() => {
              setL3Width(210);
              try { localStorage.setItem('synolic_cbdc_l3_width', '210'); } catch {}
            }}
            className="w-1 shrink-0 cursor-col-resize transition-colors"
            style={{
              background: resizingPane === 'l3' ? 'var(--accent)' : 'var(--border)',
            }}
          />
        )}

        {/* COLUMN 2: L4 VERTICAL FILTER PANE */}
        {l4Collapsed ? (
          <button
            type="button"
            onClick={toggleL4}
            className="w-8 shrink-0 border-r flex flex-col items-center justify-center gap-2 cursor-pointer transition-[width] duration-150 select-none"
            style={{
              background: 'var(--bg-secondary)',
              borderColor: 'var(--border)',
              color: 'var(--text-muted)',
            }}
            title={`Expand ${collapsedL4Label}`}
          >
            <PanelLeftOpen className="w-3.5 h-3.5 shrink-0" />
            <span
              className="font-sans font-medium leading-none tracking-normal whitespace-nowrap"
              style={{
                fontFamily: 'var(--font-sans)',
                fontSize: 'var(--font-l4-size, 12px)',
                fontWeight: 500,
                writingMode: 'vertical-rl',
                transform: 'rotate(180deg)',
              }}
            >
              {collapsedL4Label}
            </span>
          </button>
        ) : (
          <>
            <aside
              className="synolic-shell-aside shrink-0 flex flex-col overflow-y-auto"
              style={{ width: l4Width, background: 'var(--bg-secondary)' }}
            >
              <div
                className="h-9 px-3 border-b flex items-center justify-between shrink-0"
                style={{ borderColor: 'var(--border)' }}
              >
                <span
                  className="font-semibold truncate"
                  style={{ fontSize: 'var(--font-l4-size, 12px)' }}
                >
                  {isSettingsRoute ? activeSettingsBladeMeta.label : activeL3?.label || activeL2?.label || 'Filters'}
                </span>
                <button
                  type="button"
                  onClick={toggleL4}
                  className="p-1 rounded cursor-pointer hover:opacity-80"
                  style={{ color: 'var(--text-muted)' }}
                  title="Collapse Filters pane"
                >
                  <PanelLeftClose className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-2 space-y-2 flex-1">
                {isSettingsRoute ? (
                  <div className="space-y-1">
                    {(activeSettingsBladeMeta.filters || []).map((f, idx) => {
                      const isSelected = activeSettingsFilterSlug
                        ? activeSettingsFilterSlug === f.slug
                        : idx === 0;
                      return (
                        <Link
                          key={f.slug}
                          to={`/settings/${activeSettingsBladeMeta.key}/${f.slug}`}
                          onClick={() => setLastClickedL4Label(f.label)}
                          className="block px-2.5 py-1.5 rounded truncate"
                          style={
                            isSelected
                              ? {
                                  fontSize: 'var(--font-l4-size, 12px)',
                                  background: 'var(--accent-soft)',
                                  color: 'var(--accent)',
                                  fontWeight: 600,
                                }
                              : {
                                  fontSize: 'var(--font-l4-size, 12px)',
                                  color: 'var(--text-secondary)',
                                }
                          }
                        >
                          {f.label}
                        </Link>
                      );
                    })}
                  </div>
                ) : activeL4Items.length === 0 ? (
                  <div
                    className="px-2 py-2"
                    style={{
                      fontSize: 'var(--font-l4-size, 12px)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    No contextual filters configured for this section.
                  </div>
                ) : (
                  <div className="space-y-1">
                    {(() => {
                      const currentSearchParams = new URLSearchParams(location.search || '');
                      const matchesItemHref = (href) => {
                        if (!href) return false;
                        if (href.includes('?')) {
                          if (fullPath === href) return true;
                          const [, rawQs] = href.split('?');
                          const targetParams = new URLSearchParams(rawQs);
                          const entries = Array.from(targetParams.entries());
                          return (
                            entries.length > 0 &&
                            entries.every(([k, v]) => currentSearchParams.get(k) === v)
                          );
                        }
                        return normalizePath(location.pathname) === normalizePath(href);
                      };
                      const hasExactMatch = activeL4Items.some((item) => matchesItemHref(scopeApplyHref(item.href)));
                      let lastGroup = null;
                      return activeL4Items.map((f, idx) => {
                        const scopedHref = scopeApplyHref(f.href);
                        const isMatched = matchesItemHref(scopedHref);
                        const isExact = isMatched || (!hasExactMatch && idx === 0);
                        const count = getL4ItemCount(f);
                        const group = f.data?.group || null;
                        const showGroupHeader = Boolean(group && group !== lastGroup);
                        if (group) lastGroup = group;
                        return (
                          <React.Fragment key={f.id}>
                            {showGroupHeader && (
                              <div
                                className={`px-2.5 pb-0.5 font-semibold uppercase tracking-wider ${idx === 0 ? 'pt-0.5' : 'pt-2.5'}`}
                                style={{
                                  fontSize: 'var(--font-meta-size, 10px)',
                                  color: 'var(--text-muted)',
                                }}
                              >
                                {group}
                              </div>
                            )}
                            <Link
                              to={scopedHref}
                              onClick={() => {
                                setLastClickedL4Label(
                                  typeof count === 'number' && !String(f.label || '').endsWith(String(count))
                                    ? `${f.label} ${count.toLocaleString()}`
                                    : String(f.label || '')
                                );
                              }}
                              className="flex items-center gap-2 px-2.5 py-1.5 rounded transition-colors"
                              style={
                                isExact
                                  ? {
                                      fontSize: 'var(--font-l4-size, 12px)',
                                      background: 'var(--accent-soft)',
                                      color: 'var(--accent)',
                                      fontWeight: 600,
                                    }
                                  : {
                                      fontSize: 'var(--font-l4-size, 12px)',
                                      color: 'var(--text-secondary)',
                                    }
                              }
                            >
                              {(() => {
                                const L4Icon = f.icon ? L4_ICONS[String(f.icon).toLowerCase()] : null;
                                return L4Icon ? (
                                  <L4Icon className="w-3.5 h-3.5 shrink-0 opacity-75" />
                                ) : null;
                              })()}
                              <span className="truncate flex-1 min-w-0">{f.label}</span>
                              {typeof count === 'number' && (
                                <span
                                  className="shrink-0 text-[11px] font-mono px-1.5 py-0.5 rounded-full leading-none"
                                  style={
                                    isExact
                                      ? {
                                          background: 'color-mix(in srgb, var(--accent) 18%, transparent)',
                                          color: 'var(--accent)',
                                        }
                                      : {
                                          background: 'color-mix(in srgb, currentColor 8%, transparent)',
                                          color: 'var(--text-muted)',
                                        }
                                  }
                                >
                                  {count.toLocaleString()}
                                </span>
                              )}
                            </Link>
                          </React.Fragment>
                        );
                      });
                    })()}
                  </div>
                )}
              </div>

              {isAdminCaller && (
                <div className="p-2 border-t" style={{ borderColor: 'var(--border)' }}>
                  <Link
                    to="/settings/navigation/all"
                    className="block px-2 py-1 rounded hover:opacity-80"
                    style={{
                      fontSize: 'var(--font-l4-size, 12px)',
                      color: 'var(--accent)',
                    }}
                  >
                    Manage L1–L4 Tree
                  </Link>
                </div>
              )}
            </aside>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize filter pane"
              title="Drag to resize filter pane (double-click to reset)"
              onMouseDown={(e) => startPaneResize('l4', e)}
              onDoubleClick={() => {
                setL4Width(208);
                try { localStorage.setItem('synolic_cbdc_l4_width', '208'); } catch {}
              }}
              className="w-1 shrink-0 cursor-col-resize transition-colors"
              style={{
                background: resizingPane === 'l4' ? 'var(--accent)' : 'var(--border)',
              }}
            />
          </>
        )}

        {/* OFFICE-FLUSH CENTER CANVAS */}
        <main
          className={`flex-1 min-w-0 min-h-0 flex flex-col overflow-auto rounded-none border-0 ${
            resizingPane ? 'pointer-events-none select-none' : ''
          }`}
          style={{ background: 'var(--bg-primary)' }}
        >
          <Outlet />
        </main>

        {/* DEDICATED RIGHT ASSISTANT PANE (Policy shell.right_pane_canonical_tabs) */}
        {rightOpen ? (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize right assistant pane"
              title="Drag to resize assistant pane (double-click to reset)"
              onMouseDown={(e) => startPaneResize('right', e)}
              onDoubleClick={() => {
                setRightWidth(380);
                try { localStorage.setItem('synolic_cbdc_right_width', '380'); } catch {}
              }}
              className="w-1 shrink-0 cursor-col-resize transition-colors"
              style={{
                background: resizingPane === 'right' ? 'var(--accent)' : 'var(--border)',
              }}
            />
            <VidurRightPane
              workspaceId={activeWorkspaceSlug || workspaceId}
              botName={activeBotName}
              onBotNameChange={(nextName) => {
                if (nextName && !isRecruiterWorkspace) setActiveBotName(nextName);
              }}
              onMutationsApplied={(mutations) => {
                if (Array.isArray(mutations) && mutations.length > 0) {
                  void loadPrimitives();
                  if (mutations.some((m) => m.entity_type === 'theme_config')) {
                    void appearance.refresh?.();
                  }
                }
              }}
              width={rightWidth}
              isRecruiterWorkspace={isRecruiterWorkspace}
              isApplyRoute={isApplyRoute}
              roleSlug={applyWorkspaceSlug || ''}
              roleContextLabel={activeWorkspaceName}
              getAuthToken={() => session?.access_token ?? null}
              onNavigate={(href) => navigate(href)}
              onClose={() => setRightOpen(false)}
            />
          </>
        ) : (
          <button
            type="button"
            onClick={() => setRightOpen(true)}
            title={isApplyRoute ? 'Expand Recruiter Assistant' : `Expand ${activeBotName}`}
            aria-label={isApplyRoute ? 'Expand Recruiter Assistant' : `Expand ${activeBotName}`}
            className="w-9 h-full shrink-0 border-l flex flex-col items-center py-3 gap-3 cursor-pointer hover:opacity-90 transition-opacity"
            style={{
              background: 'var(--bg-secondary)',
              borderColor: 'var(--border)',
              color: 'var(--text-muted)',
            }}
          >
            <PanelRightOpen className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
            <span
              className="text-[11px] font-medium tracking-normal whitespace-nowrap"
              style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
            >
              {isApplyRoute ? 'Recruiter Assistant' : activeBotName}
            </span>
          </button>
        )}
      </div>

      {/* 40px FOOTER STATUS BAR (Policy shell.footer_status_bar: canonical ShellFooterStatusBar from synolic.core/blueprints) */}
      <ShellFooterStatusBar
        serviceOnline={!navLoading}
        serviceStatusText={navLoading ? 'Hydrating primitives...' : 'Online'}
        footerBrand={appearance.config.brand.footerBrand || '© 2026 CloudBaud.com'}
        onVisibilityChange={setFooterVisible}
        leftExtra={
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-medium truncate text-brand-text">{branding.domain}</span>
            {navUserRoles.length > 0 && (
              <span
                className="px-1.5 py-0.5 rounded font-mono truncate"
                style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {navUserRoles.join(', ')}
              </span>
            )}
            <span className="truncate">
              {navLoading
                ? 'Hydrating primitives from Spoke...'
                : `${navItems.length.toLocaleString()} nav primitives synced (saas.entities)`}
            </span>
          </div>
        }
        rightExtra={<span>{ensureTimeZoneSuffix(lastSyncedLabel)}</span>}
      />
    </div>
  );
}
