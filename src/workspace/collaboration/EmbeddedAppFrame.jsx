import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ExternalLink, Globe, RefreshCw, ShieldAlert } from 'lucide-react';
import { isKnownNonEmbeddableUrl, normalizeExternalAppUrl } from '@/shared/lib/embeddedApps';

/**
 * Renders an external or sibling Synolic app inside CloudBaud's unsplit center editor pane (<main>)
 * using a full-bleed, office-flush <iframe>.
 */
export default function EmbeddedAppFrame({ url, title = '', subtitle = '' }) {
  const safeUrl = normalizeExternalAppUrl(url);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isLoading, setIsLoading] = useState(Boolean(safeUrl));
  const [forceEmbed, setForceEmbed] = useState(false);

  useEffect(() => {
    setIsLoading(Boolean(safeUrl));
    setForceEmbed(false);
  }, [safeUrl, reloadNonce]);

  if (!safeUrl) {
    return (
      <div
        className="flex-1 min-w-0 min-h-0 w-full h-full flex items-center justify-center p-6"
        style={{ background: 'var(--bg-primary)', color: 'var(--text-primary)' }}
      >
        <div
          className="max-w-md w-full rounded-xl border p-5 space-y-2 text-xs"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Globe className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
            <span>Invalid or missing app URL</span>
          </div>
          <p style={{ color: 'var(--text-muted)' }}>
            Only valid <span className="font-mono">http://</span> or{' '}
            <span className="font-mono">https://</span> application URLs can be opened in the
            embedded editor pane.
          </p>
        </div>
      </div>
    );
  }

  let hostname = '';
  try {
    hostname = new URL(safeUrl).hostname;
  } catch {
    hostname = safeUrl;
  }

  const displayTitle = String(title || '').trim() || hostname || 'External App';
  const displaySubtitle = String(subtitle || '').trim() || safeUrl;
  const blockedFromEmbedding = !forceEmbed && isKnownNonEmbeddableUrl(safeUrl);
  const showLoading = !blockedFromEmbedding && isLoading;

  return (
    <div
      className="flex-1 min-w-0 min-h-0 w-full h-full flex flex-col overflow-hidden"
      style={{ background: 'var(--bg-primary)' }}
    >
      <div
        className="h-9 px-3 border-b shrink-0 flex items-center justify-between gap-2"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border)',
          color: 'var(--text-primary)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Globe className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
          <span className="text-xs font-semibold truncate">{displayTitle}</span>
          <span
            className="hidden sm:inline font-mono text-xs truncate"
            style={{ color: 'var(--text-muted)' }}
            title={safeUrl}
          >
            {displaySubtitle}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {showLoading && (
            <span
              className="px-2 py-0.5 rounded text-xs font-medium"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              Loading...
            </span>
          )}
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border text-xs font-medium cursor-pointer hover:opacity-85 transition-opacity"
            style={{
              background: 'var(--bg-secondary)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
            title="Reload app"
            aria-label="Reload embedded app"
          >
            <RefreshCw className={`w-3 h-3 shrink-0 ${showLoading ? 'animate-spin' : ''}`} />
            <span className="hidden md:inline">Reload</span>
          </button>
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border text-xs font-medium hover:opacity-85 transition-opacity"
            style={{
              background: 'var(--bg-secondary)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
            title={`Open ${safeUrl} in a new tab`}
          >
            <span className="hidden md:inline">Open in New Tab</span>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
        </div>
      </div>

      <div className="flex-1 min-h-0 relative w-full overflow-hidden">
        {blockedFromEmbedding ? (
          <div
            className="w-full h-full flex items-center justify-center p-6"
            style={{ background: 'var(--bg-primary)', color: 'var(--text-primary)' }}
          >
            <div
              className="max-w-lg w-full rounded-xl border p-6 space-y-4 text-sm shadow-sm"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
            >
              <div className="flex items-start gap-3">
                <div
                  className="p-2 rounded-lg shrink-0"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div className="space-y-1 min-w-0">
                  <h2 className="font-semibold text-base truncate">{displayTitle}</h2>
                  <p className="font-mono text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                    {safeUrl}
                  </p>
                </div>
              </div>

              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary, var(--text-muted))' }}>
                This site sends <span className="font-mono">X-Frame-Options: SAMEORIGIN</span>, so browsers block it from loading inside an embedded frame. Click below to open it directly in a new tab.
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium hover:opacity-90 transition-opacity"
                  style={{ background: 'var(--accent)', color: 'var(--accent-fg, #ffffff)' }}
                >
                  <span>Open in New Tab</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setForceEmbed(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer hover:opacity-85 transition-opacity"
                  style={{
                    background: 'var(--bg-secondary)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  Try embedding anyway
                </button>
              </div>
            </div>
          </div>
        ) : (
          <iframe
            key={`${safeUrl}:${reloadNonce}`}
            src={safeUrl}
            title={displayTitle}
            className="w-full h-full border-0 block"
            allow="clipboard-read; clipboard-write; fullscreen; camera; microphone; geolocation"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => setIsLoading(false)}
          />
        )}
      </div>
    </div>
  );
}

/**
 * Route wrapper for /collaboration/app and /collaboration/:workspaceSlug/app.
 */
export function EmbeddedAppRoutePage() {
  const [searchParams] = useSearchParams();
  const url = searchParams.get('url') || '';
  const title = searchParams.get('title') || '';
  return <EmbeddedAppFrame url={url} title={title} />;
}
