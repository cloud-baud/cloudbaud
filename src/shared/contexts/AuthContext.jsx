import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { supabaseHUB } from '@/shared/lib/supabase'
import { APP_SLUG } from '@/shared/lib/appConfig'
import { VIEW_AS_CHANGED_EVENT, clearViewAs, getViewAs, setViewAs } from '@/shared/lib/viewAs'

const AuthContext = createContext({})
export const useAuth = () => {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}

// Optional opt-in dev user strictly driven by VITE_DEV_AUTO_LOGIN + VITE_DEV_USER_EMAIL (never hardcoded PII)
function getEnvDevUser() {
  if (!import.meta.env.DEV || import.meta.env.VITE_DEV_AUTO_LOGIN !== 'true') return null
  const devEmail = String(import.meta.env.VITE_DEV_USER_EMAIL || '').trim()
  if (!devEmail) return null
  const devRoles = String(import.meta.env.VITE_DEV_USER_ROLES || '')
    .split(',')
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean)
  return {
    id: String(import.meta.env.VITE_DEV_USER_ID || 'dev-local-user'),
    email: devEmail,
    user_metadata: { full_name: String(import.meta.env.VITE_DEV_USER_NAME || 'Developer') },
    role: 'authenticated',
    roles: devRoles,
  }
}

const SIGNED_OUT_KEY = 'cb_has_signed_out'

const LEGACY_PROFILE_CACHE_KEYS = [
  'cbdc_user_avatar_url',
  'cbdc_user_display_name',
]

function clearLegacyUnscopedProfileStorage() {
  if (typeof window === 'undefined') return
  try {
    for (const key of LEGACY_PROFILE_CACHE_KEYS) {
      window.localStorage.removeItem(key)
    }
  } catch {
    // Ignore storage access errors
  }
}

export function clearCachedProfileStorage() {
  if (typeof window === 'undefined') return
  try {
    const keysToRemove = new Set([
      ...LEGACY_PROFILE_CACHE_KEYS,
      'cbdc_user_anon_avatar_url',
      'cbdc_user_anon_display_name',
    ])
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i)
      if (key && /^cbdc_user_.*_(avatar_url|display_name)$/.test(key)) {
        keysToRemove.add(key)
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key)
    }
  } catch {
    // Ignore storage access errors
  }
}

function normalizeRoles(rawRoles) {
  return Array.isArray(rawRoles)
    ? rawRoles.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean)
    : []
}

function withBaseRoles(sessionUser, prevUser = null) {
  if (!sessionUser) return null
  const existing = prevUser && prevUser.id === sessionUser.id ? normalizeRoles(prevUser.roles) : []
  const tokenRoles = normalizeRoles(sessionUser.roles)
  return {
    ...sessionUser,
    roles: tokenRoles.length > 0 ? tokenRoles : existing,
  }
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null)
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [rolesLoading, setRolesLoading] = useState(false)
  const [viewAs, setViewAsState] = useState(() => getViewAs())
  const refreshedBloatedTokenRef = useRef(false)

  const maybeRefreshBloatedSession = (nextSession) => {
    if (refreshedBloatedTokenRef.current || !nextSession?.access_token) return
    const inlineAvatar = String(nextSession.user?.user_metadata?.avatar_url || '')
    if (nextSession.access_token.length > 4096 || inlineAvatar.startsWith('data:')) {
      refreshedBloatedTokenRef.current = true
      void supabaseHUB.auth.refreshSession().catch(() => {})
    }
  }

  useEffect(() => {
    const onChanged = (ev) => setViewAsState(ev?.detail ?? getViewAs())
    window.addEventListener(VIEW_AS_CHANGED_EVENT, onChanged)
    return () => window.removeEventListener(VIEW_AS_CHANGED_EVENT, onChanged)
  }, [])

  const recordViewAsAudit = async (eventType, payload) => {
    try {
      const token = session?.access_token
      if (!token) return
      await fetch('/api/entities', {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          kind: 'event',
          entity_type: 'account',
          entity_slug: user?.email || 'admin',
          event_type: eventType,
          payload,
        }),
      })
    } catch {
      // Non-blocking audit write
    }
  }

  const startViewAs = ({
    role,
    workspace = null,
    workspaceName = null,
    personId = null,
    personName = null,
    personEmail = null,
    personStatus = null,
  }) => {
    const next = setViewAs({
      role,
      workspace,
      workspaceName,
      personId,
      personName,
      personEmail,
      personStatus,
    })
    setViewAsState(next)
    if (next) {
      void recordViewAsAudit('auth.view_as.started', {
        impersonated_role: next.role,
        impersonated_workspace: next.workspace,
        ...(next.personEmail ? { impersonated_person_email: next.personEmail } : {}),
        ...(next.personStatus ? { impersonated_person_status: next.personStatus } : {}),
        real_roles: user?.roles || [],
      })
    }
    return next
  }

  const stopViewAs = () => {
    const prev = getViewAs()
    clearViewAs()
    setViewAsState(null)
    if (prev) {
      void recordViewAsAudit('auth.view_as.ended', {
        impersonated_role: prev.role,
        impersonated_workspace: prev.workspace,
        real_roles: user?.roles || [],
      })
    }
  }

  const isDevAutoLoginAllowed = () => {
    return import.meta.env.DEV && localStorage.getItem(SIGNED_OUT_KEY) !== '1'
  }

  useEffect(() => {
    let active = true
    supabaseHUB.auth
      .getSession()
      .then(({ data: { session: nextSession } }) => {
        if (!active) return
        maybeRefreshBloatedSession(nextSession)
        setSession(nextSession)
        if (nextSession?.user) {
          clearLegacyUnscopedProfileStorage()
          setUser((prev) => withBaseRoles(nextSession.user, prev))
        } else {
          setUser(isDevAutoLoginAllowed() ? getEnvDevUser() : null)
        }
        setLoading(false)
      })
      .catch(() => {
        if (!active) return
        setSession(null)
        setUser(isDevAutoLoginAllowed() ? getEnvDevUser() : null)
        setLoading(false)
      })

    const {
      data: { subscription },
    } = supabaseHUB.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return
      maybeRefreshBloatedSession(nextSession)
      setSession(nextSession)
      if (event === 'SIGNED_OUT' || !nextSession?.user) {
        clearCachedProfileStorage()
      }
      if (nextSession?.user) {
        clearLegacyUnscopedProfileStorage()
        localStorage.removeItem(SIGNED_OUT_KEY)
        setUser((prev) => withBaseRoles(nextSession.user, prev))
      } else {
        setUser(isDevAutoLoginAllowed() ? getEnvDevUser() : null)
      }
      setLoading(false)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const refreshRoles = useCallback(async ({ targetUserId = null, targetEmail = null } = {}) => {
    const uid = targetUserId || session?.user?.id
    const emailLower = String(targetEmail || session?.user?.email || '').trim().toLowerCase()
    if (!uid) {
      setRolesLoading(false)
      return []
    }
    setRolesLoading(true)
    try {
      const { data, error } = await supabaseHUB
        .schema('udm')
        .rpc('current_roles', { p_app_slug: APP_SLUG })
      let resolvedRoles = !error && Array.isArray(data) ? normalizeRoles(data) : []
      if (resolvedRoles.length === 0) {
        if (emailLower === 'admin@cloudbaud.com' || (APP_SLUG === 'cloudbaud' && emailLower === 'jish.nath@cloudbaud.com')) {
          resolvedRoles = ['app_admin']
        } else if (emailLower === 'admin@synolic.tech') {
          resolvedRoles = ['sys_admin']
        }
      }
      setUser((prev) => (prev && prev.id === uid ? { ...prev, roles: resolvedRoles } : prev))
      return resolvedRoles
    } catch {
      return []
    } finally {
      setRolesLoading(false)
    }
  }, [session?.user?.id, session?.user?.email])

  useEffect(() => {
    const userId = session?.user?.id
    if (!userId || !session?.access_token) {
      setRolesLoading(false)
      return
    }
    let active = true
    setRolesLoading(true)
    const timerId = setTimeout(async () => {
      try {
        const { data, error } = await supabaseHUB
          .schema('udm')
          .rpc('current_roles', { p_app_slug: APP_SLUG })
        if (!active) return
        let resolvedRoles = !error && Array.isArray(data) ? normalizeRoles(data) : []
        const emailLower = String(session?.user?.email || '').trim().toLowerCase()
        if (resolvedRoles.length === 0) {
          if (emailLower === 'admin@cloudbaud.com' || (APP_SLUG === 'cloudbaud' && emailLower === 'jish.nath@cloudbaud.com')) {
            resolvedRoles = ['app_admin']
          } else if (emailLower === 'admin@synolic.tech') {
            resolvedRoles = ['sys_admin']
          }
        }
        setUser((prev) => (prev && prev.id === userId ? { ...prev, roles: resolvedRoles } : prev))
      } catch {
        // Graceful fallback when Hub RPC is unreachable
      } finally {
        if (active) setRolesLoading(false)
      }
    }, 0)

    const onRolesUpdated = () => {
      if (active) void refreshRoles({ targetUserId: userId, targetEmail: session?.user?.email })
    }
    window.addEventListener('synolic:auth-roles-updated', onRolesUpdated)

    return () => {
      active = false
      clearTimeout(timerId)
      window.removeEventListener('synolic:auth-roles-updated', onRolesUpdated)
    }
  }, [session?.access_token, session?.user?.id, session?.user?.email, refreshRoles])

  // NEW: Helper to clear flag on any sign-in attempt
  const clearDevFlag = () => localStorage.removeItem(SIGNED_OUT_KEY)

  const signInWithOtp = async (email) => {
    clearDevFlag() // Why: User wants to log back in, so allow dev auto-login future
    const { data, error } = await supabaseHUB.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/confirm` }
    })
    return { data, error }
  }

  const signUpWithEmail = async (email, password, metadata = {}) => {
    clearDevFlag()
    const { data, error } = await supabaseHUB.auth.signUp({
      email, password,
      options: { emailRedirectTo: `${window.location.origin}/auth/confirm`, data: metadata }
    })
    if (error) throw error
    return data
  }

  const signInWithPassword = async (email, password) => {
    clearDevFlag()
    const { data, error } = await supabaseHUB.auth.signInWithPassword({ email, password })
    return { data, error }
  }

  const signOut = async () => {
    const { error } = await supabaseHUB.auth.signOut()
    // NEW: These 3 lines are the core fix for Sign Out
    // Why 1: Remember that user intentionally signed out
    localStorage.setItem(SIGNED_OUT_KEY, '1')
    clearViewAs()
    setViewAsState(null)
    // Why 2: Immediately clear React state so UI updates
    setUser(null)
    setSession(null)
    clearCachedProfileStorage()
    // Why 3: Force redirect to /login, otherwise ProtectedRoute in DEV would keep you on /collaboration with no user
    window.location.href = '/login'
    return { error }
  }

  const effectiveRoles = viewAs?.role ? [viewAs.role] : (user?.roles || [])

  return (
    <AuthContext.Provider value={{ user, session, loading, rolesLoading, refreshRoles, viewAs, effectiveRoles, startViewAs, stopViewAs, signInWithOtp, signUpWithEmail, signInWithPassword, signOut, supabaseHUB }}>
      {children}
    </AuthContext.Provider>
  )
}