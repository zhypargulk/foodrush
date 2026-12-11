import { Suspense } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router'
import type { UserRole } from '../api/types'
import { useAuth } from '../features/auth/AuthContext'
import { PageSpinner } from '../features/auth/RequireRole'
import { cartCount, useCart } from '../features/cart/queries'
import { ToastProvider } from './Toast'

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
  `inline-flex items-center rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
    isActive ? 'bg-brand-600 text-white shadow-sm' : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
  }`

export function Logo() {
  return (
    <Link to="/" className="group flex items-center gap-2 text-lg font-extrabold tracking-tight text-stone-900">
      <span aria-hidden className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-lg shadow-md transition-transform group-hover:-rotate-6">
        🍜
      </span>
      Food<span className="-ml-2 text-brand-600">Rush</span>
    </Link>
  )
}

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
    <ToastProvider>
      <div className="flex min-h-svh flex-col">
        <header className="sticky top-0 z-40 border-b border-stone-200/70 bg-white/80 backdrop-blur-lg">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <Logo />

            {auth.status === 'authenticated' && (
              <nav aria-label="Основная навигация" className="order-last -mx-1 flex w-full gap-1 overflow-x-auto px-1 sm:order-none sm:w-auto">
                {navByRole[auth.user.role].map((item) => (
                  <NavLink key={item.to} to={item.to} end className={navLinkClass}>
                    {item.label}
                    {item.to === '/cart' && inCart > 0 && (
                      // key: a new count remounts the badge and replays the "pop"
                      <span key={inCart} className="ml-1.5 inline-block animate-pop rounded-full bg-amber-400 px-1.5 py-0.5 text-xs leading-none font-bold text-stone-900 tabular-nums">
                        <span className="sr-only">, блюд: </span>
                        {inCart}
                      </span>
                    )}
                  </NavLink>
                ))}
              </nav>
            )}

            <div className="ml-auto flex items-center gap-1 text-sm">
              {auth.status === 'authenticated' ? (
                <>
                  <NavLink to="/profile" className={navLinkClass}>
                    <span aria-hidden className="mr-1.5 grid size-6 place-items-center rounded-full bg-stone-200 text-xs font-bold text-stone-700">
                      {auth.user.full_name.slice(0, 1).toUpperCase()}
                    </span>
                    {auth.user.full_name}
                  </NavLink>
                  <button type="button" onClick={onLogout} className="rounded-full px-3 py-1.5 font-medium text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900">
                    Выйти
                  </button>
                </>
              ) : auth.status === 'anonymous' ? (
                <>
                  <Link to="/login" className="rounded-full px-3.5 py-1.5 font-medium text-stone-700 transition-colors hover:bg-stone-100">
                    Войти
                  </Link>
                  <Link to="/register" className="rounded-full bg-brand-600 px-4 py-1.5 font-medium text-white shadow-sm transition hover:bg-brand-700 hover:shadow">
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

        <footer className="border-t border-stone-200 bg-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-xs text-stone-500">
            <span>© 2026 FoodRush · учебный проект</span>
            <a href="/images/CREDITS.md" className="hover:text-stone-800 hover:underline">
              Фото: Wikimedia Commons, авторы
            </a>
          </div>
        </footer>
      </div>
    </ToastProvider>
  )
}
