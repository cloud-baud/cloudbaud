import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BrandLogo } from 'synolic.core/blueprints';
import { supabaseHub } from '@/shared/lib/supabase';
import { consumePostLoginNext } from '@/shared/lib/postLoginRedirect';

// Module-level deduplication map prevents React 18 <StrictMode> double-mount
// from firing two parallel single-use POST /verify or PKCE exchange requests.
const inFlightAuthConfirmations = new Map();

function extractParamWithMalformedQueryFallback(searchParams, url, key) {
  const direct = searchParams.get(key) || url.searchParams.get(key);
  if (direct) return direct;
  const match = String(url.href || '').match(new RegExp(`[?&]${key}=([^&#]+)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function verifyOnce(dedupeKey, factory) {
  if (!dedupeKey) return factory();
  const existing = inFlightAuthConfirmations.get(dedupeKey);
  if (existing) return existing;
  const promise = factory().finally(() => {
    setTimeout(() => {
      inFlightAuthConfirmations.delete(dedupeKey);
    }, 15000);
  });
  inFlightAuthConfirmations.set(dedupeKey, promise);
  return promise;
}

export default function AuthConfirmPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [error, setError] = useState(null);
  const [status, setStatus] = useState('Confirming sign-in...');

  useEffect(() => {
    let cancelled = false;

    const finishSignInRedirect = () => {
      if (cancelled) return;
      const targetPath = consumePostLoginNext({
        search: window.location.search,
        pathname: window.location.pathname,
        fallback: '/collaboration',
      });
      window.location.replace(targetPath);
    };

    const run = async () => {
      try {
        const url = new URL(window.location.href);
        const code = extractParamWithMalformedQueryFallback(searchParams, url, 'code');
        const token_hash = extractParamWithMalformedQueryFallback(searchParams, url, 'token_hash');
        const type =
          extractParamWithMalformedQueryFallback(searchParams, url, 'type') || 'magiclink';

        // 1. PKCE flow (Google OAuth, etc) - ?code=...
        if (code) {
          if (!cancelled) setStatus('Exchanging code for session...');
          const { error: err } = await verifyOnce(`code:${code}`, () =>
            supabaseHub.auth.exchangeCodeForSession(window.location.href)
          );
          if (err) {
            const { data: existing } = await supabaseHub.auth.getSession();
            if (!existing?.session) throw err;
          }
          finishSignInRedirect();
          return;
        }

        // 2. Magiclink / OTP flow - ?token_hash=...&type=magiclink|email|recovery
        if (token_hash) {
          if (!cancelled) setStatus(`Verifying ${type} link...`);
          const { error: err } = await verifyOnce(`otp:${type}:${token_hash}`, () =>
            supabaseHub.auth.verifyOtp({
              type,
              token_hash,
            })
          );
          if (err) {
            const { data: existing } = await supabaseHub.auth.getSession();
            if (!existing?.session) throw err;
          }
          finishSignInRedirect();
          return;
        }

        // 3. Fallback for hash tokens (implicit flow)
        const hash = new URLSearchParams(window.location.hash.substring(1));
        const access_token = hash.get('access_token');
        const refresh_token = hash.get('refresh_token');
        if (access_token && refresh_token) {
          if (!cancelled) setStatus('Setting session from link...');
          const { error: err } = await verifyOnce(`hash:${access_token.slice(-24)}`, () =>
            supabaseHub.auth.setSession({ access_token, refresh_token })
          );
          if (err) {
            const { data: existing } = await supabaseHub.auth.getSession();
            if (!existing?.session) throw err;
          }
          finishSignInRedirect();
          return;
        }

        // 4. If a session was already established (e.g. auto-detected in URL), proceed directly
        const { data: current } = await supabaseHub.auth.getSession();
        if (current?.session) {
          finishSignInRedirect();
          return;
        }

        throw new Error('No verification code or token found. This link may have expired.');
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || 'Sign-in link verification failed.');
        }
      }
    };
    void run();

    return () => {
      cancelled = true;
    };
  }, [navigate, searchParams]);

  return (
    <div
      className="min-h-screen w-full flex flex-col items-center justify-center px-4 py-8"
      style={{
        backgroundColor: 'var(--bg-primary)',
        color: 'var(--text-primary)',
      }}
    >
      <div className="mb-6 flex items-center justify-center gap-2.5">
        <BrandLogo sizePx={36} className="rounded shrink-0 object-contain" />
        <span className="syn-type-brand" style={{ color: 'var(--text-primary)' }}>
          CloudBaud
        </span>
      </div>

      <div
        className="w-full max-w-[440px] rounded-xl p-6 sm:p-8"
        style={{
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border)',
        }}
      >
        {error ? (
          <div className="space-y-4">
            <h1 className="syn-type-portal-heading" style={{ color: 'var(--text-primary)' }}>
              Sign-in link verification failed
            </h1>
            <div
              role="alert"
              className="rounded-lg p-3 syn-type-body whitespace-pre-wrap break-words"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--status-error) 12%, transparent)',
                border: '1px solid color-mix(in srgb, var(--status-error) 35%, transparent)',
                color: 'var(--status-error)',
              }}
            >
              {error}
            </div>
            <button
              type="button"
              onClick={() => navigate('/login', { replace: true })}
              className="w-full rounded-lg py-2.5 px-4 syn-type-label transition-opacity hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              Back to sign in
            </button>
          </div>
        ) : (
          <div className="text-center space-y-3 py-2">
            <div
              className="h-8 w-8 rounded-full animate-spin mx-auto"
              style={{
                border: '2px solid var(--border)',
                borderTopColor: 'var(--accent)',
              }}
            />
            <p className="syn-type-body" style={{ color: 'var(--text-secondary)' }}>
              {status}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
