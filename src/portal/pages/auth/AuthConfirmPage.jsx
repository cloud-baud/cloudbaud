import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabaseHUB } from '@/shared/lib/supabase'

export default function AuthConfirmPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [error, setError] = useState(null)
  const [status, setStatus] = useState('Confirming...')

  useEffect(() => {
    const run = async () => {
      try {
        const url = new URL(window.location.href)
        const code = searchParams.get('code') || url.searchParams.get('code')
        const token_hash = searchParams.get('token_hash') || url.searchParams.get('token_hash')
        const type = searchParams.get('type') || url.searchParams.get('type') || 'magiclink'

        console.log('[AuthConfirm] Params:', { code: !!code, token_hash: !!token_hash, type })

        // 1. PKCE flow (Google OAuth, etc) - ?code=...
        if (code) {
          setStatus('Exchanging code for session...')
          const { error } = await supabaseHUB.auth.exchangeCodeForSession(window.location.href)
          if (error) throw error
          navigate('/workspace')
          return
        }

        // 2. Magiclink / OTP flow - ?token_hash=...&type=magiclink|email|recovery
        if (token_hash) {
          setStatus(`Verifying ${type} link...`)
          const { error } = await supabaseHUB.auth.verifyOtp({
            type: type,
            token_hash
          })
          if (error) throw error
          navigate('/workspace')
          return
        }

        // 3. Fallback for hash tokens (implicit flow old)
        const hash = new URLSearchParams(window.location.hash.substring(1))
        const access_token = hash.get('access_token')
        const refresh_token = hash.get('refresh_token')
        if (access_token && refresh_token) {
          setStatus('Setting session from hash...')
          const { error } = await supabaseHUB.auth.setSession({ access_token, refresh_token })
          if (error) throw error
          navigate('/workspace')
          return
        }

        throw new Error('No code or token_hash found. Link may have expired.')

      } catch (err) {
        console.error('[AuthConfirm] Failed:', err)
        setError(err.message)
      }
    }
    run()
  }, [navigate, searchParams])

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0a0a0a] text-white p-8">
        <div className="max-w-md space-y-4 border border-red-500/20 bg-red-500/5 p-8 rounded-2xl">
          <h2 className="text-xl font-bold">Sign-in link verification failed</h2>
          <p className="text-sm text-white/70">{error}</p>
          <a href="/login" className="inline-block mt-4 px-4 py-2 bg-white text-black rounded-lg">Back to Login</a>
        </div>
      </div>
    )
  }
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0a0a0a] text-white">
      <div className="text-center space-y-2">
        <div className="animate-spin h-8 w-8 border-2 border-white/20 border-t-white rounded-full mx-auto"></div>
        <p>{status}</p>
      </div>
    </div>
  )
}
