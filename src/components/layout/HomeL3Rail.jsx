import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BookOpen,
  Calendar,
  FileText,
  Megaphone,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart,
  Plus,
  Rocket,
  Server,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '@/shared/contexts/AuthContext';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';

function iconForNavKey(navKey, label) {
  const k = String(navKey || '').toLowerCase();
  const l = String(label || '').toLowerCase();
  if (k.includes('inbox') || l.includes('inbox')) return MessageSquare;
  if (k.includes('finance') || k.includes('billing') || l.includes('finance')) return PieChart;
  if (k.includes('marketing') || l.includes('marketing')) return Megaphone;
  if (k.includes('sales') || l.includes('sales')) return Rocket;
  if (k.includes('legal') || l.includes('legal') || l.includes('compliance')) return ShieldCheck;
  if (k.includes('hr') || l.includes('people') || l.includes('hr')) return Users;
  if (l.includes('curriculum') || l.includes('classroom')) return BookOpen;
  return Server;
}

function initialsOf(name) {
  const s = String(name || '').trim();
  if (!s) return 'U';
  const parts = s.split(/[\s@._-]+/).filter(Boolean);
  return (parts[0]?.[0] || 'U').toUpperCase();
}

export default function HomeL3Rail({
  l3Collapsed,
  onToggleL3,
  navItems = [],
  activeWorkspace = null,
}) {
  const location = useLocation();
  const { user } = useAuth();
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const [workspaces, setWorkspaces] = useState([]);
  const [people, setPeople] = useState([]);

  const base = activeWorkspace ? `/collaboration/${activeWorkspace}` : '/collaboration';

  useEffect(() => {
    let active = true;
    Promise.all([
      listSpokeEntities('workspace', { limit: 10 }).catch(() => []),
      listSpokeEntities('account', { limit: 8 }).catch(() => []),
    ]).then(([wsRows, acctRows]) => {
      if (!active) return;
      setWorkspaces(Array.isArray(wsRows) ? wsRows : []);
      setPeople(Array.isArray(acctRows) ? acctRows : []);
    });
    return () => {
      active = false;
    };
  }, [activeWorkspace]);

  // Role-filtered Operations shortcuts hydrated strictly from navItems (zero hardcoded access)
  const operationsShortcuts = useMemo(() => {
    const out = [];
    const seen = new Set();
    const inboxItem = navItems.find((n) => n.nav_key === 'l3_home_inbox');
    if (inboxItem) {
      seen.add('inbox');
      out.push({ id: inboxItem.id, label: 'Inbox', href: inboxItem.href, icon: MessageSquare });
    }

    const wantedKeys = [
      'hub_finance',
      'app_marketing',
      'app_sales',
      'hub_engineering',
      'ops_legal',
      'ops_hr',
      'app_infra',
    ];
    for (const key of wantedKeys) {
      const match = navItems.find((n) => n.nav_key === key);
      if (!match || seen.has(match.nav_key)) continue;
      seen.add(match.nav_key);
      out.push({
        id: match.id,
        label: match.label,
        href: match.href,
        icon: iconForNavKey(match.nav_key, match.label),
      });
    }
    return out;
  }, [navItems]);

  const overviewItems = useMemo(() => {
    return [
      { id: 'ov_feed', label: 'My Feed', href: base, icon: FileText },
      { id: 'ov_cal', label: 'Calendar', href: `${base}/calendar`, icon: Calendar },
      { id: 'ov_net', label: 'My Network', href: '/collaboration/directory', icon: Users },
    ];
  }, [base]);

  const backlogItem = navItems.find((n) => n.nav_key === 'app_backlog');
  const displayPeople = useMemo(() => {
    if (people.length > 0) return people.slice(0, 5);
    if (user?.email) {
      return [
        {
          id: 'self',
          name: user.user_metadata?.full_name || user.email.split('@')[0],
          email: user.email,
        },
      ];
    }
    return [];
  }, [people, user]);

  const isPathActive = (href) => {
    const cur = location.pathname.replace(/\/+$/, '');
    const tgt = String(href || '').replace(/\/+$/, '');
    return cur === tgt;
  };

  if (l3Collapsed) {
    return (
      <div className="p-2 flex flex-col items-center gap-2 flex-1">
        <button
          type="button"
          onClick={onToggleL3}
          title="Expand sidebar"
          className="p-1.5 rounded border cursor-pointer"
          style={{ borderColor: 'color-mix(in srgb, currentColor 18%, transparent)' }}
        >
          <PanelLeftOpen className="w-4 h-4" />
        </button>
        <Link
          to="/settings/profile/account-info"
          title="Create New"
          className="p-1.5 rounded-lg"
          style={{ background: 'var(--accent)', color: 'var(--accent-fg, #ffffff)' }}
        >
          <Plus className="w-4 h-4" />
        </Link>
        {overviewItems.map((it) => {
          const Icon = it.icon;
          return (
            <Link key={it.id} to={it.href} title={it.label} className="p-1.5 rounded">
              <Icon className="w-4 h-4" />
            </Link>
          );
        })}
        {operationsShortcuts.map((it) => {
          const Icon = it.icon;
          return (
            <Link key={it.id} to={it.href} title={it.label} className="p-1.5 rounded">
              <Icon className="w-4 h-4" />
            </Link>
          );
        })}
      </div>
    );
  }

  return (
    <div className="p-2.5 space-y-2.5 flex-1 overflow-y-auto">
      {/* Upper Card: Create New + Overview + Operations */}
      <div
        className="rounded-xl border p-3 space-y-3"
        style={{
          borderColor: 'color-mix(in srgb, currentColor 14%, transparent)',
          background: 'color-mix(in srgb, currentColor 3%, transparent)',
        }}
      >
        {/* Collapse + Create New Accent CTA */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleL3}
            title="Collapse sidebar"
            className="p-1.5 rounded-md cursor-pointer shrink-0"
            style={{ color: 'color-mix(in srgb, currentColor 75%, transparent)' }}
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowCreateMenu((v) => !v)}
            className="flex-1 h-9 px-3 rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            style={{
              background: 'var(--accent)',
              color: 'var(--accent-fg, #ffffff)',
            }}
          >
            <Plus className="w-4 h-4" />
            <span>Create New</span>
          </button>
        </div>

        {/* Inline Quick-Create Menu (zero modals) */}
        {showCreateMenu && (
          <div
            className="rounded-lg border p-1.5 space-y-1 text-xs"
            style={{
              borderColor: 'color-mix(in srgb, currentColor 16%, transparent)',
              background: 'color-mix(in srgb, currentColor 6%, transparent)',
            }}
          >
            <Link
              to="/settings/profile/account-info"
              onClick={() => setShowCreateMenu(false)}
              className="block px-2 py-1.5 rounded hover:opacity-90"
            >
              + New Workspace
            </Link>
            <Link
              to={backlogItem?.href || `${base}/curriculum/backlog/sprints`}
              onClick={() => setShowCreateMenu(false)}
              className="block px-2 py-1.5 rounded hover:opacity-90"
            >
              + New Sprint Card
            </Link>
            <Link
              to={`${base}/finance`}
              onClick={() => setShowCreateMenu(false)}
              className="block px-2 py-1.5 rounded hover:opacity-90"
            >
              + Log Revenue / Expense
            </Link>
          </div>
        )}

        {/* Overview Section */}
        <div className="space-y-1">
          <div
            className="px-1.5 pb-1 font-semibold"
            style={{ fontSize: 'var(--font-l4-size, 12px)', color: 'color-mix(in srgb, currentColor 90%, transparent)' }}
          >
            Overview
          </div>
          {overviewItems.map((it) => {
            const Icon = it.icon;
            const active = isPathActive(it.href);
            return (
              <Link
                key={it.id}
                to={it.href}
                className="flex items-center gap-2.5 px-2 py-1.5 rounded-md font-medium"
                style={
                  active
                    ? { fontSize: 'var(--font-l3-size, 13px)', background: 'var(--accent-soft)', color: 'var(--accent)' }
                    : { fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{it.label}</span>
              </Link>
            );
          })}
        </div>

        {/* Operations Section (role-filtered from nav_item primitives) */}
        <div className="space-y-1 pt-1">
          <div
            className="px-1.5 pb-1 font-semibold"
            style={{ fontSize: 'var(--font-l4-size, 12px)', color: 'color-mix(in srgb, currentColor 90%, transparent)' }}
          >
            Operations
          </div>
          {operationsShortcuts.map((it) => {
            const Icon = it.icon;
            const active = isPathActive(it.href);
            return (
              <Link
                key={it.id}
                to={it.href}
                className="flex items-center gap-2.5 px-2 py-1.5 rounded-md font-medium"
                style={
                  active
                    ? { fontSize: 'var(--font-l3-size, 13px)', background: 'var(--accent-soft)', color: 'var(--accent)' }
                    : { fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{it.label}</span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Lower Card: Favorites + People */}
      <div
        className="rounded-xl border p-3 space-y-3"
        style={{
          borderColor: 'color-mix(in srgb, currentColor 14%, transparent)',
          background: 'color-mix(in srgb, currentColor 3%, transparent)',
        }}
      >
        <div className="space-y-1">
          <div
            className="px-1.5 pb-1 font-semibold"
            style={{ fontSize: 'var(--font-l4-size, 12px)', color: 'color-mix(in srgb, currentColor 90%, transparent)' }}
          >
            Favorites
          </div>
          <Link
            to={backlogItem?.href || `${base}/curriculum/backlog`}
            className="flex items-center gap-2.5 px-2 py-1.5 rounded-md font-medium"
            style={{ fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }}
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span className="truncate">My tasks</span>
          </Link>
          {workspaces.slice(0, 4).map((w) => (
            <Link
              key={w.id}
              to={`/collaboration/${w.slug}`}
              className="flex items-center gap-2.5 px-2 py-1.5 rounded-md font-medium"
              style={
                activeWorkspace === w.slug
                  ? { fontSize: 'var(--font-l3-size, 13px)', background: 'var(--accent-soft)', color: 'var(--accent)' }
                  : { fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }
              }
            >
              <Users className="w-4 h-4 shrink-0" />
              <span className="truncate">{w.name || w.slug}</span>
            </Link>
          ))}
        </div>

        <div className="space-y-1 pt-1">
          <div
            className="px-1.5 pb-1 font-semibold"
            style={{ fontSize: 'var(--font-l4-size, 12px)', color: 'color-mix(in srgb, currentColor 90%, transparent)' }}
          >
            People
          </div>
          {displayPeople.map((p) => {
            const label = p.name || p.email || p.slug;
            return (
              <Link
                key={p.id}
                to="/collaboration/directory"
                className="flex items-center gap-2.5 px-2 py-1.5 rounded-md font-medium"
                style={{ fontSize: 'var(--font-l3-size, 13px)', color: 'color-mix(in srgb, currentColor 76%, transparent)' }}
              >
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold shrink-0"
                  style={{
                    background: 'color-mix(in srgb, currentColor 16%, transparent)',
                    color: 'color-mix(in srgb, currentColor 90%, transparent)',
                  }}
                >
                  {initialsOf(label)}
                </span>
                <span className="truncate">{label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
