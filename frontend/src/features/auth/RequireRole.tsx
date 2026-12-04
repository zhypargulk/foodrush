import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import type { UserRole } from '../../api/types'
import { homeFor, useAuth } from './AuthContext'

export function PageSpinner() {
  return (
    <div className="flex justify-center py-24" role="status" aria-label="Загрузка">
      <div className="size-8 animate-spin rounded-full border-4 border-stone-200 border-t-brand-600" />
    </div>
  )
}

/** UX-only guard; the server checks roles on every request anyway (section 14.1). */
export function RequireRole({ roles, children }: { roles: UserRole[]; children?: ReactNode }) {
  const auth = useAuth()
  const location = useLocation()

  if (auth.status === 'loading') return <PageSpinner />
  if (auth.status === 'anonymous') {
    const next = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/login?next=${next}`} replace />
  }
  if (!roles.includes(auth.user.role)) return <Navigate to={homeFor(auth.user.role)} replace />
  return children ?? <Outlet />
}

/** /login and /register: a signed-in user goes to their start page. */
export function GuestOnly() {
  const auth = useAuth()
  if (auth.status === 'loading') return <PageSpinner />
  if (auth.status === 'authenticated') return <Navigate to={homeFor(auth.user.role)} replace />
  return <Outlet />
}
