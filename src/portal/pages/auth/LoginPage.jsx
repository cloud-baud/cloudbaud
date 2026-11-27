import { useState } from 'react'
import { supabaseHUB } from '@/shared/lib/supabase'
import { startAuthentication } from '@simplewebauthn/browser'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [passkeyLoading, setPasskeyLoading] = useState(false)
  const [message, setMessage] = useState('')
  
  // OTP flow - THIS FIXES "no place to put auth code"
  const [otpSent, setOtpSent] = useState(false)
  const [otpCode, setOtpCode] = useState('')
  const [verifyingOtp, setVerifyingOtp] = useState(false)

  const isDev = import.meta.env.DEV

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setMessage('')

    try {
      const { error } = await supabaseHUB.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/confirm`
        }
      })

      if (error) throw error
      setOtpSent(true)
      setMessage(
        isDev 
          ? `Code sent to ${email}! Check email. OTP (756392 style) is below, or click the magic link. Returns to ${window.location.origin}/auth/confirm`
          : `Check your email! Enter the 6-digit code below, or click the magic link in the email.`
      )
    } catch (err) {
      setMessage(`Error: ${err.message}`)
    } finally {
      setLoading(false)
    }
  }

  const handleVerifyOtp = async (e) => {
    e.preventDefault()
    if (otpCode.length !== 6) {
      setMessage('Enter 6-digit code from email')
      return
    }
    setVerifyingOtp(true)
    setMessage('')
    try {
      const { error } = await supabaseHUB.auth.verifyOtp({
        email,
        token: otpCode,
        type: 'email'
      })
      if (error) throw error
      window.location.href = '/workspace'
    } catch (err) {
      setMessage(`Invalid code: ${err.message}. Try magic link button in email.`)
    } finally {
      setVerifyingOtp(false)
    }
  }

  const handlePasskeyLogin = async () => {
    if (!email) {
      setMessage('Enter your email first to use passkey')
      return
    }
    setPasskeyLoading(true)
    setMessage('')
    try {
      // 1. Start
      const startRes = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/passkey-login-start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      })
      if (!startRes.ok) {
        const txt = await startRes.text()
        throw new Error(txt.includes('No passkeys') ? 'No passkey found. Login with code first, then add passkey in settings.' : txt)
      }
      const options = await startRes.json()

      // 2. Browser prompt FaceID/TouchID
      const authResp = await startAuthentication(options)

      // 3. Finish + get session token
      const finishRes = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/passkey-login-finish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(authResp)
      })
      if (!finishRes.ok) throw new Error(await finishRes.text())
      const { hashed_token } = await finishRes.json()

      const { error } = await supabaseHUB.auth.verifyOtp({
        type: 'magiclink',
        token_hash: hashed_token
      })
      if (error) throw error

      window.location.href = '/workspace'
    } catch (err) {
      setMessage(`Passkey failed: ${err.message}`)
    } finally {
      setPasskeyLoading(false)
    }
  }

  const handleGoogleLogin = async () => {
    setGoogleLoading(true)
    setMessage('')
    try {
      const { error } = await supabaseHUB.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/confirm`,
          queryParams: {
            access_type: 'offline',
            prompt: 'consent'
          }
        }
      })
      if (error) throw error
    } catch (err) {
      setMessage(`Error: ${err.message}`)
      setGoogleLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0a0a0a] text-white p-4">
      <form onSubmit={otpSent ? handleVerifyOtp : handleSubmit} className="space-y-4 w-full max-w-sm p-8 border border-white/10 rounded-2xl bg-white/5">
        <h1 className="text-2xl font-bold">Sign in to CloudBaud.com</h1>
        {isDev && (
          <div className="text-xs space-y-1">
            <p className="text-white/60">HUB: mvyav... (Auth) • SPOKE: avmf... (Data)</p>
            <p className="text-white/40">Redirect: {typeof window !== 'undefined' ? `${window.location.origin}/auth/confirm` : ''}</p>
          </div>
        )}

        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="jish.nath@cloudbaud.com"
          disabled={otpSent}
          className="w-full p-3 border border-white/10 rounded-lg bg-black text-white disabled:opacity-50"
        />

        {!otpSent ? (
          <button
            disabled={loading || googleLoading || passkeyLoading}
            className="w-full p-3 bg-white text-black rounded-lg font-medium disabled:opacity-50"
          >
            {loading ? (isDev ? 'Sending via HUB...' : 'Sending...') : 'Send Magic Link + Code'}
          </button>
        ) : (
          <>
            {/* THIS IS THE MISSING OTP INPUT YOU ASKED FOR */}
            <div className="space-y-3 p-3 border border-white/20 rounded-lg bg-black/30">
              <label className="text-sm font-medium">Enter 6-digit code from email</label>
              <p className="text-xs text-white/50">From noreply@cloudbaud.com — e.g. 756392 in your screenshot</p>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g,''))}
                placeholder="756392"
                className="w-full p-3 border border-white/20 rounded-lg bg-black text-white text-center text-2xl tracking-[0.5em] font-mono"
                autoFocus
              />
              <button
                type="submit"
                disabled={verifyingOtp || otpCode.length !== 6}
                className="w-full p-3 bg-white text-black rounded-lg font-medium disabled:opacity-50"
              >
                {verifyingOtp ? 'Verifying...' : 'Verify Code & Sign In'}
              </button>
              <button
                type="button"
                onClick={() => { setOtpSent(false); setOtpCode(''); setMessage('') }}
                className="w-full text-xs text-white/60 underline"
              >
                Use different email
              </button>
            </div>
          </>
        )}

        {/* Passkey - new */}
        <button
          type="button"
          onClick={handlePasskeyLogin}
          disabled={loading || googleLoading || passkeyLoading}
          className="w-full p-3 bg-[#1a1a1a] border border-white/20 rounded-lg font-medium disabled:opacity-50 flex items-center justify-center gap-2 hover:bg-white/10 transition"
        >
          {passkeyLoading ? 'Verifying FaceID...' : '🔐 Sign in with Passkey'}
        </button>

        <div className="relative flex items-center py-2">
          <div className="flex-grow border-t border-white/10"></div>
          <span className="mx-3 text-xs text-white/40 uppercase tracking-widest">OR</span>
          <div className="flex-grow border-t border-white/10"></div>
        </div>

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={loading || googleLoading || passkeyLoading || verifyingOtp}
          className="w-full p-3 bg-white text-black rounded-lg font-medium disabled:opacity-50 flex items-center justify-center gap-2 hover:bg-white/90 transition"
        >
          <svg width="18" height="18" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
          </svg>
          {googleLoading ? 'Redirecting...' : 'Continue with Google'}
        </button>

        {message && <p className="text-sm text-white/80 break-words whitespace-pre-wrap">{message}</p>}
      </form>
    </div>
  )
}
