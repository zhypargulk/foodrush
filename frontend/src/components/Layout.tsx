import { Suspense } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router'
import type { UserRole } from '../api/types'
import { useAuth } from '../features/auth/AuthContext'
import { PageSpinner } from '../features/auth/RequireRole'
import { cartCount, useCart } from '../features/cart/queries'

const navByRole: Record<UserRole, { to: string; label: string }[]> = {
  CUSTOMER: [
    { to: '/', label: 'Рестораны' },
    { to: '/orders', label: 'Мои заказы' },
    { to: '/cart', label: 'Корзина' },
  ],
  MANAGER: [
    { to: '/manager/orders', label: 'Заказы' },
    { to: '/manager/menu', label: 'Меню' },
    { to: '/manager/restaurant', label: 'Ресторан' },
  ],
  ADMIN: [
    { to: '/admin/restaurants', label: 'Рестораны' },
    { to: '/admin/users', label: 'Пользователи' },
  ],
}

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-brand-50 text-brand-700' : 'text-stone-600 hover:text-stone-900'}`

export function Layout() {
  const auth = useAuth()
  const navigate = useNavigate()
  const cart = useCart() // enabled for customers only
  const inCart = cartCount(cart.data)

  const onLogout = async () => {
    await auth.logout()
    navigate('/', { replace: true })
  }

  return (
    <div className="flex min-h-svh flex-col">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <Link to="/" className="text-lg font-bold tracking-tight text-brand-600">
            FoodRush
          </Link>

          {auth.status === 'authenticated' && (
            <nav aria-label="Основная навигация" className="order-last flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
              {navByRole[auth.user.role].map((item) => (
                <NavLink key={item.to} to={item.to} end className={navLinkClass}>
                  {item.label}
                  {item.to === '/cart' && inCart > 0 && (
                    <span className="ml-1.5 rounded-full bg-brand-600 px-1.5 py-0.5 text-xs font-semibold text-white tabular-nums">
                      <span className="sr-only">, блюд: </span>
                      {inCart}
                    </span>
                  )}
                </NavLink>
              ))}
            </nav>
          )}

          <div className="ml-auto flex items-center gap-2 text-sm">
            {auth.status === 'authenticated' ? (
              <>
                <NavLink to="/profile" className={navLinkClass}>
                  {auth.user.full_name}
                </NavLink>
                <button type="button" onClick={onLogout} className="rounded-md px-3 py-1.5 font-medium text-stone-600 hover:text-stone-900">
                  Выйти
                </button>
              </>
            ) : auth.status === 'anonymous' ? (
              <>
                <Link to="/login" className="rounded-md px-3 py-1.5 font-medium text-stone-600 hover:text-stone-900">
                  Войти
                </Link>
                <Link to="/register" className="rounded-md bg-brand-600 px-3 py-1.5 font-medium text-white hover:bg-brand-700">
                  Регистрация
                </Link>
              </>
            ) : null}
          </div>
        </div>
      </header>

      <main className="flex-1">
        <Suspense fallback={<PageSpinner />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}
