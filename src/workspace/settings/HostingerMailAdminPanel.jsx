import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Forward,
  Inbox,
  KeyRound,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { supabaseHub } from '@/shared/lib/supabase';
import { getViewAsHeaders } from '@/shared/lib/viewAs';

const CARD = { background: 'var(--bg-surface)', borderColor: 'var(--border)' };
const INPUT = { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' };

async function getToken(session) {
  const { data } = await supabaseHub.auth.getSession();
  return data?.session?.access_token || session?.access_token || '';
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), units.length - 1);
  const val = n / Math.pow(1024, i);
  return `${val >= 10 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return String(iso);
  }
}

function statusPillStyle(ok) {
  return ok
    ? { borderColor: 'var(--status-ok)', color: 'var(--status-ok)' }
    : { borderColor: 'var(--status-warn)', color: 'var(--status-warn)' };
}

export default function HostingerMailAdminPanel({ session }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState('mailboxes'); // mailboxes | aliases | forwarders
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  // Create Mailbox form
  const [newLocalPart, setNewLocalPart] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Change Password inline row
  const [pwMailboxId, setPwMailboxId] = useState(null);
  const [pwValue, setPwValue] = useState('');
  const [showPwValue, setShowPwValue] = useState(false);

  // Two-step delete confirmation
  const [confirmDeleteKey, setConfirmDeleteKey] = useState(null);

  // Create Alias form
  const [aliasMailboxId, setAliasMailboxId] = useState('');
  const [aliasLocalPart, setAliasLocalPart] = useState('');

  // Create Forwarder form
  const [fwdMailboxId, setFwdMailboxId] = useState('');
  const [fwdDestination, setFwdDestination] = useState('');
  const [fwdKeepCopy, setFwdKeepCopy] = useState(true);

  const load = useCallback(
    async (orderIdOverride) => {
      setLoading(true);
      setError(null);
      try {
        const token = await getToken(session);
        if (!token) throw new Error('Hub session required.');
        const oid = orderIdOverride !== undefined ? orderIdOverride : selectedOrderId;
        const qs = oid ? `?action=overview&orderId=${encodeURIComponent(oid)}` : '?action=overview';
        const res = await fetch(`/api/hostinger-mail${qs}`, {
          headers: { Authorization: `Bearer ${token}`, ...getViewAsHeaders() },
          cache: 'no-store',
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json?.ok === false) throw new Error(json?.error || `HTTP ${res.status}`);
        setData(json);
        if (json.activeOrderId && !selectedOrderId) {
          setSelectedOrderId(String(json.activeOrderId));
        }
      } catch (err) {
        setError(err?.message || 'Failed to load Hostinger Mail administration.');
      } finally {
        setLoading(false);
      }
    },
    [session, selectedOrderId]
  );

  useEffect(() => {
    void load();
  }, [load]);

  const mailboxes = useMemo(() => data?.mailboxes || [], [data]);
  const aliases = useMemo(() => data?.aliases || [], [data]);
  const forwarders = useMemo(() => data?.forwarders || [], [data]);
  const orders = useMemo(() => data?.orders || [], [data]);

  const activeOrder = useMemo(
    () => orders.find((o) => String(o.id) === String(data?.activeOrderId || selectedOrderId)) || orders[0] || null,
    [orders, data?.activeOrderId, selectedOrderId]
  );
  const activeDomain = activeOrder?.domain || 'cloudbaud.com';

  useEffect(() => {
    if (mailboxes.length > 0) {
      const firstId = String(mailboxes[0].id);
      if (!aliasMailboxId) setAliasMailboxId(firstId);
      if (!fwdMailboxId) setFwdMailboxId(firstId);
    }
  }, [mailboxes, aliasMailboxId, fwdMailboxId]);

  const mailboxById = useMemo(() => {
    const map = new Map();
    for (const m of mailboxes) map.set(String(m.id), m);
    return map;
  }, [mailboxes]);

  const postAction = async (key, payload, successMsg) => {
    setBusyKey(key);
    setError(null);
    setNotice(null);
    try {
      const token = await getToken(session);
      const res = await fetch('/api/hostinger-mail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...getViewAsHeaders() },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.ok === false) throw new Error(json?.error || `HTTP ${res.status}`);
      if (successMsg) setNotice(successMsg);
      await load(data?.activeOrderId || selectedOrderId);
      return json;
    } catch (err) {
      setError(err?.message || 'Hostinger operation failed.');
      return null;
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateMailbox = async (e) => {
    e.preventDefault();
    const oid = data?.activeOrderId || selectedOrderId;
    if (!oid) return;
    const res = await postAction(
      'create_mailbox',
      { action: 'create_mailbox', orderId: oid, local_part: newLocalPart.trim(), password: newPassword },
      `Created mailbox ${newLocalPart.trim().toLowerCase()}@${activeDomain}.`
    );
    if (res) {
      setNewLocalPart('');
      setNewPassword('');
    }
  };

  const handleChangePassword = async (e, mailbox) => {
    e.preventDefault();
    const res = await postAction(
      `pw:${mailbox.id}`,
      { action: 'change_password', mailboxId: String(mailbox.id), password: pwValue },
      `Updated password for ${mailbox.address}.`
    );
    if (res) {
      setPwMailboxId(null);
      setPwValue('');
    }
  };

  const handleCreateAlias = async (e) => {
    e.preventDefault();
    if (!aliasMailboxId) return;
    const res = await postAction(
      'create_alias',
      { action: 'create_alias', mailboxId: aliasMailboxId, local_part: aliasLocalPart.trim() },
      `Created alias ${aliasLocalPart.trim().toLowerCase()}@${activeDomain}.`
    );
    if (res) setAliasLocalPart('');
  };

  const handleCreateForwarder = async (e) => {
    e.preventDefault();
    if (!fwdMailboxId) return;
    const res = await postAction(
      'create_forwarder',
      {
        action: 'create_forwarder',
        mailboxId: fwdMailboxId,
        destination: fwdDestination.trim(),
        is_keep_copy_enabled: fwdKeepCopy,
      },
      `Created forwarder to ${fwdDestination.trim().toLowerCase()}.`
    );
    if (res) setFwdDestination('');
  };

  return (
    <div className="pt-2 space-y-3">
      <div className="border-t pt-3" style={{ borderColor: 'var(--border)' }}>
        <div className="border rounded overflow-hidden" style={CARD}>
          {/* Header */}
          <div
            className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Hostinger Email Administration (hPanel API)
                </span>
                <span
                  className="px-1.5 py-0.5 rounded border font-mono"
                  style={statusPillStyle(Boolean(data?.configured))}
                >
                  {data?.configured ? 'API CONNECTED' : 'TOKEN MISSING'}
                </span>
              </div>
              <div style={{ color: 'var(--text-muted)' }}>
                Manage mailboxes, passwords, aliases, and forwarders directly inside CBDC.
              </div>
            </div>

            <div className="flex items-center gap-2">
              {orders.length > 0 && (
                <select
                  value={data?.activeOrderId || selectedOrderId}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSelectedOrderId(next);
                    void load(next);
                  }}
                  className="h-7 px-2 rounded border text-xs"
                  style={INPUT}
                >
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.domain || `Order ${o.id}`} ({o.status || 'active'})
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => void load()}
                disabled={loading}
                className="h-7 px-2.5 rounded border flex items-center gap-1 cursor-pointer disabled:opacity-50"
                style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* Alerts / Notices */}
          {(error || notice || (data?.warnings && data.warnings.length > 0)) && (
            <div className="px-3 py-2 border-b space-y-1" style={{ borderColor: 'var(--border)' }}>
              {error && (
                <div
                  className="p-2 rounded border flex items-center justify-between gap-2 select-text"
                  style={{ borderColor: 'var(--status-error, var(--status-warn))', color: 'var(--status-error, var(--status-warn))' }}
                >
                  <span className="flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    {error}
                  </span>
                  <button type="button" onClick={() => setError(null)} className="cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              {notice && (
                <div
                  className="p-2 rounded border flex items-center justify-between gap-2"
                  style={{ borderColor: 'var(--status-ok)', color: 'var(--status-ok)' }}
                >
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    {notice}
                  </span>
                  <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              {(data?.warnings || []).map((w, idx) => (
                <div key={idx} className="text-xs" style={{ color: 'var(--status-warn)' }}>
                  Warning: {w}
                </div>
              ))}
            </div>
          )}

          {/* Setup Card when HOSTINGER_API_TOKEN is missing */}
          {data && !data.configured ? (
            <div className="p-3 space-y-2" style={{ color: 'var(--text-secondary)' }}>
              <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                Server environment setup required
              </div>
              <p>
                Add <span className="font-mono">HOSTINGER_API_TOKEN</span> (generated in Hostinger hPanel → API) to your
                Netlify environment or local <span className="font-mono">.env</span> to list, create, and manage mailboxes,
                aliases, and forwarders here.
              </p>
              <p>
                To read and send live emails in{' '}
                <button
                  type="button"
                  onClick={() => navigate('/collaboration/inbox?provider=hostinger')}
                  className="underline cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  Unified Inbox (Hostinger)
                </button>
                , also configure the Hostinger connector card above and set{' '}
                <span className="font-mono">HOSTINGER_EMAIL_PASSWORD</span> (or{' '}
                <span className="font-mono">HOSTINGER_MAILBOX_CREDENTIALS_JSON</span> for multiple mailboxes).
              </p>
            </div>
          ) : (
            <>
              {/* Sub-tabs */}
              <div
                className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2"
                style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}
              >
                <div className="flex items-center gap-1.5">
                  {[
                    { id: 'mailboxes', label: `Mailboxes (${mailboxes.length})`, icon: Mail },
                    { id: 'aliases', label: `Aliases (${aliases.length})`, icon: Tag },
                    { id: 'forwarders', label: `Forwarders (${forwarders.length})`, icon: Forward },
                  ].map((t) => {
                    const TabIcon = t.icon;
                    const active = tab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTab(t.id)}
                        className="h-7 px-2.5 rounded border flex items-center gap-1.5 cursor-pointer"
                        style={
                          active
                            ? { background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }
                            : { background: 'var(--bg-surface)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }
                        }
                      >
                        <TabIcon className="w-3.5 h-3.5" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>
                {activeOrder && (
                  <span style={{ color: 'var(--text-muted)' }}>
                    Domain: <span className="font-mono" style={{ color: 'var(--text-primary)' }}>{activeDomain}</span>
                    {activeOrder.plan?.name ? ` · ${activeOrder.plan.name}` : ''}
                  </span>
                )}
              </div>

              {loading && !data ? (
                <div className="p-4 flex items-center gap-2" style={{ color: 'var(--text-muted)' }}>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading Hostinger Mail resources…
                </div>
              ) : null}

              {/* TAB 1: MAILBOXES */}
              {tab === 'mailboxes' && data?.configured && (
                <div className="p-3 space-y-3">
                  <form onSubmit={handleCreateMailbox} className="p-2.5 rounded border space-y-2" style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}>
                    <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      Create Mailbox
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="flex flex-col gap-1 min-w-[200px]">
                        <span style={{ color: 'var(--text-muted)' }}>Address</span>
                        <div className="flex items-center">
                          <input
                            type="text"
                            required
                            value={newLocalPart}
                            onChange={(e) => setNewLocalPart(e.target.value)}
                            placeholder="support"
                            className="h-7 px-2 rounded-l border font-mono w-36"
                            style={INPUT}
                            autoComplete="off"
                          />
                          <span
                            className="h-7 px-2 border border-l-0 rounded-r flex items-center font-mono"
                            style={{ borderColor: 'var(--border)', color: 'var(--text-muted)', background: 'var(--bg-surface)' }}
                          >
                            @{activeDomain}
                          </span>
                        </div>
                      </label>

                      <label className="flex flex-col gap-1 min-w-[220px]">
                        <span style={{ color: 'var(--text-muted)' }}>Password (8–50, upper/lower/digit/symbol)</span>
                        <div className="relative flex items-center">
                          <input
                            type={showNewPassword ? 'text' : 'password'}
                            required
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="Strong password"
                            className="h-7 px-2 pr-7 rounded border font-mono w-full"
                            style={INPUT}
                            autoComplete="new-password"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPassword((v) => !v)}
                            className="absolute right-1.5 cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                            aria-label="Toggle password visibility"
                          >
                            {showNewPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </label>

                      <button
                        type="submit"
                        disabled={busyKey !== null || !data?.activeOrderId}
                        className="h-7 px-2.5 rounded border flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                      >
                        {busyKey === 'create_mailbox' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                        <span>Create Mailbox</span>
                      </button>
                    </div>
                  </form>

                  {mailboxes.length === 0 ? (
                    <div className="p-3 rounded border" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                      No mailboxes found under this Hostinger mail order.
                    </div>
                  ) : (
                    <div className="divide-y border rounded" style={{ borderColor: 'var(--border)' }}>
                      {mailboxes.map((mb) => {
                        const used = Number(mb.usage?.used_bytes || 0);
                        const quota = Number(mb.usage?.quota_bytes || 0);
                        const pct = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;
                        const delKey = `mb:${mb.id}`;
                        const isPwOpen = String(pwMailboxId) === String(mb.id);

                        return (
                          <div key={mb.id} className="p-2.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
                                    {mb.address}
                                  </span>
                                  <span
                                    className="px-1.5 py-0.5 rounded border font-mono uppercase"
                                    style={statusPillStyle(mb.status === 'active')}
                                  >
                                    {mb.status || 'unknown'}
                                  </span>
                                  {mb.is_catchall && (
                                    <span className="px-1.5 py-0.5 rounded border font-mono" style={{ borderColor: 'var(--border)', color: 'var(--accent)' }}>
                                      catch-all
                                    </span>
                                  )}
                                  <span
                                    className="px-1.5 py-0.5 rounded border font-mono"
                                    style={
                                      mb.imap_env_ready
                                        ? { borderColor: 'var(--status-ok)', color: 'var(--status-ok)' }
                                        : { borderColor: 'var(--border)', color: 'var(--text-muted)' }
                                    }
                                    title={mb.imap_env_ready ? 'IMAP/SMTP password found in server env' : 'Set HOSTINGER_EMAIL_PASSWORD or HOSTINGER_MAILBOX_CREDENTIALS_JSON to enable live inbox'}
                                  >
                                    {mb.imap_env_ready ? 'IMAP Env Ready' : 'No Env Password'}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-3" style={{ color: 'var(--text-muted)' }}>
                                  <span>
                                    Quota: {formatBytes(used)} / {quota > 0 ? formatBytes(quota) : 'Unlimited'}
                                    {quota > 0 ? ` (${pct}%)` : ''}
                                  </span>
                                  <span>
                                    Protocols:{' '}
                                    {['imap', 'smtp', 'pop3']
                                      .filter((p) => mb.protocols?.[p])
                                      .map((p) => p.toUpperCase())
                                      .join(', ') || 'none'}
                                  </span>
                                  <span>
                                    Aliases: {mb.counts?.aliases ?? 0} · Forwarders: {mb.counts?.forwarders ?? 0}
                                  </span>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => navigate(`/collaboration/inbox?provider=hostinger&mailbox=${encodeURIComponent(mb.address)}`)}
                                  className="h-7 px-2 rounded border flex items-center gap-1 cursor-pointer"
                                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                                >
                                  <Inbox className="w-3.5 h-3.5" />
                                  <span>Open Inbox</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPwMailboxId(isPwOpen ? null : mb.id);
                                    setPwValue('');
                                  }}
                                  className="h-7 px-2 rounded border flex items-center gap-1 cursor-pointer"
                                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                                >
                                  <KeyRound className="w-3.5 h-3.5" />
                                  <span>Password</span>
                                </button>

                                {confirmDeleteKey === delKey ? (
                                  <span className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={busyKey !== null}
                                      onClick={async () => {
                                        await postAction(delKey, { action: 'delete_mailbox', mailboxId: String(mb.id) }, `Deleted mailbox ${mb.address}.`);
                                        setConfirmDeleteKey(null);
                                      }}
                                      className="h-7 px-2 rounded border cursor-pointer"
                                      style={{ borderColor: 'var(--status-error, var(--status-warn))', color: 'var(--status-error, var(--status-warn))' }}
                                    >
                                      Confirm Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKey(null)}
                                      className="h-7 px-2 rounded border cursor-pointer"
                                      style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                                    >
                                      Cancel
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKey(delKey)}
                                    className="h-7 px-2 rounded border flex items-center gap-1 cursor-pointer"
                                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--status-error, var(--status-warn))' }}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            {isPwOpen && (
                              <form
                                onSubmit={(e) => handleChangePassword(e, mb)}
                                className="p-2 rounded border flex flex-wrap items-center gap-2"
                                style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}
                              >
                                <span style={{ color: 'var(--text-secondary)' }}>New password for {mb.address}:</span>
                                <div className="relative flex items-center">
                                  <input
                                    type={showPwValue ? 'text' : 'password'}
                                    required
                                    value={pwValue}
                                    onChange={(e) => setPwValue(e.target.value)}
                                    placeholder="8–50 chars, upper/lower/digit/symbol"
                                    className="h-7 px-2 pr-7 rounded border font-mono w-64"
                                    style={INPUT}
                                    autoComplete="new-password"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowPwValue((v) => !v)}
                                    className="absolute right-1.5 cursor-pointer"
                                    style={{ color: 'var(--text-muted)' }}
                                  >
                                    {showPwValue ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                  </button>
                                </div>
                                <button
                                  type="submit"
                                  disabled={busyKey !== null}
                                  className="h-7 px-2.5 rounded border cursor-pointer disabled:opacity-50"
                                  style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                                >
                                  {busyKey === `pw:${mb.id}` ? 'Saving…' : 'Update Password'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPwMailboxId(null);
                                    setPwValue('');
                                  }}
                                  className="h-7 px-2 rounded border cursor-pointer"
                                  style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                                >
                                  Cancel
                                </button>
                              </form>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: ALIASES */}
              {tab === 'aliases' && data?.configured && (
                <div className="p-3 space-y-3">
                  <form onSubmit={handleCreateAlias} className="p-2.5 rounded border space-y-2" style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}>
                    <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      Create Alias
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="flex flex-col gap-1 min-w-[200px]">
                        <span style={{ color: 'var(--text-muted)' }}>Target Mailbox</span>
                        <select
                          value={aliasMailboxId}
                          onChange={(e) => setAliasMailboxId(e.target.value)}
                          className="h-7 px-2 rounded border"
                          style={INPUT}
                          required
                        >
                          {mailboxes.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.address}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex flex-col gap-1">
                        <span style={{ color: 'var(--text-muted)' }}>Alias Address</span>
                        <div className="flex items-center">
                          <input
                            type="text"
                            required
                            value={aliasLocalPart}
                            onChange={(e) => setAliasLocalPart(e.target.value)}
                            placeholder="sales"
                            className="h-7 px-2 rounded-l border font-mono w-36"
                            style={INPUT}
                            autoComplete="off"
                          />
                          <span
                            className="h-7 px-2 border border-l-0 rounded-r flex items-center font-mono"
                            style={{ borderColor: 'var(--border)', color: 'var(--text-muted)', background: 'var(--bg-surface)' }}
                          >
                            @{activeDomain}
                          </span>
                        </div>
                      </label>

                      <button
                        type="submit"
                        disabled={busyKey !== null || !mailboxes.length}
                        className="h-7 px-2.5 rounded border flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                      >
                        {busyKey === 'create_alias' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                        <span>Create Alias</span>
                      </button>
                    </div>
                  </form>

                  {aliases.length === 0 ? (
                    <div className="p-3 rounded border" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                      No aliases configured under this mail order.
                    </div>
                  ) : (
                    <div className="divide-y border rounded" style={{ borderColor: 'var(--border)' }}>
                      {aliases.map((a) => {
                        const targetMb = a.mailbox?.address || mailboxById.get(String(a.mailbox_id))?.address || a.mailbox_id || '—';
                        const aliasAddr = a.address || (a.local_part ? `${a.local_part}@${activeDomain}` : a.id);
                        const delKey = `al:${a.id}`;
                        return (
                          <div key={a.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="space-y-0.5">
                              <div className="font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
                                {aliasAddr}
                              </div>
                              <div style={{ color: 'var(--text-muted)' }}>
                                Delivers to <span className="font-mono">{targetMb}</span> · Created {formatDate(a.created_at)}
                              </div>
                            </div>
                            {confirmDeleteKey === delKey ? (
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={busyKey !== null}
                                  onClick={async () => {
                                    await postAction(delKey, { action: 'delete_alias', aliasId: String(a.id) }, `Deleted alias ${aliasAddr}.`);
                                    setConfirmDeleteKey(null);
                                  }}
                                  className="h-7 px-2 rounded border cursor-pointer"
                                  style={{ borderColor: 'var(--status-error, var(--status-warn))', color: 'var(--status-error, var(--status-warn))' }}
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(null)}
                                  className="h-7 px-2 rounded border cursor-pointer"
                                  style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(delKey)}
                                className="h-7 px-2 rounded border flex items-center gap-1 cursor-pointer"
                                style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--status-error, var(--status-warn))' }}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: FORWARDERS */}
              {tab === 'forwarders' && data?.configured && (
                <div className="p-3 space-y-3">
                  <form onSubmit={handleCreateForwarder} className="p-2.5 rounded border space-y-2" style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}>
                    <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      Create Forwarder
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="flex flex-col gap-1 min-w-[200px]">
                        <span style={{ color: 'var(--text-muted)' }}>Source Mailbox</span>
                        <select
                          value={fwdMailboxId}
                          onChange={(e) => setFwdMailboxId(e.target.value)}
                          className="h-7 px-2 rounded border"
                          style={INPUT}
                          required
                        >
                          {mailboxes.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.address}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex flex-col gap-1 min-w-[220px]">
                        <span style={{ color: 'var(--text-muted)' }}>Destination Email</span>
                        <input
                          type="email"
                          required
                          value={fwdDestination}
                          onChange={(e) => setFwdDestination(e.target.value)}
                          placeholder="owner@example.com"
                          className="h-7 px-2 rounded border font-mono"
                          style={INPUT}
                        />
                      </label>

                      <label className="h-7 flex items-center gap-1.5 px-2 cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
                        <input
                          type="checkbox"
                          checked={fwdKeepCopy}
                          onChange={(e) => setFwdKeepCopy(e.target.checked)}
                        />
                        <span>Keep copy in mailbox</span>
                      </label>

                      <button
                        type="submit"
                        disabled={busyKey !== null || !mailboxes.length}
                        className="h-7 px-2.5 rounded border flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                      >
                        {busyKey === 'create_forwarder' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                        <span>Create Forwarder</span>
                      </button>
                    </div>
                  </form>

                  {forwarders.length === 0 ? (
                    <div className="p-3 rounded border" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                      No forwarders configured under this mail order.
                    </div>
                  ) : (
                    <div className="divide-y border rounded" style={{ borderColor: 'var(--border)' }}>
                      {forwarders.map((fw) => {
                        const sourceAddr = fw.mailbox?.address || mailboxById.get(String(fw.mailbox_id))?.address || fw.mailbox_id || '—';
                        const delKey = `fw:${fw.id}`;
                        return (
                          <div key={fw.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
                                  {sourceAddr} → {fw.destination}
                                </span>
                                <span
                                  className="px-1.5 py-0.5 rounded border font-mono"
                                  style={statusPillStyle(Boolean(fw.is_confirmed))}
                                >
                                  {fw.is_confirmed ? 'Confirmed' : 'Pending Confirmation'}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-3" style={{ color: 'var(--text-muted)' }}>
                                <label className="inline-flex items-center gap-1.5 cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
                                  <input
                                    type="checkbox"
                                    checked={Boolean(fw.is_keep_copy_enabled)}
                                    disabled={busyKey !== null}
                                    onChange={(e) =>
                                      void postAction(
                                        `kc:${fw.id}`,
                                        {
                                          action: 'update_forwarder_keep_copy',
                                          forwarderId: String(fw.id),
                                          is_keep_copy_enabled: e.target.checked,
                                        },
                                        `Updated keep-copy setting for ${fw.destination}.`
                                      )
                                    }
                                  />
                                  <span>Keep copy in original mailbox</span>
                                </label>
                                <span>Created {formatDate(fw.created_at)}</span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {!fw.is_confirmed && (
                                <button
                                  type="button"
                                  disabled={busyKey !== null}
                                  onClick={() =>
                                    void postAction(
                                      `rc:${fw.id}`,
                                      { action: 'resend_forwarder_confirmation', forwarderId: String(fw.id) },
                                      `Resent confirmation email to ${fw.destination}.`
                                    )
                                  }
                                  className="h-7 px-2 rounded border flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                                >
                                  <Send className="w-3.5 h-3.5" />
                                  <span>Resend</span>
                                </button>
                              )}

                              {confirmDeleteKey === delKey ? (
                                <span className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={busyKey !== null}
                                    onClick={async () => {
                                      await postAction(delKey, { action: 'delete_forwarder', forwarderId: String(fw.id) }, `Deleted forwarder to ${fw.destination}.`);
                                      setConfirmDeleteKey(null);
                                    }}
                                    className="h-7 px-2 rounded border cursor-pointer"
                                    style={{ borderColor: 'var(--status-error, var(--status-warn))', color: 'var(--status-error, var(--status-warn))' }}
                                  >
                                    Confirm Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKey(null)}
                                    className="h-7 px-2 rounded border cursor-pointer"
                                    style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                                  >
                                    Cancel
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(delKey)}
                                  className="h-7 px-2 rounded border flex items-center gap-1 cursor-pointer"
                                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--status-error, var(--status-warn))' }}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
