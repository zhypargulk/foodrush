import { createContext, useContext } from 'react'
import type { LoginIn, RegisterIn, UserOut, UserRole } from '../../api/types'

export type AuthState =
  | { status: 'loading'; user: null }
  | { status: 'anonymous'; user: null }
  | { status: 'authenticated'; user: UserOut }

export type AuthContextValue = AuthState & {
  login: (data: LoginIn) => Promise<UserOut>
  register: (data: RegisterIn) => Promise<UserOut>
  logout: () => Promise<void>
  setUser: (user: UserOut) => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}

/** Start page after login (section 14.1). */
export function homeFor(role: UserRole): string {
  switch (role) {
    case 'MANAGER':
      return '/manager/orders'
    case 'ADMIN':
      return '/admin/restaurants'
    default:
      return '/'
  }
}

/** Only same-site paths are allowed in ?next= to avoid open redirects. */
export function safeNext(next: string | null): string | null {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : null
}
