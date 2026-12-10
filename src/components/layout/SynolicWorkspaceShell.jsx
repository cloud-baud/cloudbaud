import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  Bot,
  Boxes,
  Building2,
  ChevronLeft,
  ChevronRight,
  Database,
  ExternalLink,
  Eye,
  GitBranch,
  Key,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  MessagesSquare,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  SlidersHorizontal,
  Sun,
  Terminal,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import { BrandLogo, ShellFooterStatusBar, useAppearance } from 'synolic.core/blueprints';
import { ensureTimeZoneSuffix } from 'synolic.core/footer';
import { GlobalSearchBox } from 'synolic.core/search';
import CloudBaudLogo from '@/components/common/CloudBaudLogo';
import { useAuth } from '@/shared/contexts/AuthContext';
import {
  DEFAULT_TOPBAR_SEARCH_SPEC,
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
const ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'sys_admin', 'sysadmin']);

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

const VidurRightPane = ({ workspaceId, botName = 'Vidur AI', onClose, width }) => {
  const [activeTab, setActiveTab] = useState('vidur');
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
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('vidur')}
            className="px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            style={
              activeTab === 'vidur'
                ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
                : { color: 'var(--text-muted)' }
            }
          >
            <Bot className="w-3.5 h-3.5" />
            <span>{botName}</span>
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
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Team Chat</span>
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:opacity-80 cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
          title="Close pane"
          aria-label="Close right pane"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-hidden">
        {activeTab === 'vidur' ? (
          <OllamaChatPanel isOpen={true} variant="embedded" contextData={{ workspaceId }} />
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
  const [navLoading, setNavLoading] = useState(true);
  const [lastSyncedLabel, setLastSyncedLabel] = useState(() => formatTimeWithZone());
  const [avatarMenuItems, setAvatarMenuItems] = useState([]);
  const [branding, setBranding] = useState({ name: 'CloudBaud', domain: 'cloudbaud.com' });
  const [avatarOpen, setAvatarOpen] = useState(false);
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
  const [rightOpen, setRightOpen] = useState(false);
  const [rightWidth] = useState(380);
  const [footerVisible, setFooterVisible] = useState(false);

  const avatarMenuRef = useRef(null);

  const loadPrimitives = useCallback(async () => {
    setNavLoading(true);
    try {
      const [navCtx, avatarPol, brand] = await Promise.all([
        readNavContext(),
        readAvatarMenuPolicy(),
        readAppBranding(),
      ]);
      setNavItems(navCtx.items || []);
      setNavUserRoles(Array.isArray(navCtx.user?.roles) ? navCtx.user.roles : []);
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
      setNavLoading(false);
    }
  }, [session?.access_token, user?.id]);

  useEffect(() => {
    loadPrimitives();
    const onNavUpdated = () => loadPrimitives();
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

  const [activeBotName, setActiveBotName] = useState('Vidur AI');
  const activeWorkspaceSlug = useMemo(
    () => viewAs?.workspace || detectWorkspaceFromPath(location.pathname) || null,
    [viewAs?.workspace, location.pathname]
  );

  useEffect(() => {
    void loadPrimitives();
  }, [activeWorkspaceSlug, loadPrimitives]);

  useEffect(() => {
    const targetWs = activeWorkspaceSlug;
    if (!targetWs) {
      setActiveBotName('Vidur AI');
      return;
    }
    let alive = true;
    listSpokeEntities('workspace', { slug: targetWs, limit: 1 })
      .then((rows) => {
        if (!alive) return;
        const custom = String(rows?.[0]?.bot_name || '').trim();
        setActiveBotName(custom || 'Vidur AI');
      })
      .catch(() => {
        if (alive) setActiveBotName('Vidur AI');
      });
    return () => {
      alive = false;
    };
  }, [activeWorkspaceSlug]);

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

  const matchedNode = useMemo(() => {
    const candidates = appNavItems.filter((n) => matchesRoute(location.pathname, n.href));
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      const aExact = a.href === fullPath ? 1 : 0;
      const bExact = b.href === fullPath ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      const lenDiff = normalizePath(b.href).length - normalizePath(a.href).length;
      if (lenDiff !== 0) return lenDiff;
      return b.level - a.level;
    });
    return candidates[0];
  }, [appNavItems, location.pathname, fullPath]);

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

  useEffect(() => {
    setLastClickedL4Label('');
  }, [activeL3?.id, activeSettingsBladeMeta?.key]);

  const collapsedL4Label = useMemo(() => {
    const formatItem = (item) => {
      if (!item) return '';
      const base = String(item.label || item.name || '').trim();
      if (!base) return '';
      const count = item.count ?? item.meta?.count ?? item.data?.count;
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
    if (!q) return activeL3Items;
    return appNavItems.filter(
      (item) =>
        (item.level === 2 || item.level === 3) &&
        (item.label.toLowerCase().includes(q) || String(item.href || '').toLowerCase().includes(q))
    );
  }, [activeL3Items, appNavItems, searchQuery]);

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
              stopViewAs();
              navigate('/collaboration');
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
          gridTemplateColumns: '1fr auto 1fr',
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

          <GlobalSearchBox
            items={globalSearchItems}
            value={searchQuery}
            onQueryChange={setSearchQuery}
            onNavigate={(href) => navigate(href)}
            spec={searchBoxSpec}
            surfaceTone="auto"
            className="hidden md:flex shrink-0"
          />
        </div>

        {/* Center: Canonical L1 Navigation from Spoke saas.entities (Home & Settings excluded per nav.home_root_menu_governance & settings.shell_housing) */}
        <nav className="synolic-shell-nav flex items-center justify-center gap-1 overflow-x-auto py-1 no-scrollbar">
          {topbarL1Items.map((item) => {
            const isActive = activeL1?.id === item.id;
            return (
              <Link
                key={item.id}
                to={item.href}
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
        <div className="flex items-center justify-end gap-2 relative">
          {!isSettingsRoute && (
            <>
              <WorkspaceSwitcher
                variant="topbar"
                activeWorkspace={activeWorkspaceSlug}
                appName={branding.name}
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
              {user?.user_metadata?.avatar_url ? (
                <img
                  src={user.user_metadata.avatar_url}
                  alt="User avatar"
                  className="h-full w-full object-cover"
                />
              ) : (
                getInitials(user)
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
                    {user?.user_metadata?.full_name || user?.full_name || branding.name}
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
            {activeL2Items.map((l2) => {
              const isActive = activeL2?.id === l2.id;
              return (
                <Link
                  key={l2.id}
                  to={l2.href}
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
                  {l2.label}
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
            title={`Expand ${isSettingsRoute ? activeSettingsBladeMeta?.label || 'Settings' : activeL3?.label || activeL2?.label || activeL1?.label || 'Workspace'}`}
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
                : activeL3?.label || activeL2?.label || activeL1?.label || 'Workspace'}
            </span>
          </button>
        ) : (
        <aside
          className="synolic-shell-aside nav-dark-surface shrink-0 border-r flex flex-col overflow-y-auto transition-[width] duration-150"
          style={{ width: 210 }}
        >
          <div
            className="h-9 px-2 border-b flex items-center justify-between shrink-0"
            style={{ borderColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}
          >
            {!l3Collapsed && (
              <span className="px-1 font-semibold truncate" style={{ fontSize: 'var(--font-l3-size, 13px)' }}>
                {isSettingsRoute ? 'Settings' : activeL2?.label || activeL1?.label || 'Workspace'}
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

              <div
                className="p-2 border-t"
                style={{ borderColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}
              >
                <button
                  type="button"
                  onClick={() => void handleAvatarAction('sign_out')}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded cursor-pointer ${
                    l3Collapsed ? 'justify-center' : ''
                  }`}
                  style={{
                    fontSize: 'var(--font-l3-size, 13px)',
                    color: 'color-mix(in srgb, currentColor 62%, transparent)',
                  }}
                  title="Sign out"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  {!l3Collapsed && <span className="truncate">Sign out</span>}
                </button>
              </div>
            </>
          ) : activeL1?.nav_key === 'hub_home' || location.pathname.startsWith('/apply') ? (
            <HomeL3Rail
              l3Collapsed={l3Collapsed}
              onToggleL3={toggleL3}
              navItems={navItems}
              activeWorkspace={activeWorkspaceSlug}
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
                        to={item.href}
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
        </aside>
        )}

        {/* COLUMN 2: L4 VERTICAL FILTER PANE (hidden on /apply/* recruiter workspaces) */}
        {!location.pathname.startsWith('/apply') && (l4Collapsed ? (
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
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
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
              className="synolic-shell-aside w-52 shrink-0 flex flex-col overflow-y-auto"
              style={{ background: 'var(--bg-secondary)' }}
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
                  <ChevronLeft className="w-3.5 h-3.5" />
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
                      const hasExactMatch = activeL4Items.some((item) => matchesItemHref(item.href));
                      return activeL4Items.map((f, idx) => {
                        const isMatched = matchesItemHref(f.href);
                        const isExact = isMatched || (!hasExactMatch && idx === 0);
                        return (
                          <Link
                            key={f.id}
                            to={f.href}
                            onClick={() => {
                              const count = f.count ?? f.meta?.count ?? f.data?.count;
                              setLastClickedL4Label(
                                typeof count === 'number' && !String(f.label || '').endsWith(String(count))
                                  ? `${f.label} ${count.toLocaleString()}`
                                  : String(f.label || '')
                              );
                            }}
                            className="block px-2.5 py-1.5 rounded truncate"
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
                            {f.label}
                          </Link>
                        );
                      });
                    })()}
                  </div>
                )}
              </div>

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
            </aside>
            <div
              className="w-1 shrink-0"
              style={{ background: 'var(--border)' }}
              aria-hidden="true"
            />
          </>
        ))}

        {/* OFFICE-FLUSH CENTER CANVAS */}
        <main
          className="flex-1 min-w-0 min-h-0 flex flex-col overflow-auto rounded-none border-0"
          style={{ background: 'var(--bg-primary)' }}
        >
          <Outlet />
        </main>

        {/* OPTIONAL RIGHT ASSISTANT PANE */}
        {rightOpen && (
          <VidurRightPane
            workspaceId={workspaceId}
            botName={activeBotName}
            width={rightWidth}
            onClose={() => setRightOpen(false)}
          />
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
