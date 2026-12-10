import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, onSessionChange, refreshSession, setSession } from '../../api/client'
import type { AuthOut, LoginIn, RegisterIn, UserOut } from '../../api/types'
import { AuthContext, type AuthState } from './AuthContext'

// One bootstrap per page load, even when StrictMode mounts the provider twice
let bootstrap: Promise<AuthOut | null> | null = null

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [state, setState] = useState<AuthState>({ status: 'loading', user: null })

  useEffect(() => {
    const unsubscribe = onSessionChange((session) => {
      if (session) {
        setState({ status: 'authenticated', user: session.user })
      } else {
        setState({ status: 'anonymous', user: null })
        queryClient.clear()
      }
    })
    bootstrap ??= refreshSession()
    bootstrap.then((session) => {
      setState(session ? { status: 'authenticated', user: session.user } : { status: 'anonymous', user: null })
    })
    return unsubscribe
  }, [queryClient])

  const login = useCallback(async (data: LoginIn) => {
    const session = await api<AuthOut>('/auth/login', { method: 'POST', body: data })
    setSession(session)
    return session.user
  }, [])

  const register = useCallback(async (data: RegisterIn) => {
    const session = await api<AuthOut>('/auth/register', { method: 'POST', body: data })
    setSession(session)
    return session.user
  }, [])

  const logout = useCallback(async () => {
    try {
      await api<void>('/auth/logout', { method: 'POST' })
    } catch {
      // The session ends locally anyway; an unrevoked refresh token expires by itself
    } finally {
      setSession(null)
    }
  }, [])

  const setUser = useCallback((user: UserOut) => setState({ status: 'authenticated', user }), [])

  const value = useMemo(() => ({ ...state, login, register, logout, setUser }), [state, login, register, logout, setUser])
  return <AuthContext value={value}>{children}</AuthContext>
}
