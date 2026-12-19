import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BrandLogo } from 'synolic.core/blueprints';
import { AlertCircle, ArrowRight, CheckCircle2, Clock, Loader2, LogOut, Shield, Users } from 'lucide-react';
import { toast } from 'sonner';
import { clearCachedProfileStorage, useAuth } from '@/shared/contexts/AuthContext';
import { supabaseHub } from '@/shared/lib/supabase';
import { savePostLoginNext } from '@/shared/lib/postLoginRedirect';

function formatDate(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return '';
  }
}

function formatRoleLabel(role) {
  const r = String(role || '').trim().toLowerCase();
  if (r === 'spouse_cofiler') return 'Spouse / Co-Filer';
  if (r === 'cpa_external') return 'External CPA';
  if (r === 'finance_admin') return 'Finance Admin';
  if (r === 'accountant') return 'Accountant';
  if (r === 'cfo') return 'CFO';
  if (!r) return 'Member';
  return r
    .split(/[_-]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

export default function WorkspaceInviteAcceptPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { user, session, loading: authLoading, refreshRoles } = useAuth();

  const [loading, setLoading] = useState(true);
  const [invite, setInvite] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [accepting, setAccepting] = useState(false);
  const autoAcceptAttemptedRef = useRef('');

  const loadInvite = useCallback(async () => {
    if (!token) {
      setErrorMessage('No invitation token was provided.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMessage('');
    try {
      const headers = {};
      if (session?.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`;
      }
      const res = await fetch(
        `/api/entities?kind=workspace_invite_lookup&token=${encodeURIComponent(token)}`,
        { headers, credentials: 'omit', cache: 'no-store' }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        setErrorMessage(json.error || 'Unable to verify this workspace invitation.');
        setInvite(null);
        return;
      }
      setInvite(json.invite || null);
    } catch {
      setErrorMessage('Network error while loading your workspace invitation.');
      setInvite(null);
    } finally {
      setLoading(false);
    }
  }, [token, session?.access_token]);

  useEffect(() => {
    if (authLoading) return;
    void loadInvite();
  }, [authLoading, loadInvite]);

  const handleGoToSignIn = () => {
    const returnPath = `/workspace-invite/${token}`;
    savePostLoginNext(returnPath);
    navigate(`/login?next=${encodeURIComponent(returnPath)}`);
  };

  const handleSwitchAccount = async () => {
    const returnPath = `/workspace-invite/${token}`;
    savePostLoginNext(returnPath);
    try {
      clearCachedProfileStorage();
      await supabaseHub.auth.signOut();
    } catch {
      // Ignore storage or sign-out errors
    }
    navigate(`/login?next=${encodeURIComponent(returnPath)}`);
  };

  const handleAccept = useCallback(async () => {
    if (!token || !session?.access_token) {
      handleGoToSignIn();
      return;
    }
    setAccepting(true);
    try {
      const res = await fetch('/api/entities', {
        method: 'POST',
        credentials: 'omit',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          kind: 'workspace_invite_accept',
          token,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        throw new Error(json.error || 'Could not accept workspace invitation.');
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('synolic:workspace-members-updated', {
            detail: { workspace: json.workspace_slug || invite?.workspace_slug },
          })
        );
      }

      if (typeof refreshRoles === 'function') {
        await refreshRoles();
      }

      toast.success(`Joined ${json.workspace_name || invite?.workspace_name || 'workspace'}!`);
      navigate(json.workspace_route || invite?.workspace_route || '/collaboration', { replace: true });
    } catch (err) {
      toast.error(err?.message || 'Failed to accept invitation');
      await loadInvite();
    } finally {
      setAccepting(false);
    }
  }, [token, session?.access_token, invite?.workspace_slug, invite?.workspace_name, invite?.workspace_route, navigate, loadInvite, refreshRoles]);

  useEffect(() => {
    if (
      loading ||
      authLoading ||
      accepting ||
      !user?.id ||
      !session?.access_token ||
      invite?.invite_status !== 'pending' ||
      invite?.email_matches !== true
    ) {
      return;
    }
    const key = `${token}:${user.id}`;
    if (autoAcceptAttemptedRef.current === key) return;
    autoAcceptAttemptedRef.current = key;
    void handleAccept();
  }, [
    loading,
    authLoading,
    accepting,
    user?.id,
    session?.access_token,
    invite?.invite_status,
    invite?.email_matches,
    token,
    handleAccept,
  ]);

  return (
    <div
      className="min-h-screen w-full flex flex-col items-center justify-center px-4 py-10"
      style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
    >
      <div className="mb-6 flex items-center justify-center gap-2.5">
        <BrandLogo sizePx={36} className="rounded shrink-0 object-contain" />
        <span className="syn-type-brand" style={{ color: 'var(--text-primary)' }}>
          CloudBaud
        </span>
      </div>

      <div
        className="w-full max-w-md rounded-2xl border p-6 sm:p-8 shadow-xl"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        {loading || authLoading ? (
          <div className="py-8 text-center space-y-3">
            <Loader2 className="w-7 h-7 animate-spin mx-auto" style={{ color: 'var(--accent)' }} />
            <h1 className="text-base font-semibold">Validating Workspace Invitation...</h1>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Checking workspace access and invitation status.
            </p>
          </div>
        ) : errorMessage || !invite || invite.invite_status === 'revoked' || invite.invite_status === 'expired' ? (
          <div className="space-y-4 text-center">
            <div
              className="w-11 h-11 rounded-full mx-auto flex items-center justify-center"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--status-error) 14%, transparent)',
                color: 'var(--status-error)',
              }}
            >
              <AlertCircle className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-bold">
              {invite?.invite_status === 'expired'
                ? 'Invitation Expired'
                : invite?.invite_status === 'revoked'
                ? 'Invitation Revoked'
                : 'Invalid Invitation'}
            </h1>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {errorMessage ||
                (invite?.invite_status === 'expired'
                  ? 'This workspace invitation has expired. Ask the workspace owner to resend it.'
                  : 'This workspace invitation is no longer active.')}
            </p>
            <div className="pt-2">
              <Link
                to={user ? '/collaboration' : '/login'}
                className="inline-flex items-center justify-center gap-1.5 w-full h-10 rounded-lg text-xs font-semibold"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg, #09111e)' }}
              >
                {user ? 'Go to My Workspace' : 'Go to Sign In'}
              </Link>
            </div>
          </div>
        ) : invite.invite_status === 'accepted' ? (
          <div className="space-y-5 text-center">
            <div
              className="w-11 h-11 rounded-full mx-auto flex items-center justify-center"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--status-ok) 15%, transparent)',
                color: 'var(--status-ok)',
              }}
            >
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-bold">Invitation Accepted</h1>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Access to <strong>{invite.workspace_name}</strong> is active
                {invite.accepted_at ? ` (accepted ${formatDate(invite.accepted_at)})` : ''}.
              </p>
            </div>
            {user ? (
              <button
                type="button"
                onClick={() => navigate(invite.workspace_route || '/collaboration', { replace: true })}
                className="inline-flex items-center justify-center gap-2 w-full h-10 rounded-lg text-xs font-semibold cursor-pointer hover:opacity-90"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg, #09111e)' }}
              >
                <span>Open Workspace</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleGoToSignIn}
                className="inline-flex items-center justify-center gap-2 w-full h-10 rounded-lg text-xs font-semibold cursor-pointer hover:opacity-90"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg, #09111e)' }}
              >
                <span>Sign in to Open Workspace</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <div
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
                  color: 'var(--accent)',
                }}
              >
                <Users className="w-3.5 h-3.5" />
                {invite.workspace_slug === 'finance' || invite.invite_scope === 'finance_l1'
                  ? 'Finance Access Invitation'
                  : 'Workspace Invitation'}
              </div>
              <h1 className="text-xl font-bold pt-1">
                {invite.workspace_slug === 'finance' || invite.invite_scope === 'finance_l1'
                  ? 'Access CloudBaud Finance'
                  : `Join ${invite.workspace_name}`}
              </h1>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                {invite.invited_by
                  ? `${invite.invited_by} invited you to collaborate in this workspace.`
                  : 'You have been invited to collaborate in this workspace.'}
              </p>
            </div>

            <div
              className="rounded-xl border p-4 space-y-2.5 text-xs"
              style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--text-muted)' }}>Workspace</span>
                <span className="font-semibold">{invite.workspace_name}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--text-muted)' }}>Role</span>
                <span className="inline-flex items-center gap-1 font-semibold">
                  <Shield className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                  {formatRoleLabel(invite.role)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--text-muted)' }}>Invited Email</span>
                <span className="font-mono">{invite.invitee_email || invite.masked_email}</span>
              </div>
              {invite.expires_at && (
                <div className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--text-muted)' }}>Expires</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" style={{ color: 'var(--status-warn)' }} />
                    {formatDate(invite.expires_at)}
                  </span>
                </div>
              )}
            </div>

            {!user ? (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleGoToSignIn}
                  className="inline-flex items-center justify-center gap-2 w-full h-10 rounded-lg text-xs font-semibold cursor-pointer hover:opacity-90"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg, #09111e)' }}
                >
                  <span>Sign in to Accept Invitation</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <p className="text-[11px] text-center" style={{ color: 'var(--text-muted)' }}>
                  Sign in with <strong>{invite.masked_email}</strong> to join automatically.
                </p>
              </div>
            ) : invite.email_matches === false ? (
              <div className="space-y-3">
                <div
                  className="rounded-xl border p-3 text-xs flex items-start gap-2"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--status-warn) 12%, transparent)',
                    borderColor: 'color-mix(in srgb, var(--status-warn) 35%, transparent)',
                    color: 'var(--status-warn)',
                  }}
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    You are signed in as <strong>{invite.signed_in_email}</strong>, but this invitation was sent to{' '}
                    <strong>{invite.masked_email}</strong>.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSwitchAccount()}
                  className="inline-flex items-center justify-center gap-2 w-full h-10 rounded-lg border text-xs font-semibold cursor-pointer hover:opacity-85"
                  style={{
                    backgroundColor: 'var(--bg-secondary)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign out &amp; switch account</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={accepting}
                onClick={() => void handleAccept()}
                className="inline-flex items-center justify-center gap-2 w-full h-10 rounded-lg text-xs font-semibold cursor-pointer hover:opacity-90 disabled:opacity-60"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg, #09111e)' }}
              >
                {accepting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Accepting Invitation...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Accept &amp; Open Workspace</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
