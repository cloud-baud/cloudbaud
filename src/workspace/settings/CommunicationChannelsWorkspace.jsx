import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, FlaskConical, Loader2, RefreshCw, Save, ShieldAlert, Star } from 'lucide-react';
import { supabaseHub } from '@/shared/lib/supabase';
import HostingerMailAdminPanel from './HostingerMailAdminPanel';
import DomainEmailAccountsPanel from './DomainEmailAccountsPanel';

// Settings -> Integrations -> Communication Channels blade.
// Non-secret connector config is persisted to saas.entities (entity_type = channel_connector) via /api/channels.
// Secrets are server env vars only; the UI shows PASSED / MISSING presence (infra.credential_status_enum).

const CARD = { background: 'var(--bg-surface)', borderColor: 'var(--border)' };
const INPUT = { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' };

function statusStyle(status) {
  if (status === 'PASSED') return { borderColor: 'var(--status-ok)', color: 'var(--status-ok)' };
  if (status === 'FAILED' || status === 'MISSING') return { borderColor: 'var(--status-error, var(--status-warn))', color: 'var(--status-error, var(--status-warn))' };
  return { borderColor: 'var(--border)', color: 'var(--text-muted)' };
}

function formatWhen(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return String(iso);
  }
}

async function getToken(session) {
  const { data } = await supabaseHub.auth.getSession();
  return data?.session?.access_token || session?.access_token || '';
}

function initialConfig(provider) {
  const out = {};
  for (const f of provider.fields) {
    const saved = provider.record?.config?.[f.key];
    out[f.key] = saved ?? f.default ?? '';
  }
  return out;
}

function ProviderCard({ provider, session, onSaved }) {
  const [config, setConfig] = useState(() => initialConfig(provider));
  const [enabled, setEnabled] = useState(Boolean(provider.record?.enabled));
  const [isDefault, setIsDefault] = useState(Boolean(provider.record?.is_default));
  const [busy, setBusy] = useState(null); // 'save' | 'test' | null
  const [notice, setNotice] = useState(null);
  const [lastTest, setLastTest] = useState(provider.record?.last_test || null);

  useEffect(() => {
    setConfig(initialConfig(provider));
    setEnabled(Boolean(provider.record?.enabled));
    setIsDefault(Boolean(provider.record?.is_default));
    setLastTest(provider.record?.last_test || null);
  }, [provider]);

  const dirty = useMemo(() => {
    const base = initialConfig(provider);
    return (
      enabled !== Boolean(provider.record?.enabled) ||
      isDefault !== Boolean(provider.record?.is_default) ||
      provider.fields.some((f) => String(base[f.key] ?? '') !== String(config[f.key] ?? ''))
    );
  }, [provider, config, enabled, isDefault]);

  const post = async (payload) => {
    const token = await getToken(session);
    const res = await fetch('/api/channels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.ok === false) throw new Error(json?.error || `HTTP ${res.status}`);
    return json;
  };

  const save = async () => {
    setBusy('save');
    setNotice(null);
    try {
      await post({ action: 'save', slug: provider.slug, config, enabled, is_default: isDefault });
      setNotice({ type: 'ok', text: 'Saved.' });
      onSaved?.();
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setBusy(null);
    }
  };

  const test = async () => {
    setBusy('test');
    setNotice(null);
    try {
      const json = await post({ action: 'test', slug: provider.slug, config });
      setLastTest(json.test);
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setBusy(null);
    }
  };

  const statusPill = !provider.record
    ? { text: 'NOT CONFIGURED', style: statusStyle('') }
    : enabled
    ? { text: 'ENABLED', style: statusStyle('PASSED') }
    : { text: 'DISABLED', style: statusStyle('') };

  return (
    <div className="border rounded overflow-hidden" style={CARD}>
      {/* Header */}
      <div className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--border)' }}>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              {provider.label}
            </span>
            <span className="px-1.5 py-0.5 rounded border font-mono" style={statusPill.style}>
              {statusPill.text}
            </span>
            {provider.record?.is_default && (
              <span className="px-1.5 py-0.5 rounded flex items-center gap-1" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                <Star className="w-3 h-3" /> Default
              </span>
            )}
          </div>
          <div className="truncate" style={{ color: 'var(--text-muted)' }}>
            {provider.description}
            {provider.docsUrl && (
              <a href={provider.docsUrl} target="_blank" rel="noreferrer" className="ml-1.5 inline-flex items-center gap-0.5 underline" style={{ color: 'var(--accent)' }}>
                docs <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            Enabled
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer" style={{ color: 'var(--text-secondary)' }} title="Default provider for this channel">
            <input type="checkbox" checked={isDefault} disabled={!enabled} onChange={(e) => setIsDefault(e.target.checked)} />
            Default
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-0">
        {/* Config fields */}
        <div className="lg:col-span-2 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {provider.fields.map((f) => (
            <label key={f.key} className="flex flex-col gap-1">
              <span style={{ color: 'var(--text-muted)' }}>
                {f.label}
                {f.required && <span style={{ color: 'var(--accent)' }}> *</span>}
              </span>
              {f.type === 'select' ? (
                <select
                  value={config[f.key] ?? ''}
                  onChange={(e) => setConfig((c) => ({ ...c, [f.key]: e.target.value }))}
                  className="h-7 px-2 rounded border"
                  style={INPUT}
                >
                  {f.options.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={f.type === 'number' ? 'number' : f.type === 'email' ? 'email' : f.type === 'phone' ? 'tel' : 'text'}
                  value={config[f.key] ?? ''}
                  placeholder={f.placeholder || ''}
                  onChange={(e) => setConfig((c) => ({ ...c, [f.key]: e.target.value }))}
                  className="h-7 px-2 rounded border font-mono"
                  style={INPUT}
                  autoComplete="off"
                  spellCheck={false}
                />
              )}
            </label>
          ))}
        </div>

        {/* Secrets + test */}
        <div className="p-3 border-t lg:border-t-0 lg:border-l space-y-2" style={{ borderColor: 'var(--border)' }}>
          <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
            Server secrets
          </div>
          <div className="space-y-1">
            {provider.secrets.map((s) => (
              <div key={s.key} className="flex items-center justify-between gap-2">
                <span className="min-w-0">
                  <span className="block truncate" style={{ color: 'var(--text-secondary)' }}>
                    {s.label}
                    {s.optional && <span style={{ color: 'var(--text-muted)' }}> (optional)</span>}
                  </span>
                  <span className="block font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                    {s.env}
                  </span>
                </span>
                <span className="px-1.5 py-0.5 rounded border font-mono shrink-0" style={statusStyle(s.status)}>
                  {s.status}
                </span>
              </div>
            ))}
          </div>
          <p style={{ color: 'var(--text-muted)' }}>
            Set secrets in Netlify env / local <span className="font-mono">.env</span>. They are never stored in the database or sent to the browser.
          </p>

          {lastTest && (
            <div className="p-2 rounded border space-y-0.5" style={{ borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}>
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--text-muted)' }}>Last test · {formatWhen(lastTest.at)}</span>
                <span className="px-1.5 py-0.5 rounded border font-mono" style={statusStyle(lastTest.status)}>
                  {lastTest.status}
                </span>
              </div>
              <div className="break-words select-text" style={{ color: 'var(--text-primary)' }}>
                {lastTest.message}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Footer actions */}
      <div className="px-3 py-2 border-t flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--border)' }}>
        <span style={{ color: notice?.type === 'error' ? 'var(--status-error, var(--status-warn))' : 'var(--text-muted)' }}>
          {notice?.text ||
            (provider.record?.updated_at
              ? `Updated ${formatWhen(provider.record.updated_at)}${provider.record.updated_by ? ` by ${provider.record.updated_by}` : ''}`
              : 'Not saved yet')}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void test()}
            disabled={busy !== null || !provider.testable}
            title={provider.testable ? 'Verify credentials with a read-only API call' : 'Automated test not available for this provider'}
            className="h-7 px-2.5 rounded border flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            {busy === 'test' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FlaskConical className="w-3.5 h-3.5" />}
            Test connection
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={busy !== null || !dirty}
            className="h-7 px-2.5 rounded border flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
          >
            {busy === 'save' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

export default function CommunicationChannelsWorkspace({ channelKey, session, headerIcon: Icon, filters = [], activeFilter, onFilterChange }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken(session);
      if (!token) throw new Error('Sign in with a Hub session to manage Communication Channels.');
      const res = await fetch('/api/channels', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.ok === false) throw new Error(json?.error || `HTTP ${res.status}`);
      setData(json);
    } catch (err) {
      setError(err?.message || 'Failed to load channels');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  const channel = (data?.channels || []).find((c) => c.key === channelKey) || null;
  const summary = useMemo(() => {
    return (data?.channels || []).map((c) => ({
      key: c.key,
      enabled: c.providers.filter((p) => p.record?.enabled).length,
      def: c.providers.find((p) => p.record?.is_default)?.label || null,
    }));
  }, [data]);
  const thisSummary = summary.find((s) => s.key === channelKey);

  return (
    <div className="flex-1 min-h-0 flex flex-col" style={{ background: 'var(--bg-primary)' }}>
      <div className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
        <div className="flex items-center gap-2 min-w-0">
          {Icon && <Icon className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                Settings · Communication Channels
              </h1>
              <span className="px-1.5 py-0.5 rounded text-xs" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                {activeFilter}
              </span>
            </div>
            <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
              Integrations blade · saas.entities (channel_connector) · secrets via server env only
              {thisSummary ? ` · ${thisSummary.enabled} enabled${thisSummary.def ? ` · default: ${thisSummary.def}` : ''}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 overflow-x-auto">
            {filters.map((opt) => {
              const selected = opt.label === activeFilter;
              const count = summary.find((s) => s.key === opt.slug)?.enabled || 0;
              return (
                <button
                  key={opt.slug}
                  type="button"
                  onClick={() => onFilterChange?.(opt.slug)}
                  className="px-2 py-1 rounded border text-xs cursor-pointer whitespace-nowrap"
                  style={
                    selected
                      ? { background: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }
                      : { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }
                  }
                >
                  {opt.label}
                  {count > 0 && <span className="ml-1 font-mono">({count})</span>}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="h-7 px-2.5 rounded border text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 text-xs">
        {error && (
          <div className="p-3 rounded border flex items-center gap-2 select-text" style={{ ...CARD, borderColor: 'var(--status-error, var(--status-warn))', color: 'var(--status-error, var(--status-warn))' }}>
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {loading && !data && (
          <div className="flex items-center gap-2" style={{ color: 'var(--text-muted)' }}>
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading providers…
          </div>
        )}
        {channelKey === 'email' && <DomainEmailAccountsPanel session={session} />}
        {channel?.providers.map((p) => (
          <ProviderCard key={p.slug} provider={p} session={session} onSaved={load} />
        ))}
        {channelKey === 'email' && <HostingerMailAdminPanel session={session} />}
      </div>
    </div>
  );
}
