import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  Mail,
  RefreshCw,
  Send,
  Shield,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabaseHub } from '@/shared/lib/supabase';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';
import { getViewAsHeaders } from '@/shared/lib/viewAs';

const ROLE_OPTIONS = [
  { value: 'member', label: 'Member' },
  { value: 'editor', label: 'Editor' },
  { value: 'viewer', label: 'Viewer' },
  { value: 'admin', label: 'Admin' },
];

const FINANCE_ROLE_OPTIONS = [
  { value: 'spouse_cofiler', label: 'Spouse / Co-Filer (Full Finance & Taxes: View & Edit)' },
];

const FINANCE_ROLE_VALUES = new Set(['spouse_cofiler', 'cpa_external', 'accountant', 'finance_admin', 'cfo']);

function formatRoleLabel(role) {
  const r = String(role || '').trim().toLowerCase();
  if (r === 'spouse_cofiler') return 'Spouse / Co-Filer';
  if (r === 'cpa_external') return 'External CPA';
  if (r === 'finance_admin') return 'Finance Admin';
  if (r === 'accountant') return 'Accountant';
  if (r === 'cfo') return 'CFO';
  if (r === 'app_admin' || r === 'app_owner') return 'App Admin';
  if (r === 'sys_admin' || r === 'sysadmin') return 'Sys Admin';
  if (!r) return 'Member';
  return r
    .split(/[_-]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

function initialsOf(nameOrEmail) {
  const s = String(nameOrEmail || '').trim();
  if (!s) return '?';
  const parts = s.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return s.slice(0, 2).toUpperCase();
}

function formatShortDateTime(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return '';
  }
}

import { useAuth } from '@/shared/contexts/AuthContext';

const SHARE_APP_ADMIN_ROLES = new Set(['app_admin', 'app_owner', 'sys_admin', 'sysadmin']);

export default function WorkspaceShareModal({
  isOpen,
  onClose,
  activeWorkspaceSlug = null,
  activeSection = null,
}) {
  const { user } = useAuth();
  const isAdmin = Array.isArray(user?.roles) && user.roles.some((r) => SHARE_APP_ADMIN_ROLES.has(String(r || '').toLowerCase()));
  const [workspaces, setWorkspaces] = useState([]);
  const [selectedWs, setSelectedWs] = useState(activeWorkspaceSlug || '');
  const [loadingWorkspaces, setLoadingWorkspaces] = useState(false);

  const [members, setMembers] = useState([]);
  const [summary, setSummary] = useState({ total: 0, owners: 0, accepted: 0, pending: 0, expired: 0 });
  const [canManage, setCanManage] = useState(false);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [membersError, setMembersError] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [suggestionsEngine, setSuggestionsEngine] = useState('');

  const [statusFilter, setStatusFilter] = useState('all'); // all | accepted | pending | expired

  // Invite form state
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('member');
  const [sendEmail, setSendEmail] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [createdBanner, setCreatedBanner] = useState(null);
  const [copiedKey, setCopiedKey] = useState('');
  const [actionBusyId, setActionBusyId] = useState('');
  const [confirmRevokeKey, setConfirmRevokeKey] = useState('');

  const getToken = useCallback(async () => {
    const { data } = await supabaseHub.auth.getSession();
    return data?.session?.access_token || '';
  }, []);

  // Load all accessible workspaces when modal opens
  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    setLoadingWorkspaces(true);
    setCreatedBanner(null);
    setConfirmRevokeKey('');

    Promise.all([
      listSpokeEntities('workspace', { limit: 100 }).catch(() => []),
      isAdmin
        ? listSpokeEntities('job_application', { publicRead: false, limit: 50 }).catch(() => [])
        : Promise.resolve([]),
    ])
      .then(([wsRows, jobRows]) => {
        if (!alive) return;
        const map = new Map();
        for (const w of Array.isArray(wsRows) ? wsRows : []) {
          const slug = String(w?.slug || '').trim().toLowerCase();
          if (!slug) continue;
          map.set(slug, {
            slug,
            name: w.name || slug,
            kind: w.workspace_kind || 'workspace',
          });
        }
        for (const j of Array.isArray(jobRows) ? jobRows : []) {
          const slug = String(j?.slug || '').trim().toLowerCase();
          if (!slug || map.has(slug)) continue;
          map.set(slug, {
            slug,
            name: j.name || (j.company ? `${j.company} — ${j.roleTitle || slug}` : slug),
            kind: 'job_application',
          });
        }
        const list = Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
        if (isAdmin) {
          list.unshift({
            slug: 'finance',
            name: 'Finance (Direct L1 Access)',
            kind: 'finance_l1',
          });
        }
        setWorkspaces(list);

        const preferred =
          activeSection === 'finance' && !activeWorkspaceSlug
            ? 'finance'
            : String(activeWorkspaceSlug || '').trim().toLowerCase();
        setSelectedWs((prev) => {
          if (preferred && list.some((w) => w.slug === preferred)) return preferred;
          if (prev && list.some((w) => w.slug === prev)) return prev;
          return preferred || list[0]?.slug || '';
        });
      })
      .finally(() => {
        if (alive) setLoadingWorkspaces(false);
      });

    return () => {
      alive = false;
    };
  }, [isOpen, activeWorkspaceSlug, activeSection, isAdmin]);

  const isFinanceDirectMode = selectedWs === 'finance';
  const activeRoleOptions = isFinanceDirectMode ? FINANCE_ROLE_OPTIONS : ROLE_OPTIONS;

  useEffect(() => {
    if (isFinanceDirectMode) {
      setRole((prev) => (FINANCE_ROLE_OPTIONS.some((r) => r.value === prev) ? prev : 'spouse_cofiler'));
    } else {
      setRole((prev) => (FINANCE_ROLE_VALUES.has(prev) ? 'member' : prev));
    }
  }, [isFinanceDirectMode]);

  const loadMembers = useCallback(
    async (wsSlug) => {
      const targetSlug = String(wsSlug || selectedWs || '').trim().toLowerCase();
      if (!targetSlug) {
        setMembers([]);
        setSummary({ total: 0, owners: 0, accepted: 0, pending: 0, expired: 0 });
        setCanManage(false);
        return;
      }
      setLoadingMembers(true);
      setMembersError('');
      try {
        const token = await getToken();
        const headers = {
          'X-Synolic-Workspace': targetSlug,
          ...getViewAsHeaders(),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        };
        const res = await fetch(
          `/api/entities?kind=workspace_members&workspace=${encodeURIComponent(targetSlug)}`,
          { headers, credentials: 'omit', cache: 'no-store' }
        );
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.ok === false) {
          throw new Error(json.error || `Failed to load members (HTTP ${res.status})`);
        }
        setMembers(Array.isArray(json.items) ? json.items : []);
        setSummary(
          json.summary || {
            total: Array.isArray(json.items) ? json.items.length : 0,
            owners: 0,
            accepted: 0,
            pending: 0,
            expired: 0,
          }
        );
        setCanManage(Boolean(json.canManage));
      } catch (err) {
        setMembersError(err?.message || 'Unable to load workspace members.');
        setMembers([]);
      } finally {
        setLoadingMembers(false);
      }
    },
    [selectedWs, getToken]
  );

  const loadSuggestions = useCallback(
    async (wsSlug, { refresh = false } = {}) => {
      const targetSlug = String(wsSlug || selectedWs || '').trim().toLowerCase();
      if (!targetSlug || targetSlug === 'finance') {
        setSuggestions([]);
        setSuggestionsEngine('');
        return;
      }
      setLoadingSuggestions(true);
      try {
        const token = await getToken();
        if (!token) {
          setSuggestions([]);
          return;
        }
        const headers = {
          'X-Synolic-Workspace': targetSlug,
          ...getViewAsHeaders(),
          Authorization: `Bearer ${token}`,
        };
        const res = await fetch(
          `/api/entities?kind=workspace_invite_suggestions&workspace=${encodeURIComponent(targetSlug)}${refresh ? '&refresh=1' : ''}`,
          { headers, credentials: 'omit', cache: 'no-store' }
        );
        if (!res.ok) {
          setSuggestions([]);
          return;
        }
        const json = await res.json().catch(() => ({}));
        setSuggestions(Array.isArray(json.suggestions) ? json.suggestions : []);
        setSuggestionsEngine(String(json.engine || ''));
      } catch {
        setSuggestions([]);
      } finally {
        setLoadingSuggestions(false);
      }
    },
    [selectedWs, getToken]
  );

  useEffect(() => {
    if (!isOpen || !selectedWs) return;
    void loadMembers(selectedWs);
  }, [isOpen, selectedWs, loadMembers]);

  useEffect(() => {
    if (!isOpen || !selectedWs || !canManage || selectedWs === 'finance') {
      setSuggestions([]);
      setSuggestionsEngine('');
      return;
    }
    void loadSuggestions(selectedWs);
  }, [isOpen, selectedWs, canManage, loadSuggestions]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const visibleSuggestions = useMemo(() => {
    const memberEmails = new Set(
      members.map((m) => String(m?.email || '').trim().toLowerCase()).filter(Boolean)
    );
    return suggestions.filter((s) => !memberEmails.has(String(s?.email || '').trim().toLowerCase()));
  }, [suggestions, members]);

  const handleSelectSuggestion = (s) => {
    setEmail(String(s.email || ''));
    setName(String(s.name || ''));
    setRole(String(s.suggested_role || 'viewer'));
    toast.info(`Filled invite form for ${s.name || s.email} — click Send Invite when ready`);
  };

  const acceptedCount = (summary.owners || 0) + (summary.accepted || 0);

  const filteredMembers = useMemo(() => {
    if (statusFilter === 'all') return members;
    if (statusFilter === 'accepted') {
      return members.filter((m) => m.invite_status === 'owner' || m.invite_status === 'accepted');
    }
    return members.filter((m) => m.invite_status === statusFilter);
  }, [members, statusFilter]);

  const notifyMembersChanged = useCallback((wsSlug) => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('synolic:workspace-members-updated', { detail: { workspace: wsSlug } })
      );
    }
  }, []);

  const handleCopy = async (key, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success('Invite link copied to clipboard');
      setTimeout(() => setCopiedKey((cur) => (cur === key ? '' : cur)), 2000);
    } catch {
      toast.error('Could not copy link');
    }
  };

  const handleCreateInvite = async (e) => {
    e.preventDefault();
    const targetEmail = email.trim().toLowerCase();
    if (!selectedWs) {
      toast.error('Please select a workspace first.');
      return;
    }
    if (!targetEmail || !targetEmail.includes('@')) {
      toast.error('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    setCreatedBanner(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('You must be signed in to invite members.');

      const res = await fetch('/api/entities', {
        method: 'POST',
        credentials: 'omit',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'X-Synolic-Workspace': selectedWs,
          ...getViewAsHeaders(),
        },
        body: JSON.stringify({
          kind: 'workspace_invite_create',
          workspace_slug: selectedWs,
          email: targetEmail,
          name: name.trim(),
          role,
          send_email: sendEmail,
          origin: typeof window !== 'undefined' ? window.location.origin : '',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        throw new Error(json.error || `Failed to create invitation (HTTP ${res.status})`);
      }

      if (json.already_member) {
        toast.info(json.message || `${targetEmail} is already an active member.`);
        setEmail('');
        setName('');
        await loadMembers(selectedWs);
        return;
      }

      const fullLink = json.invite_path && typeof window !== 'undefined'
        ? `${window.location.origin}${json.invite_path}`
        : '';

      setCreatedBanner({
        email: targetEmail,
        link: fullLink,
        emailSent: Boolean(json.email_sent),
        emailError: json.email_error || null,
      });

      toast.success(
        json.email_sent
          ? `Invitation emailed to ${targetEmail}`
          : `Invitation link created for ${targetEmail}`
      );
      setEmail('');
      setName('');
      await loadMembers(selectedWs);
      notifyMembersChanged(selectedWs);
    } catch (err) {
      toast.error(err?.message || 'Failed to send invitation');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async (member) => {
    const busyKey = member.invite_id || member.email || member.id;
    setActionBusyId(`resend:${busyKey}`);
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in required.');
      const res = await fetch('/api/entities', {
        method: 'POST',
        credentials: 'omit',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'X-Synolic-Workspace': selectedWs,
          ...getViewAsHeaders(),
        },
        body: JSON.stringify({
          kind: 'workspace_invite_resend',
          workspace_slug: selectedWs,
          invite_id: member.invite_id || undefined,
          email: member.email || undefined,
          origin: typeof window !== 'undefined' ? window.location.origin : '',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        throw new Error(json.error || 'Failed to resend invitation');
      }
      if (json.email_sent) {
        toast.success(`Reminder email sent to ${member.email || member.name}`);
      } else {
        toast.info(json.email_error ? `Link refreshed (${json.email_error})` : 'Invitation link refreshed');
      }
      await loadMembers(selectedWs);
      notifyMembersChanged(selectedWs);
    } catch (err) {
      toast.error(err?.message || 'Could not resend invitation');
    } finally {
      setActionBusyId('');
    }
  };

  const handleRevoke = async (member) => {
    const busyKey = member.invite_id || member.email || member.id;
    setActionBusyId(`revoke:${busyKey}`);
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in required.');
      const res = await fetch('/api/entities', {
        method: 'POST',
        credentials: 'omit',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'X-Synolic-Workspace': selectedWs,
          ...getViewAsHeaders(),
        },
        body: JSON.stringify({
          kind: 'workspace_invite_revoke',
          workspace_slug: selectedWs,
          invite_id: member.invite_id || undefined,
          email: member.email || undefined,
          ...(isFinanceDirectMode && member.role ? { role: member.role } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        throw new Error(json.error || 'Failed to revoke invitation');
      }
      toast.success(
        isFinanceDirectMode && member.invite_status === 'accepted'
          ? `Finance access revoked for ${member.email || member.name}`
          : `Invitation revoked for ${member.email || member.name}`
      );
      setConfirmRevokeKey('');
      await loadMembers(selectedWs);
      notifyMembersChanged(selectedWs);
    } catch (err) {
      toast.error(err?.message || 'Could not revoke invitation');
    } finally {
      setActionBusyId('');
    }
  };

  if (!isOpen) return null;

  const modal = (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-5 backdrop-blur-sm"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.65)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Share and Invite Workspace Members"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border)',
          color: 'var(--text-primary)',
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
          style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
                color: 'var(--accent)',
              }}
            >
              <UserPlus className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold truncate">Share &amp; Invite Members</h2>
              <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                {isFinanceDirectMode
                  ? 'Invite collaborators directly to Finance L1 (no separate workspace; hides Home, Engineering, Sales & Ops)'
                  : 'Invite collaborators and track who has accepted access'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isAdmin && workspaces.length > 1 ? (
              <select
                aria-label="Select workspace"
                value={selectedWs}
                disabled={loadingWorkspaces || workspaces.length === 0}
                onChange={(e) => {
                  setSelectedWs(e.target.value);
                  setCreatedBanner(null);
                  setConfirmRevokeKey('');
                }}
                className="h-8 max-w-[220px] rounded-lg border px-2.5 text-xs font-medium focus:outline-none cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-primary)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              >
                {workspaces.length === 0 ? (
                  <option value="">No workspaces found</option>
                ) : (
                  workspaces.map((w) => (
                    <option key={w.slug} value={w.slug}>
                      {w.name}
                    </option>
                  ))
                )}
              </select>
            ) : selectedWs ? (
              <div
                className="h-8 max-w-[220px] rounded-lg border px-2.5 flex items-center text-xs font-medium truncate"
                style={{
                  backgroundColor: 'var(--bg-primary)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              >
                {workspaces.find((w) => w.slug === selectedWs)?.name || selectedWs}
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => selectedWs && void loadMembers(selectedWs)}
              disabled={loadingMembers || !selectedWs}
              title="Refresh invitation status"
              aria-label="Refresh invitation status"
              className="h-8 w-8 rounded-lg border flex items-center justify-center cursor-pointer hover:opacity-80 disabled:opacity-50"
              style={{
                backgroundColor: 'var(--bg-primary)',
                borderColor: 'var(--border)',
                color: 'var(--text-secondary)',
              }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingMembers ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="h-8 w-8 rounded-lg flex items-center justify-center cursor-pointer hover:opacity-80"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
          {/* AI Suggested Invitees */}
          {canManage && selectedWs && !isFinanceDirectMode && (loadingSuggestions || visibleSuggestions.length > 0) && (
            <div
              className="rounded-xl border p-3.5 space-y-2.5"
              style={{
                backgroundColor: 'var(--bg-secondary)',
                borderColor: 'color-mix(in srgb, var(--accent) 30%, var(--border))',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                  <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    AI Suggested Invitees
                  </span>
                  {suggestionsEngine && (
                    <span
                      className="text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      {suggestionsEngine === 'gemini' ? 'AI Match' : 'Contact & Mail Match'}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void loadSuggestions(selectedWs, { refresh: true })}
                  disabled={loadingSuggestions}
                  title="Refresh suggested invitees"
                  className="p-1 rounded border cursor-pointer hover:opacity-80 disabled:opacity-50"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                >
                  <RefreshCw className={`w-3 h-3 ${loadingSuggestions ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {loadingSuggestions && visibleSuggestions.length === 0 ? (
                <div className="py-2 flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Scanning workspace contacts &amp; email history...</span>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {visibleSuggestions.map((s) => (
                    <div
                      key={s.email}
                      className="rounded-lg border px-3 py-2 flex items-center justify-between gap-3"
                      style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border)' }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0"
                          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                        >
                          {initialsOf(s.name || s.email)}
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                              {s.name || s.email}
                            </span>
                            {(s.company || (s.sources && s.sources[0])) && (
                              <span
                                className="text-[10px] font-mono px-1.5 py-0.5 rounded border shrink-0"
                                style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                              >
                                {s.company || s.sources[0]}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono truncate" style={{ color: 'var(--text-secondary)' }}>
                            {s.email}
                          </div>
                          {s.reason && (
                            <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                              {s.reason}
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSelectSuggestion(s)}
                        className="shrink-0 h-7 px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer hover:opacity-90"
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          borderColor: 'color-mix(in srgb, var(--accent) 45%, transparent)',
                          color: 'var(--accent)',
                        }}
                      >
                        Select
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Invite Form */}
          {canManage && selectedWs && (
            <form
              onSubmit={handleCreateInvite}
              className="rounded-xl border p-4 space-y-3"
              style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-semibold mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Invitee Email *
                  </label>
                  <div className="relative">
                    <Mail
                      className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      style={{ color: 'var(--text-muted)' }}
                    />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="collaborator@company.com"
                      className="w-full h-9 rounded-lg border pl-8 pr-3 text-xs focus:outline-none"
                      style={{
                        backgroundColor: 'var(--bg-primary)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                </div>

                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-semibold mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Name <span style={{ color: 'var(--text-muted)' }}>(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full name"
                    className="w-full h-9 rounded-lg border px-3 text-xs focus:outline-none"
                    style={{
                      backgroundColor: 'var(--bg-primary)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-semibold mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Role
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="w-full h-9 rounded-lg border px-2.5 text-xs focus:outline-none cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-primary)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {activeRoleOptions.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer select-none" style={{ color: 'var(--text-secondary)' }}>
                  <input
                    type="checkbox"
                    checked={sendEmail}
                    onChange={(e) => setSendEmail(e.target.checked)}
                    className="rounded cursor-pointer"
                  />
                  <span>Send email invitation automatically</span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg text-xs font-semibold cursor-pointer hover:opacity-90 disabled:opacity-60 transition"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-fg, #09111e)',
                  }}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Inviting...
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      Send Invite
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* Created invite link banner */}
          {createdBanner && (
            <div
              className="rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'color-mix(in srgb, var(--accent) 40%, transparent)',
              }}
            >
              <div className="min-w-0 space-y-0.5">
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                  <span>
                    {createdBanner.emailSent
                      ? `Invitation sent to ${createdBanner.email}`
                      : `Invite link ready for ${createdBanner.email}`}
                  </span>
                </div>
                {createdBanner.emailError && (
                  <p className="text-[11px]" style={{ color: 'var(--status-warn)' }}>
                    Email delivery note: {createdBanner.emailError} — share the link below directly.
                  </p>
                )}
                {createdBanner.link && (
                  <p className="text-[11px] font-mono truncate" style={{ color: 'var(--text-secondary)' }}>
                    {createdBanner.link}
                  </p>
                )}
              </div>
              {createdBanner.link && (
                <button
                  type="button"
                  onClick={() => void handleCopy('banner', createdBanner.link)}
                  className="shrink-0 inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border text-xs font-semibold cursor-pointer hover:opacity-90"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {copiedKey === 'banner' ? (
                    <>
                      <Check className="w-3.5 h-3.5" style={{ color: 'var(--status-ok)' }} />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Invite Link
                    </>
                  )}
                </button>
              )}
            </div>
          )}

          {/* Status Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'all', label: 'All', count: summary.total || members.length },
                { key: 'accepted', label: 'Accepted', count: acceptedCount },
                { key: 'pending', label: 'Pending', count: summary.pending || 0 },
                { key: 'expired', label: 'Expired', count: summary.expired || 0 },
              ].map((pill) => {
                const active = statusFilter === pill.key;
                return (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => setStatusFilter(pill.key)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium cursor-pointer transition"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--accent-soft)',
                            borderColor: 'var(--accent)',
                            color: 'var(--accent)',
                          }
                        : {
                            backgroundColor: 'var(--bg-secondary)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    <span>{pill.label}</span>
                    <span className="font-mono text-[11px] opacity-80">{pill.count}</span>
                  </button>
                );
              })}
            </div>

            <span className="text-[11px] flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
              <Users className="w-3.5 h-3.5" />
              {selectedWs || 'workspace'}
            </span>
          </div>

          {/* People & Invites List */}
          {membersError ? (
            <div
              className="rounded-xl border p-4 text-xs flex items-center gap-2"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--status-error) 10%, transparent)',
                borderColor: 'color-mix(in srgb, var(--status-error) 35%, transparent)',
                color: 'var(--status-error)',
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{membersError}</span>
            </div>
          ) : loadingMembers && members.length === 0 ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading workspace members &amp; invitations...</span>
            </div>
          ) : filteredMembers.length === 0 ? (
            <div
              className="rounded-xl border py-8 px-4 text-center text-xs"
              style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
            >
              No {statusFilter === 'all' ? 'members or invitations' : `${statusFilter} invitations`} found for this workspace.
            </div>
          ) : (
            <div
              className="rounded-xl border divide-y overflow-hidden"
              style={{ borderColor: 'var(--border)' }}
            >
              {filteredMembers.map((member) => {
                const status = member.invite_status || (member.access === 'invited' ? 'pending' : 'accepted');
                const rowKey = member.invite_id || member.email || member.id;
                const fullInviteUrl =
                  member.invite_path && typeof window !== 'undefined'
                    ? `${window.location.origin}${member.invite_path}`
                    : '';
                const invitedDate = formatShortDateTime(member.invited_at);
                const acceptedDate = formatShortDateTime(member.accepted_at);
                const expiresDate = formatShortDateTime(member.expires_at);
                const isPendingOrExpired = status === 'pending' || status === 'expired';
                const confirmingRevoke = confirmRevokeKey === rowKey;

                let statusBadge = null;
                if (status === 'owner') {
                  statusBadge = (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
                        color: 'var(--accent)',
                      }}
                    >
                      <Shield className="w-3 h-3" />
                      Owner
                    </span>
                  );
                } else if (status === 'accepted') {
                  statusBadge = (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border"
                      style={{
                        backgroundColor: 'color-mix(in srgb, var(--status-ok) 14%, transparent)',
                        borderColor: 'color-mix(in srgb, var(--status-ok) 35%, transparent)',
                        color: 'var(--status-ok)',
                      }}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      Accepted
                    </span>
                  );
                } else if (status === 'expired') {
                  statusBadge = (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border"
                      style={{
                        backgroundColor: 'color-mix(in srgb, var(--status-error) 14%, transparent)',
                        borderColor: 'color-mix(in srgb, var(--status-error) 35%, transparent)',
                        color: 'var(--status-error)',
                      }}
                    >
                      <AlertCircle className="w-3 h-3" />
                      Expired
                    </span>
                  );
                } else {
                  statusBadge = (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border"
                      style={{
                        backgroundColor: 'color-mix(in srgb, var(--status-warn) 14%, transparent)',
                        borderColor: 'color-mix(in srgb, var(--status-warn) 35%, transparent)',
                        color: 'var(--status-warn)',
                      }}
                    >
                      <Clock className="w-3 h-3" />
                      Pending
                    </span>
                  );
                }

                return (
                  <div
                    key={rowKey}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {initialsOf(member.name || member.email)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs sm:text-sm font-semibold truncate">{member.name}</span>
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-medium border"
                            style={{
                              backgroundColor: 'var(--bg-secondary)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            {formatRoleLabel(member.role || member.access || 'member')}
                          </span>
                          {statusBadge}
                        </div>
                        <div className="text-[11px] flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {member.email && <span className="truncate">{member.email}</span>}
                          {status === 'accepted' && acceptedDate && (
                            <span>• Accepted {acceptedDate}</span>
                          )}
                          {status === 'accepted' && !acceptedDate && (
                            <span>• Active member</span>
                          )}
                          {isPendingOrExpired && invitedDate && (
                            <span>• Invited {invitedDate}</span>
                          )}
                          {status === 'pending' && expiresDate && (
                            <span>• Expires {expiresDate}</span>
                          )}
                          {status === 'expired' && expiresDate && (
                            <span>• Expired {expiresDate}</span>
                          )}
                          {member.invited_by && isPendingOrExpired && (
                            <span>• by {member.invited_by}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Actions for pending / expired invites (and active Finance members) */}
                    {canManage && (isPendingOrExpired || (isFinanceDirectMode && status === 'accepted')) && (
                      <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                        {isPendingOrExpired && fullInviteUrl && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(rowKey, fullInviteUrl)}
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border text-[11px] font-medium cursor-pointer hover:opacity-85"
                            style={{
                              backgroundColor: 'var(--bg-secondary)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            {copiedKey === rowKey ? (
                              <>
                                <Check className="w-3 h-3" style={{ color: 'var(--status-ok)' }} />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                Copy Link
                              </>
                            )}
                          </button>
                        )}

                        {isPendingOrExpired && (
                          <button
                            type="button"
                            disabled={actionBusyId === `resend:${rowKey}`}
                            onClick={() => void handleResend(member)}
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border text-[11px] font-medium cursor-pointer hover:opacity-85 disabled:opacity-50"
                            style={{
                              backgroundColor: 'var(--bg-secondary)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            {actionBusyId === `resend:${rowKey}` ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <RefreshCw className="w-3 h-3" />
                            )}
                            Resend
                          </button>
                        )}

                        {confirmingRevoke ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={actionBusyId === `revoke:${rowKey}`}
                              onClick={() => void handleRevoke(member)}
                              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-[11px] font-semibold cursor-pointer hover:opacity-90 disabled:opacity-50"
                              style={{
                                backgroundColor: 'var(--status-error)',
                                color: '#ffffff',
                              }}
                            >
                              {actionBusyId === `revoke:${rowKey}` ? 'Revoking...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRevokeKey('')}
                              className="h-7 px-2 rounded-md border text-[11px] cursor-pointer"
                              style={{
                                backgroundColor: 'var(--bg-secondary)',
                                borderColor: 'var(--border)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeKey(rowKey)}
                            className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-medium cursor-pointer hover:opacity-85"
                            style={{ color: 'var(--status-error)' }}
                            title={status === 'accepted' ? 'Revoke Finance access' : 'Revoke invitation'}
                          >
                            <Trash2 className="w-3 h-3" />
                            Revoke
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="px-5 py-3 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0"
          style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
        >
          <span>
            Invitees automatically move from <strong>Pending</strong> to <strong>Accepted</strong> when they accept their link or sign in to this workspace.
          </span>
          <Link
            to="/collaboration/teams"
            onClick={onClose}
            className="font-semibold hover:underline shrink-0"
            style={{ color: 'var(--accent)' }}
          >
            Teams &amp; Access →
          </Link>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modal, document.body);
  }
  return modal;
}
