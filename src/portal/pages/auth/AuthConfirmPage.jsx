import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabaseHUB } from '@/shared/lib/supabase'

export default function AuthConfirmPage() {
  const navigate = useNavigate()
  const [error, setError] = useState(null)

  useEffect(() => {
    const run = async () => {
      const url = new URL(window.location.href)
      const code = url.searchParams.get('code')

      if (code) {
        // PKCE flow
        const { error } = await supabaseHUB.auth.exchangeCodeForSession(window.location.href)
        if (error) {
          setError(error.message)
          console.error(error)
          return
        }
        navigate('/workspace')
        return
      }

      // fallback for hash tokens (implicit)
      const hash = new URLSearchParams(window.location.hash.substring(1))
      const access_token = hash.get('access_token')
      const refresh_token = hash.get('refresh_token')
      if (access_token && refresh_token) {
        await supabaseHUB.auth.setSession({ access_token, refresh_token })
        navigate('/workspace')
        return
      }

      setError('PKCE code verifier not found in storage. Request a new sign-in link.')
    }
    run()
  }, [navigate])

  if (error) return <div>Sign-in link verification failed.<br/>{error}<br/><a href="/login">Back to Login</a></div>
  return <div>Confirming...</div>
}