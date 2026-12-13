import React from 'react';
import { CheckCircle2, AlertCircle, Clock, RefreshCw, Loader2 } from 'lucide-react';

export function formatTimeWithZoneShort(dateInput = new Date()) {
  try {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'short',
    });
  } catch {
    return '';
  }
}

export function describeResendDeliveryStatus(lastEvent) {
  const normalized = String(lastEvent || '').trim().toLowerCase();
  switch (normalized) {
    case 'delivered':
      return {
        key: 'delivered',
        statusLabel: 'Delivered',
        colorVar: 'var(--status-ok)',
        isTerminal: true,
      };
    case 'opened':
      return {
        key: 'opened',
        statusLabel: 'Opened',
        colorVar: 'var(--status-ok)',
        isTerminal: true,
      };
    case 'clicked':
      return {
        key: 'clicked',
        statusLabel: 'Clicked',
        colorVar: 'var(--status-ok)',
        isTerminal: true,
      };
    case 'sent':
      return {
        key: 'sent',
        statusLabel: 'Sent to recipient server',
        colorVar: 'var(--accent)',
        isTerminal: false,
      };
    case 'delivery_delayed':
      return {
        key: 'delivery_delayed',
        statusLabel: 'Delivery delayed',
        colorVar: 'var(--status-warn)',
        isTerminal: false,
      };
    case 'bounced':
      return {
        key: 'bounced',
        statusLabel: 'Bounced',
        colorVar: 'var(--status-error)',
        isTerminal: true,
      };
    case 'complained':
      return {
        key: 'complained',
        statusLabel: 'Marked as spam',
        colorVar: 'var(--status-error)',
        isTerminal: true,
      };
    case 'scheduled':
      return {
        key: 'scheduled',
        statusLabel: 'Scheduled',
        colorVar: 'var(--accent)',
        isTerminal: false,
      };
    default:
      return {
        key: 'queued',
        statusLabel: 'Accepted by mail server',
        colorVar: 'var(--accent)',
        isTerminal: false,
      };
  }
}

export async function fetchSentEmailStatus(emailId, accessToken) {
  if (!emailId || !accessToken) {
    return { ok: false, lastEvent: null, email: null, error: 'Missing email ID or session.' };
  }
  try {
    const res = await fetch(
      `/api/emails?action=get&type=sent&id=${encodeURIComponent(emailId)}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        credentials: 'omit',
        cache: 'no-store',
      }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.ok === false) {
      return {
        ok: false,
        lastEvent: null,
        email: null,
        error: json?.error || `Status check failed (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      lastEvent: json?.email?.last_event || null,
      email: json?.email || null,
      error: '',
    };
  } catch (err) {
    return {
      ok: false,
      lastEvent: null,
      email: null,
      error: err?.message || 'Unable to check delivery status.',
    };
  }
}

export default function SentEmailStatusBanner({ statusInfo, onRefresh }) {
  if (!statusInfo) return null;

  const accent = statusInfo.colorVar || 'var(--accent)';
  const isErrorState = statusInfo.key === 'bounced' || statusInfo.key === 'complained';
  const isSuccessState =
    statusInfo.key === 'delivered' || statusInfo.key === 'opened' || statusInfo.key === 'clicked';

  const Icon = isErrorState ? AlertCircle : isSuccessState ? CheckCircle2 : Clock;
  const recipientDisplay = statusInfo.recipientName
    ? `${statusInfo.recipientName} (${statusInfo.to})`
    : statusInfo.to;
  const ccList = Array.isArray(statusInfo.cc) ? statusInfo.cc.filter(Boolean) : [];

  return (
    <div
      className="rounded-lg border p-3 text-xs space-y-2"
      style={{
        background: `color-mix(in srgb, ${accent} 10%, var(--bg-surface))`,
        borderColor: `color-mix(in srgb, ${accent} 40%, var(--border))`,
        color: 'var(--text-primary)',
      }}
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className="w-4 h-4 shrink-0" style={{ color: accent }} />
          <span className="font-semibold">Mail status:</span>
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold"
            style={{
              background: `color-mix(in srgb, ${accent} 16%, transparent)`,
              color: accent,
              border: `1px solid color-mix(in srgb, ${accent} 35%, transparent)`,
            }}
          >
            {statusInfo.statusLabel || 'Sent'}
          </span>
        </div>

        {statusInfo.id && typeof onRefresh === 'function' && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={Boolean(statusInfo.checking)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border text-xs font-medium cursor-pointer transition hover:opacity-85 disabled:opacity-60"
            style={{
              background: 'var(--bg-surface)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          >
            {statusInfo.checking ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <RefreshCw className="w-3 h-3" />
            )}
            <span>{statusInfo.checking ? 'Checking...' : 'Refresh status'}</span>
          </button>
        )}
      </div>

      <div className="space-y-1 leading-relaxed" style={{ color: 'var(--text-primary)' }}>
        <div className="truncate">
          <span style={{ color: 'var(--text-muted)' }}>To: </span>
          <span className="font-medium">{recipientDisplay}</span>
          {ccList.length > 0 && (
            <>
              <span style={{ color: 'var(--text-muted)' }}> · CC: </span>
              <span className="font-mono">{ccList.join(', ')}</span>
            </>
          )}
        </div>
        {statusInfo.subject && (
          <div className="truncate">
            <span style={{ color: 'var(--text-muted)' }}>Subject: </span>
            <span>{statusInfo.subject}</span>
            {statusInfo.attachmentCount > 0 && (
              <span style={{ color: 'var(--text-muted)' }}>
                {' '}
                · {statusInfo.attachmentCount.toLocaleString()} attachment
                {statusInfo.attachmentCount === 1 ? '' : 's'}
              </span>
            )}
          </div>
        )}
      </div>

      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs"
        style={{ color: 'var(--text-muted)' }}
      >
        {statusInfo.sentAt && <span>Sent {statusInfo.sentAt}</span>}
        {statusInfo.checkedAt && <span>Last checked {statusInfo.checkedAt}</span>}
        {statusInfo.id && <span className="font-mono">ID: {statusInfo.id}</span>}
      </div>

      {statusInfo.checkError && (
        <div className="text-xs" style={{ color: 'var(--status-warn)' }}>
          {statusInfo.checkError}
        </div>
      )}
    </div>
  );
}
