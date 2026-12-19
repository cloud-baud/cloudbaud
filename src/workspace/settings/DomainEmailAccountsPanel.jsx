import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Archive,
  AtSign,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit2,
  Inbox,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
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

function pillStyle(kind) {
  if (kind === 'ok') return { borderColor: 'var(--status-ok)', color: 'var(--status-ok)' };
  if (kind === 'warn') return { borderColor: 'var(--status-warn)', color: 'var(--status-warn)' };
  if (kind === 'err') return { borderColor: 'var(--status-error, var(--status-warn))', color: 'var(--status-error, var(--status-warn))' };
  if (kind === 'accent') return { background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' };
  return { borderColor: 'var(--border)', color: 'var(--text-muted)' };
}

export default function DomainEmailAccountsPanel({ session }) {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [dnsExpanded, setDnsExpanded] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  // Create form state
  const [localPart, setLocalPart] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [accountType, setAccountType] = useState('personal');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [memberEmails, setMemberEmails] = useState('');
  const [aliases, setAliases] = useState('');
  const [forwardTo, setForwardTo] = useState('');
  const [signature, setSignature] = useState('');

  // Inline edit state
  const [editingId, setEditingId] = useState(null);
  const [editState, setEditState] = useState(null);

  // Two-step archive confirmation
  const [confirmArchiveId, setConfirmArchiveId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken(session);
      if (!token) throw new Error('Hub session required.');
      const res = await fetch('/api/email-accounts?include_dns=1', {
        headers: { Authorization: `Bearer ${token}`, ...getViewAsHeaders() },
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.ok === false) throw new Error(json?.error || `HTTP ${res.status}`);
      setData(json);
      if (json?.dnsHealth?.hostingerIntercepting || json?.dnsHealth?.duplicateSpf) {
        setDnsExpanded(true);
      }
    } catch (err) {
      setError(err?.message || 'Failed to load domain email accounts.');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  const domain = data?.domain || 'cloudbaud.com';
  const accounts = data?.accounts || [];
  const dnsHealth = data?.dnsHealth || null;

  const copyText = async (id, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const postAction = async (key, payload, successText) => {
    setBusyKey(key);
    setError(null);
    setNotice(null);
    try {
      const token = await getToken(session);
      const res = await fetch('/api/email-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...getViewAsHeaders() },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.ok === false) throw new Error(json?.error || `HTTP ${res.status}`);
      if (successText) setNotice(successText);
      await load();
      return json;
    } catch (err) {
      setError(err?.message || 'Operation failed.');
      return null;
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    const cleanLocal = localPart.trim().toLowerCase().replace(/@.*$/, '');
    const res = await postAction(
      'create',
      {
        action: 'create',
        local_part: cleanLocal,
        display_name: displayName.trim() || cleanLocal,
        account_type: accountType,
        owner_email: ownerEmail.trim() || null,
        member_emails: memberEmails,
        aliases,
        forward_to: forwardTo.trim() || null,
        signature,
      },
      `Added ${cleanLocal}@${domain} inside CBDC.`
    );
    if (res) {
      setLocalPart('');
      setDisplayName('');
      setAccountType('personal');
      setOwnerEmail('');
      setMemberEmails('');
      setAliases('');
      setForwardTo('');
      setSignature('');
    }
  };

  const startEdit = (acct) => {
    setConfirmArchiveId(null);
    setEditingId(acct.id);
    setEditState({
      id: acct.id,
      display_name: acct.display_name || '',
      account_type: acct.account_type || 'personal',
      owner_email: acct.owner_email || '',
      member_emails: (acct.member_emails || []).join(', '),
      aliases: (acct.aliases || []).join(', '),
      forward_to: acct.forward_to || '',
      signature: acct.signature || '',
      enabled: acct.status === 'ACTIVE',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editState) return;
    const res = await postAction(
      `edit:${editState.id}`,
      {
        action: 'update',
        id: editState.id,
        display_name: editState.display_name,
        account_type: editState.account_type,
        owner_email: editState.owner_email || null,
        member_emails: editState.member_emails,
        aliases: editState.aliases,
        forward_to: editState.forward_to || null,
        signature: editState.signature,
        enabled: editState.enabled,
      },
      'Updated domain email account.'
    );
    if (res) {
      setEditingId(null);
      setEditState(null);
    }
  };

  const hostingerPrimary = Boolean(dnsHealth?.hasHostingerMx && !dnsHealth?.hasResendMx);
  const dnsHasIssue = Boolean(dnsHealth?.duplicateSpf || (!dnsHealth?.hasHostingerMx && !dnsHealth?.hasResendMx));

  return (
    <div className="border rounded overflow-hidden" style={CARD}>
      {/* Header */}
      <div
        className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <AtSign className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              Domain Email Accounts ({domain} · {hostingerPrimary ? 'Hostinger Business Email' : 'Resend'})
            </span>
            <span className="px-1.5 py-0.5 rounded border font-mono" style={pillStyle('accent')}>
              {hostingerPrimary ? 'HOSTINGER PRIMARY MX' : 'NO HOSTINGER REQUIRED · $0/MAILBOX'}
            </span>
          </div>
          <div style={{ color: 'var(--text-muted)' }}>
            {hostingerPrimary
              ? `Mail for @${domain} is routed through Hostinger Business Email (IMAP/SMTP).`
              : `Create and route unlimited @${domain} addresses inside CBDC (\`saas.entities\`) using Resend for send & inbound delivery.`}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {accounts.length === 0 && (
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                void postAction('seed', { action: 'seed_defaults' }, 'Seeded starter @cloudbaud.com accounts.')
              }
              className="h-7 px-2.5 rounded border flex items-center gap-1 cursor-pointer disabled:opacity-50"
              style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
            >
              {busyKey === 'seed' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>Seed Starter Accounts</span>
            </button>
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

      {/* Notices */}
      {(error || notice) && (
        <div className="px-3 py-2 border-b space-y-1" style={{ borderColor: 'var(--border)' }}>
          {error && (
            <div
              className="p-2 rounded border flex items-center justify-between gap-2 select-text"
              style={pillStyle('err')}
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
              style={pillStyle('ok')}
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
        </div>
      )}

      {/* DNS Cutover Health Card */}
      {dnsHealth && (
        <div className="border-b" style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}>
          <button
            type="button"
            onClick={() => setDnsExpanded((v) => !v)}
            className="w-full px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                DNS Cutover Health ({dnsHealth.domain})
              </span>
              <span
                className="px-1.5 py-0.5 rounded border font-mono"
                style={pillStyle(dnsHasIssue ? 'warn' : 'ok')}
              >
                {hostingerPrimary
                  ? 'HOSTINGER MX ACTIVE'
                  : dnsHealth.hostingerIntercepting && dnsHealth.hasResendMx
                  ? 'MX CONFLICT'
                  : dnsHealth.hasResendMx
                  ? 'RESEND MX READY'
                  : 'MX MISSING'}
              </span>
              {dnsHealth.duplicateSpf && (
                <span className="px-1.5 py-0.5 rounded border font-mono" style={pillStyle('warn')}>
                  DUPLICATE SPF RECORDS
                </span>
              )}
              <span
                className="px-1.5 py-0.5 rounded border font-mono"
                style={pillStyle(
                  dnsHealth.resendDomain?.status === 'verified'
                    ? 'ok'
                    : dnsHealth.resendConfigured
                    ? 'warn'
                    : 'muted'
                )}
              >
                {dnsHealth.resendDomain
                  ? `RESEND: ${String(dnsHealth.resendDomain.status).toUpperCase()}`
                  : dnsHealth.resendConfigured
                  ? 'RESEND DOMAIN UNLISTED'
                  : 'RESEND_API_KEY MISSING'}
              </span>
            </div>
            <span className="flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
              <span>{dnsExpanded ? 'Hide DNS details' : 'Show DNS details'}</span>
              {dnsExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </span>
          </button>

          {dnsExpanded && (
            <div className="px-3 pb-3 pt-1 space-y-2 border-t" style={{ borderColor: 'var(--border)' }}>
              {dnsHealth.hostingerIntercepting && dnsHealth.hasResendMx && (
                <div className="p-2 rounded border space-y-1" style={{ ...CARD, ...pillStyle('warn') }}>
                  <div className="font-medium">
                    Action required at your DNS registrar to stop using Hostinger for @{domain}
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>
                    Right now <span className="font-mono">mx1.hostinger.com</span> has priority 5 (ahead of Resend&apos;s{' '}
                    <span className="font-mono">inbound-smtp.us-east-1.amazonaws.com</span> at priority 9), so mail sent to new{' '}
                    <span className="font-mono">@{domain}</span> accounts will bounce at Hostinger instead of reaching CBDC.
                  </div>
                </div>
              )}

              {dnsHealth.duplicateSpf && (
                <div className="p-2 rounded border space-y-1" style={{ ...CARD, ...pillStyle('warn') }}>
                  <div className="font-medium">Duplicate SPF TXT records detected ({dnsHealth.spfRecords.length})</div>
                  <div style={{ color: 'var(--text-secondary)' }}>
                    DNS allows only one <span className="font-mono">v=spf1</span> record per domain (multiple records cause SPF PermError).
                    Remove the old Zoho/Hostinger SPF TXT records and keep a single merged TXT record.
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <div className="p-2 rounded border space-y-1" style={CARD}>
                  <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    Live MX Records
                  </div>
                  {dnsHealth.mxRecords?.length ? (
                    <ul className="space-y-0.5 font-mono" style={{ color: 'var(--text-secondary)' }}>
                      {dnsHealth.mxRecords.map((m, i) => (
                        <li key={i}>
                          [{m.priority}] {m.exchange}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div style={{ color: 'var(--text-muted)' }}>
                      {dnsHealth.dnsError || 'No MX records resolved.'}
                    </div>
                  )}
                </div>

                <div className="p-2 rounded border space-y-1.5" style={CARD}>
                  <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    Target DNS Records (Resend Inbound + SPF)
                  </div>
                  <div className="flex items-center justify-between gap-2 font-mono" style={{ color: 'var(--text-secondary)' }}>
                    <span className="truncate">
                      MX @ → {dnsHealth.recommendedDns.keepMx.value} (prio {dnsHealth.recommendedDns.keepMx.priority})
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyText('mx', dnsHealth.recommendedDns.keepMx.value)}
                      className="px-1.5 py-0.5 rounded border flex items-center gap-1 cursor-pointer shrink-0"
                      style={INPUT}
                    >
                      {copiedId === 'mx' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedId === 'mx' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2 font-mono" style={{ color: 'var(--text-secondary)' }}>
                    <span className="truncate">TXT @ → {dnsHealth.recommendedDns.spf.value}</span>
                    <button
                      type="button"
                      onClick={() => void copyText('spf', dnsHealth.recommendedDns.spf.value)}
                      className="px-1.5 py-0.5 rounded border flex items-center gap-1 cursor-pointer shrink-0"
                      style={INPUT}
                    >
                      {copiedId === 'spf' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedId === 'spf' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  {dnsHealth.recommendedDns.removeMx?.length > 0 && (
                    <div style={{ color: 'var(--text-muted)' }}>
                      Remove MX: <span className="font-mono">{dnsHealth.recommendedDns.removeMx.join(', ')}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Body */}
      <div className="p-3 space-y-3">
        {/* Add Account Form */}
        <form
          onSubmit={handleCreate}
          className="p-2.5 rounded border space-y-2.5"
          style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}
        >
          <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
            Add @{domain} Account
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <label className="flex flex-col gap-1">
              <span style={{ color: 'var(--text-muted)' }}>
                Address <span style={{ color: 'var(--accent)' }}>*</span>
              </span>
              <div className="flex items-center">
                <input
                  type="text"
                  required
                  value={localPart}
                  onChange={(e) => setLocalPart(e.target.value)}
                  placeholder="billing"
                  className="h-7 px-2 rounded-l border font-mono min-w-0 flex-1"
                  style={INPUT}
                  autoComplete="off"
                />
                <span
                  className="h-7 px-2 border border-l-0 rounded-r flex items-center font-mono shrink-0"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-muted)', background: 'var(--bg-surface)' }}
                >
                  @{domain}
                </span>
              </div>
            </label>

            <label className="flex flex-col gap-1">
              <span style={{ color: 'var(--text-muted)' }}>Display Name</span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="CloudBaud Billing"
                className="h-7 px-2 rounded border"
                style={INPUT}
              />
            </label>

            <label className="flex flex-col gap-1">
              <span style={{ color: 'var(--text-muted)' }}>Account Type</span>
              <select
                value={accountType}
                onChange={(e) => setAccountType(e.target.value)}
                className="h-7 px-2 rounded border"
                style={INPUT}
              >
                <option value="personal">Personal</option>
                <option value="shared">Shared Inbox</option>
                <option value="alias">Alias / Routing</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span style={{ color: 'var(--text-muted)' }}>Owner Hub Email (optional)</span>
              <input
                type="email"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="jish.nath@cloudbaud.com"
                className="h-7 px-2 rounded border font-mono"
                style={INPUT}
              />
            </label>

            <label className="flex flex-col gap-1">
              <span style={{ color: 'var(--text-muted)' }}>Member Emails (comma-separated)</span>
              <input
                type="text"
                value={memberEmails}
                onChange={(e) => setMemberEmails(e.target.value)}
                placeholder="alice@cloudbaud.com, bob@cloudbaud.com"
                className="h-7 px-2 rounded border font-mono"
                style={INPUT}
              />
            </label>

            <label className="flex flex-col gap-1">
              <span style={{ color: 'var(--text-muted)' }}>Aliases (comma-separated)</span>
              <input
                type="text"
                value={aliases}
                onChange={(e) => setAliases(e.target.value)}
                placeholder={`ap@${domain}, invoices`}
                className="h-7 px-2 rounded border font-mono"
                style={INPUT}
              />
            </label>

            <label className="flex flex-col gap-1">
              <span style={{ color: 'var(--text-muted)' }}>Auto-Forward Copy To (optional)</span>
              <input
                type="email"
                value={forwardTo}
                onChange={(e) => setForwardTo(e.target.value)}
                placeholder="personal@gmail.com"
                className="h-7 px-2 rounded border font-mono"
                style={INPUT}
              />
            </label>

            <label className="flex flex-col gap-1">
              <span style={{ color: 'var(--text-muted)' }}>Signature (optional)</span>
              <input
                type="text"
                value={signature}
                onChange={(e) => setSignature(e.target.value)}
                placeholder="CloudBaud LLC · cloudbaud.com"
                className="h-7 px-2 rounded border"
                style={INPUT}
              />
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busyKey !== null || !localPart.trim()}
              className="h-7 px-3 rounded border flex items-center gap-1 cursor-pointer disabled:opacity-50"
              style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
            >
              {busyKey === 'create' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>Add Account</span>
            </button>
          </div>
        </form>

        {/* Accounts List */}
        {loading && !data ? (
          <div className="flex items-center gap-2 p-2" style={{ color: 'var(--text-muted)' }}>
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading @{domain} accounts…
          </div>
        ) : accounts.length === 0 ? (
          <div className="p-3 rounded border" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
            No @{domain} virtual accounts yet. Add one above or click <strong>Seed Starter Accounts</strong> to create{' '}
            <span className="font-mono">team@{domain}</span>.
          </div>
        ) : (
          <div className="divide-y border rounded" style={{ borderColor: 'var(--border)' }}>
            {accounts.map((acct) => {
              const isEditing = editingId === acct.id;
              const isArchiving = confirmArchiveId === acct.id;

              return (
                <div key={acct.id} className="p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {acct.address}
                        </span>
                        <span style={{ color: 'var(--text-secondary)' }}>· {acct.display_name}</span>
                        <span className="px-1.5 py-0.5 rounded border font-mono uppercase" style={pillStyle('accent')}>
                          {acct.account_type}
                        </span>
                        <span
                          className="px-1.5 py-0.5 rounded border font-mono"
                          style={pillStyle(acct.status === 'ACTIVE' ? 'ok' : 'warn')}
                        >
                          {acct.status}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3" style={{ color: 'var(--text-muted)' }}>
                        <span>Owner: {acct.owner_email || 'unassigned'}</span>
                        {acct.member_emails?.length > 0 && (
                          <span>Members: {acct.member_emails.join(', ')}</span>
                        )}
                        {acct.aliases?.length > 0 && (
                          <span className="font-mono">Aliases: {acct.aliases.join(', ')}</span>
                        )}
                        {acct.forward_to && (
                          <span className="font-mono">Forwards → {acct.forward_to}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          navigate(`/collaboration/inbox?provider=resend&account=${encodeURIComponent(acct.address)}`)
                        }
                        className="h-7 px-2 rounded border flex items-center gap-1 cursor-pointer"
                        style={INPUT}
                      >
                        <Inbox className="w-3.5 h-3.5" />
                        <span>Open Inbox</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => (isEditing ? setEditingId(null) : startEdit(acct))}
                        className="h-7 px-2 rounded border flex items-center gap-1 cursor-pointer"
                        style={INPUT}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>{isEditing ? 'Close' : 'Edit'}</span>
                      </button>

                      {isArchiving ? (
                        <span className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={async () => {
                              await postAction(
                                `arc:${acct.id}`,
                                { action: 'archive', id: acct.id },
                                `Archived ${acct.address}.`
                              );
                              setConfirmArchiveId(null);
                            }}
                            className="h-7 px-2 rounded border cursor-pointer"
                            style={pillStyle('err')}
                          >
                            Confirm Archive
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmArchiveId(null)}
                            className="h-7 px-2 rounded border cursor-pointer"
                            style={pillStyle('muted')}
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmArchiveId(acct.id)}
                          className="h-7 px-2 rounded border flex items-center gap-1 cursor-pointer"
                          style={{ ...INPUT, color: 'var(--status-error, var(--status-warn))' }}
                        >
                          <Archive className="w-3.5 h-3.5" />
                          <span>Archive</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditing && editState && (
                    <form
                      onSubmit={handleSaveEdit}
                      className="p-2.5 rounded border space-y-2"
                      style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        <label className="flex flex-col gap-1">
                          <span style={{ color: 'var(--text-muted)' }}>Display Name</span>
                          <input
                            type="text"
                            value={editState.display_name}
                            onChange={(e) => setEditState((s) => ({ ...s, display_name: e.target.value }))}
                            className="h-7 px-2 rounded border"
                            style={INPUT}
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span style={{ color: 'var(--text-muted)' }}>Type</span>
                          <select
                            value={editState.account_type}
                            onChange={(e) => setEditState((s) => ({ ...s, account_type: e.target.value }))}
                            className="h-7 px-2 rounded border"
                            style={INPUT}
                          >
                            <option value="personal">Personal</option>
                            <option value="shared">Shared Inbox</option>
                            <option value="alias">Alias / Routing</option>
                          </select>
                        </label>
                        <label className="flex flex-col gap-1">
                          <span style={{ color: 'var(--text-muted)' }}>Owner Hub Email</span>
                          <input
                            type="email"
                            value={editState.owner_email}
                            onChange={(e) => setEditState((s) => ({ ...s, owner_email: e.target.value }))}
                            className="h-7 px-2 rounded border font-mono"
                            style={INPUT}
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span style={{ color: 'var(--text-muted)' }}>Members (comma-separated)</span>
                          <input
                            type="text"
                            value={editState.member_emails}
                            onChange={(e) => setEditState((s) => ({ ...s, member_emails: e.target.value }))}
                            className="h-7 px-2 rounded border font-mono"
                            style={INPUT}
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span style={{ color: 'var(--text-muted)' }}>Aliases (comma-separated)</span>
                          <input
                            type="text"
                            value={editState.aliases}
                            onChange={(e) => setEditState((s) => ({ ...s, aliases: e.target.value }))}
                            className="h-7 px-2 rounded border font-mono"
                            style={INPUT}
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span style={{ color: 'var(--text-muted)' }}>Auto-Forward To</span>
                          <input
                            type="email"
                            value={editState.forward_to}
                            onChange={(e) => setEditState((s) => ({ ...s, forward_to: e.target.value }))}
                            className="h-7 px-2 rounded border font-mono"
                            style={INPUT}
                          />
                        </label>
                        <label className="flex flex-col gap-1 sm:col-span-2">
                          <span style={{ color: 'var(--text-muted)' }}>Signature</span>
                          <input
                            type="text"
                            value={editState.signature}
                            onChange={(e) => setEditState((s) => ({ ...s, signature: e.target.value }))}
                            className="h-7 px-2 rounded border"
                            style={INPUT}
                          />
                        </label>
                        <label className="flex items-center gap-1.5 pt-4 cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
                          <input
                            type="checkbox"
                            checked={editState.enabled}
                            onChange={(e) => setEditState((s) => ({ ...s, enabled: e.target.checked }))}
                          />
                          <span>Account Active</span>
                        </label>
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditState(null);
                          }}
                          className="h-7 px-2.5 rounded border cursor-pointer"
                          style={INPUT}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={busyKey !== null}
                          className="h-7 px-3 rounded border cursor-pointer disabled:opacity-50"
                          style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
                        >
                          {busyKey === `edit:${acct.id}` ? 'Saving…' : 'Save Changes'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
