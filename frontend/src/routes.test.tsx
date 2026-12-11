import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { setSession } from './api/client'
import type { UserOut } from './api/types'
import { AuthContext, type AuthContextValue } from './features/auth/AuthContext'
import { admin, burgerMenu, customer, emptyCart, manager, managerRestaurant, order, page } from './test/fixtures'
import { mockApi } from './test/render'

/** Every route of section 14.1 renders, including the lazily loaded chunks. */

beforeEach(() => {
  mockApi()
    .get(/^\/cuisines/, [])
    .get(/^\/restaurants\?/, page([]))
    .get(/^\/restaurants\/r-burger$/, burgerMenu)
    .get('/cart', emptyCart)
    .get(/^\/orders\?/, page([]))
    .get('/orders/o-1', order())
    .get(/^\/manager\/orders\?/, page([]))
    .get('/manager/dishes', [])
    .get('/manager/restaurant', managerRestaurant())
    .get(/^\/admin\/restaurants\?/, page([]))
    .get(/^\/admin\/users\?/, page([]))
})

async function visit(path: string, user: UserOut | null) {
  window.history.pushState({}, '', path)
  const { router } = await import('./routes')
  await router.navigate(path)
  setSession(user ? { access_token: 't', token_type: 'bearer', user } : null)
  const auth = {
    ...(user ? { status: 'authenticated', user } : { status: 'anonymous', user: null }),
    login: async () => customer,
    register: async () => customer,
    logout: async () => {},
    setUser: () => {},
  } as AuthContextValue
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext value={auth}>
        <RouterProvider router={router} />
      </AuthContext>
    </QueryClientProvider>,
  )
}

describe('routes', () => {
  it.each([
    ['/', null, 'Рестораны рядом с вами'],
    ['/restaurants/r-burger', null, 'Burger Point'],
    ['/login', null, 'Вход'],
    ['/register', null, 'Регистрация'],
    ['/no-such-page', null, 'Страница не найдена'],
    ['/profile', customer, 'Профиль'],
    ['/cart', customer, 'Корзина'],
    ['/checkout', customer, 'Оформление заказа'],
    ['/orders', customer, 'Мои заказы'],
    ['/orders/o-1', customer, 'Заказ FR-000001'],
    ['/manager/orders', manager, 'Заказы'],
    ['/manager/menu', manager, 'Меню'],
    ['/manager/restaurant', manager, 'Burger Point'],
    ['/admin/restaurants', admin, 'Рестораны'],
    ['/admin/users', admin, 'Пользователи'],
  ] as const)('%s renders for %s', async (path, user, heading) => {
    await visit(path, user)
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
  })
})
