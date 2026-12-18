import React, { useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { LoginScreen, LOGIN_SCREEN_HUB_POLICY_TYPE } from 'synolic.core/auth';
import { AutoFitSection } from 'synolic.core/blueprints';
import { supabaseHub } from '@/shared/lib/supabase';

const CLOUDBAUD_LOGIN_SPEC = {
  layout: 'centered-card',
  cardMaxWidthPx: 440,
  brand: {
    appName: 'CloudBaud',
    showLogo: true,
    logoSizePx: 36,
    heading: 'Welcome to CloudBaud',
    subtitle: 'Sign in with a Magic Link, 6-digit code, or SSO.',
    showPortalLink: true,
    portalHref: '/',
    portalLinkLabel: 'Back to Portal',
    footerNote: 'CloudBaud • Enterprise Architecture & Collaboration Studio',
  },
  methods: {
    primary: 'magic_link_otp',
    allowMagicLinkOtp: true,
    allowPassword: true,
    allowInlineOtpVerify: true,
    oauthProviders: [{ id: 'google', label: 'Continue with Google', enabled: true }],
  },
};

const POST_LOGIN_NEXT_KEY = 'synolic_post_login_next';

function isSafeRelativeNext(raw) {
  return (
    typeof raw === 'string' &&
    raw.startsWith('/') &&
    !raw.startsWith('//') &&
    !raw.toLowerCase().startsWith('/login')
  );
}

function resolvePostLoginPath() {
  if (typeof window === 'undefined') return '/collaboration';
  const rawNext = new URLSearchParams(window.location.search).get('next') || '';
  if (isSafeRelativeNext(rawNext)) {
    try {
      sessionStorage.removeItem(POST_LOGIN_NEXT_KEY);
    } catch {
      // Ignore storage access errors
    }
    return rawNext;
  }
  try {
    const stored = sessionStorage.getItem(POST_LOGIN_NEXT_KEY) || '';
    if (isSafeRelativeNext(stored)) {
      sessionStorage.removeItem(POST_LOGIN_NEXT_KEY);
      return stored;
    }
  } catch {
    // Ignore storage access errors
  }
  return '/collaboration';
}

export default function LoginPage() {
  const navigate = useNavigate();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rawNext = new URLSearchParams(window.location.search).get('next') || '';
    if (isSafeRelativeNext(rawNext)) {
      try {
        sessionStorage.setItem(POST_LOGIN_NEXT_KEY, rawNext);
      } catch {
        // Ignore storage access errors
      }
    }
  }, []);

  const loadSpec = useCallback(async () => {
    const { data, error } = await supabaseHub
      .schema('udm')
      .from('policies')
      .select('rule')
      .eq('policy_type', LOGIN_SCREEN_HUB_POLICY_TYPE)
      .eq('is_active', true)
      .maybeSingle();
    if (error || !data) return null;
    return data;
  }, []);

  const finishRedirect = useCallback(() => {
    const nextPath = resolvePostLoginPath();
    if (typeof window !== 'undefined') {
      window.location.href = nextPath;
    } else {
      navigate(nextPath, { replace: true });
    }
  }, [navigate]);

  const handleSendMagicLink = useCallback(async (email) => {
    const { error } = await supabaseHub.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/confirm`,
      },
    });
    return { error: error || null };
  }, []);

  const handleVerifyOtp = useCallback(
    async (email, token) => {
      const { error } = await supabaseHub.auth.verifyOtp({
        email,
        token,
        type: 'email',
      });
      if (error) return { error };
      finishRedirect();
      return { error: null };
    },
    [finishRedirect]
  );

  const handleSignInWithPassword = useCallback(
    async (email, password) => {
      const { error } = await supabaseHub.auth.signInWithPassword({
        email,
        password,
      });
      if (error) return { error };
      finishRedirect();
      return { error: null };
    },
    [finishRedirect]
  );

  const handleOAuthSignIn = useCallback(async (provider) => {
    if (provider !== 'google') {
      return { error: new Error(`OAuth provider "${provider}" is not configured.`) };
    }
    const { error } = await supabaseHub.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/confirm`,
        queryParams: {
          access_type: 'offline',
          prompt: 'consent',
        },
      },
    });
    return { error: error || null };
  }, []);

  return (
    <div
      className="min-h-dvh w-full flex items-center justify-center overflow-x-hidden"
      style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
    >
      <AutoFitSection fitHeight topOffsetPx={16} minScale={0.5} className="w-full">
        <LoginScreen
          className="!min-h-0 !py-4"
          spec={CLOUDBAUD_LOGIN_SPEC}
          loadSpec={loadSpec}
          onSendMagicLink={handleSendMagicLink}
          onVerifyOtp={handleVerifyOtp}
          onSignInWithPassword={handleSignInWithPassword}
          onOAuthSignIn={handleOAuthSignIn}
          onNavigatePortal={(href) => navigate(href)}
        />
      </AutoFitSection>
    </div>
  );
}
