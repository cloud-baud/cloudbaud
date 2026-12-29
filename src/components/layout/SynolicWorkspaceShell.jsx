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
  GripVertical,
  Home,
  Inbox,
  IndianRupee,
  Key,
  LayoutDashboard,
  LogOut,
  Mail,
  MailOpen,
  Maximize2,
  Menu,
  MessageSquare,
  MessagesSquare,
  Minimize2,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Presentation,
  Send,
  Settings,
  ShieldAlert,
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
  AvatarViewAsSection,
  BrandLogo,
  DEFAULT_MOBILE_SHELL_SPEC,
  MOBILE_SHELL_SCREEN_SLUG,
  MobileBottomActionBar,
  RecruiterChatWidget,
  ShellFooterStatusBar,
  SynolicChatPanel,
  applyThemeToDocument,
  buildMobileBottomActionsFromNav,
  computeDropPlacement,
  endNavDrag,
  mergeThemeConfig,
  readNavDragFromDrop,
  resolveDefaultBotName,
  resolveEffectiveBotName,
  resolveMobileShellSpec,
  shouldShowHomeInL1Tabs,
  startNavDrag,
  useAppearance,
  wasRecentlyDragged,
} from 'synolic.core/blueprints';
import { toast } from 'sonner';
import { ensureTimeZoneSuffix } from 'synolic.core/footer';
import { GlobalSearchBox } from 'synolic.core/search';
import CloudBaudLogo from '@/components/common/CloudBaudLogo';
import { useAuth } from '@/shared/contexts/AuthContext';
import { useCloudBaudViewAsCatalog } from '@/shared/hooks/useCloudBaudViewAsCatalog';
import {
  BACKLOG_EPICS_UPDATED_EVENT,
  DEFAULT_TOPBAR_SEARCH_SPEC,
  L4_COUNTS_EVENT,
  NAV_UPDATED_EVENT,
  TIER2_L2_BAR_SCREEN_SLUG,
  TOPBAR_BRAND_SCREEN_SLUG,
  WSR_LIST_UPDATED_EVENT,
  applyReorderedRanksToNavList,
  computeReorderedL2Groups,
  computeReorderedSiblings,
  detectWorkspaceFromPath,
  extractTier2L2BarSpec,
  extractTopbarSearchSpec,
  notifyNavUpdated,
  readAggregatedBacklog,
  readAppBranding,
  readAvatarMenuPolicy,
  readEntities,
  readNavContext,
  reorderNavItems,
  saveUserNavPrefs,
} from '@/shared/lib/synolicPrimitives';
import { buildBacklogEpicCatalog } from '@/shared/lib/backlogEpics';
import OllamaChatPanel from '@/workspace/collaboration/OllamaChatPanel';
import WorkspaceChat from '@/workspace/collaboration/WorkspaceChat';
import ScAdvisorChatPanel from '@/workspace/education/ScAdvisorChatPanel';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';
import { getViewAsHeaders } from '@/shared/lib/viewAs';
import {
  enforceMonotonicMenuCssVars,
  hasInvertedMenuFontSizes,
  sanitizeThemeConfig,
} from '@/shared/lib/sanitizeMenuTypography';
import {
  buildEmbeddedAppRoute,
  normalizeExternalAppUrl,
  resolveEmbeddedAppForNavNode,
} from '@/shared/lib/embeddedApps';
import HomeL3Rail from './HomeL3Rail';
import CloudBaudWorkspaceSwitcher from './WorkspaceSwitcher';
import WorkspaceShareModal from './WorkspaceShareModal';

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
  'building-2': Building2,
  boxes: Boxes,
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

const ADMIN_ONLY_BLADES = new Set([
  'company',
  'theme',
  'navigation',
  'storage',
  'channels',
  'primitives',
  'env',
  'llm',
  'cli',
]);
const ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'sys_admin', 'sysadmin']);
const FINANCE_DOMAIN_ROLES = new Set(['spouse_cofiler', 'cpa_external', 'accountant', 'finance_admin', 'cfo']);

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
          { label: 'Login Activity', slug: 'login-activity', appOwnerOrAdminOnly: true },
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
          { label: 'Appearance & Messaging', slug: 'appearance' },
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

const EngagementTimelineMiniPane = ({ workspaceSlug, getAuthToken }) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(Boolean(workspaceSlug));
  const [error, setError] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    const onUpdated = (e) => {
      const targetWs = String(e?.detail?.workspace || '').trim().toLowerCase();
      if (targetWs && targetWs !== String(workspaceSlug || '').trim().toLowerCase()) return;
      setReloadNonce((n) => n + 1);
    };
    window.addEventListener('synolic:workspace-timeline-updated', onUpdated);
    return () => window.removeEventListener('synolic:workspace-timeline-updated', onUpdated);
  }, [workspaceSlug]);

  useEffect(() => {
    setData(null);
    setError('');
    if (!workspaceSlug) {
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const token = typeof getAuthToken === 'function' ? await getAuthToken() : null;
        const headers = {
          'X-Synolic-Workspace': workspaceSlug,
          ...getViewAsHeaders(),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        };
        const res = await fetch(
          `/api/entities?kind=workspace_timeline&workspace=${encodeURIComponent(workspaceSlug)}`,
          { headers, credentials: 'omit', cache: 'no-store' }
        );
        const payload = res.ok ? await res.json().catch(() => null) : null;
        if (cancelled) return;
        if (
          payload?.ok &&
          String(payload.workspace || '').trim().toLowerCase() === String(workspaceSlug).trim().toLowerCase()
        ) {
          setData({
            milestones: Array.isArray(payload.milestones) ? payload.milestones : [],
            contacts: Array.isArray(payload.contacts) ? payload.contacts : [],
            activities: Array.isArray(payload.activities) ? payload.activities : [],
          });
        } else {
          setData(null);
          setError('Unable to load workspace timeline.');
        }
      } catch {
        if (!cancelled) {
          setData(null);
          setError('Unable to load workspace timeline.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [workspaceSlug, reloadNonce, getAuthToken]);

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

  if (!workspaceSlug) {
    return (
      <div className="p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
        Select a workspace to view its timeline.
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
        Loading engagement timeline...
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
        {error}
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
  activeWorkspaceSlug = '',
  botName = resolveDefaultBotName('cloudbaud', { domain: 'cloudbaud.com' }),
  workspaceBotOverride = '',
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

  const effectiveRoleSlug = roleSlug || (isRecruiterWorkspace ? activeWorkspaceSlug : '');
  const timelineWorkspaceSlug = effectiveRoleSlug || activeWorkspaceSlug || '';
  const isScEducationWorkspace =
    activeWorkspaceSlug === 'sc-cont-education' || activeWorkspaceSlug === 'sc-bootcamp';
  const recruiterEndpoint = effectiveRoleSlug
    ? `/api/ai/recruiter-chat?roleSlug=${encodeURIComponent(effectiveRoleSlug)}`
    : '/api/ai/recruiter-chat';

  useEffect(() => {
    if (activeTab === 'timeline' && !timelineWorkspaceSlug) {
      setActiveTab('bot');
    }
  }, [activeTab, timelineWorkspaceSlug]);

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
            className="px-2.5 py-1 rounded font-medium flex items-center gap-1.5 cursor-pointer"
            style={
              activeTab === 'bot'
                ? { fontSize: 'var(--font-l4-size, 12px)', fontWeight: 600, background: 'var(--accent-soft)', color: 'var(--accent)' }
                : { fontSize: 'var(--font-l4-size, 12px)', color: 'var(--text-muted)' }
            }
          >
            <Bot className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{botName}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('team')}
            className="px-2.5 py-1 rounded font-medium flex items-center gap-1.5 cursor-pointer"
            style={
              activeTab === 'team'
                ? { fontSize: 'var(--font-l4-size, 12px)', fontWeight: 600, background: 'var(--accent-soft)', color: 'var(--accent)' }
                : { fontSize: 'var(--font-l4-size, 12px)', color: 'var(--text-muted)' }
            }
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
            <span>Team Chat</span>
          </button>
          {timelineWorkspaceSlug && (
            <button
              type="button"
              onClick={() => setActiveTab('timeline')}
              className="px-2.5 py-1 rounded font-medium flex items-center gap-1.5 cursor-pointer"
              style={
                activeTab === 'timeline'
                  ? { fontSize: 'var(--font-l4-size, 12px)', fontWeight: 600, background: 'var(--accent-soft)', color: 'var(--accent)' }
                  : { fontSize: 'var(--font-l4-size, 12px)', color: 'var(--text-muted)' }
              }
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>Timeline</span>
            </button>
          )}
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
          ) : isScEducationWorkspace ? (
            <ScAdvisorChatPanel
              workspaceSlug={activeWorkspaceSlug}
              title={workspaceBotOverride || botName || 'Advisor'}
              contextLabel={roleContextLabel || 'SC Cont Education'}
              getAuthToken={getAuthToken}
              onBotNameChange={onBotNameChange}
              onOpenTeamChat={() => setActiveTab('team')}
            />
          ) : (
            <SynolicChatPanel
              appSlug="cloudbaud"
              domain="cloudbaud.com"
              title={workspaceBotOverride || undefined}
              contextLabel={roleContextLabel || workspaceId}
              apiEndpoint={
                activeWorkspaceSlug
                  ? `/api/ai/chat?workspace=${encodeURIComponent(activeWorkspaceSlug)}`
                  : '/api/ai/chat'
              }
              getAuthToken={getAuthToken}
              onBotNameChange={onBotNameChange}
              onMutationsApplied={onMutationsApplied}
            />
          )
        ) : activeTab === 'timeline' ? (
          <EngagementTimelineMiniPane
            key={timelineWorkspaceSlug || 'no-workspace'}
            workspaceSlug={timelineWorkspaceSlug}
            getAuthToken={getAuthToken}
          />
        ) : (
          <WorkspaceChat
            workspaceId={workspaceId}
            botName={workspaceBotOverride || botName || 'Advisor'}
            getAuthToken={getAuthToken}
            className="h-full"
          />
        )}
      </div>
    </div>
  );
};

function safeStorageGet(key) {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export default function SynolicWorkspaceShell() {
  const { user, session, loading: authLoading, viewAs, stopViewAs, signOut } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const appearance = useAppearance();
  const location = useLocation();
  const navigate = useNavigate();
  const params = useParams();
  const workspaceId = params.workspaceId || params.id || location.pathname.split('/')[2] || 'general';

  useEffect(() => {
    const typography = appearance?.config?.typography;
    if (!typography) return;
    if (hasInvertedMenuFontSizes(typography)) {
      appearance.updateConfig((prev) => sanitizeThemeConfig(prev));
    }
    enforceMonotonicMenuCssVars(typography);
  }, [appearance?.config?.typography]);

  const [navItems, setNavItems] = useState([]);
  const navItemsRef = useRef(navItems);
  navItemsRef.current = navItems;
  const [navUserRoles, setNavUserRoles] = useState([]);
  const [navRealRoles, setNavRealRoles] = useState([]);
  const [navMeta, setNavMeta] = useState({ navMode: 'inherit', navAppSlug: null, targetDomain: null });
  const [workspaceTargetRole, setWorkspaceTargetRole] = useState(null);
  const [navLoading, setNavLoading] = useState(true);
  const [navAccessDenied, setNavAccessDenied] = useState(null);
  const dragMetaRef = useRef(null);
  const userNavOverridesRef = useRef({});
  const [draggingNavId, setDraggingNavId] = useState(null);
  const [dropTargetNav, setDropTargetNav] = useState(null);
  const l2HeaderRef = useRef(null);
  const l2NavRef = useRef(null);
  const l2RightZoneRef = useRef(null);
  const l2TabRefs = useRef(new Map());
  const l2DragSessionRef = useRef(null);
  const l2JustDraggedAtRef = useRef(0);
  const [l2DragListening, setL2DragListening] = useState(false);
  const [l2PointerDrag, setL2PointerDrag] = useState(null);
  const [lastSyncedLabel, setLastSyncedLabel] = useState(() => formatTimeWithZone());
  const [avatarMenuItems, setAvatarMenuItems] = useState([]);
  const [branding, setBranding] = useState({ name: 'CloudBaud', domain: 'cloudbaud.com' });
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [presentationMode, setPresentationMode] = useState(false);
  const [presentHudVisible, setPresentHudVisible] = useState(true);
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState(false);
  const presentHudTimerRef = useRef(null);
  const claimedInvitesRef = useRef(new Set());

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setPresentationMode((v) => !v);
        return;
      }
      if (e.key === 'Escape' && presentationMode && !e.defaultPrevented) {
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return;
        setPresentationMode(false);
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
      }
    };
    const onFsChange = () => {
      setIsBrowserFullscreen(Boolean(document.fullscreenElement));
    };
    const onCustomToggle = (e) => {
      const active = e?.detail?.active;
      setPresentationMode((prev) => (typeof active === 'boolean' ? active : !prev));
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('synolic:presentation_mode', onCustomToggle);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('synolic:presentation_mode', onCustomToggle);
    };
  }, [presentationMode]);

  useEffect(() => {
    if (!presentationMode || typeof window === 'undefined') {
      if (presentHudTimerRef.current) clearTimeout(presentHudTimerRef.current);
      setPresentHudVisible(true);
      return undefined;
    }
    const wakeHud = () => {
      setPresentHudVisible(true);
      if (presentHudTimerRef.current) clearTimeout(presentHudTimerRef.current);
      presentHudTimerRef.current = setTimeout(() => setPresentHudVisible(false), 2500);
    };
    wakeHud();
    window.addEventListener('mousemove', wakeHud);
    return () => {
      window.removeEventListener('mousemove', wakeHud);
      if (presentHudTimerRef.current) clearTimeout(presentHudTimerRef.current);
    };
  }, [presentationMode]);
  const getScopedProfileCache = (uid) => ({
    avatar_url: uid ? safeStorageGet(`cbdc_user_${uid}_avatar_url`) || null : null,
    full_name: uid ? safeStorageGet(`cbdc_user_${uid}_display_name`) || null : null,
    nickname: uid ? safeStorageGet(`cbdc_user_${uid}_nickname`) || null : null,
    pronouns: uid ? safeStorageGet(`cbdc_user_${uid}_pronouns`) || null : null,
  });
  const prevUserIdRef = useRef(user?.id || null);
  const [liveProfile, setLiveProfile] = useState(() => {
    const cached = getScopedProfileCache(user?.id);
    return {
      avatar_url: user?.id
        ? user?.user_metadata?.avatar_url || cached.avatar_url || null
        : null,
      full_name: user?.id
        ? user?.user_metadata?.display_name ||
          user?.user_metadata?.full_name ||
          user?.full_name ||
          cached.full_name ||
          null
        : null,
      nickname: user?.id
        ? user?.user_metadata?.nickname || cached.nickname || null
        : null,
      pronouns: user?.id
        ? user?.user_metadata?.pronouns || cached.pronouns || null
        : null,
    };
  });

  useEffect(() => {
    const uid = user?.id || null;
    if (!uid) {
      prevUserIdRef.current = null;
      setLiveProfile({ avatar_url: null, full_name: null, nickname: null, pronouns: null });
      return;
    }
    const metaName =
      user?.user_metadata?.display_name ||
      user?.user_metadata?.full_name ||
      user?.full_name ||
      null;
    const metaNickname = user?.user_metadata?.nickname ?? null;
    const metaPronouns = user?.user_metadata?.pronouns ?? null;
    if (uid !== prevUserIdRef.current) {
      prevUserIdRef.current = uid;
      const cached = getScopedProfileCache(uid);
      setLiveProfile({
        avatar_url: user?.user_metadata?.avatar_url || cached.avatar_url || null,
        full_name: metaName || cached.full_name || null,
        nickname: metaNickname || cached.nickname || null,
        pronouns: metaPronouns || cached.pronouns || null,
      });
      return;
    }
    setLiveProfile((prev) => ({
      avatar_url: user?.user_metadata?.avatar_url ?? prev.avatar_url,
      full_name: metaName || prev.full_name,
      nickname: metaNickname !== null ? metaNickname : prev.nickname,
      pronouns: metaPronouns !== null ? metaPronouns : prev.pronouns,
    }));
  }, [
    user?.id,
    user?.user_metadata?.avatar_url,
    user?.user_metadata?.display_name,
    user?.user_metadata?.full_name,
    user?.user_metadata?.nickname,
    user?.user_metadata?.pronouns,
    user?.full_name,
  ]);

  useEffect(() => {
    const uid = user?.id;
    if (!uid) return undefined;
    let active = true;
    listSpokeEntities('profile', { slug: `profile-${uid}`, limit: 1 })
      .then((rows) => {
        if (!active || !Array.isArray(rows) || !rows[0]) return;
        const row = rows[0];
        const spokeAvatar = user?.user_metadata?.avatar_url || row.avatar_url || null;
        const spokeNickname = 'nickname' in row ? row.nickname || null : undefined;
        const spokePronouns = 'pronouns' in row ? row.pronouns || null : undefined;
        setLiveProfile((prev) => ({
          ...prev,
          ...(spokeAvatar ? { avatar_url: spokeAvatar } : {}),
          ...(spokeNickname !== undefined ? { nickname: spokeNickname } : {}),
          ...(spokePronouns !== undefined ? { pronouns: spokePronouns } : {}),
        }));
        try {
          if (typeof window !== 'undefined') {
            if (spokeAvatar) localStorage.setItem(`cbdc_user_${uid}_avatar_url`, spokeAvatar);
            if (spokeNickname !== undefined) {
              if (spokeNickname) localStorage.setItem(`cbdc_user_${uid}_nickname`, spokeNickname);
              else localStorage.removeItem(`cbdc_user_${uid}_nickname`);
            }
            if (spokePronouns !== undefined) {
              if (spokePronouns) localStorage.setItem(`cbdc_user_${uid}_pronouns`, spokePronouns);
              else localStorage.removeItem(`cbdc_user_${uid}_pronouns`);
            }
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
        nickname: 'nickname' in detail ? detail.nickname : prev.nickname,
        pronouns: 'pronouns' in detail ? detail.pronouns : prev.pronouns,
      }));
    };
    window.addEventListener('synolic:profile_updated', onProfileUpdated);
    return () => window.removeEventListener('synolic:profile_updated', onProfileUpdated);
  }, []);

  const [viewAsProfile, setViewAsProfile] = useState(null);
  useEffect(() => {
    const isImpersonating = Boolean(viewAs?.role);
    const targetEmail = String(viewAs?.personEmail || '').trim().toLowerCase();
    if (!isImpersonating || !targetEmail) {
      setViewAsProfile(null);
      return undefined;
    }
    let active = true;
    setViewAsProfile({
      avatar_url: null,
      full_name: viewAs?.personName || null,
      nickname: null,
      pronouns: null,
      email: viewAs?.personEmail || null,
    });
    listSpokeEntities('profile', { limit: 50 })
      .then((rows) => {
        if (!active) return;
        const match = Array.isArray(rows)
          ? rows.find((r) => String(r?.email || '').trim().toLowerCase() === targetEmail)
          : null;
        if (match?.avatar_url) {
          setViewAsProfile({
            avatar_url: match.avatar_url,
            full_name: match.full_name || viewAs?.personName || null,
            nickname: match.nickname || null,
            pronouns: match.pronouns || null,
            email: match.email || viewAs?.personEmail || null,
          });
          return;
        }
        return listSpokeEntities('contact', { limit: 100 }).then((cRows) => {
          if (!active || !Array.isArray(cRows)) return;
          const cMatch = cRows.find(
            (r) => String(r?.email || '').trim().toLowerCase() === targetEmail
          );
          if (cMatch) {
            setViewAsProfile({
              avatar_url: cMatch.avatar_url || null,
              full_name: match?.full_name || cMatch.full_name || cMatch.name || viewAs?.personName || null,
              nickname: match?.nickname || null,
              pronouns: match?.pronouns || null,
              email: cMatch.email || viewAs?.personEmail || null,
            });
          }
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [viewAs?.role, viewAs?.personEmail, viewAs?.personName]);

  const isViewAsPreview = Boolean(viewAs?.role);
  const displayedAvatarUrl = isViewAsPreview ? viewAsProfile?.avatar_url || null : liveProfile.avatar_url;
  const displayedFullName = isViewAsPreview
    ? viewAsProfile?.full_name || viewAs?.personName || viewAs?.personEmail || viewAs?.role
    : liveProfile.full_name || user?.user_metadata?.full_name || user?.full_name || branding.name;
  const displayedNickname = isViewAsPreview ? viewAsProfile?.nickname || null : liveProfile.nickname;
  const displayedPronouns = isViewAsPreview ? viewAsProfile?.pronouns || null : liveProfile.pronouns;
  const displayedEmail = isViewAsPreview
    ? viewAsProfile?.email || viewAs?.personEmail || `Viewing as ${viewAs?.role}`
    : user?.email || 'Not signed in';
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

  const [mobileShellSpec, setMobileShellSpec] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem(`synolic_screen_${MOBILE_SHELL_SCREEN_SLUG}`);
        if (cached) return resolveMobileShellSpec({ screenEntity: JSON.parse(cached) });
      } catch {}
    }
    return DEFAULT_MOBILE_SHELL_SPEC;
  });

  const [tier2L2Spec, setTier2L2Spec] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem(`synolic_screen_${TIER2_L2_BAR_SCREEN_SLUG}`);
        if (cached) return extractTier2L2BarSpec(JSON.parse(cached));
      } catch {}
    }
    return extractTier2L2BarSpec(null);
  });

  const [isCompactViewport, setIsCompactViewport] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(`(max-width: ${mobileShellSpec.compactMaxWidthPx}px)`).matches
      : false
  );
  const [isLandscapeCompact, setIsLandscapeCompact] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(
          `(max-width: ${mobileShellSpec.compactMaxWidthPx}px) and (max-height: ${mobileShellSpec.landscapeMaxHeightPx}px)`
        ).matches
      : false
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const compactMql = window.matchMedia(`(max-width: ${mobileShellSpec.compactMaxWidthPx}px)`);
    const landscapeMql = window.matchMedia(
      `(max-width: ${mobileShellSpec.compactMaxWidthPx}px) and (max-height: ${mobileShellSpec.landscapeMaxHeightPx}px)`
    );
    const onCompactChange = (e) => setIsCompactViewport(e.matches);
    const onLandscapeChange = (e) => setIsLandscapeCompact(e.matches);
    setIsCompactViewport(compactMql.matches);
    setIsLandscapeCompact(landscapeMql.matches);
    if (compactMql.addEventListener) {
      compactMql.addEventListener('change', onCompactChange);
      landscapeMql.addEventListener('change', onLandscapeChange);
      return () => {
        compactMql.removeEventListener('change', onCompactChange);
        landscapeMql.removeEventListener('change', onLandscapeChange);
      };
    }
    compactMql.addListener(onCompactChange);
    landscapeMql.addListener(onLandscapeChange);
    return () => {
      compactMql.removeListener(onCompactChange);
      landscapeMql.removeListener(onLandscapeChange);
    };
  }, [mobileShellSpec.compactMaxWidthPx, mobileShellSpec.landscapeMaxHeightPx]);

  useEffect(() => {
    setMobileNavOpen(false);
    setMobileFilterOpen(false);
  }, [location.pathname, location.search]);

  const [l3Collapsed, setL3Collapsed] = useState(
    () => safeStorageGet(L3_COLLAPSED_KEY) === 'true'
  );
  const [l4Collapsed, setL4Collapsed] = useState(
    () => safeStorageGet(L4_COLLAPSED_KEY) === 'true'
  );
  const [rightOpen, setRightOpen] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.innerWidth >= 1024 &&
      window.location.pathname.startsWith('/apply/')
  );
  const readWidth = (key, fallback, min, max) => {
    const raw = Number(safeStorageGet(key));
    return Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : fallback;
  };
  const [l3Width, setL3Width] = useState(() => readWidth('synolic_cbdc_l3_width', 210, 160, 420));
  const [l4Width, setL4Width] = useState(() => readWidth('synolic_cbdc_l4_width', 208, 160, 420));
  const [rightWidth, setRightWidth] = useState(() => readWidth('synolic_cbdc_right_width', 380, 220, 560));
  const [resizingPane, setResizingPane] = useState(null); // null | 'l3' | 'l4' | 'right'
  const resizeOriginRef = useRef({ x: 0, width: 0 });
  const [footerVisible, setFooterVisible] = useState(false);

  const getAuthToken = useCallback(
    () => session?.access_token ?? null,
    [session?.access_token]
  );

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
  const isApplyRoute = location.pathname.startsWith('/apply/');
  const isFinanceRoute = /^\/collaboration\/(finance|synolic-in)(\/|$)/i.test(normalizePath(location.pathname));
  const effectiveViewAsWorkspace = activeWorkspaceSlug || (isFinanceRoute ? 'finance' : null);
  const viewAsCatalog = useCloudBaudViewAsCatalog({ activeWorkspaceSlug: effectiveViewAsWorkspace });

  useEffect(() => {
    if (avatarOpen && user?.id) {
      void viewAsCatalog.ensureLoaded();
    }
  }, [avatarOpen, user?.id, viewAsCatalog.ensureLoaded]);
  const navLoadedOnceRef = useRef(false);
  const navRequestSeqRef = useRef(0);

  useEffect(() => {
    setNavAccessDenied(null);
  }, [activeWorkspaceSlug]);

  const [workspaceBrandOverride, setWorkspaceBrandOverride] = useState(null);

  // Apply per-workspace theme override (if defined in saas.entities as workspace-theme-<slug>);
  // otherwise inherit the app's native theme without mutating global localStorage.
  useEffect(() => {
    let cancelled = false;
    const hexToRgbTuple = (hex) => {
      const clean = String(hex || '').replace('#', '');
      if (clean.length !== 6) return null;
      return `${parseInt(clean.slice(0, 2), 16)} ${parseInt(clean.slice(2, 4), 16)} ${parseInt(clean.slice(4, 6), 16)}`;
    };
    const applyTopbarOverrides = (overrides) => {
      if (typeof document === 'undefined' || !overrides || typeof overrides !== 'object') return;
      const root = document.documentElement;
      const map = [
        ['bgTopbar', '--bg-topbar', '--tw-bg-topbar'],
        ['bgTopbarElevated', '--bg-topbar-elevated', '--tw-bg-topbar-elevated'],
        ['textTopbar', '--text-topbar', '--tw-text-topbar'],
        ['textTopbarMuted', '--text-topbar-muted', '--tw-text-topbar-muted'],
        ['borderTopbar', '--border-topbar', '--tw-border-topbar'],
        ['borderTopbarStrong', '--border-topbar-strong', '--tw-border-topbar-strong'],
        ['accentTopbar', '--accent-topbar', null],
        ['accentTopbarFg', '--accent-topbar-fg', null],
        ['accentTopbarSoft', '--accent-topbar-soft', null],
      ];
      for (const [key, cssVar, twVar] of map) {
        if (overrides[key]) {
          root.style.setProperty(cssVar, overrides[key]);
          if (twVar) {
            const rgb = hexToRgbTuple(overrides[key]);
            if (rgb) root.style.setProperty(twVar, rgb);
          }
        }
      }
    };

    const restoreAppTheme = () => {
      setWorkspaceBrandOverride(null);
      if (appearance?.config) {
        applyThemeToDocument(appearance.config);
      }
    };

    if (!activeWorkspaceSlug || !session?.access_token) {
      restoreAppTheme();
      return undefined;
    }

    fetch(`/api/theme?workspace=${encodeURIComponent(activeWorkspaceSlug)}`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.ok && data.scope === 'workspace' && data.config) {
          const merged = mergeThemeConfig(sanitizeThemeConfig(data.config), appearance.config);
          applyThemeToDocument(merged);
          if (data.row?.data?.topbarOverrides) {
            applyTopbarOverrides(data.row.data.topbarOverrides);
          }
          setWorkspaceBrandOverride(data.row?.data?.brand || data.config?.brand || null);
        } else {
          restoreAppTheme();
        }
      })
      .catch(() => {
        if (!cancelled) restoreAppTheme();
      });

    return () => {
      cancelled = true;
      restoreAppTheme();
    };
  }, [activeWorkspaceSlug, session?.access_token, appearance?.config]);

  // Auto-claim all pending workspace invites for the signed-in user upon shell entry (even on /collaboration home)
  useEffect(() => {
    if (!user?.id || viewAs?.role || !session?.access_token) return;
    const claimKey = `${user.id}:__all__`;
    if (claimedInvitesRef.current.has(claimKey)) return;
    claimedInvitesRef.current.add(claimKey);

    fetch('/api/entities', {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        kind: 'workspace_invite_accept',
        claim_all: true,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json?.accepted && typeof window !== 'undefined') {
          window.dispatchEvent(new Event('synolic:auth-roles-updated'));
          notifyNavUpdated({ source: 'workspace_invite_auto_claim' });
          const claimed = Array.isArray(json.claimed_workspaces) ? json.claimed_workspaces : [];
          if (claimed.length > 0) {
            for (const ws of claimed) {
              window.dispatchEvent(
                new CustomEvent('synolic:workspace-members-updated', {
                  detail: { workspace: ws },
                })
              );
            }
          } else if (activeWorkspaceSlug) {
            window.dispatchEvent(
              new CustomEvent('synolic:workspace-members-updated', {
                detail: { workspace: activeWorkspaceSlug },
              })
            );
          }
          if (json.finance_access_granted && !isFinanceRoute && !activeWorkspaceSlug) {
            navigate('/collaboration/finance', { replace: true });
          }
        }
      })
      .catch(() => {});
  }, [user?.id, viewAs?.role, session?.access_token, activeWorkspaceSlug, isFinanceRoute, navigate]);

  // Auto-claim any pending workspace invite for the signed-in user upon workspace entry
  useEffect(() => {
    if (!user?.id || !activeWorkspaceSlug || viewAs?.role || !session?.access_token) return;
    const claimKey = `${user.id}:${activeWorkspaceSlug}`;
    if (claimedInvitesRef.current.has(claimKey)) return;
    claimedInvitesRef.current.add(claimKey);

    fetch('/api/entities', {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
        'X-Synolic-Workspace': activeWorkspaceSlug,
      },
      body: JSON.stringify({
        kind: 'workspace_invite_accept',
        workspace_slug: activeWorkspaceSlug,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json?.accepted && typeof window !== 'undefined') {
          notifyNavUpdated({ source: 'workspace_invite_auto_claim' });
          window.dispatchEvent(
            new CustomEvent('synolic:workspace-members-updated', {
              detail: { workspace: activeWorkspaceSlug },
            })
          );
        }
      })
      .catch(() => {});
  }, [user?.id, activeWorkspaceSlug, viewAs?.role, session?.access_token]);

  const loadPrimitives = useCallback(async ({ forceRefresh = false } = {}) => {
    if (!isApplyRoute && !user) {
      setNavLoading(false);
      return;
    }
    const reqSeq = ++navRequestSeqRef.current;
    if (!navLoadedOnceRef.current) setNavLoading(true);
    try {
      const navCtx = await readNavContext({ workspaceSlug: activeWorkspaceSlug, forceRefresh });
      if (reqSeq !== navRequestSeqRef.current) return;
      if (navCtx.status === 403 || navCtx.code === 'workspace_access_denied' || navCtx.code === 'workspace_scope_required') {
        const userRoleList = Array.isArray(user?.roles)
          ? user.roles.map((r) => String(r || '').toLowerCase())
          : [];
        const isAdminFromAuth = userRoleList.some((r) => ADMIN_ROLES.has(r));
        const assignedWs = navCtx.assignedWorkspace ? String(navCtx.assignedWorkspace).trim().toLowerCase() : null;
        if (!isAdminFromAuth && assignedWs && activeWorkspaceSlug !== assignedWs) {
          setNavAccessDenied(null);
          navLoadedOnceRef.current = true;
          navigate(`/collaboration/${assignedWs}`, { replace: true });
          return;
        }
        setNavAccessDenied({
          status: navCtx.status || 403,
          code: navCtx.code || 'workspace_access_denied',
          error: isAdminFromAuth
            ? (navCtx.error || 'Access denied for this workspace.')
            : 'You do not have access to this page.',
          workspace: activeWorkspaceSlug,
          navAppSlug: isAdminFromAuth ? (navCtx.navAppSlug || activeWorkspaceSlug) : null,
          assignedWorkspace: assignedWs,
        });
        setNavItems([]);
        setNavUserRoles([]);
        setNavRealRoles([]);
        setNavMeta({
          navMode: navCtx.navMode || 'isolated',
          navAppSlug: navCtx.navAppSlug || activeWorkspaceSlug || null,
          targetDomain: navCtx.targetDomain || null,
        });
        setWorkspaceTargetRole(null);
        navLoadedOnceRef.current = true;
        return;
      }
      setNavAccessDenied(null);
      const loadedItems = navCtx.items || [];
      navItemsRef.current = loadedItems;
      setNavItems(loadedItems);
      navLoadedOnceRef.current = true;
      setNavUserRoles(Array.isArray(navCtx.user?.roles) ? navCtx.user.roles : []);
      setNavRealRoles(Array.isArray(navCtx.user?.realRoles) ? navCtx.user.realRoles : []);
      setNavMeta({
        navMode: navCtx.navMode || 'inherit',
        navAppSlug: navCtx.navAppSlug || null,
        targetDomain: navCtx.targetDomain || null,
      });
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
      if (navCtx.mobileShellScreen) {
        setMobileShellSpec(resolveMobileShellSpec({ screenEntity: navCtx.mobileShellScreen }));
        try {
          localStorage.setItem(
            `synolic_screen_${MOBILE_SHELL_SCREEN_SLUG}`,
            JSON.stringify(navCtx.mobileShellScreen)
          );
        } catch {}
      }
      if (navCtx.userNavPrefs?.overrides && typeof navCtx.userNavPrefs.overrides === 'object') {
        userNavOverridesRef.current = { ...navCtx.userNavPrefs.overrides };
      } else {
        userNavOverridesRef.current = {};
      }
      if (navCtx.tier2L2Screen) {
        setTier2L2Spec(extractTier2L2BarSpec(navCtx.tier2L2Screen));
        try {
          localStorage.setItem(
            `synolic_screen_${TIER2_L2_BAR_SCREEN_SLUG}`,
            JSON.stringify(navCtx.tier2L2Screen)
          );
        } catch {}
      } else {
        setTier2L2Spec(extractTier2L2BarSpec(null));
        try {
          localStorage.removeItem(`synolic_screen_${TIER2_L2_BAR_SCREEN_SLUG}`);
        } catch {}
      }
      setLastSyncedLabel(formatTimeWithZone());
    } finally {
      if (reqSeq === navRequestSeqRef.current) {
        setNavLoading(false);
      }
    }
  }, [session?.access_token, user?.id, activeWorkspaceSlug, isApplyRoute, user]);

  const loadSessionMeta = useCallback(async ({ forceRefresh = false } = {}) => {
    if (!isApplyRoute && !user) return;
    const [avatarPol, brand] = await Promise.all([
      readAvatarMenuPolicy({ forceRefresh }),
      readAppBranding({ forceRefresh }),
    ]);
    setAvatarMenuItems(avatarPol.items || []);
    setBranding(brand);
  }, [isApplyRoute, user]);

  useEffect(() => {
    void loadSessionMeta();
  }, [session?.access_token, user?.id, loadSessionMeta]);

  useEffect(() => {
    const onNavUpdated = (e) => {
      if (e?.detail?.source === 'shell_optimistic_reorder') return;
      void loadPrimitives({ forceRefresh: true });
    };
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

  // Policy: shell.l3_updates_l4_and_editor_only — clicking any L3 item reveals L4 and preserves L1/L2/L3 chrome.
  const revealL4OnL3Click = useCallback(() => {
    setL4Collapsed(false);
    try {
      localStorage.setItem(L4_COLLAPSED_KEY, 'false');
    } catch {}
    setMobileNavOpen(false);
  }, []);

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
    () => appNavItems.filter((n) => Number(n.level) === 1 || (n.level == null && n.kind === 'hub_item')),
    [appNavItems]
  );
  // Home is always accessible behind the Logo + Sitename brand link in Tier 1; exclude Settings (hub_settings) and Home (hub_home) from Tier 1 topbar tabs.
  const topbarL1Items = useMemo(
    () => l1Items.filter((n) => !isSettingsMenuNode(n) && !isHomeRootNode(n)),
    [l1Items]
  );
  const l2All = useMemo(
    () => appNavItems.filter((n) => Number(n.level) === 2 || (n.level == null && n.kind === 'app_nav_item')),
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

  const isRecruiterWorkspace = !navAccessDenied && (isApplyRoute || viewAs?.role === 'recruiter' || workspaceTargetRole === 'recruiter');
  const defaultBotForRoute = isRecruiterWorkspace
    ? 'Recruiter Assistant'
    : resolveDefaultBotName('cloudbaud', { domain: 'cloudbaud.com' });
  const [aiProfileBotName, setAiProfileBotName] = useState('');
  const [workspaceCustomBotName, setWorkspaceCustomBotName] = useState('');
  const [activeBotName, setActiveBotName] = useState(defaultBotForRoute);
  const [activeWorkspaceName, setActiveWorkspaceName] = useState('');
  const [activeWorkspaceL3Label, setActiveWorkspaceL3Label] = useState('');
  const l3WorkspaceLabel = activeWorkspaceL3Label || activeWorkspaceName;
  const mobileBottomItems = useMemo(() => {
    const isScWorkspace = String(activeWorkspaceSlug || '').trim().toLowerCase().startsWith('sc-');
    const isIndiaWorkspace = /(^|[-_])(india|bharat|in|pvt|llp)($|[-_])/i.test(
      String(activeWorkspaceSlug || '')
    );
    const isFinancePath = /\/(finance|synolic-in|bharatbooks|india-expenses)(\/|$)/i.test(
      String(location?.pathname || '')
    );
    const synolicInHref = activeWorkspaceSlug
      ? `/collaboration/${activeWorkspaceSlug}/finance/synolic-in`
      : '/collaboration/finance/synolic-in';

    return buildMobileBottomActionsFromNav(topbarL1Items, {
      homeItem: {
        id: 'home',
        label: 'Home',
        href: activeWorkspaceSlug ? `/collaboration/${activeWorkspaceSlug}` : '/collaboration',
        icon: Home,
      },
      primaryAction: {
        id: 'assistant',
        label: activeBotName || resolveDefaultBotName('cloudbaud', { domain: 'cloudbaud.com' }),
        icon: Bot,
        isPrimary: true,
        isBot: true,
        onClick: () => setRightOpen((prev) => !prev),
      },
      iconMap: {
        finance: isScWorkspace ? DollarSign : IndianRupee,
        accounting: IndianRupee,
        'synolic-in': IndianRupee,
        engineering: Terminal,
        operations: Building2,
        marketing: Target,
      },
      includeMore: true,
      moreLabel: 'More',
      onOpenMore: () => {
        setMobileNavOpen(true);
        setMobileFilterOpen(false);
      },
      maxItems: 5,
    });
  }, [topbarL1Items, activeWorkspaceSlug, activeBotName, isRecruiterWorkspace, location?.pathname]);

  useEffect(() => {
    void loadPrimitives();
  }, [activeWorkspaceSlug, loadPrimitives]);

  useEffect(() => {
    if (isApplyRoute && !isCompactViewport) {
      setRightOpen(true);
    }
  }, [isApplyRoute, applyWorkspaceSlug, isCompactViewport]);

  useEffect(() => {
    if (!user?.id) {
      setAiProfileBotName('');
      return undefined;
    }
    let alive = true;
    listSpokeEntities(AI_SETTINGS_ENTITY_TYPE, { slug: AI_SETTINGS_ENTITY_SLUG, limit: 1 })
      .then((aiRows) => {
        if (!alive) return;
        const aiRow = aiRows?.[0] || null;
        setAiProfileBotName(String(aiRow?.capabilities?.chat?.botName || aiRow?.bot_name || '').trim());
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [user?.id]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onAiSettingsUpdated = (event) => {
      const rawName = String(
        event?.detail?.botName || event?.detail?.config?.capabilities?.chat?.botName || ''
      ).trim();
      if (rawName) {
        const nextName = resolveEffectiveBotName('cloudbaud', rawName, { domain: 'cloudbaud.com' });
        setAiProfileBotName(nextName);
        if (!workspaceCustomBotName && !isRecruiterWorkspace) {
          setActiveBotName(nextName);
        }
      }
    };
    const onPrimitivesUpdated = () => {
      void loadPrimitives({ forceRefresh: true });
      void loadSessionMeta({ forceRefresh: true });
    };
    window.addEventListener(AI_SETTINGS_UPDATED_EVENT, onAiSettingsUpdated);
    window.addEventListener('synolic:primitives-updated', onPrimitivesUpdated);
    return () => {
      window.removeEventListener(AI_SETTINGS_UPDATED_EVENT, onAiSettingsUpdated);
      window.removeEventListener('synolic:primitives-updated', onPrimitivesUpdated);
    };
  }, [isRecruiterWorkspace, loadPrimitives, loadSessionMeta, workspaceCustomBotName]);

  useEffect(() => {
    if (authLoading) return undefined;
    if (navAccessDenied) {
      setWorkspaceCustomBotName('');
      setActiveWorkspaceName('');
      setActiveWorkspaceL3Label('');
      return undefined;
    }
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
        ? listSpokeEntities('job_application', { publicRead: !user, slug: targetWs, limit: 1 })
        : user
          ? listSpokeEntities('workspace', { slug: targetWs, limit: 1 })
          : Promise.resolve([]);

    wsFetch
      .then((rows) => {
        if (!alive) return;
        const row = rows?.[0] || null;
        const wsCustomBot = String(row?.bot_name || '').trim();
        setWorkspaceCustomBotName(wsCustomBot);
        const effectiveAppBot = resolveEffectiveBotName('cloudbaud', aiProfileBotName, {
          domain: 'cloudbaud.com',
        });
        setActiveBotName(isRecruiterWorkspace ? 'Recruiter Assistant' : wsCustomBot || effectiveAppBot);
        setActiveWorkspaceName(resolveDisplayName(row));
        setActiveWorkspaceL3Label(String(row?.l3_label || '').trim());
      })
      .catch(() => {
        if (alive) {
          setWorkspaceCustomBotName('');
          const effectiveAppBot = resolveEffectiveBotName('cloudbaud', aiProfileBotName, {
            domain: 'cloudbaud.com',
          });
          setActiveBotName(isRecruiterWorkspace ? 'Recruiter Assistant' : effectiveAppBot);
          setActiveWorkspaceName(viewAs?.workspaceName || '');
          setActiveWorkspaceL3Label('');
        }
      });
    return () => {
      alive = false;
    };
  }, [activeWorkspaceSlug, aiProfileBotName, authLoading, defaultBotForRoute, isApplyRoute, isRecruiterWorkspace, navAccessDenied, user, viewAs?.workspaceName]);

  const isSettingsRoute = matchesRoute(location.pathname, '/settings');
  const settingsSegments = normalizePath(location.pathname).split('/').filter(Boolean);
  const activeSettingsBladeKey = settingsSegments[1] || 'profile';
  const activeSettingsFilterSlug = settingsSegments[2] || '';
  const isAdminCaller = navUserRoles.some((r) => ADMIN_ROLES.has(String(r).toLowerCase()));
  const effectiveCallerRoles = useMemo(
    () =>
      viewAs?.role
        ? [String(viewAs.role).trim().toLowerCase()]
        : navUserRoles.length > 0
          ? navUserRoles.map((r) => String(r || '').trim().toLowerCase())
          : Array.isArray(user?.roles)
            ? user.roles.map((r) => String(r || '').trim().toLowerCase())
            : [],
    [viewAs?.role, navUserRoles, user?.roles]
  );
  const isEffectiveAdmin = useMemo(
    () => effectiveCallerRoles.some((r) => ADMIN_ROLES.has(r)),
    [effectiveCallerRoles]
  );
  const isFinanceDomainCaller = useMemo(
    () => effectiveCallerRoles.some((r) => FINANCE_DOMAIN_ROLES.has(r)),
    [effectiveCallerRoles]
  );
  const [assignedWorkspaceSlug, setAssignedWorkspaceSlug] = useState(null);

  useEffect(() => {
    if (!user || isAdminCaller || activeWorkspaceSlug) return undefined;
    if (navAccessDenied?.assignedWorkspace) {
      setAssignedWorkspaceSlug(navAccessDenied.assignedWorkspace);
      return undefined;
    }
    let alive = true;
    listSpokeEntities('workspace', { limit: 5 })
      .then((wsRows) => {
        if (!alive || !Array.isArray(wsRows) || wsRows.length === 0) return;
        const firstSlug = String(wsRows[0]?.slug || '').trim().toLowerCase();
        if (firstSlug) setAssignedWorkspaceSlug(firstSlug);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [user, isAdminCaller, activeWorkspaceSlug, navAccessDenied?.assignedWorkspace]);

  // Non-admin invited members must never sit on unscoped Home Workspace or unauthorized routes/settings blades.
  useEffect(() => {
    if (navLoading || !navLoadedOnceRef.current) return;
    if (!user || isAdminCaller || isRecruiterWorkspace || isApplyRoute) return;
    if (isSettingsRoute) {
      if (activeSettingsBladeKey && activeSettingsBladeKey !== 'profile') {
        navigate('/settings/profile', { replace: true });
      }
      return;
    }
    const p = normalizePath(location.pathname);
    if (activeWorkspaceSlug) {
      if (p === `/collaboration/${activeWorkspaceSlug}/inbox` || p.startsWith(`/collaboration/${activeWorkspaceSlug}/inbox/`)) {
        navigate(`/collaboration/${activeWorkspaceSlug}`, { replace: true });
      }
      return;
    }
    if (!isAdminCaller && isFinanceDomainCaller) {
      const isAllowedFinancePath =
        /^\/collaboration\/(finance|synolic-in)(\/|$)/i.test(p) ||
        p === '/settings/profile' ||
        p.startsWith('/settings/profile/');
      if (!isAllowedFinancePath) {
        navigate('/collaboration/finance', { replace: true });
      }
      return undefined;
    }
    const isUnauthorizedUnscoped =
      p === '/collaboration' ||
      p === '/collaboration/inbox' ||
      p === '/collaboration/directory' ||
      p === '/collaboration/calendar' ||
      p === '/collaboration/teams' ||
      p === '/collaboration/consulting' ||
      p === '/collaboration/app' ||
      /^\/collaboration\/(finance|engineering|sales-marketing|operations)(\/|$)/i.test(p);
    if (isUnauthorizedUnscoped) {
      const targetWs = navAccessDenied?.assignedWorkspace || assignedWorkspaceSlug;
      if (targetWs) {
        navigate(`/collaboration/${targetWs}`, { replace: true });
        return;
      }
      let alive = true;
      listSpokeEntities('workspace', { limit: 20 })
        .then((wsRows) => {
          if (!alive || !Array.isArray(wsRows) || wsRows.length === 0) return;
          const firstSlug = String(wsRows[0]?.slug || '').trim().toLowerCase();
          if (firstSlug) {
            setAssignedWorkspaceSlug(firstSlug);
            navigate(`/collaboration/${firstSlug}`, { replace: true });
          }
        })
        .catch(() => {});
      return () => {
        alive = false;
      };
    }
    return undefined;
  }, [
    navLoading,
    user,
    isAdminCaller,
    isFinanceDomainCaller,
    isRecruiterWorkspace,
    isApplyRoute,
    isSettingsRoute,
    activeSettingsBladeKey,
    activeWorkspaceSlug,
    assignedWorkspaceSlug,
    navAccessDenied?.assignedWorkspace,
    location.pathname,
    navigate,
  ]);
  const canReorderNav = useMemo(() => {
    if (!user) return false;
    const roleSource = navRealRoles.length > 0 ? navRealRoles : navUserRoles;
    const effectiveRoleSet = new Set(roleSource.map((r) => String(r || '').toLowerCase()));
    return effectiveRoleSet.has('app_admin') || effectiveRoleSet.has('app_owner');
  }, [user, navRealRoles, navUserRoles]);

  const canReorderL2 = useMemo(() => {
    if (!user || !tier2L2Spec.enabled || tier2L2Spec.mode !== 'pointer') return false;
    if (!tier2L2Spec.allowCompactDesktop && isCompactViewport) return false;
    if (
      !tier2L2Spec.allowIsolatedWorkspaces &&
      navMeta.navMode === 'isolated' &&
      navMeta.navAppSlug &&
      navMeta.navAppSlug !== 'cloudbaud'
    ) {
      return false;
    }
    const roleSource = navRealRoles.length > 0 ? navRealRoles : navUserRoles;
    const allowedSet = new Set(tier2L2Spec.allowedRoles);
    if (roleSource.some((r) => allowedSet.has(String(r || '').toLowerCase()))) {
      return true;
    }
    // Policy: nav.user_navigation_builder — authenticated non-admin users may drag L2 tabs
    // to customize their own personal layout (saved to user_nav_preference, never shared nav).
    const isBreakGlassSysAdmin =
      roleSource.some((r) => String(r || '').toLowerCase() === 'sys_admin') &&
      !roleSource.some((r) => String(r || '').toLowerCase() === 'app_admin');
    return !isBreakGlassSysAdmin && !viewAs?.role;
  }, [
    user,
    tier2L2Spec,
    isCompactViewport,
    navMeta.navMode,
    navMeta.navAppSlug,
    navRealRoles,
    navUserRoles,
    viewAs?.role,
  ]);

  const canReorderDesktopHtmlDrag = useMemo(() => {
    if (!canReorderNav || isCompactViewport) return false;
    if (navMeta.navMode === 'isolated' && navMeta.navAppSlug && navMeta.navAppSlug !== 'cloudbaud') {
      return false;
    }
    return true;
  }, [canReorderNav, isCompactViewport, navMeta.navMode, navMeta.navAppSlug]);

  const clearNavDragState = useCallback(() => {
    dragMetaRef.current = null;
    setDraggingNavId(null);
    setDropTargetNav(null);
    endNavDrag();
  }, []);

  const persistReorderUpdates = useCallback(
    async ({ updates, level, parentId }) => {
      if (!Array.isArray(updates) || updates.length === 0) return;

      const snapshot = navItemsRef.current;
      const optimistic = applyReorderedRanksToNavList(snapshot, updates);
      navItemsRef.current = optimistic;
      setNavItems(optimistic);

      try {
        const hasPinned = updates.some((u) => String(u.id).startsWith('pinned:'));
        if (canReorderNav) {
          await reorderNavItems({
            level,
            parent_id: parentId ?? null,
            items: updates,
            notify: hasPinned ? true : 'external',
            workspaceSlug: activeWorkspaceSlug,
            appSlug: navMeta.navMode === 'isolated' ? navMeta.navAppSlug : null,
          });
        } else {
          // Non-admin personal L2 drag reordering (Policy: nav.user_navigation_builder)
          const nextOverrides = { ...(userNavOverridesRef.current || {}) };
          for (const u of updates) {
            if (String(u.id).startsWith('pinned:')) continue;
            const match = snapshot.find((item) => String(item.id) === String(u.id));
            const overrideKey = String(match?.nav_key || match?.slug || u.id || '').trim();
            if (!overrideKey) continue;
            nextOverrides[overrideKey] = {
              ...(nextOverrides[overrideKey] || {}),
              ...(Number.isFinite(Number(u.rank)) ? { rank: Number(u.rank) } : {}),
              ...(u.l2_align === 'left' || u.l2_align === 'right' ? { l2_align: u.l2_align } : {}),
            };
          }
          const saved = await saveUserNavPrefs({
            workspaceSlug: activeWorkspaceSlug,
            overrides: nextOverrides,
            notify: hasPinned ? true : 'external',
          });
          userNavOverridesRef.current = saved?.overrides || nextOverrides;
        }
        setLastSyncedLabel(formatTimeWithZone());
      } catch (err) {
        navItemsRef.current = snapshot;
        setNavItems(snapshot);
        toast.error(err?.message || 'Failed to reorder menu items.');
      }
    },
    [activeWorkspaceSlug, canReorderNav, navMeta.navMode, navMeta.navAppSlug]
  );

  const handleNavGroupReorder = useCallback(
    async ({ siblings, sourceId, targetId, placement, level, parentId }) => {
      const { changed, updates } = computeReorderedSiblings(siblings, sourceId, targetId, placement);
      if (!changed || updates.length === 0) return;
      await persistReorderUpdates({ updates, level, parentId });
    },
    [persistReorderUpdates]
  );

  const computeL2PointerDrop = useCallback((session, clientX) => {
    const headerRect = l2HeaderRef.current?.getBoundingClientRect();
    const navRect = l2NavRef.current?.getBoundingClientRect();
    if (!headerRect) return null;

    const measureSorted = (items) => {
      const out = [];
      for (const item of items) {
        const el = l2TabRefs.current.get(String(item.id));
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0) continue;
        out.push({ item, rect });
      }
      out.sort((a, b) => a.rect.left - b.rect.left);
      return out;
    };

    let targetZone = session.kind === 'external' ? 'ext' : session.sourceZone;
    let zoneItems =
      session.kind === 'external'
        ? session.extItems
        : targetZone === 'right'
          ? session.rightItems
          : session.leftItems;

    if (session.kind === 'internal' && session.allowCrossAlign) {
      if (session.rightItems.length > 0 && l2RightZoneRef.current) {
        const rightRect = l2RightZoneRef.current.getBoundingClientRect();
        if (clientX >= rightRect.left - session.rightZoneThresholdPx) {
          targetZone = 'right';
          zoneItems = session.rightItems;
        } else {
          targetZone = 'left';
          zoneItems = session.leftItems;
        }
      } else {
        targetZone = 'left';
        zoneItems = session.leftItems;
      }
    }

    const measured = measureSorted(zoneItems);
    let targetId = null;
    let placement = 'after';
    let rawIndicatorX = null;

    if (measured.length > 0) {
      let hit = null;
      for (const m of measured) {
        const mid = m.rect.left + m.rect.width / 2;
        if (clientX < mid) {
          hit = m;
          break;
        }
      }
      if (hit) {
        targetId = String(hit.item.id);
        placement = 'before';
        rawIndicatorX = hit.rect.left - headerRect.left - 2;
      } else {
        const last = measured[measured.length - 1];
        targetId = String(last.item.id);
        placement = 'after';
        rawIndicatorX = last.rect.right - headerRect.left + 2;
      }
    }

    if (rawIndicatorX !== null && navRect) {
      const minX = Math.max(2, navRect.left - headerRect.left + 1);
      const maxX = Math.min(headerRect.width - 5, navRect.right - headerRect.left - 4);
      rawIndicatorX = Math.max(minX, Math.min(maxX, rawIndicatorX));
    }

    return { targetZone, targetId, placement, indicatorX: rawIndicatorX };
  }, []);

  useEffect(() => {
    if (!l2DragListening) return undefined;
    let prevCursor = null;
    let prevSelect = null;

    const restoreBodyStyles = () => {
      if (prevCursor !== null) {
        document.body.style.cursor = prevCursor;
        prevCursor = null;
      }
      if (prevSelect !== null) {
        document.body.style.userSelect = prevSelect;
        prevSelect = null;
      }
    };

    const cleanup = () => {
      restoreBodyStyles();
      l2DragSessionRef.current = null;
      setL2PointerDrag(null);
      setL2DragListening(false);
    };

    const onPointerMove = (e) => {
      const session = l2DragSessionRef.current;
      if (!session || (session.pointerId != null && e.pointerId !== session.pointerId)) return;

      if (!session.activated) {
        if (Math.hypot(e.clientX - session.startX, e.clientY - session.startY) < session.dragThresholdPx) return;
        session.activated = true;
        prevCursor = document.body.style.cursor;
        prevSelect = document.body.style.userSelect;
        document.body.style.cursor = 'grabbing';
        document.body.style.userSelect = 'none';
      }

      const navEl = l2NavRef.current;
      if (
        navEl &&
        navEl.scrollWidth > navEl.clientWidth &&
        session.autoScrollEdgePx > 0 &&
        session.autoScrollStepPx > 0
      ) {
        const navRect = navEl.getBoundingClientRect();
        if (e.clientX < navRect.left + session.autoScrollEdgePx) {
          navEl.scrollLeft -= session.autoScrollStepPx;
        } else if (e.clientX > navRect.right - session.autoScrollEdgePx) {
          navEl.scrollLeft += session.autoScrollStepPx;
        }
      }

      const drop = computeL2PointerDrop(session, e.clientX);
      setL2PointerDrag({
        itemId: session.itemId,
        label: session.label,
        kind: session.kind,
        clientX: e.clientX,
        clientY: e.clientY,
        pillTop: session.pillTop,
        pillHeight: session.pillHeight,
        pillWidth: session.pillWidth,
        grabOffsetX: session.grabOffsetX,
        targetZone: drop?.targetZone ?? session.sourceZone,
        targetId: drop?.targetId ?? null,
        placement: drop?.placement ?? 'after',
        indicatorX: drop?.indicatorX ?? null,
      });
    };

    const onPointerUp = (e) => {
      const session = l2DragSessionRef.current;
      if (!session || (session.pointerId != null && e.pointerId !== session.pointerId)) return;
      const wasActivated = session.activated;
      const drop = wasActivated ? computeL2PointerDrop(session, e.clientX) : null;
      cleanup();

      if (!wasActivated) return;
      l2JustDraggedAtRef.current = Date.now();

      if (session.kind === 'internal') {
        const resolvedTargetZone = session.allowCrossAlign
          ? drop?.targetZone || session.sourceZone
          : session.sourceZone;
        const { changed, updates } = computeReorderedL2Groups({
          leftItems: session.leftItems,
          rightItems: session.rightItems,
          sourceId: session.itemId,
          targetZone: resolvedTargetZone,
          targetId: drop?.targetId ?? null,
          placement: drop?.placement || 'after',
        });
        if (changed && updates.length > 0) {
          void persistReorderUpdates({ updates, level: 2, parentId: session.l2ParentId });
        }
      } else if (drop?.targetId) {
        const { changed, updates } = computeReorderedSiblings(
          session.extItems,
          session.itemId,
          drop.targetId,
          drop.placement
        );
        if (changed && updates.length > 0) {
          void persistReorderUpdates({ updates, level: 2, parentId: session.l2ParentId });
        }
      }
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape') cleanup();
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', cleanup);
    window.addEventListener('blur', cleanup);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      restoreBodyStyles();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', cleanup);
      window.removeEventListener('blur', cleanup);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [l2DragListening, computeL2PointerDrop, persistReorderUpdates]);

  const getNavDragProps = ({
    item,
    siblings,
    groupKey,
    axis = 'vertical',
    level,
    parentId = null,
    enabled = true,
    label,
  }) => {
    if (!canReorderDesktopHtmlDrag || !enabled || !item?.id || !Array.isArray(siblings) || siblings.length < 2) {
      return {
        isDraggable: false,
        isDragging: false,
        dropPlacement: null,
        dragProps: {},
        dropIndicatorStyle: undefined,
      };
    }
    const itemId = String(item.id);
    const isDragging = draggingNavId === itemId;
    const dropPlacement =
      dropTargetNav?.id === itemId && dropTargetNav?.groupKey === groupKey
        ? dropTargetNav.placement
        : null;
    const dropIndicatorStyle = !dropPlacement
      ? undefined
      : axis === 'horizontal'
        ? dropPlacement === 'before'
          ? 'inset 3px 0 0 0 var(--accent)'
          : 'inset -3px 0 0 0 var(--accent)'
        : dropPlacement === 'before'
          ? 'inset 0 2px 0 0 var(--accent)'
          : 'inset 0 -2px 0 0 var(--accent)';

    return {
      isDraggable: true,
      isDragging,
      dropPlacement,
      dropIndicatorStyle,
      dragProps: {
        draggable: true,
        onDragStart: (e) => {
          const meta = {
            nodeId: itemId,
            groupKey,
            level: Number(level ?? item.level ?? 1),
            parentId,
            siblings,
          };
          dragMetaRef.current = meta;
          setDraggingNavId(itemId);
          startNavDrag(e, {
            nodeId: itemId,
            label: String(label ?? item.label ?? item.name ?? 'Menu'),
            level: Math.max(1, Math.min(4, Number(level ?? item.level ?? 1))),
            parentId: parentId ? String(parentId) : null,
            scope: isSettingsRoute ? 'settings' : 'app',
          });
        },
        onDragOver: (e) => {
          const activeMeta = dragMetaRef.current;
          if (!activeMeta || activeMeta.groupKey !== groupKey || activeMeta.nodeId === itemId) {
            return;
          }
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
          const placement = computeDropPlacement(e, axis, false);
          setDropTargetNav((prev) =>
            prev?.id === itemId && prev.groupKey === groupKey && prev.placement === placement
              ? prev
              : { id: itemId, groupKey, placement }
          );
        },
        onDragLeave: (e) => {
          if (e.currentTarget.contains(e.relatedTarget)) return;
          setDropTargetNav((prev) =>
            prev?.id === itemId && prev.groupKey === groupKey ? null : prev
          );
        },
        onDrop: (e) => {
          const activeMeta = dragMetaRef.current;
          const dropped = readNavDragFromDrop(e);
          const sourceId = activeMeta?.nodeId || dropped?.nodeId;
          if (!activeMeta || activeMeta.groupKey !== groupKey || !sourceId || sourceId === itemId) {
            clearNavDragState();
            return;
          }
          e.preventDefault();
          const placement = computeDropPlacement(e, axis, false);
          const reorderArgs = {
            siblings: activeMeta.siblings,
            sourceId,
            targetId: itemId,
            placement,
            level: activeMeta.level,
            parentId: activeMeta.parentId,
          };
          clearNavDragState();
          void handleNavGroupReorder(reorderArgs);
        },
        onDragEnd: () => {
          clearNavDragState();
        },
      },
    };
  };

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
                  .map((f) => ({ id: f.id, label: f.label, slug: f.slug || toFilterSlug(f.label), navItem: f }));
                return { id: b.id, key: bladeKey, label: b.label, filters, navItem: b };
              });
            return { key: catKey, label: cat.label, items: blades, navItem: cat };
          })
          .filter((c) => c.items.length > 0)
      : [];

    const viewAsRoleNorm = String(viewAs?.role || '').trim().toLowerCase();
    const canSeeAppOwnerOrAdminFilters = viewAsRoleNorm
      ? viewAsRoleNorm === 'app_admin' || viewAsRoleNorm === 'app_owner'
      : navUserRoles.some((r) => {
          const norm = String(r || '').trim().toLowerCase();
          return norm === 'app_admin' || norm === 'app_owner';
        });

    const source =
      allowedCats.length > 0
        ? allowedCats
        : SETTINGS_CATEGORIES_FALLBACK.map((c) => ({
            key: c.key,
            label: c.label,
            navItem: null,
            items: c.items.map((b) => ({
              id: null,
              key: b.key,
              label: b.label,
              navItem: null,
              filters: b.filters
                .filter((f) => !f.appOwnerOrAdminOnly || canSeeAppOwnerOrAdminFilters)
                .map((f) => ({ id: null, label: f.label, slug: f.slug || toFilterSlug(f.label), navItem: null })),
            })),
          }));

    return source
      .map((cat) => ({
        ...cat,
        items: cat.items.filter((b) => !ADMIN_ONLY_BLADES.has(b.key) || isAdminCaller),
      }))
      .filter((cat) => cat.items.length > 0);
  }, [navItems, isAdminCaller, navUserRoles, viewAs?.role]);

  const activeSettingsBladeMeta = useMemo(() => {
    for (const cat of settingsCategories) {
      const hit = cat.items.find((b) => b.key === activeSettingsBladeKey);
      if (hit) return hit;
    }
    return settingsCategories[0]?.items[0] || { key: 'profile', label: 'Profile & Roles', filters: [] };
  }, [settingsCategories, activeSettingsBladeKey]);

  const fullPath = `${location.pathname}${location.search || ''}`;

  const isEmbeddedAppRoute = useMemo(() => {
    const p = normalizePath(location.pathname);
    return p === '/collaboration/app' || /^\/collaboration\/[^/]+\/app$/i.test(p);
  }, [location.pathname]);

  const activeEmbeddedParams = useMemo(() => {
    if (!isEmbeddedAppRoute) return { url: null, navKey: '' };
    const sp = new URLSearchParams(location.search || '');
    return {
      url: normalizeExternalAppUrl(sp.get('url') || ''),
      navKey: String(sp.get('navKey') || '').trim().toLowerCase(),
    };
  }, [isEmbeddedAppRoute, location.search]);

  const isExternalItemActiveInPane = useCallback(
    (item) => {
      if (!isEmbeddedAppRoute || !item) return false;
      const itemKey = String(item.nav_key || item.slug || '').trim().toLowerCase();
      if (activeEmbeddedParams.navKey && itemKey && activeEmbeddedParams.navKey === itemKey) {
        return true;
      }
      const itemUrl = normalizeExternalAppUrl(item.href);
      return Boolean(itemUrl && activeEmbeddedParams.url && itemUrl === activeEmbeddedParams.url);
    },
    [isEmbeddedAppRoute, activeEmbeddedParams]
  );

  const openUrlInEditorPane = useCallback(
    (href, { title = '', navKey = '' } = {}) => {
      const target = String(href || '').trim();
      if (/^https?:\/\//i.test(target)) {
        const embeddedRoute = buildEmbeddedAppRoute({
          url: target,
          title,
          navKey,
          workspaceSlug: activeWorkspaceSlug,
        });
        if (embeddedRoute) {
          navigate(embeddedRoute);
          return;
        }
      }
      navigate(href);
    },
    [activeWorkspaceSlug, navigate]
  );

  const scopeApplyHref = useCallback(
    (href) => {
      if (!href || !applyWorkspaceSlug) return href;
      return String(href).replace(/^\/apply\/[^/?#]+/i, `/apply/${applyWorkspaceSlug}`);
    },
    [applyWorkspaceSlug]
  );

  const matchedNode = useMemo(() => {
    const curPathNorm = normalizePath(location.pathname);
    if (curPathNorm.includes('/taxes/by-year') || curPathNorm.includes('/taxes/multi-year')) {
      const appTaxesNode = appNavItems.find((n) => n.nav_key === 'app_taxes');
      if (appTaxesNode) return appTaxesNode;
    }
    const candidates = appNavItems.filter(
      (n) => !n.is_external && matchesRoute(location.pathname, scopeApplyHref(n.href))
    );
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

  const externalL2Portals = useMemo(() => {
    const map = new Map();
    for (const item of activeL2Items) {
      if (item.is_external) map.set(item.nav_key || item.id, item);
    }
    for (const item of l2All) {
      if (item.is_external && item.pin_in_l2_all_domains) {
        map.set(item.nav_key || item.id, item);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => Number(a.rank ?? 100) - Number(b.rank ?? 100) || a.label.localeCompare(b.label)
    );
  }, [activeL2Items, l2All]);

  const activeL2 = useMemo(() => {
    const fromMatched = resolveAncestorAtLevel(matchedNode, 2);
    if (fromMatched) return fromMatched;
    return activeL2Items.find((item) => !item.is_external) || activeL2Items[0] || null;
  }, [matchedNode, resolveAncestorAtLevel, activeL2Items]);

  const activeL3Items = useMemo(() => {
    if (!activeL2) return [];
    const key = activeL2.nav_key || activeL2.id;
    return l3All.filter((item) => item.parent_id === key || item.parent_id === activeL2.id);
  }, [activeL2, l3All]);

  const isTaxAnalyzeRoute = useMemo(() => {
    const curPathNorm = normalizePath(location.pathname);
    return !isSettingsRoute && (curPathNorm.includes('/taxes/by-year') || curPathNorm.includes('/taxes/multi-year'));
  }, [isSettingsRoute, location.pathname]);

  const activeL3 = useMemo(() => {
    if (isTaxAnalyzeRoute) return null;
    const fromMatched = resolveAncestorAtLevel(matchedNode, 3);
    if (fromMatched) return fromMatched;
    return activeL3Items[0] || null;
  }, [isTaxAnalyzeRoute, matchedNode, resolveAncestorAtLevel, activeL3Items]);

  const activeL4Items = useMemo(() => {
    if (!activeL3) return [];
    const key = activeL3.nav_key || activeL3.id;
    return l4All.filter((item) => item.parent_id === key || item.parent_id === activeL3.id);
  }, [activeL3, l4All]);

  const isTaxByYearL3Active = isTaxAnalyzeRoute;

  const isTaxFilingL3Active = useMemo(
    () =>
      !isSettingsRoute &&
      !isTaxByYearL3Active &&
      (activeL3?.nav_key === 'l3_fin_tax_filing' ||
        normalizePath(location.pathname).includes('/taxes/filing')),
    [isSettingsRoute, isTaxByYearL3Active, activeL3?.nav_key, location.pathname]
  );

  const allTaxYearsFromNav = useMemo(() => {
    const fromNav = l4All
      .filter(
        (item) =>
          String(item.nav_key || item.slug || '').startsWith('l4_tax_year_') ||
          item.parent_id === 'l3_fin_tax_by_year'
      )
      .map((item) => parseInt(String(item.label || item.slug || ''), 10))
      .filter((y) => Number.isInteger(y) && y >= 1990 && y <= 2100);
    const fallback = [2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017];
    const merged = fromNav.length > 0 ? fromNav : fallback;
    return Array.from(new Set(merged)).sort((a, b) => b - a);
  }, [l4All]);

  const selectedTaxYears = useMemo(() => {
    const params = new URLSearchParams(location.search || '');
    const rawYears = params.get('years');
    if (rawYears !== null) {
      if (rawYears.trim() === 'none' || rawYears.trim() === '') return [];
      return Array.from(
        new Set(
          rawYears
            .split(',')
            .map((s) => parseInt(s.trim(), 10))
            .filter((y) => Number.isInteger(y) && y >= 1990 && y <= 2100)
        )
      ).sort((a, b) => b - a);
    }
    const singleYear = params.get('year');
    if (singleYear) {
      const parsed = parseInt(singleYear, 10);
      if (Number.isInteger(parsed) && parsed >= 1990 && parsed <= 2100) return [parsed];
    }
    try {
      const saved = localStorage.getItem('cloudbaud_tax_selected_years');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const clean = parsed.map(Number).filter((y) => Number.isInteger(y) && y >= 1990 && y <= 2100);
          return Array.from(new Set(clean)).sort((a, b) => b - a);
        }
      }
    } catch {
      // Ignore storage errors
    }
    return allTaxYearsFromNav.slice(0, 3);
  }, [location.search, allTaxYearsFromNav]);

  const selectedTaxYearSet = useMemo(() => new Set(selectedTaxYears), [selectedTaxYears]);

  const applySelectedTaxYears = useCallback(
    (nextYears) => {
      const sorted = Array.from(
        new Set((nextYears || []).map(Number).filter((y) => Number.isInteger(y) && y >= 1990 && y <= 2100))
      ).sort((a, b) => b - a);
      try {
        localStorage.setItem('cloudbaud_tax_selected_years', JSON.stringify(sorted));
      } catch {
        // Ignore storage errors
      }
      const nextParams = new URLSearchParams(location.search || '');
      nextParams.delete('year');
      nextParams.set('years', sorted.length > 0 ? sorted.join(',') : 'none');
      const basePath = normalizePath(location.pathname);
      const qs = nextParams.toString();
      navigate(qs ? `${basePath}?${qs}` : basePath);
    },
    [location.pathname, location.search, navigate]
  );

  const activeFilingYear = useMemo(() => {
    const params = new URLSearchParams(location.search || '');
    const urlYear = params.get('year');
    if (urlYear) {
      const parsed = parseInt(urlYear, 10);
      if (Number.isInteger(parsed) && parsed >= 1990 && parsed <= 2100) return parsed;
    }
    try {
      const saved = localStorage.getItem('cloudbaud_tax_active_year');
      if (saved) {
        const parsed = parseInt(saved, 10);
        if (Number.isInteger(parsed) && parsed >= 1990 && parsed <= 2100) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return allTaxYearsFromNav.includes(2025) ? 2025 : allTaxYearsFromNav[0] || 2025;
  }, [location.search, allTaxYearsFromNav]);

  const applyFilingYear = useCallback(
    (nextYear, fallbackHref) => {
      const num = Number(nextYear);
      if (!Number.isInteger(num) || num < 1990 || num > 2100) return;
      try {
        localStorage.setItem('cloudbaud_tax_active_year', String(num));
      } catch {
        // Ignore storage errors
      }
      if (isTaxFilingL3Active) {
        const nextParams = new URLSearchParams(location.search || '');
        nextParams.set('year', String(num));
        navigate(`${normalizePath(location.pathname)}?${nextParams.toString()}`);
        return;
      }
      const rawTarget = scopeApplyHref(fallbackHref || '/finance/taxes/filing');
      const [rawTargetPath, rawTargetQs = ''] = String(rawTarget).split('?');
      const curPath = normalizePath(location.pathname);
      const targetPath =
        curPath.includes('/finance/') && rawTargetPath.startsWith('/finance')
          ? curPath.replace(/\/finance(?:\/.*)?$/, rawTargetPath)
          : rawTargetPath;
      const nextParams = new URLSearchParams(rawTargetQs);
      nextParams.set('year', String(num));
      navigate(`${targetPath}?${nextParams.toString()}`);
    },
    [isTaxFilingL3Active, location.pathname, location.search, navigate, scopeApplyHref]
  );

  const isWsrL3Active = useMemo(
    () =>
      !isSettingsRoute &&
      (activeL3?.nav_key === 'l3_backlog_wsr' ||
        normalizePath(location.pathname).includes('/backlog/wsr')),
    [isSettingsRoute, activeL3?.nav_key, location.pathname]
  );

  const [wsrItems, setWsrItems] = useState([]);
  const [wsrLoading, setWsrLoading] = useState(false);

  const wsrWorkspaceScope = activeWorkspaceSlug || 'cloudbaud';

  const loadWsrItems = useCallback(
    async ({ forceRefresh = false } = {}) => {
      if (!isWsrL3Active || !user) return;
      setWsrLoading(true);
      try {
        const rows = await listSpokeEntities('weekly_status_report', {
          limit: 100,
          filters: { workspace_slug: wsrWorkspaceScope },
          forceRefresh,
        });
        setWsrItems(Array.isArray(rows) ? rows : []);
      } catch {
        setWsrItems([]);
      } finally {
        setWsrLoading(false);
      }
    },
    [isWsrL3Active, user, wsrWorkspaceScope]
  );

  useEffect(() => {
    setWsrItems((prev) => (prev.length === 0 ? prev : []));
    if (!isWsrL3Active || !user) return undefined;
    void loadWsrItems({ forceRefresh: false });
    const onWsrUpdated = () => void loadWsrItems({ forceRefresh: true });
    window.addEventListener(WSR_LIST_UPDATED_EVENT, onWsrUpdated);
    return () => window.removeEventListener(WSR_LIST_UPDATED_EVENT, onWsrUpdated);
  }, [isWsrL3Active, user, wsrWorkspaceScope, viewAs?.role, loadWsrItems]);

  const wsrBasePath = useMemo(() => {
    if (activeL3?.href && normalizePath(activeL3.href).includes('/backlog/wsr')) {
      return normalizePath(activeL3.href);
    }
    return normalizePath(location.pathname);
  }, [activeL3?.href, location.pathname]);

  const isHomeTasksL3Active = useMemo(() => {
    if (isSettingsRoute) return false;
    const p = normalizePath(location.pathname).toLowerCase();
    return (
      activeL3?.nav_key === 'l3_home_tasks' ||
      p.endsWith('/home/tasks') ||
      p.includes('/home/tasks/') ||
      p === '/collaboration/tasks'
    );
  }, [isSettingsRoute, activeL3?.nav_key, location.pathname]);

  const isHomeCumulativeTasksL3 = isHomeTasksL3Active && !activeWorkspaceSlug;

  const [homeTasksSummaryData, setHomeTasksSummaryData] = useState({
    summary: null,
    workspaces: [],
    products: [],
  });

  const loadHomeTasksSummary = useCallback(async () => {
    if (!isHomeCumulativeTasksL3 || !user) return;
    try {
      const aggRes = await readAggregatedBacklog({ assignee: 'me' });
      if (aggRes?.ok) {
        setHomeTasksSummaryData({
          summary: aggRes.summary || null,
          workspaces: Array.isArray(aggRes.workspaces) ? aggRes.workspaces : [],
          products: Array.isArray(aggRes.products) ? aggRes.products : [],
        });
      }
    } catch {
      setHomeTasksSummaryData({ summary: null, workspaces: [], products: [] });
    }
  }, [isHomeCumulativeTasksL3, user]);

  useEffect(() => {
    if (!isHomeCumulativeTasksL3 || !user) {
      setHomeTasksSummaryData((prev) =>
        prev.summary === null && prev.workspaces.length === 0 && prev.products.length === 0
          ? prev
          : { summary: null, workspaces: [], products: [] }
      );
      return undefined;
    }
    void loadHomeTasksSummary();
    const onUpdated = () => void loadHomeTasksSummary();
    window.addEventListener(BACKLOG_EPICS_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(BACKLOG_EPICS_UPDATED_EVENT, onUpdated);
  }, [
    isHomeCumulativeTasksL3,
    user,
    viewAs?.role,
    viewAs?.workspace,
    viewAs?.personEmail,
    viewAs?.personName,
    viewAs?.personId,
    loadHomeTasksSummary,
  ]);

  const isBacklogItemsL3Active = useMemo(() => {
    if (isSettingsRoute) return false;
    const p = normalizePath(location.pathname).toLowerCase();
    return (
      activeL3?.nav_key === 'l3_backlog_items' ||
      activeL3?.nav_key === 'l3_home_backlog' ||
      p.includes('/backlog/items') ||
      p.includes('/home/backlog')
    );
  }, [isSettingsRoute, activeL3?.nav_key, location.pathname]);

  const [backlogEpicData, setBacklogEpicData] = useState({
    epics: [],
    c6951Milestones: [],
    milestones: [],
    workItems: [],
  });

  const loadBacklogEpicData = useCallback(async () => {
    if (!isBacklogItemsL3Active || !user) return;
    try {
      const [epRes, c6951Res, msRes, aggRes] = await Promise.all([
        readEntities('epic', { workspaceSlug: activeWorkspaceSlug || null }),
        readEntities('c6951_milestone', { workspaceSlug: activeWorkspaceSlug || null }),
        isEffectiveAdmin ? readEntities('milestone') : Promise.resolve({ ok: true, items: [] }),
        readAggregatedBacklog({ workspaceSlug: activeWorkspaceSlug || null }),
      ]);
      setBacklogEpicData({
        epics: epRes?.ok ? epRes.items || [] : [],
        c6951Milestones: c6951Res?.ok ? c6951Res.items || [] : [],
        milestones: msRes?.ok ? msRes.items || [] : [],
        workItems: aggRes?.ok ? aggRes.items || [] : [],
      });
    } catch {
      setBacklogEpicData({ epics: [], c6951Milestones: [], milestones: [], workItems: [] });
    }
  }, [isBacklogItemsL3Active, user, activeWorkspaceSlug, isEffectiveAdmin]);

  useEffect(() => {
    if (!isBacklogItemsL3Active || !user) {
      setBacklogEpicData((prev) =>
        prev.epics.length === 0 &&
        prev.c6951Milestones.length === 0 &&
        prev.milestones.length === 0 &&
        prev.workItems.length === 0
          ? prev
          : { epics: [], c6951Milestones: [], milestones: [], workItems: [] }
      );
      return undefined;
    }
    void loadBacklogEpicData();
    const onUpdated = () => void loadBacklogEpicData();
    window.addEventListener(BACKLOG_EPICS_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(BACKLOG_EPICS_UPDATED_EVENT, onUpdated);
  }, [
    isBacklogItemsL3Active,
    user,
    viewAs?.role,
    viewAs?.workspace,
    viewAs?.personEmail,
    viewAs?.personName,
    viewAs?.personId,
    loadBacklogEpicData,
  ]);

  const backlogItemsBasePath = useMemo(() => {
    if (
      activeL3?.href &&
      (normalizePath(activeL3.href).includes('/backlog/items') ||
        normalizePath(activeL3.href).includes('/home/backlog'))
    ) {
      return normalizePath(activeL3.href);
    }
    return normalizePath(location.pathname).replace(/\/(ready|in-progress|blocked|done)$/i, '');
  }, [activeL3?.href, location.pathname]);

  const isRagLabRoute = /\/rag-lab(?:\/|$)/i.test(String(location.pathname || ''));

  const effectiveL4Items = useMemo(() => {
    if (isRagLabRoute) {
      const basePath = String(location.pathname || '').replace(/\/+$/, '');
      return [
        {
          id: 'rag-lab:library',
          nav_key: 'l4_rag_library',
          slug: 'library',
          label: '1. Document Library',
          href: `${basePath}?step=library`,
          icon: 'book-open',
          data: { group: 'Walkthrough Steps' },
        },
        {
          id: 'rag-lab:chunking',
          nav_key: 'l4_rag_chunking',
          slug: 'chunking',
          label: '2. Chunking',
          href: `${basePath}?step=chunking`,
          icon: 'layers',
          data: { group: 'Walkthrough Steps' },
        },
        {
          id: 'rag-lab:embeddings',
          nav_key: 'l4_rag_embeddings',
          slug: 'embeddings',
          label: '3. Transformers & Embeddings',
          href: `${basePath}?step=embeddings`,
          icon: 'cpu',
          data: { group: 'Walkthrough Steps' },
        },
        {
          id: 'rag-lab:pgvector',
          nav_key: 'l4_rag_pgvector',
          slug: 'pgvector',
          label: '4. Supabase pgvector',
          href: `${basePath}?step=pgvector`,
          icon: 'database',
          data: { group: 'Walkthrough Steps' },
        },
        {
          id: 'rag-lab:retrieval',
          nav_key: 'l4_rag_retrieval',
          slug: 'retrieval',
          label: '5. Retrieve · Augment · Generate',
          href: `${basePath}?step=retrieval`,
          icon: 'search',
          data: { group: 'Walkthrough Steps' },
        },
      ];
    }
    if (isHomeCumulativeTasksL3) {
      const sp = new URLSearchParams(location.search || '');
      const selectedWs = String(sp.get('ws') || '').trim().toLowerCase();
      const selectedProd = String(sp.get('product') || sp.get('app') || '').trim().toLowerCase();
      const sum = homeTasksSummaryData.summary || {};
      const byStatus = sum.byStatus || {};
      const wsCounts = sum.workspaces || {};
      const appCounts = sum.apps || {};
      const baseHref = '/collaboration/home/tasks';

      const items = [
        {
          id: 'home-tasks:mine',
          nav_key: 'l4_home_tasks_mine',
          slug: 'mine',
          label:
            viewAs?.personName || viewAs?.personEmail
              ? `Assigned to ${viewAs.personName || viewAs.personEmail}`
              : 'All Assigned to Me',
          href: `${baseHref}?assignee=me`,
          icon: 'file-text',
          data: { group: 'My Tasks', count: typeof sum.total === 'number' ? sum.total : undefined },
        },
        {
          id: 'home-tasks:unassigned',
          nav_key: 'l4_home_tasks_unassigned',
          slug: 'unassigned',
          label: 'Unassigned',
          href: `${baseHref}?assignee=unassigned`,
          icon: 'circle',
          data: {
            group: 'My Tasks',
            count: typeof sum.unassigned === 'number' ? sum.unassigned : undefined,
          },
        },
        {
          id: 'home-tasks:ready',
          nav_key: 'l4_home_tasks_ready',
          slug: 'ready',
          label: 'Ready',
          href: `${baseHref}?assignee=me&status=ready`,
          icon: 'target',
          data: { group: 'Status', count: typeof byStatus.ready === 'number' ? byStatus.ready : undefined },
        },
        {
          id: 'home-tasks:in_progress',
          nav_key: 'l4_home_tasks_in_progress',
          slug: 'in_progress',
          label: 'In Progress',
          href: `${baseHref}?assignee=me&status=in_progress`,
          icon: 'send',
          data: { group: 'Status', count: typeof byStatus.in_progress === 'number' ? byStatus.in_progress : undefined },
        },
        {
          id: 'home-tasks:blocked',
          nav_key: 'l4_home_tasks_blocked',
          slug: 'blocked',
          label: 'Blocked',
          href: `${baseHref}?assignee=me&status=blocked`,
          icon: 'x-circle',
          data: { group: 'Status', count: typeof byStatus.blocked === 'number' ? byStatus.blocked : undefined },
        },
        {
          id: 'home-tasks:done',
          nav_key: 'l4_home_tasks_done',
          slug: 'done',
          label: 'Done',
          href: `${baseHref}?assignee=me&status=done`,
          icon: 'check-circle-2',
          data: { group: 'Status', count: typeof byStatus.done === 'number' ? byStatus.done : undefined },
        },
      ];

      const wsItems = (homeTasksSummaryData.workspaces || [])
        .filter((w) => !w.is_product && w.slug)
        .filter((w) => (wsCounts[w.slug] || 0) > 0 || selectedWs === String(w.slug).toLowerCase())
        .map((w) => {
          const slugLower = String(w.slug).trim().toLowerCase();
          return {
            id: `home-tasks:ws:${slugLower}`,
            nav_key: `l4_home_tasks_ws_${slugLower}`,
            slug: slugLower,
            label: w.name || slugLower,
            href: `${baseHref}?assignee=me&ws=${encodeURIComponent(slugLower)}`,
            icon: 'building-2',
            data: { group: 'Workspaces', ws: slugLower, count: wsCounts[slugLower] || 0 },
          };
        });

      const productItems = (homeTasksSummaryData.products || [])
        .filter((p) => !p.is_parent && p.slug)
        .filter((p) => (appCounts[p.slug] || 0) > 0 || selectedProd === String(p.slug).toLowerCase())
        .map((p) => {
          const slugLower = String(p.slug).trim().toLowerCase();
          return {
            id: `home-tasks:prod:${slugLower}`,
            nav_key: `l4_home_tasks_prod_${slugLower}`,
            slug: slugLower,
            label: p.name || slugLower,
            href: `${baseHref}?assignee=me&product=${encodeURIComponent(slugLower)}`,
            icon: 'boxes',
            data: { group: 'Products', product: slugLower, count: appCounts[slugLower] || 0 },
          };
        });

      return [...items, ...wsItems, ...productItems];
    }
    if (isBacklogItemsL3Active) {
      const { catalog, countsBySlug, unassignedCount, totalCount } = buildBacklogEpicCatalog({
        epics: backlogEpicData.epics,
        c6951Milestones: backlogEpicData.c6951Milestones,
        milestones: backlogEpicData.milestones,
        workItems: backlogEpicData.workItems,
        workspaceSlug: activeWorkspaceSlug || null,
      });
      const currentEpicParam = String(new URLSearchParams(location.search || '').get('epic') || '')
        .trim()
        .toLowerCase();
      const items = [
        {
          id: 'backlog-epic:all',
          nav_key: 'l4_backlog_items_all',
          slug: 'all',
          label: 'All Items',
          href: backlogItemsBasePath,
          icon: 'layers',
          data: { group: 'Epics', count: totalCount },
        },
        ...catalog.map((ep) => {
          const slugLower = String(ep.slug || '').trim().toLowerCase();
          return {
            id: `backlog-epic:${ep.slug}`,
            nav_key: `l4_backlog_epic_${ep.slug}`,
            slug: ep.slug,
            label: ep.name || ep.slug,
            href: `${backlogItemsBasePath}?epic=${encodeURIComponent(ep.slug)}`,
            icon: 'flag',
            data: {
              group: 'Epics',
              epic_slug: ep.slug,
              count: countsBySlug[slugLower] || 0,
            },
          };
        }),
      ];
      if (unassignedCount > 0 || currentEpicParam === 'unassigned') {
        items.push({
          id: 'backlog-epic:unassigned',
          nav_key: 'l4_backlog_epic_unassigned',
          slug: 'unassigned',
          label: 'Unassigned',
          href: `${backlogItemsBasePath}?epic=unassigned`,
          icon: 'circle',
          data: { group: 'Epics', epic_slug: 'unassigned', count: unassignedCount },
        });
      }
      return items;
    }
    if (!isWsrL3Active) return activeL4Items;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const fmtShort = (startIso, endIso) => {
      const parse = (iso) => {
        const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
      };
      const s = parse(startIso);
      const e = parse(endIso);
      if (s && e) {
        if (s.m === e.m && s.y === e.y) return `${months[s.m - 1]} ${s.d}–${e.d}`;
        return `${months[s.m - 1]} ${s.d}–${months[e.m - 1]} ${e.d}`;
      }
      if (e) return `${months[e.m - 1]} ${e.d}`;
      if (s) return `${months[s.m - 1]} ${s.d}`;
      return '';
    };
    const sorted = [...wsrItems].sort((a, b) => {
      const endA = String(a?.period_end || '');
      const endB = String(b?.period_end || '');
      if (endA !== endB) return endB.localeCompare(endA);
      return String(b?.created_at || '').localeCompare(String(a?.created_at || ''));
    });
    return sorted.map((row) => {
      const range = fmtShort(row.period_start, row.period_end);
      const baseTitle = row.week_label || row.name || row.slug;
      return {
        id: `wsr:${row.id}`,
        nav_key: `wsr_${row.slug}`,
        slug: row.slug,
        label: range ? `${baseTitle} · ${range}` : baseTitle,
        href: `${wsrBasePath}?wsr=${encodeURIComponent(row.slug)}`,
        icon: 'file-text',
        data: {
          group: row.sprint_label || 'Weekly Status Reports',
          wsr_status: row.status || 'Draft',
        },
      };
    });
  }, [
    isHomeCumulativeTasksL3,
    homeTasksSummaryData,
    viewAs?.personName,
    viewAs?.personEmail,
    isBacklogItemsL3Active,
    backlogEpicData,
    activeWorkspaceSlug,
    backlogItemsBasePath,
    location.search,
    isWsrL3Active,
    activeL4Items,
    wsrItems,
    wsrBasePath,
  ]);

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

    if (effectiveL4Items.length > 0) {
      const currentSearchParams = new URLSearchParams(location.search || '');
      const matchesHref = (href) => {
        if (!href) return false;
        if (href.includes('?')) {
          if (fullPath === href) return true;
          const [, rawQs] = href.split('?');
          const entries = Array.from(new URLSearchParams(rawQs).entries());
          return entries.length > 0 && entries.every(([k, v]) => currentSearchParams.get(k) === v);
        }
        if (isBacklogItemsL3Active && currentSearchParams.get('epic')) return false;
        return normalizePath(location.pathname) === normalizePath(href);
      };
      const selected = effectiveL4Items.find((item) => matchesHref(item.href)) || effectiveL4Items[0];
      return formatItem(selected) || activeL3?.label || activeL2?.label || 'Filters';
    }

    return activeL3?.label || activeL2?.label || 'Filters';
  }, [
    lastClickedL4Label,
    isSettingsRoute,
    activeSettingsBladeMeta,
    activeSettingsFilterSlug,
    effectiveL4Items,
    isBacklogItemsL3Active,
    location.search,
    location.pathname,
    fullPath,
    activeL3,
    activeL2,
  ]);

  const filteredL3Rail = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return activeL3Items.length > 0
        ? activeL3Items
        : activeL2Items.filter((item) => !item.is_external);
    }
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
        group: item.is_external
          ? 'Portals'
          : item.level === 1
            ? 'Domains'
            : item.level === 2
              ? 'Sections'
              : 'Views',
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
  const activeMobileHeights = isLandscapeCompact ? mobileShellSpec.landscape : mobileShellSpec.portrait;
  const showMobileFilterButton = isCompactViewport && (isSettingsRoute || isTaxByYearL3Active || effectiveL4Items.length > 0);
  const showMobileL1Bar =
    isCompactViewport &&
    mobileShellSpec.showTopL1Bar &&
    !isSettingsRoute &&
    !navAccessDenied &&
    topbarL1Items.length > 0;
  const hasOtherMobileL2 = activeL2Items.some(
    (item) => !item.is_external && item.nav_key !== 'app_home_portal' && item.label !== 'Home Workspace'
  );
  const isRedundantMobileHomeTier2 =
    isCompactViewport &&
    !isSettingsRoute &&
    isApplyRoute &&
    Boolean(applyWorkspaceSlug) &&
    activeL1?.nav_key === 'hub_home' &&
    !hasOtherMobileL2 &&
    externalL2Portals.length === 0 &&
    !showMobileFilterButton;
  const showTier2Header =
    (!isSettingsRoute || showMobileFilterButton) && !navAccessDenied && !isRedundantMobileHomeTier2;

  const renderL3BodyContent = (collapsedState) => (
    <>
      {isSettingsRoute ? (
        <>
          <div
            className="p-2 border-b"
            style={{ borderColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}
          >
            <Link
              to={
                !isAdminCaller && isFinanceDomainCaller && !activeWorkspaceSlug
                  ? '/collaboration/finance'
                  : !isAdminCaller && (activeWorkspaceSlug || assignedWorkspaceSlug)
                    ? `/collaboration/${activeWorkspaceSlug || assignedWorkspaceSlug}`
                    : '/collaboration'
              }
              onClick={() => setMobileNavOpen(false)}
              className={`flex items-center gap-2 px-2 py-1.5 rounded font-semibold ${
                collapsedState ? 'justify-center' : ''
              }`}
              style={{
                fontSize: 'var(--font-l3-size, 13px)',
                color: 'color-mix(in srgb, currentColor 76%, transparent)',
              }}
              title="Back to Workspace"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              {!collapsedState && <span className="truncate">Back to Workspace</span>}
            </Link>
          </div>

          {!collapsedState && (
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
            {(() => {
              const settingsL2Siblings = settingsCategories.map((c) => c.navItem).filter(Boolean);
              const canDragSettingsL2 =
                !collapsedState &&
                tier2L2Spec.allowSettingsL2 &&
                settingsL2Siblings.length === settingsCategories.length &&
                settingsL2Siblings.length > 1;
              return settingsCategories.map((cat) => {
                const catDrag = getNavDragProps({
                  item: cat.navItem,
                  siblings: settingsL2Siblings,
                  groupKey: 'settings-l2:hub_settings',
                  axis: 'vertical',
                  level: 2,
                  parentId: 'hub_settings',
                  enabled: canDragSettingsL2,
                  label: cat.label,
                });
                return (
                  <div key={cat.key} className="space-y-0.5">
                    {!collapsedState && (
                      <div
                        {...catDrag.dragProps}
                        className={`group flex items-center justify-between gap-1 px-2 py-0.5 rounded font-semibold select-none transition-opacity ${
                          catDrag.isDragging ? 'opacity-50' : ''
                        } ${catDrag.isDraggable ? 'cursor-grab active:cursor-grabbing' : ''}`}
                        style={{
                          fontSize: 'var(--font-meta-size, 10px)',
                          color: 'color-mix(in srgb, currentColor 60%, transparent)',
                          boxShadow: catDrag.dropIndicatorStyle,
                        }}
                        title={
                          catDrag.isDraggable && tier2L2Spec.settingsCategoryReorderTooltip
                            ? tier2L2Spec.settingsCategoryReorderTooltip
                            : undefined
                        }
                      >
                        <span className="truncate">{cat.label}</span>
                        {catDrag.isDraggable && tier2L2Spec.showGripHandle && (
                          <GripVertical className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-60 transition-opacity" />
                        )}
                      </div>
                    )}
                    {(() => {
                      const settingsL3Siblings = cat.items.map((b) => b.navItem).filter(Boolean);
                      const canDragSettingsL3 =
                        !collapsedState && settingsL3Siblings.length === cat.items.length && settingsL3Siblings.length > 1;
                      return cat.items.map((blade) => {
                        const BladeIcon = SETTINGS_BLADE_ICONS[blade.key] || SlidersHorizontal;
                        const isActive = blade.key === activeSettingsBladeMeta.key;
                        const defaultFilterSlug = blade.filters?.[0]?.slug || 'all';
                        const drag = getNavDragProps({
                          item: blade.navItem,
                          siblings: settingsL3Siblings,
                          groupKey: `settings-l3:${cat.key}`,
                          axis: 'vertical',
                          level: 3,
                          parentId: cat.key,
                          enabled: canDragSettingsL3,
                          label: blade.label,
                        });
                        return (
                          <Link
                            key={blade.key}
                            to={`/settings/${blade.key}/${defaultFilterSlug}`}
                            {...drag.dragProps}
                            onClick={(e) => {
                              if (wasRecentlyDragged()) {
                                e.preventDefault();
                                return;
                              }
                              revealL4OnL3Click();
                            }}
                            className={`group flex items-center gap-2 px-2 py-1.5 rounded font-medium select-none transition-opacity ${
                              collapsedState ? 'justify-center' : ''
                            } ${drag.isDragging ? 'opacity-50' : ''} ${
                              drag.isDraggable ? 'cursor-grab active:cursor-grabbing' : ''
                            }`}
                            style={
                              isActive
                                ? {
                                    fontSize: 'var(--font-l3-size, 13px)',
                                    fontWeight: 600,
                                    background: 'var(--accent-soft)',
                                    color: 'var(--accent)',
                                    boxShadow: drag.dropIndicatorStyle,
                                  }
                                : {
                                    fontSize: 'var(--font-l3-size, 13px)',
                                    color: 'color-mix(in srgb, currentColor 76%, transparent)',
                                    boxShadow: drag.dropIndicatorStyle,
                                  }
                            }
                            title={
                              collapsedState
                                ? blade.label
                                : drag.isDraggable
                                  ? 'Drag up/down to reorder'
                                  : undefined
                            }
                          >
                            <BladeIcon className="w-3.5 h-3.5 shrink-0" />
                            {!collapsedState && <span className="truncate flex-1 min-w-0">{blade.label}</span>}
                            {drag.isDraggable && !collapsedState && (
                              <GripVertical className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-60 transition-opacity" />
                            )}
                          </Link>
                        );
                      });
                    })()}
                  </div>
                );
              });
            })()}
          </div>
        </>
      ) : activeL1?.nav_key === 'hub_home' ? (
        <HomeL3Rail
          l3Collapsed={collapsedState}
          onToggleL3={isCompactViewport ? () => setMobileNavOpen(false) : toggleL3}
          navItems={navItems}
          activeWorkspace={activeWorkspaceSlug}
          effectiveRoles={navUserRoles}
          workspaceTargetRole={workspaceTargetRole}
          canReorderNav={canReorderDesktopHtmlDrag && !collapsedState}
          onReorderNavGroup={handleNavGroupReorder}
          onSelectL3={revealL4OnL3Click}
          onOpenShareModal={() => {
            setMobileNavOpen(false);
            setShareModalOpen(true);
          }}
        />
      ) : (
        <>
          <div className="p-2 space-y-1 flex-1">
            {filteredL3Rail.length === 0 && !collapsedState ? (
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
              (() => {
                const l3DragEnabled = !collapsedState && !searchQuery.trim();
                const l3DragLevel = activeL3Items.length > 0 ? 3 : 2;
                const l3DragParentId =
                  activeL3Items.length > 0
                    ? activeL2?.nav_key || activeL2?.id || null
                    : activeL1?.nav_key || activeL1?.id || null;
                const l3GroupKey = `l3:${l3DragLevel}:${l3DragParentId || 'root'}`;
                return filteredL3Rail.map((item) => {
                  const drag = getNavDragProps({
                    item,
                    siblings: filteredL3Rail,
                    groupKey: l3GroupKey,
                    axis: 'vertical',
                    level: l3DragLevel,
                    parentId: l3DragParentId,
                    enabled: l3DragEnabled,
                    label: item.label,
                  });
                  if (item.is_external) {
                    const extHref =
                      buildEmbeddedAppRoute({
                        url: item.href,
                        title: item.label,
                        navKey: item.nav_key || item.slug,
                        workspaceSlug: activeWorkspaceSlug,
                      }) || item.href;
                    const isExtActive = isExternalItemActiveInPane(item);
                    return (
                      <Link
                        key={item.id}
                        to={extHref}
                        {...drag.dragProps}
                        onClick={(e) => {
                          if (wasRecentlyDragged()) {
                            e.preventDefault();
                            return;
                          }
                          revealL4OnL3Click();
                        }}
                        className={`group flex items-center gap-2 px-2 py-1.5 rounded font-medium hover:opacity-90 select-none ${
                          collapsedState ? 'justify-center' : ''
                        } ${drag.isDragging ? 'opacity-50' : ''} ${
                          drag.isDraggable ? 'cursor-grab active:cursor-grabbing' : ''
                        }`}
                        style={
                          isExtActive
                            ? {
                                fontSize: 'var(--font-l3-size, 13px)',
                                fontWeight: 600,
                                background: 'var(--accent-soft)',
                                color: 'var(--accent)',
                                boxShadow: drag.dropIndicatorStyle,
                              }
                            : {
                                fontSize: 'var(--font-l3-size, 13px)',
                                color: 'color-mix(in srgb, currentColor 76%, transparent)',
                                boxShadow: drag.dropIndicatorStyle,
                              }
                        }
                        title={
                          collapsedState
                            ? item.label
                            : drag.isDraggable
                              ? `${item.href} · Drag up/down to reorder`
                              : item.href
                        }
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        {!collapsedState && <span className="truncate flex-1 min-w-0">{item.label}</span>}
                        {drag.isDraggable && !collapsedState && (
                          <GripVertical className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-60 transition-opacity" />
                        )}
                      </Link>
                    );
                  }
                  const isActive = activeL3?.id === item.id || activeL2?.id === item.id;
                  const isFilingNavItem = item.nav_key === 'l3_fin_tax_filing';
                  return (
                    <React.Fragment key={item.id}>
                      <Link
                        to={scopeApplyHref(item.href)}
                        {...drag.dragProps}
                        onClick={(e) => {
                          if (wasRecentlyDragged()) {
                            e.preventDefault();
                            return;
                          }
                          revealL4OnL3Click();
                        }}
                        className={`group flex items-center gap-2 px-2 py-1.5 rounded font-medium select-none transition-opacity ${
                          collapsedState ? 'justify-center' : ''
                        } ${drag.isDragging ? 'opacity-50' : ''} ${
                          drag.isDraggable ? 'cursor-grab active:cursor-grabbing' : ''
                        }`}
                        style={
                          isActive
                            ? {
                                fontSize: 'var(--font-l3-size, 13px)',
                                fontWeight: 600,
                                background: 'var(--accent-soft)',
                                color: 'var(--accent)',
                                boxShadow: drag.dropIndicatorStyle,
                              }
                            : {
                                fontSize: 'var(--font-l3-size, 13px)',
                                color: 'color-mix(in srgb, currentColor 76%, transparent)',
                                boxShadow: drag.dropIndicatorStyle,
                              }
                        }
                        title={
                          collapsedState
                            ? item.label
                            : drag.isDraggable
                              ? 'Drag up/down to reorder'
                              : undefined
                        }
                      >
                        <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                        {!collapsedState && <span className="truncate flex-1 min-w-0">{item.label}</span>}
                        {drag.isDraggable && !collapsedState && (
                          <GripVertical className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-60 transition-opacity" />
                        )}
                      </Link>
                      {isFilingNavItem && !collapsedState && (
                        <div
                          className="ml-5 pl-2 border-l space-y-0.5 py-0.5"
                          style={{ borderColor: 'color-mix(in srgb, currentColor 16%, transparent)' }}
                        >
                          {allTaxYearsFromNav.map((yr) => {
                            const isYrActive = isTaxFilingL3Active && activeFilingYear === yr;
                            return (
                              <button
                                key={yr}
                                type="button"
                                onClick={() => {
                                  applyFilingYear(yr, item.href);
                                  setMobileNavOpen(false);
                                }}
                                className="w-full text-left flex items-center justify-between px-2 py-1 rounded font-mono cursor-pointer transition-colors"
                                style={
                                  isYrActive
                                    ? {
                                        fontSize: 'var(--font-l4-size, 12px)',
                                        fontWeight: 600,
                                        background: 'var(--accent-soft)',
                                        color: 'var(--accent)',
                                      }
                                    : {
                                        fontSize: 'var(--font-l4-size, 12px)',
                                        color: 'color-mix(in srgb, currentColor 65%, transparent)',
                                      }
                                }
                              >
                                <span>{yr}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </React.Fragment>
                  );
                });
              })()
            )}
          </div>

          <div
            className="p-2 border-t"
            style={{ borderColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}
          >
            <Link
              to="/settings/profile/account-info"
              onClick={() => setMobileNavOpen(false)}
              className={`flex items-center gap-2 px-2 py-1.5 rounded font-medium ${
                collapsedState ? 'justify-center' : ''
              }`}
              style={
                isSettingsRoute
                  ? {
                      fontSize: 'var(--font-l3-size, 13px)',
                      fontWeight: 600,
                      background: 'var(--accent-soft)',
                      color: 'var(--accent)',
                    }
                  : {
                      fontSize: 'var(--font-l3-size, 13px)',
                      color: 'color-mix(in srgb, currentColor 76%, transparent)',
                    }
              }
              title="Settings"
            >
              <Settings className="w-3.5 h-3.5 shrink-0" />
              {!collapsedState && <span className="truncate">Settings</span>}
            </Link>
          </div>
        </>
      )}

      {/* Persistent Left-Rail Footer: always displays Invite Others + Logout at the bottom */}
      <div
        className="p-2 border-t space-y-1 shrink-0"
        style={{ borderColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}
      >
        {isAdminCaller && (
          <button
            type="button"
            onClick={() => {
              setMobileNavOpen(false);
              setShareModalOpen(true);
            }}
            className={`w-full flex items-center gap-2 px-2 py-1.5 rounded font-medium cursor-pointer hover:opacity-90 ${
              collapsedState ? 'justify-center' : ''
            }`}
            style={{
              fontSize: 'var(--font-l3-size, 13px)',
              color: 'color-mix(in srgb, currentColor 76%, transparent)',
            }}
            title="Invite Others & Share Workspace"
          >
            <UserPlus className="w-3.5 h-3.5 shrink-0" />
            {!collapsedState && <span className="truncate">Invite Others</span>}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setMobileNavOpen(false);
            void handleAvatarAction('sign_out');
          }}
          className={`w-full flex items-center gap-2 px-2 py-1.5 rounded font-medium cursor-pointer hover:opacity-90 ${
            collapsedState ? 'justify-center' : ''
          }`}
          style={{
            fontSize: 'var(--font-l3-size, 13px)',
            color: 'color-mix(in srgb, currentColor 70%, transparent)',
          }}
          title="Sign out"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          {!collapsedState && <span className="truncate">Sign out</span>}
        </button>
      </div>
    </>
  );

  const renderL4BodyContent = () => (
    <>
      <div className="p-2 space-y-2 flex-1">
        {isSettingsRoute ? (
          <div className="space-y-1">
            {(() => {
              const filters = activeSettingsBladeMeta.filters || [];
              const settingsL4Siblings = filters.map((x) => x.navItem).filter(Boolean);
              const canDragSettingsL4 =
                settingsL4Siblings.length === filters.length && settingsL4Siblings.length > 1;
              const settingsL4ParentId =
                activeSettingsBladeMeta.navItem?.nav_key || activeSettingsBladeMeta.key;
              return filters.map((f, idx) => {
                const isSelected = activeSettingsFilterSlug
                  ? activeSettingsFilterSlug === f.slug
                  : idx === 0;
                const drag = getNavDragProps({
                  item: f.navItem,
                  siblings: settingsL4Siblings,
                  groupKey: `settings-l4:${activeSettingsBladeMeta.key}`,
                  axis: 'vertical',
                  level: 4,
                  parentId: settingsL4ParentId,
                  enabled: canDragSettingsL4,
                  label: f.label,
                });
                return (
                  <Link
                    key={f.slug}
                    to={`/settings/${activeSettingsBladeMeta.key}/${f.slug}`}
                    {...drag.dragProps}
                    onClick={(e) => {
                      if (wasRecentlyDragged()) {
                        e.preventDefault();
                        return;
                      }
                      setLastClickedL4Label(f.label);
                      setMobileFilterOpen(false);
                    }}
                    title={drag.isDraggable ? 'Drag up/down to reorder' : undefined}
                    className={`group flex items-center gap-1.5 px-2.5 py-1.5 rounded font-medium select-none transition-opacity ${
                      drag.isDragging ? 'opacity-50' : ''
                    } ${drag.isDraggable ? 'cursor-grab active:cursor-grabbing' : ''}`}
                    style={
                      isSelected
                        ? {
                            fontSize: 'var(--font-l4-size, 12px)',
                            background: 'var(--accent-soft)',
                            color: 'var(--accent)',
                            fontWeight: 600,
                            boxShadow: drag.dropIndicatorStyle,
                          }
                        : {
                            fontSize: 'var(--font-l4-size, 12px)',
                            color: 'var(--text-muted)',
                            boxShadow: drag.dropIndicatorStyle,
                          }
                    }
                  >
                    <span className="truncate flex-1 min-w-0">{f.label}</span>
                    {drag.isDraggable && (
                      <GripVertical className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-60 transition-opacity" />
                    )}
                  </Link>
                );
              });
            })()}
          </div>
        ) : isWsrL3Active && effectiveL4Items.length === 0 ? (
          <div className="px-2 py-2 space-y-2">
            <div
              style={{
                fontSize: 'var(--font-l4-size, 12px)',
                color: 'var(--text-muted)',
              }}
            >
              {wsrLoading ? 'Loading reports...' : 'No WSRs yet.'}
            </div>
            {!wsrLoading && (
              <Link
                to={`${wsrBasePath}?wsr=new`}
                onClick={() => setMobileFilterOpen(false)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-medium"
                style={{
                  borderColor: 'var(--accent)',
                  background: 'var(--accent-soft)',
                  color: 'var(--accent)',
                }}
              >
                <Plus className="w-3 h-3" />
                <span>New WSR</span>
              </Link>
            )}
          </div>
        ) : isTaxByYearL3Active ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-1 px-1.5 pb-1.5 border-b" style={{ borderColor: 'var(--border)' }}>
              <span
                className="font-mono font-semibold"
                style={{ fontSize: 'var(--font-meta-size, 10px)', color: 'var(--text-muted)' }}
              >
                {selectedTaxYearSet.size}/{allTaxYearsFromNav.length} selected
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => applySelectedTaxYears(allTaxYearsFromNav)}
                  className="px-1.5 py-0.5 rounded font-semibold cursor-pointer hover:opacity-85"
                  style={{
                    fontSize: 'var(--font-meta-size, 10px)',
                    background: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                  title="Select all tax years"
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => applySelectedTaxYears([])}
                  className="px-1.5 py-0.5 rounded font-semibold cursor-pointer hover:opacity-85"
                  style={{
                    fontSize: 'var(--font-meta-size, 10px)',
                    background: 'color-mix(in srgb, currentColor 8%, transparent)',
                    color: 'var(--text-muted)',
                  }}
                  title="Clear all selected years"
                >
                  Clear
                </button>
              </div>
            </div>
            <div className="space-y-1">
              {allTaxYearsFromNav.map((yr) => {
                const isChecked = selectedTaxYearSet.has(yr);
                const toggleYr = () => {
                  const next = new Set(selectedTaxYearSet);
                  if (next.has(yr)) next.delete(yr);
                  else next.add(yr);
                  applySelectedTaxYears(Array.from(next));
                };
                return (
                  <div
                    key={yr}
                    onClick={toggleYr}
                    className="group flex items-center gap-2 px-2.5 py-1.5 rounded font-medium cursor-pointer transition-colors"
                    style={
                      isChecked
                        ? {
                            fontSize: 'var(--font-l4-size, 12px)',
                            background: 'var(--accent-soft)',
                            color: 'var(--accent)',
                            fontWeight: 600,
                          }
                        : {
                            fontSize: 'var(--font-l4-size, 12px)',
                            color: 'var(--text-muted)',
                          }
                    }
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={toggleYr}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Select tax year ${yr}`}
                      className="w-3.5 h-3.5 rounded shrink-0 cursor-pointer accent-blue-500"
                    />
                    <span className="flex-1 min-w-0 truncate tabular-nums">{yr}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        applySelectedTaxYears([yr]);
                        setMobileFilterOpen(false);
                      }}
                      className="opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded text-[10px] font-semibold transition-opacity cursor-pointer"
                      style={{
                        background: 'color-mix(in srgb, currentColor 12%, transparent)',
                        color: 'var(--text-primary)',
                      }}
                      title={`View only ${yr}`}
                    >
                      Only
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : effectiveL4Items.length === 0 ? (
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
                if (isHomeCumulativeTasksL3 && href.includes('?')) {
                  const [, rawQs] = href.split('?');
                  const targetParams = new URLSearchParams(rawQs);
                  const curAssignee = String(currentSearchParams.get('assignee') || 'me').trim().toLowerCase();
                  const curStatus = String(currentSearchParams.get('status') || '').trim().toLowerCase();
                  const curWs = String(currentSearchParams.get('ws') || '').trim().toLowerCase();
                  const curProd = String(currentSearchParams.get('product') || currentSearchParams.get('app') || '').trim().toLowerCase();
                  const tgtAssignee = String(targetParams.get('assignee') || 'me').trim().toLowerCase();
                  const tgtStatus = String(targetParams.get('status') || '').trim().toLowerCase();
                  const tgtWs = String(targetParams.get('ws') || '').trim().toLowerCase();
                  const tgtProd = String(targetParams.get('product') || '').trim().toLowerCase();
                  return (
                    curAssignee === tgtAssignee &&
                    curStatus === tgtStatus &&
                    curWs === tgtWs &&
                    curProd === tgtProd
                  );
                }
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
                if (isBacklogItemsL3Active && currentSearchParams.get('epic')) return false;
                return normalizePath(location.pathname) === normalizePath(href);
              };
              const hasExactMatch = effectiveL4Items.some((item) => matchesItemHref(scopeApplyHref(item.href)));
              const l4ParentId = activeL3?.nav_key || activeL3?.id || null;
              let lastGroup = null;
              return effectiveL4Items.map((f, idx) => {
                const scopedHref = scopeApplyHref(f.href);
                let targetHref = scopedHref;
                if (isTaxFilingL3Active) {
                  const [rawPath, rawQs = ''] = String(scopedHref || '').split('?');
                  const p = new URLSearchParams(rawQs);
                  p.set('year', String(activeFilingYear));
                  targetHref = `${rawPath}?${p.toString()}`;
                }
                const isMatched = matchesItemHref(scopedHref);
                const isExact = isMatched || (!hasExactMatch && idx === 0);
                const count = getL4ItemCount(f);
                const group = f.data?.group || null;
                const showGroupHeader = Boolean(group && group !== lastGroup);
                if (group) lastGroup = group;
                const l4GroupSiblings = group
                  ? effectiveL4Items.filter((x) => (x.data?.group || null) === group)
                  : effectiveL4Items;
                const drag = getNavDragProps({
                  item: f,
                  siblings: l4GroupSiblings,
                  groupKey: `l4:${l4ParentId || 'root'}:${group || 'default'}`,
                  axis: 'vertical',
                  level: 4,
                  parentId: l4ParentId,
                  enabled: !isWsrL3Active && !isTaxByYearL3Active && !isBacklogItemsL3Active && !isHomeTasksL3Active,
                  label: f.label,
                });
                return (
                  <React.Fragment key={f.id}>
                    {showGroupHeader && (
                      <div
                        className={`px-2.5 pb-0.5 font-semibold ${idx === 0 ? 'pt-0.5' : 'pt-2.5'}`}
                        style={{
                          fontSize: 'var(--font-meta-size, 10px)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {group}
                      </div>
                    )}
                    <Link
                      to={targetHref}
                      {...drag.dragProps}
                      onClick={(e) => {
                        if (wasRecentlyDragged()) {
                          e.preventDefault();
                          return;
                        }
                        setLastClickedL4Label(
                          typeof count === 'number' && !String(f.label || '').endsWith(String(count))
                            ? `${f.label} ${count.toLocaleString()}`
                            : String(f.label || '')
                        );
                        setMobileFilterOpen(false);
                      }}
                      title={drag.isDraggable ? 'Drag up/down to reorder' : undefined}
                      className={`group flex items-center gap-2 px-2.5 py-1.5 rounded font-medium transition-colors select-none ${
                        drag.isDragging ? 'opacity-50' : ''
                      } ${drag.isDraggable ? 'cursor-grab active:cursor-grabbing' : ''}`}
                      style={
                        isExact
                          ? {
                              fontSize: 'var(--font-l4-size, 12px)',
                              background: 'var(--accent-soft)',
                              color: 'var(--accent)',
                              fontWeight: 600,
                              boxShadow: drag.dropIndicatorStyle,
                            }
                          : {
                              fontSize: 'var(--font-l4-size, 12px)',
                              color: 'var(--text-muted)',
                              boxShadow: drag.dropIndicatorStyle,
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
                      {drag.isDraggable && (
                        <GripVertical className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-60 transition-opacity" />
                      )}
                      {f.data?.wsr_status && (
                        <span
                          className="shrink-0 px-1.5 py-0.5 rounded-full leading-none"
                          style={
                            isExact
                              ? {
                                  fontSize: 'var(--font-meta-size, 10px)',
                                  background: 'color-mix(in srgb, var(--accent) 18%, transparent)',
                                  color: 'var(--accent)',
                                }
                              : {
                                  fontSize: 'var(--font-meta-size, 10px)',
                                  background: 'color-mix(in srgb, currentColor 8%, transparent)',
                                  color: 'var(--text-muted)',
                                }
                          }
                        >
                          {f.data.wsr_status}
                        </span>
                      )}
                      {typeof count === 'number' && (
                        <span
                          className="shrink-0 font-mono px-1.5 py-0.5 rounded-full leading-none"
                          style={
                            isExact
                              ? {
                                  fontSize: 'var(--font-meta-size, 10px)',
                                  background: 'color-mix(in srgb, var(--accent) 18%, transparent)',
                                  color: 'var(--accent)',
                                }
                              : {
                                  fontSize: 'var(--font-meta-size, 10px)',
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
            onClick={() => setMobileFilterOpen(false)}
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
    </>
  );

  if (!isApplyRoute && !user) {
    return <Outlet />;
  }

  return (
    <div
      data-presentation-mode={presentationMode ? 'true' : 'false'}
      data-workspace={activeWorkspaceSlug ? String(activeWorkspaceSlug).toLowerCase() : ''}
      className="synolic-shell h-dvh w-full overflow-hidden flex flex-col"
      style={{
        background: 'var(--bg-primary)',
        color: 'var(--text-primary)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      {/* TIER 1 TOPBAR (59px desktop / 52px mobile) */}
      {!presentationMode && (
        <>
          {viewAs?.role && (
        <div
          className="shrink-0 px-3 sm:px-4 py-1.5 sm:py-1 border-b flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{
            background: 'var(--accent-soft)',
            borderColor: 'var(--accent)',
            color: 'var(--accent)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate font-medium">
              {viewAs.personName || viewAs.personEmail ? (
                <>
                  Viewing as <span className="font-semibold">{viewAs.personName || viewAs.personEmail}</span>
                  {viewAs.personEmail || viewAs.personStatus ? (
                    <>
                      {' '}
                      (
                      {[viewAs.personName ? viewAs.personEmail : null, viewAs.personStatus]
                        .filter(Boolean)
                        .join(' · ')}
                      )
                    </>
                  ) : null}
                  {' · '}role <span className="font-mono">{viewAs.role}</span>
                </>
              ) : (
                <>
                  Viewing as role <span className="font-mono">{viewAs.role}</span>
                </>
              )}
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
        className={`synolic-shell-header shrink-0 border-b z-50 sticky top-0 ${
          isCompactViewport ? 'flex items-center justify-between gap-2 px-3' : 'grid items-center gap-3'
        }`}
        style={
          isCompactViewport
            ? {
                height: `${activeMobileHeights.tier1HeightPx}px`,
                background: 'var(--bg-topbar, #151b24)',
                color: 'var(--text-topbar, #f1f5f9)',
                borderColor: 'var(--border-topbar, #263041)',
              }
            : {
                height: 'var(--tier1-height, 59px)',
                paddingLeft: '16px',
                paddingRight: '16px',
                gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
                background: 'var(--bg-topbar, #151b24)',
                color: 'var(--text-topbar, #f1f5f9)',
                borderColor: 'var(--border-topbar, #263041)',
              }
        }
      >
        {/* Left: Mobile Drawer Toggle + Brand Identity + Quick Search */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {isCompactViewport && (
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen((v) => !v);
                setMobileFilterOpen(false);
                setRightOpen(false);
              }}
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 cursor-pointer hover:opacity-80"
              style={
                mobileNavOpen
                  ? { background: 'var(--accent-topbar-soft, var(--accent-soft))', color: 'var(--accent-topbar, var(--accent))' }
                  : { color: 'var(--text-topbar, #f1f5f9)' }
              }
              title="Open navigation menu"
              aria-label="Open navigation menu"
              aria-expanded={mobileNavOpen}
            >
              <Menu className="w-4.5 h-4.5" />
            </button>
          )}
          <Link
            to={
              viewAs?.role === 'recruiter' || (!user && location.pathname.startsWith('/apply'))
                ? `/apply/${viewAs?.workspace || 'wtw-ai-architect'}`
                : isAdminCaller && !viewAs?.role && !isApplyRoute
                  ? '/collaboration'
                  : activeWorkspaceSlug
                    ? `/collaboration/${activeWorkspaceSlug}`
                    : !isAdminCaller && isFinanceDomainCaller
                      ? '/collaboration/finance'
                      : !isAdminCaller && assignedWorkspaceSlug
                        ? `/collaboration/${assignedWorkspaceSlug}`
                        : '/collaboration'
            }
            title={
              viewAs?.role === 'recruiter'
                ? 'Candidate Workspace'
                : isAdminCaller && !viewAs?.role && !isApplyRoute
                  ? 'Home Workspace'
                  : activeWorkspaceSlug
                    ? `${activeWorkspaceName || activeWorkspaceSlug} — Home`
                    : !isAdminCaller && isFinanceDomainCaller
                      ? 'Finance Home'
                      : !isAdminCaller && assignedWorkspaceSlug
                        ? `${assignedWorkspaceSlug} — Home`
                        : 'Go to Home'
            }
            aria-label={
              viewAs?.role === 'recruiter'
                ? 'Candidate Workspace'
                : isAdminCaller && !viewAs?.role && !isApplyRoute
                  ? 'Home Workspace'
                  : activeWorkspaceSlug
                    ? `${activeWorkspaceName || activeWorkspaceSlug} — Home`
                    : !isAdminCaller && isFinanceDomainCaller
                      ? 'Finance Home'
                      : !isAdminCaller && assignedWorkspaceSlug
                        ? `${assignedWorkspaceSlug} — Home`
                        : 'Go to Home'
            }
            className="flex items-center gap-2 shrink-0 min-w-0 hover:opacity-80 active:opacity-70 transition-opacity group text-left"
          >
            {workspaceBrandOverride?.logoDarkUrl ? (
              <img
                src={workspaceBrandOverride.logoDarkUrl}
                alt={workspaceBrandOverride.name || activeWorkspaceName || 'Workspace'}
                className="rounded shrink-0 object-contain"
                style={{
                  width: isCompactViewport ? `${activeMobileHeights.logoSizePx}px` : 'var(--logo-size, 40px)',
                  height: isCompactViewport ? `${activeMobileHeights.logoSizePx}px` : 'var(--logo-size, 40px)',
                  maxWidth: isCompactViewport ? undefined : 'calc(var(--tier1-height, 59px) - 12px)',
                  maxHeight: isCompactViewport ? undefined : 'calc(var(--tier1-height, 59px) - 12px)',
                }}
              />
            ) : (
              <BrandLogo
                variant="dark"
                useConfiguredSize={!isCompactViewport}
                sizePx={isCompactViewport ? activeMobileHeights.logoSizePx : undefined}
                className="rounded shrink-0 object-contain"
                style={
                  isCompactViewport
                    ? undefined
                    : {
                        maxWidth: 'calc(var(--tier1-height, 59px) - 12px)',
                        maxHeight: 'calc(var(--tier1-height, 59px) - 12px)',
                      }
                }
              />
            )}
            <span
              className={`font-semibold tracking-tight truncate ${isCompactViewport ? 'text-base' : ''}`}
              style={
                isCompactViewport
                  ? {
                      lineHeight: 1.25,
                      color: 'var(--text-topbar, #f1f5f9)',
                    }
                  : {
                      fontSize: 'var(--font-brand-size, 21px)',
                      lineHeight: 1.25,
                      color: 'var(--text-topbar, #f1f5f9)',
                    }
              }
            >
              {workspaceBrandOverride?.name || appearance.config.brand.name || branding.name}
            </span>
          </Link>

          <div className="hidden lg:flex flex-1 min-w-28 max-w-56">
            <GlobalSearchBox
              items={globalSearchItems}
              value={searchQuery}
              onQueryChange={setSearchQuery}
              onNavigate={(href) => {
                const matchedItem = globalSearchItems.find((g) => g.href === href);
                openUrlInEditorPane(href, {
                  title: matchedItem?.label || '',
                  navKey: String(matchedItem?.id || ''),
                });
              }}
              spec={searchBoxSpec}
              surfaceTone="dark-chrome"
              fullWidth
            />
          </div>
        </div>

        {/* Center: Canonical L1 Navigation (Desktop inline; dedicated scrollable top bar on mobile) */}
        {!isCompactViewport && (
          <nav className="synolic-shell-nav flex items-center justify-center gap-1 overflow-x-auto py-1 no-scrollbar min-w-0">
            {topbarL1Items.map((item) => {
              const isActive = activeL1?.id === item.id;
              const drag = getNavDragProps({
                item,
                siblings: topbarL1Items,
                groupKey: 'l1',
                axis: 'horizontal',
                level: 1,
                parentId: null,
                enabled: true,
                label: item.label,
              });
              return (
                <Link
                  key={item.id}
                  to={scopeApplyHref(item.href)}
                  {...drag.dragProps}
                  onClick={(e) => {
                    if (wasRecentlyDragged()) e.preventDefault();
                  }}
                  title={drag.isDraggable ? 'Drag left/right to reorder' : undefined}
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap select-none ${
                    drag.isDragging ? 'opacity-50' : ''
                  } ${drag.isDraggable ? 'cursor-grab active:cursor-grabbing' : ''}`}
                  style={
                    isActive
                      ? {
                          fontSize: 'var(--font-l1-size, 16px)',
                          fontWeight: 600,
                          background: 'var(--bg-topbar-elevated, #1c2430)',
                          color: 'var(--text-topbar, #f1f5f9)',
                          border: '1px solid var(--border-topbar-strong, #334155)',
                          boxShadow: drag.dropIndicatorStyle,
                        }
                      : {
                          fontSize: 'var(--font-l1-size, 16px)',
                          color: 'color-mix(in srgb, var(--text-topbar, #f1f5f9) 92%, transparent)',
                          boxShadow: drag.dropIndicatorStyle,
                        }
                  }
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        )}

        {/* Right: Workspace Switcher + Utilities + Avatar */}
        <div className="flex items-center justify-end gap-1.5 sm:gap-2 relative shrink-0">
          <CloudBaudWorkspaceSwitcher
            variant="topbar"
            activeWorkspace={navAccessDenied ? null : activeWorkspaceSlug}
            appName={branding.name}
            activeRoles={navAccessDenied ? [] : navUserRoles}
            fallbackRoles={navRealRoles}
          />
          <span
            className="hidden sm:inline-block h-4 w-px shrink-0"
            style={{ background: 'var(--border-topbar, #263041)' }}
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={() => {
              const nextMode = appearance.config.mode === 'dark' ? 'light' : 'dark';
              appearance.toggleMode();
              setTheme(nextMode);
            }}
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer hover:opacity-80"
            style={{ color: 'var(--text-topbar-muted, #94a3b8)' }}
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label="Toggle color theme"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setPresentationMode(true)}
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer hover:opacity-80"
            style={{ color: 'var(--text-topbar-muted, #94a3b8)' }}
            title="Presentation Mode (Ctrl+Shift+P)"
            aria-label="Enter Presentation Mode"
          >
            <Presentation className="w-3.5 h-3.5" />
          </button>

          {!isCompactViewport && (
            <>
              {user && !isRecruiterWorkspace && isAdminCaller && (
                <button
                  type="button"
                  onClick={() => setShareModalOpen(true)}
                  className="h-7 px-2 rounded-lg border flex items-center gap-1.5 transition-colors cursor-pointer hover:opacity-85"
                  style={{
                    backgroundColor: 'var(--bg-topbar-elevated, #1c2430)',
                    borderColor: 'var(--border-topbar, #263041)',
                    color: 'var(--text-topbar, #f1f5f9)',
                  }}
                  title="Share & Invite Members"
                  aria-label="Share and invite workspace members"
                >
                  <UserPlus className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden md:inline text-xs font-medium">Share</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setRightOpen(true)}
                className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer relative hover:opacity-80"
                style={{ color: 'var(--text-topbar-muted, #94a3b8)' }}
                title="Notifications & Activity"
                aria-label="Open notifications pane"
              >
                <Bell className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              setRightOpen((v) => !v);
              setMobileNavOpen(false);
              setMobileFilterOpen(false);
            }}
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer hover:opacity-80"
            style={
              rightOpen
                ? { background: 'var(--accent-topbar-soft, var(--accent-soft))', color: 'var(--accent-topbar, var(--accent))' }
                : { color: 'var(--text-topbar-muted, #94a3b8)' }
            }
            title="Toggle AI Assistant Pane"
            aria-label="Toggle AI Assistant Pane"
          >
            <Bot className="w-3.5 h-3.5" />
          </button>

          <div
            className="w-px h-4 mx-0.5"
            style={{ background: 'var(--border-topbar, #263041)' }}
            aria-hidden="true"
          />

          <div className="relative" ref={avatarMenuRef}>
            <button
              type="button"
              onClick={() => setAvatarOpen((v) => !v)}
              className="flex h-6 w-6 items-center justify-center rounded-full border text-xs font-bold cursor-pointer hover:opacity-90 transition-all overflow-hidden"
              style={{
                background: 'var(--bg-topbar-elevated, #1c2430)',
                color: 'var(--text-topbar, #f1f5f9)',
                borderColor: 'var(--border-topbar-strong, #334155)',
              }}
              title={
                isViewAsPreview
                  ? `Viewing as ${displayedFullName}${displayedEmail ? ` (${displayedEmail})` : ''}`
                  : user?.email
                    ? `${user.email} (${navUserRoles[0] || 'member'})`
                    : 'User Account'
              }
              aria-label="Open avatar menu"
            >
              {displayedAvatarUrl ? (
                <img
                  src={displayedAvatarUrl}
                  alt={displayedFullName || 'User avatar'}
                  className="h-full w-full object-cover"
                />
              ) : (
                getInitials(
                  isViewAsPreview
                    ? { email: displayedEmail, user_metadata: { full_name: displayedFullName } }
                    : liveProfile.full_name
                      ? { ...user, user_metadata: { ...user?.user_metadata, full_name: liveProfile.full_name } }
                      : user
                )
              )}
            </button>

            {avatarOpen && (
              <div
                className="absolute top-9 right-0 w-72 max-w-[calc(100vw-24px)] max-h-[calc(100vh-72px)] overflow-y-auto border rounded-xl shadow-sm py-1.5 z-50"
                style={{
                  fontSize: 'var(--font-l4-size, 12px)',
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
                    {displayedFullName}
                  </p>
                  {(displayedNickname || displayedPronouns) && (
                    <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                      {displayedNickname && (
                        <span className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                          “{displayedNickname}”
                        </span>
                      )}
                      {displayedPronouns && (
                        <span
                          className="inline-flex items-center px-1.5 py-0.5 rounded-full font-medium"
                          style={{
                            fontSize: 'var(--font-meta-size, 10px)',
                            background: 'var(--accent-soft)',
                            color: 'var(--accent)',
                          }}
                        >
                          {displayedPronouns}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <p
                      className="font-mono truncate min-w-0"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {displayedEmail}
                    </p>
                    {navUserRoles[0] && (
                      <span
                        className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-full font-semibold"
                        style={{
                          fontSize: 'var(--font-meta-size, 10px)',
                          background: 'var(--accent-soft)',
                          color: 'var(--accent)',
                        }}
                      >
                        {navUserRoles[0]}
                      </span>
                    )}
                  </div>
                </div>
                <AvatarViewAsSection
                  canViewAs={viewAsCatalog.canViewAs}
                  loading={viewAsCatalog.loading}
                  activeViewAsRole={viewAs?.role || null}
                  activeViewAsLabel={viewAs?.personName || viewAs?.personEmail || viewAs?.role || null}
                  activePersonId={viewAs?.personId || null}
                  workspaceLabel={viewAsCatalog.targetWorkspaceName}
                  isWorkspaceScoped={viewAsCatalog.isWorkspaceScoped}
                  workspaces={viewAsCatalog.workspaces}
                  selectedWorkspaceSlug={viewAsCatalog.selectedWorkspaceSlug}
                  onSelectWorkspace={viewAsCatalog.setSelectedWorkspaceSlug}
                  people={viewAsCatalog.people}
                  emptyHint={
                    viewAsCatalog.targetWorkspaceSlug
                      ? 'No accounts invited to this workspace yet.'
                      : 'Select a workspace to view its invited & accepted accounts.'
                  }
                  onSelectPerson={(person) => {
                    viewAsCatalog.handleSelectPerson(person);
                    setAvatarOpen(false);
                  }}
                  onOpenInvitePath={(person) => {
                    viewAsCatalog.handleOpenInvitePath(person);
                    setAvatarOpen(false);
                  }}
                  onExitViewAs={() => {
                    viewAsCatalog.handleResetPersona();
                    setAvatarOpen(false);
                  }}
                  onExpandChange={(nextExpanded) => {
                    if (nextExpanded && user?.id) {
                      void viewAsCatalog.ensureLoaded();
                    }
                  }}
                />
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

      {/* MOBILE TOP L1 STRIP (Scrollable pill row directly below Tier 1 to reduce navigation friction) */}
      {showMobileL1Bar && (
        <div
          className="synolic-shell-header shrink-0 border-b relative z-40 transition-colors"
          style={{
            height: `${activeMobileHeights.mobileL1HeightPx}px`,
            background: 'var(--bg-secondary)',
            borderColor: 'rgb(var(--tw-border))',
          }}
        >
          <nav
            aria-label="Primary sections"
            className="synolic-shell-nav flex items-center gap-1.5 overflow-x-auto no-scrollbar touch-scroll h-full px-3 pr-7"
          >
            {topbarL1Items.map((item) => {
              const isActive = activeL1?.id === item.id;
              return (
                <Link
                  key={item.id}
                  to={scopeApplyHref(item.href)}
                  className="px-2.5 py-1 rounded-md font-medium whitespace-nowrap shrink-0 transition-colors"
                  style={
                    isActive
                      ? {
                          fontSize: 'var(--font-l2-size, 13px)',
                          fontWeight: 600,
                          background: 'var(--accent-soft)',
                          color: 'var(--accent)',
                          border: '1px solid color-mix(in srgb, var(--accent) 30%, transparent)',
                        }
                      : {
                          fontSize: 'var(--font-l2-size, 13px)',
                          color: 'color-mix(in srgb, var(--text-primary) 88%, transparent)',
                        }
                  }
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-0 bottom-0 w-7"
            style={{ background: 'linear-gradient(to left, var(--bg-secondary), transparent)' }}
          />
        </div>
      )}
        </>
      )}

      {/* TIER 2 SUB-HEADER (clean L2 domain tabs hydrated from component-tier2-l2-bar screen primitive) */}
      {!presentationMode && showTier2Header && (
        <header
          ref={l2HeaderRef}
          className="synolic-shell-header synolic-tier2-bar shrink-0 border-b flex items-center gap-2 px-2.5 sm:px-3 relative z-30 transition-colors"
          style={{
            height: isCompactViewport
              ? `${activeMobileHeights.tier2HeightPx}px`
              : tier2L2Spec.heightPx
                ? `${tier2L2Spec.heightPx}px`
                : 'var(--tier2-height, 40px)',
            background: 'var(--bg-l2, var(--bg-surface))',
            borderColor: 'var(--border-l2, rgb(var(--tw-border)))',
            color: 'var(--text-l2, var(--text-primary))',
          }}
        >
          {showMobileFilterButton && (
            <>
              <button
                type="button"
                onClick={() => {
                  setMobileFilterOpen((v) => !v);
                  setMobileNavOpen(false);
                  setRightOpen(false);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-medium shrink-0 cursor-pointer transition-colors"
                style={
                  mobileFilterOpen
                    ? {
                        fontSize: 'var(--font-l3-size, 13px)',
                        background: 'var(--accent-soft)',
                        borderColor: 'var(--accent)',
                        color: 'var(--accent)',
                      }
                    : {
                        fontSize: 'var(--font-l3-size, 13px)',
                        background: 'var(--bg-secondary)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)',
                      }
                }
                aria-label="Toggle section filters"
                aria-expanded={mobileFilterOpen}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span className="max-w-30 truncate">{collapsedL4Label || 'Sections'}</span>
              </button>
              {!isSettingsRoute && (
                <span
                  className="h-4 w-px shrink-0"
                  style={{ background: 'var(--border)' }}
                  aria-hidden="true"
                />
              )}
            </>
          )}
          {!isSettingsRoute && (
          <nav
            ref={l2NavRef}
            className="synolic-shell-nav flex items-center gap-1 h-full overflow-x-auto no-scrollbar touch-scroll min-w-0 flex-1"
          >
            {activeWorkspaceSlug && isAdminCaller && !viewAs?.role && !isApplyRoute && (
              <>
                <Link
                  to="/collaboration"
                  className="inline-flex items-center gap-1.5 h-full px-3 border-b-2 border-transparent rounded-none bg-transparent font-medium transition-colors whitespace-nowrap shrink-0 hover:opacity-90"
                  style={{
                    fontSize: 'var(--font-l2-size, 14px)',
                    color: 'var(--text-secondary)',
                    borderBottomColor: 'transparent',
                  }}
                  title="Back to Home Workspace"
                >
                  <Home className="w-3.5 h-3.5 shrink-0" />
                  <span>Home Workspace</span>
                </Link>
                {activeL2Items.some(
                  (item) => !item.is_external && item.nav_key !== 'app_home_portal' && item.label !== 'Home Workspace'
                ) && (
                  <span
                    className="h-4 w-px mx-1 shrink-0"
                    style={{ background: 'var(--border)' }}
                    aria-hidden="true"
                  />
                )}
              </>
            )}
            {isApplyRoute && applyWorkspaceSlug && (() => {
              const isOnWorkspaceHome = activeL1?.nav_key === 'hub_home';
              const hasOtherL2 = activeL2Items.some(
                (item) => !item.is_external && item.nav_key !== 'app_home_portal' && item.label !== 'Home Workspace'
              );
              return (
                <>
                  <Link
                    to={`/apply/${applyWorkspaceSlug}`}
                    className="inline-flex items-center gap-1.5 h-full px-3 border-b-2 rounded-none bg-transparent font-medium transition-colors whitespace-nowrap"
                    style={
                      isOnWorkspaceHome
                        ? {
                            fontSize: 'var(--font-l2-size, 14px)',
                            fontWeight: 600,
                            color: 'var(--accent)',
                            borderBottomColor: 'var(--accent)',
                          }
                        : {
                            fontSize: 'var(--font-l2-size, 14px)',
                            color: 'var(--text-secondary)',
                            borderBottomColor: 'transparent',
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
            {(() => {
              const visibleInternalL2 = activeL2Items.filter(
                (l2) =>
                  !l2.is_external &&
                  !(
                    isApplyRoute &&
                    applyWorkspaceSlug &&
                    (l2.nav_key === 'app_home_portal' || l2.label === 'Home Workspace')
                  )
              );
              const isRightAlignedL2 = (l2) =>
                String(l2.l2_align || l2.data?.l2_align || l2.data?.align || '')
                  .trim()
                  .toLowerCase() === 'right';
              const leftInternalL2 = visibleInternalL2.filter((l2) => !isRightAlignedL2(l2));
              const rightInternalL2 = visibleInternalL2.filter(isRightAlignedL2);
              const l2ParentId = activeL1?.nav_key || activeL1?.id || null;
              const canDragInternalL2 =
                canReorderL2 &&
                (tier2L2Spec.allowCrossAlign
                  ? visibleInternalL2.length >= 2
                  : leftInternalL2.length >= 2 || rightInternalL2.length >= 2);
              const canDragExternalL2 =
                canReorderL2 && tier2L2Spec.allowExternalPortals && externalL2Portals.length >= 2;

              const canDragInternalZone = (zone) =>
                canReorderL2 &&
                (tier2L2Spec.allowCrossAlign
                  ? visibleInternalL2.length >= 2
                  : (zone === 'right' ? rightInternalL2.length : leftInternalL2.length) >= 2);

              const startL2PointerDrag = (e, { item, label, kind, sourceZone }) => {
                if (!canReorderL2 || e.button !== 0 || e.pointerType === 'touch') return;
                if (kind === 'internal' && !canDragInternalZone(sourceZone)) return;
                if (kind === 'external' && !canDragExternalL2) return;
                const rect = e.currentTarget.getBoundingClientRect();
                l2DragSessionRef.current = {
                  itemId: String(item.id),
                  label: String(label || item.label || item.name || 'Item'),
                  kind,
                  sourceZone,
                  startX: e.clientX,
                  startY: e.clientY,
                  grabOffsetX: e.clientX - rect.left,
                  pillTop: rect.top,
                  pillHeight: rect.height,
                  pillWidth: rect.width,
                  pointerId: e.pointerId,
                  activated: false,
                  leftItems: leftInternalL2,
                  rightItems: rightInternalL2,
                  extItems: externalL2Portals,
                  l2ParentId,
                  allowCrossAlign: tier2L2Spec.allowCrossAlign,
                  dragThresholdPx: tier2L2Spec.dragThresholdPx,
                  autoScrollEdgePx: tier2L2Spec.autoScrollEdgePx,
                  autoScrollStepPx: tier2L2Spec.autoScrollStepPx,
                  rightZoneThresholdPx: tier2L2Spec.rightZoneThresholdPx,
                };
                setL2DragListening(true);
              };

              const registerL2TabRef = (id) => (el) => {
                const key = String(id);
                if (el) l2TabRefs.current.set(key, el);
                else l2TabRefs.current.delete(key);
              };

              const shouldSuppressL2Click = () =>
                (tier2L2Spec.clickSuppressMs > 0 &&
                  Date.now() - l2JustDraggedAtRef.current < tier2L2Spec.clickSuppressMs) ||
                wasRecentlyDragged();

              const renderInternalL2Tab = (l2, zone) => {
                const isActive = !isEmbeddedAppRoute && activeL2?.id === l2.id;
                const isHomePortalTab = l2.nav_key === 'app_home_portal' || l2.label === 'Home Workspace';
                const tabLabel = isHomePortalTab && activeWorkspaceName ? activeWorkspaceName : l2.label;
                const tabHref =
                  isHomePortalTab && isApplyRoute && applyWorkspaceSlug
                    ? `/apply/${applyWorkspaceSlug}`
                    : scopeApplyHref(l2.href);
                const isPointerDragging = l2PointerDrag?.itemId === String(l2.id);
                const canDragThisTab = canDragInternalZone(zone);
                return (
                  <Link
                    key={l2.id}
                    ref={registerL2TabRef(l2.id)}
                    to={tabHref}
                    draggable={canDragThisTab ? false : undefined}
                    onDragStart={canDragThisTab ? (e) => e.preventDefault() : undefined}
                    onPointerDown={
                      canDragThisTab
                        ? (e) =>
                            startL2PointerDrag(e, {
                              item: l2,
                              label: tabLabel,
                              kind: 'internal',
                              sourceZone: zone,
                            })
                        : undefined
                    }
                    onClick={(e) => {
                      if (shouldSuppressL2Click()) e.preventDefault();
                    }}
                    title={canDragThisTab && tier2L2Spec.reorderTooltip ? tier2L2Spec.reorderTooltip : undefined}
                    className={`group inline-flex items-center gap-1.5 h-full px-3 border-b-2 rounded-none bg-transparent font-medium transition-colors whitespace-nowrap shrink-0 select-none ${
                      isPointerDragging ? 'opacity-35' : ''
                    } ${canDragThisTab ? 'cursor-grab active:cursor-grabbing' : ''}`}
                    style={
                      isActive
                        ? {
                            fontSize: 'var(--font-l2-size, 14px)',
                            fontWeight: 600,
                            color: 'var(--accent)',
                            borderBottomColor: 'var(--accent)',
                          }
                        : {
                            fontSize: 'var(--font-l2-size, 14px)',
                            color: 'var(--text-secondary)',
                            borderBottomColor: 'transparent',
                          }
                    }
                  >
                    {canDragThisTab && tier2L2Spec.showGripHandle && (
                      <GripVertical className="w-3 h-3 shrink-0 opacity-30 group-hover:opacity-75 transition-opacity" />
                    )}
                    <span>{tabLabel}</span>
                  </Link>
                );
              };
              const hasLeftContent =
                leftInternalL2.length > 0 ||
                (isApplyRoute && Boolean(applyWorkspaceSlug)) ||
                Boolean(activeWorkspaceSlug && isAdminCaller && !viewAs?.role && !isApplyRoute);
              const alignExternalRight = tier2L2Spec.externalPortalsAlign !== 'left';
              const renderExternalSiteLinks = () =>
                externalL2Portals.map((portal) => {
                  const baseTitle = portal.data?.portal_role
                    ? `${portal.label} — ${portal.data.portal_role}`
                    : portal.href;
                  const portalRoute =
                    buildEmbeddedAppRoute({
                      url: portal.href,
                      title: portal.label,
                      navKey: portal.nav_key || portal.slug,
                      workspaceSlug: activeWorkspaceSlug,
                    }) || portal.href;
                  const isPortalActive = isExternalItemActiveInPane(portal);
                  const isPointerDragging = l2PointerDrag?.itemId === String(portal.id);
                  return (
                    <Link
                      key={portal.id}
                      ref={registerL2TabRef(portal.id)}
                      to={portalRoute}
                      draggable={canDragExternalL2 ? false : undefined}
                      onDragStart={canDragExternalL2 ? (e) => e.preventDefault() : undefined}
                      onPointerDown={
                        canDragExternalL2
                          ? (e) =>
                              startL2PointerDrag(e, {
                                item: portal,
                                label: portal.label,
                                kind: 'external',
                                sourceZone: 'ext',
                              })
                          : undefined
                      }
                      onClick={(e) => {
                        if (shouldSuppressL2Click()) e.preventDefault();
                      }}
                      title={
                        canDragExternalL2 && tier2L2Spec.reorderTooltip
                          ? `${baseTitle} · ${tier2L2Spec.reorderTooltip}`
                          : baseTitle
                      }
                      className={`group inline-flex items-center gap-1.5 h-full px-2.5 border-b-2 rounded-none bg-transparent font-medium transition-colors whitespace-nowrap shrink-0 hover:opacity-85 select-none ${
                        isPointerDragging ? 'opacity-35' : ''
                      } ${canDragExternalL2 ? 'cursor-grab active:cursor-grabbing' : ''}`}
                      style={
                        isPortalActive
                          ? {
                              fontSize: 'var(--font-l2-size, 14px)',
                              fontWeight: 600,
                              borderBottomColor: 'var(--accent)',
                              color: 'var(--accent)',
                            }
                          : {
                              fontSize: 'var(--font-l2-size, 14px)',
                              borderBottomColor: 'transparent',
                              color: 'var(--text-secondary)',
                            }
                      }
                    >
                      {canDragExternalL2 && tier2L2Spec.showGripHandle && (
                        <GripVertical className="w-3 h-3 shrink-0 opacity-30 group-hover:opacity-75 transition-opacity" />
                      )}
                      <span>{portal.label}</span>
                      <ExternalLink className="w-3 h-3 shrink-0 opacity-70" />
                    </Link>
                  );
                });
              const hasRightGroup =
                rightInternalL2.length > 0 || (alignExternalRight && externalL2Portals.length > 0);
              return (
                <>
                  {leftInternalL2.map((l2) => renderInternalL2Tab(l2, 'left'))}
                  {!alignExternalRight && externalL2Portals.length > 0 && (
                    <>
                      {hasLeftContent && (
                        <span
                          className="h-4 w-px mx-1.5 shrink-0"
                          style={{ background: 'var(--border)' }}
                          aria-hidden="true"
                        />
                      )}
                      <div className="flex items-center gap-1 h-full shrink-0" data-l2-zone="site-links">
                        {renderExternalSiteLinks()}
                      </div>
                    </>
                  )}
                  {hasRightGroup && (
                    <div className="ml-auto pl-2 flex items-center gap-1 h-full shrink-0">
                      {rightInternalL2.length > 0 && (
                        <>
                          {hasLeftContent && (
                            <span
                              className="h-4 w-px mr-1 shrink-0"
                              style={{ background: 'var(--border)' }}
                              aria-hidden="true"
                            />
                          )}
                          <div ref={l2RightZoneRef} className="flex items-center gap-1 h-full shrink-0">
                            {rightInternalL2.map((l2) => renderInternalL2Tab(l2, 'right'))}
                          </div>
                        </>
                      )}
                      {alignExternalRight && externalL2Portals.length > 0 && (
                        <>
                          {(hasLeftContent || rightInternalL2.length > 0) && (
                            <span
                              className="h-4 w-px mx-1 shrink-0"
                              style={{ background: 'var(--border)' }}
                              aria-hidden="true"
                            />
                          )}
                          <div className="flex items-center gap-1 h-full shrink-0" data-l2-zone="site-links">
                            {renderExternalSiteLinks()}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </>
              );
            })()}
          </nav>
          )}
          {tier2L2Spec.showDropIndicator && l2PointerDrag?.indicatorX != null && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute z-60"
              style={{
                top: `${tier2L2Spec.indicatorInsetYPx}px`,
                bottom: `${tier2L2Spec.indicatorInsetYPx}px`,
                width: `${tier2L2Spec.indicatorWidthPx}px`,
                borderRadius: '9999px',
                background: 'var(--accent)',
                left: `${l2PointerDrag.indicatorX}px`,
              }}
            />
          )}
          {tier2L2Spec.showDragGhost && l2PointerDrag && (
            <div
              aria-hidden="true"
              className="pointer-events-none fixed z-100 shadow-md rounded-none border-b-2 px-3 flex items-center gap-1.5 font-medium whitespace-nowrap"
              style={{
                left: `${l2PointerDrag.clientX - l2PointerDrag.grabOffsetX}px`,
                top: `${l2PointerDrag.pillTop}px`,
                height: `${l2PointerDrag.pillHeight}px`,
                fontSize: 'var(--font-l2-size, 14px)',
                background: 'var(--bg-surface)',
                borderBottomColor: 'var(--accent)',
                color: 'var(--accent)',
              }}
            >
              {tier2L2Spec.showGripHandle && (
                <GripVertical className="w-3 h-3 shrink-0 opacity-70" style={{ color: 'var(--accent)' }} />
              )}
              <span>{l2PointerDrag.label}</span>
            </div>
          )}
        </header>
      )}

      {/* BODY: Desktop 4-Column Layout vs Mobile Full-Width Canvas + Slide-Over Drawers */}
      <div
        className={`flex-1 min-h-0 flex overflow-hidden transition-[padding] duration-200 ${
          presentationMode ? 'pb-0' : footerVisible ? 'pb-10' : 'pb-3'
        }`}
      >
        {!presentationMode && !isCompactViewport && !navAccessDenied ? (
          <>
            {/* COLUMN 1: L3 LEFT RAIL */}
            {l3Collapsed ? (
              <button
                type="button"
                onClick={toggleL3}
                className="synolic-shell-aside nav-dark-surface w-8 shrink-0 border-r flex flex-col items-center justify-center gap-2 cursor-pointer transition-[width] duration-150 select-none"
                style={{
                  borderColor: 'color-mix(in srgb, currentColor 12%, transparent)',
                }}
                title={`Expand ${isSettingsRoute ? activeSettingsBladeMeta?.label || 'Settings' : activeL3?.label || (activeL2?.nav_key === 'app_home_portal' && l3WorkspaceLabel ? l3WorkspaceLabel : activeL2?.label) || activeL1?.label || 'Workspace'}`}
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
                    : activeL3?.label || (activeL2?.nav_key === 'app_home_portal' && l3WorkspaceLabel ? l3WorkspaceLabel : activeL2?.label) || activeL1?.label || 'Workspace'}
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
                  <span className="px-1 font-semibold truncate" style={{ fontSize: 'var(--font-l3-size, 13px)' }}>
                    {isSettingsRoute
                      ? 'Settings'
                      : activeL1?.nav_key !== 'hub_home' && activeL3Items.length === 0 && activeL2Items.length > 0
                        ? activeL1?.label || 'Workspace'
                        : (activeL2?.nav_key === 'app_home_portal' && l3WorkspaceLabel ? l3WorkspaceLabel : activeL2?.label) ||
                          l3WorkspaceLabel ||
                          activeL1?.label ||
                          'Workspace'}
                  </span>
                  <button
                    type="button"
                    onClick={toggleL3}
                    className="p-1 rounded cursor-pointer hover:opacity-80"
                    title="Collapse navigation rail"
                    aria-label="Collapse navigation rail"
                  >
                    <PanelLeftClose className="w-3.5 h-3.5" />
                  </button>
                </div>
                {renderL3BodyContent(false)}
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
                      {isSettingsRoute
                        ? activeSettingsBladeMeta.label
                        : isRagLabRoute
                        ? 'AI & RAG Lab'
                        : isTaxFilingL3Active
                        ? `${activeFilingYear} Filing`
                        : isTaxByYearL3Active
                        ? 'Tax Years'
                        : activeL3?.label || activeL2?.label || 'Filters'}
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {isWsrL3Active && (
                        <Link
                          to={`${wsrBasePath}?wsr=new`}
                          className="p-1 rounded cursor-pointer hover:opacity-80"
                          style={{ color: 'var(--accent)' }}
                          title="New Weekly Status Report"
                          aria-label="New Weekly Status Report"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </Link>
                      )}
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
                  </div>
                  {renderL4BodyContent()}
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
          </>
        ) : null}

        {/* OFFICE-FLUSH CENTER CANVAS */}
        <main
          className={`flex-1 min-w-0 min-h-0 flex flex-col ${
            isEmbeddedAppRoute ||
            Boolean(
              resolveEmbeddedAppForNavNode({
                node: matchedNode,
                pathname: location.pathname,
                navMode: navMeta.navMode,
                navAppSlug: navMeta.navAppSlug,
                targetDomain: navMeta.targetDomain,
                workspaceSlug: activeWorkspaceSlug,
              })
            )
              ? 'overflow-hidden'
              : 'overflow-auto'
          } rounded-none border-0 pb-(--mobile-bottom-bar-height,0px) lg:pb-0 ${
            resizingPane ? 'pointer-events-none select-none' : ''
          }`}
          style={{ background: 'var(--bg-primary)' }}
        >
          {navAccessDenied ? (
            <div className="flex-1 flex items-center justify-center p-6">
              <div
                className="w-full max-w-md rounded-xl border p-6 space-y-4 shadow-sm"
                style={{
                  background: 'var(--bg-surface)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              >
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0"
                    style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold">
                      {isAdminCaller ? 'Workspace Access Denied' : 'Access Restricted'}
                    </h2>
                    {isAdminCaller && (
                      <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                        HTTP {navAccessDenied.status} · {navAccessDenied.workspace || activeWorkspaceSlug || 'workspace'}
                      </p>
                    )}
                  </div>
                </div>
                <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {isAdminCaller ? navAccessDenied.error : 'You do not have access to this page.'}
                </p>
                <div
                  className="rounded-lg border px-3 py-2 text-xs space-y-1"
                  style={{
                    background: 'var(--bg-secondary)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <div>
                    Signed in as:{' '}
                    <span className="font-mono font-medium" style={{ color: 'var(--text-primary)' }}>
                      {user?.email || 'unknown'}
                    </span>
                  </div>
                  {isAdminCaller && (
                    <div>
                      Target workspace:{' '}
                      <span className="font-mono font-medium" style={{ color: 'var(--text-primary)' }}>
                        {navAccessDenied.workspace || activeWorkspaceSlug || 'unknown'}
                      </span>
                      {navAccessDenied.navAppSlug ? ` (${navAccessDenied.navAppSlug})` : ''}
                    </div>
                  )}
                </div>
                <div className="pt-1 flex items-center justify-end">
                  <Link
                    to={
                      isAdminCaller
                        ? '/collaboration'
                        : (navAccessDenied.assignedWorkspace || assignedWorkspaceSlug)
                          ? `/collaboration/${navAccessDenied.assignedWorkspace || assignedWorkspaceSlug}`
                          : '/login'
                    }
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-opacity hover:opacity-90"
                    style={{
                      background: 'var(--accent)',
                      color: 'var(--accent-fg, #ffffff)',
                    }}
                  >
                    <Home className="w-3.5 h-3.5" />
                    <span>
                      {isAdminCaller
                        ? 'Return to CloudBaud Home'
                        : (navAccessDenied.assignedWorkspace || assignedWorkspaceSlug)
                          ? 'Return to My Workspace'
                          : 'Sign In'}
                    </span>
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <Outlet />
          )}
        </main>

        {/* DEDICATED RIGHT ASSISTANT PANE (Inline on desktop, drawer on compact) */}
        {!presentationMode && !isCompactViewport && !navAccessDenied && (
          rightOpen ? (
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
                activeWorkspaceSlug={activeWorkspaceSlug || ''}
                botName={activeBotName}
                workspaceBotOverride={workspaceCustomBotName}
                onBotNameChange={(nextName) => {
                  if (nextName && !isRecruiterWorkspace && !workspaceCustomBotName) setActiveBotName(nextName);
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
                getAuthToken={getAuthToken}
                onNavigate={(href) => openUrlInEditorPane(href)}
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
                className="font-sans font-medium leading-none tracking-normal whitespace-nowrap"
                style={{
                  fontFamily: 'var(--font-sans)',
                  fontSize: 'var(--font-l4-size, 12px)',
                  fontWeight: 500,
                  writingMode: 'vertical-rl',
                  transform: 'rotate(180deg)',
                }}
              >
                {isApplyRoute ? 'Recruiter Assistant' : activeBotName}
              </span>
            </button>
          )
        )}
      </div>

      {/* MOBILE / TABLET SLIDE-OVER DRAWERS */}
      {isCompactViewport && !navAccessDenied && mobileNavOpen && (
        <div
          className="fixed inset-0 z-60 bg-black/50 backdrop-blur-[1px] flex"
          onClick={() => setMobileNavOpen(false)}
        >
          <aside
            className="synolic-shell-aside nav-dark-surface w-[85vw] max-w-75 h-full border-r flex flex-col overflow-y-auto shadow-2xl"
            style={{ borderColor: 'color-mix(in srgb, currentColor 14%, transparent)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="h-12 px-3 border-b flex items-center justify-between shrink-0"
              style={{ borderColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}
            >
              <span className="font-semibold truncate" style={{ fontSize: 'var(--font-l3-size, 13px)' }}>
                {isSettingsRoute
                  ? 'Settings'
                  : (activeL2?.nav_key === 'app_home_portal' && l3WorkspaceLabel ? l3WorkspaceLabel : activeL2?.label) ||
                    l3WorkspaceLabel ||
                    activeL1?.label ||
                    'Navigation'}
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 rounded-md cursor-pointer hover:opacity-80"
                aria-label="Close navigation menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {renderL3BodyContent(false)}
          </aside>
        </div>
      )}

      {isCompactViewport && !navAccessDenied && mobileFilterOpen && (
        <div
          className="fixed inset-0 z-60 bg-black/50 backdrop-blur-[1px] flex"
          onClick={() => setMobileFilterOpen(false)}
        >
          <aside
            className="synolic-shell-aside w-[85vw] max-w-75 h-full border-r flex flex-col overflow-y-auto shadow-2xl"
            style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="h-12 px-3 border-b flex items-center justify-between shrink-0"
              style={{ borderColor: 'var(--border)' }}
            >
              <span className="font-semibold truncate" style={{ fontSize: 'var(--font-l3-size, 13px)' }}>
                {isSettingsRoute
                  ? activeSettingsBladeMeta.label
                  : isTaxFilingL3Active
                  ? `${activeFilingYear} Filing`
                  : isTaxByYearL3Active
                  ? 'Tax Years'
                  : activeL3?.label || activeL2?.label || 'Sections'}
              </span>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                className="p-1.5 rounded-md cursor-pointer hover:opacity-80"
                style={{ color: 'var(--text-muted)' }}
                aria-label="Close sections menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderL4BodyContent()}
          </aside>
        </div>
      )}

      {isCompactViewport && !navAccessDenied && rightOpen && (
        <div
          className="fixed inset-0 z-60 bg-black/50 backdrop-blur-[1px] flex justify-end"
          onClick={() => setRightOpen(false)}
        >
          <div
            className="w-full max-w-105 h-full shadow-2xl pb-[env(safe-area-inset-bottom,0px)]"
            style={{ background: 'var(--bg-surface)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <VidurRightPane
              workspaceId={activeWorkspaceSlug || workspaceId}
              activeWorkspaceSlug={activeWorkspaceSlug || ''}
              botName={activeBotName}
              workspaceBotOverride={workspaceCustomBotName}
              onBotNameChange={(nextName) => {
                if (nextName && !isRecruiterWorkspace && !workspaceCustomBotName) setActiveBotName(nextName);
              }}
              onMutationsApplied={(mutations) => {
                if (Array.isArray(mutations) && mutations.length > 0) {
                  void loadPrimitives();
                  if (mutations.some((m) => m.entity_type === 'theme_config')) {
                    void appearance.refresh?.();
                  }
                }
              }}
              width="100%"
              isRecruiterWorkspace={isRecruiterWorkspace}
              isApplyRoute={isApplyRoute}
              roleSlug={applyWorkspaceSlug || ''}
              roleContextLabel={activeWorkspaceName}
              getAuthToken={getAuthToken}
              onNavigate={(href) => openUrlInEditorPane(href)}
              onClose={() => setRightOpen(false)}
            />
          </div>
        </div>
      )}

      {/* MOBILE BOTTOM ACTION BAR (Policy shell.mobile_bottom_action_bar) */}
      {!presentationMode &&
        !navAccessDenied &&
        !(isCompactViewport && (rightOpen || mobileNavOpen || mobileFilterOpen)) && (
        <MobileBottomActionBar
          items={mobileBottomItems}
          activePath={location.pathname}
          onNavigate={(href) => navigate(href)}
          onOpenMore={() => {
            setMobileNavOpen(true);
            setMobileFilterOpen(false);
          }}
          breakpoint="lg"
          ariaLabel="Mobile navigation"
        />
      )}

      {/* 40px FOOTER STATUS BAR (Policy shell.footer_status_bar: canonical ShellFooterStatusBar from synolic.core/blueprints) */}
      {!presentationMode && (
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
            {isAdminCaller && (
              <span className="hidden md:inline truncate">
                {navLoading
                  ? 'Hydrating primitives from Spoke...'
                  : `${navItems.length.toLocaleString()} nav primitives synced (saas.entities)`}
              </span>
            )}
          </div>
        }
        rightExtra={<span className="hidden sm:inline">{ensureTimeZoneSuffix(lastSyncedLabel)}</span>}
      />
      )}

      {presentationMode && (
        <div
          className={`fixed top-3 right-3 z-80 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-opacity duration-200 ${
            presentHudVisible ? 'opacity-100' : 'opacity-0 hover:opacity-100 focus-within:opacity-100'
          }`}
          style={{
            background: 'var(--bg-topbar, #151b24)',
            borderColor: 'var(--border-topbar-strong, #334155)',
            color: 'var(--text-topbar, #f1f5f9)',
          }}
        >
          <button
            type="button"
            onClick={() => {
              if (document.fullscreenElement) {
                document.exitFullscreen?.().catch(() => {});
              } else {
                document.documentElement.requestFullscreen?.().catch(() => {});
              }
            }}
            className="h-6 px-2 rounded border flex items-center gap-1 cursor-pointer"
            style={{
              background: 'var(--bg-topbar-elevated, #1c2430)',
              borderColor: 'var(--border-topbar, #263041)',
              color: 'var(--text-topbar, #f1f5f9)',
            }}
            title={isBrowserFullscreen ? 'Exit Fullscreen' : 'Browser Fullscreen'}
          >
            {isBrowserFullscreen ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            <span>{isBrowserFullscreen ? 'Windowed' : 'Fullscreen'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPresentationMode(false);
              if (document.fullscreenElement) {
                document.exitFullscreen?.().catch(() => {});
              }
            }}
            className="h-6 px-2 rounded border flex items-center gap-1 font-medium cursor-pointer"
            style={{
              background: 'var(--accent-topbar-soft, var(--accent-soft))',
              borderColor: 'var(--accent-topbar, var(--accent))',
              color: 'var(--accent-topbar, var(--accent))',
            }}
            title="Exit Presentation Mode (Esc)"
          >
            <X className="w-3 h-3" />
            <span>Exit Presentation (Esc)</span>
          </button>
        </div>
      )}

      <WorkspaceShareModal
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        activeWorkspaceSlug={activeWorkspaceSlug}
        activeSection={isFinanceRoute && !activeWorkspaceSlug ? 'finance' : null}
      />
    </div>
  );
}
