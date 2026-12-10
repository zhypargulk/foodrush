import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { admin, cart, customer, manager } from '../test/fixtures'
import { Landing, mockApi, renderApp } from '../test/render'
import { Layout } from './Layout'
import { NotFoundPage } from './NotFoundPage'

const routes = [{ element: <Layout />, children: [{ path: '/', element: <Landing name="home" /> }, { path: '*', element: <NotFoundPage /> }] }]
const nav = () => screen.getByRole('navigation', { name: 'Основная навигация' })
const links = () => within(nav()).getAllByRole('link').map((a) => a.textContent)

describe('Layout', () => {
  it('offers login and registration to guests', () => {
    renderApp(routes)
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Войти' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'Регистрация' })).toHaveAttribute('href', '/register')
  })

  it('shows the customer menu with a live cart counter', async () => {
    mockApi().get('/cart', cart())
    renderApp(routes, { user: customer })
    expect(links()).toEqual(['Рестораны', 'Мои заказы', expect.stringContaining('Корзина')])
    await waitFor(() => expect(within(nav()).getByRole('link', { name: /Корзина/ })).toHaveTextContent('Корзина, блюд: 3'))
  })

  it('shows the manager and admin menus without a cart', () => {
    renderApp(routes, { user: manager })
    expect(links()).toEqual(['Заказы', 'Меню', 'Ресторан'])
  })

  it('logs out and returns to the catalog', async () => {
    const { user, auth, router } = renderApp(routes, { user: admin, url: '/somewhere' })
    expect(links()).toEqual(['Рестораны', 'Пользователи'])
    expect(screen.getByRole('heading', { name: 'Страница не найдена' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Выйти' }))
    expect(auth.logout).toHaveBeenCalled()
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })
})
