import React, { useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from "@/shared/contexts/AuthContext";
import { toast } from 'sonner';

const AuthRedirector = () => {
    const { user, loading } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    const redirectedRef = useRef(false);
    const callbackDetectedToastRef = useRef(false);

    useEffect(() => {
        // Log URL on mount for debugging
        const urlP = new URL(window.location.href);
        if (urlP.searchParams.has('token_hash') && location.pathname !== '/auth/confirm') {
            redirectedRef.current = true;
            navigate(`/auth/confirm${urlP.search}`, { replace: true });
            return;
        }
        const hasCode = urlP.searchParams.has('code') || urlP.hash.includes('access_token');
        
        if (hasCode && !callbackDetectedToastRef.current) {
            callbackDetectedToastRef.current = true;
            console.log('[AuthRedirector] OAuth callback detected in URL. Waiting for session...');
            toast.info("Verifying LinkedIn session... Please wait.", { id: 'auth-callback-toast' });
        }

        if (loading || !user || redirectedRef.current) return;

        try {
            const hash = urlP.hash;
            const params = urlP.searchParams;

            const isAuthCallback =
                hash.includes('access_token') ||
                hash.includes('type=signup') ||
                hash.includes('type=recovery') ||
                hash.includes('type=magiclink') ||
                hash.includes('type=invite') ||
                params.has('code');

            console.log('[AuthRedirector] Checking callback:', { isAuthCallback, hash: !!hash, hasCode: params.has('code'), pathname: location.pathname });

            // 1. OAuth / magic link / invite callbacks -> stored ?next= or /collaboration
            if (isAuthCallback) {
                redirectedRef.current = true;
                let targetPath = '/collaboration';
                try {
                    const stored = sessionStorage.getItem('synolic_post_login_next') || '';
                    sessionStorage.removeItem('synolic_post_login_next');
                    if (stored.startsWith('/') && !stored.startsWith('//') && !stored.toLowerCase().startsWith('/login')) {
                        targetPath = stored;
                    }
                } catch {
                    // Ignore storage access errors
                }
                console.log('[AuthRedirector] Detected callback! Redirecting to', targetPath);
                toast.dismiss('auth-callback-toast');
                toast.success("Login successful! Welcome back.");
                navigate(targetPath, { replace: true });
                return;
            }

            // 2. Logged-in landing: if user lands on /login, send to /collaboration
            const isLandingRoute = location.pathname === '/login';
            if (isLandingRoute) {
                redirectedRef.current = true;
                console.log('[AuthRedirector] Logged user on landing route, redirecting to /collaboration...');
                navigate('/collaboration', { replace: true });
            }

        } catch (e) {
            console.error("Error parsing URL in AuthRedirector", e);
        }
    }, [user, loading, navigate, location]);

    return null;
};

export default AuthRedirector;