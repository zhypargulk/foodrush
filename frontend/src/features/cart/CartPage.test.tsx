import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { cart, customer, emptyCart } from '../../test/fixtures'
import { apiError, Landing, mockApi, renderApp } from '../../test/render'
import { CartPage } from './CartPage'

const routes = [
  { path: '/cart', element: <CartPage /> },
  { path: '/checkout', element: <Landing name="checkout" /> },
]

const line = (name: string) => screen.getByText(name, { selector: 'p' }).closest('li')!

describe('CartPage', () => {
  it('shows lines, subtotals and the 420 Kč total (scenario A)', async () => {
    mockApi().get('/cart', cart())
    renderApp(routes, { url: '/cart', user: customer })

    expect(await screen.findByRole('link', { name: 'Burger Point' })).toHaveAttribute('href', '/restaurants/r-burger')
    expect(line('Бургер')).toHaveTextContent(/300\sKč/)
    expect(within(line('Бургер')).getByRole('status')).toHaveTextContent('2')
    expect(screen.getByRole('complementary', { name: 'Итог' })).toHaveTextContent(/420\sKč/)
  })

  it('changes quantities and removes lines through the server', async () => {
    const api = mockApi()
      .get('/cart', cart())
      .on('PATCH', '/cart/items/d-burger', { body: cart({ total_minor: 57000 }) })
      .on('DELETE', '/cart/items/d-salad', { body: cart({ items: [cart().items[0]], total_minor: 30000 }) })
    const { user } = renderApp(routes, { url: '/cart', user: customer })

    await user.click(within(await waitFor(() => line('Бургер'))).getByRole('button', { name: 'Увеличить' }))
    await waitFor(() => expect(screen.getByRole('complementary', { name: 'Итог' })).toHaveTextContent(/570\sKč/))
    expect(api.sent('PATCH', '/cart/items/d-burger')[0].body).toEqual({ quantity: 3 })

    await user.click(screen.getByRole('button', { name: 'Удалить Салат' }))
    await waitFor(() => expect(screen.queryByText('Салат', { selector: 'p' })).not.toBeInTheDocument())
  })

  it('goes to checkout only when the cart can be ordered', async () => {
    mockApi().get('/cart', cart())
    const { user } = renderApp(routes, { url: '/cart', user: customer })
    await user.click(await screen.findByRole('link', { name: 'Оформить заказ' }))
    expect(await screen.findByText('landed: checkout')).toBeInTheDocument()
  })

  it('marks an unavailable dish and blocks checkout (scenario F)', async () => {
    const items = cart().items.map((i) => (i.dish_id === 'd-salad' ? { ...i, is_available: false } : i))
    mockApi().get('/cart', cart({ items, can_checkout: false, problems: [{ code: 'DISH_UNAVAILABLE', dish_id: 'd-salad' }] }))
    renderApp(routes, { url: '/cart', user: customer })

    expect(await screen.findByText('Больше недоступно — удалите из корзины')).toBeInTheDocument()
    expect(within(line('Салат')).getByRole('button', { name: 'Увеличить' })).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent('«Салат» больше недоступно')
    expect(screen.getByRole('button', { name: 'Оформить заказ' })).toBeDisabled()
    expect(screen.queryByRole('link', { name: 'Оформить заказ' })).not.toBeInTheDocument()
  })

  it('clears the cart', async () => {
    const api = mockApi().get('/cart', cart()).on('DELETE', '/cart', { status: 204 })
    const { user } = renderApp(routes, { url: '/cart', user: customer })
    api.get('/cart', emptyCart) // what the refetch after clearing returns
    await user.click(await screen.findByRole('button', { name: 'Очистить корзину' }))
    expect(await screen.findByText('Корзина пуста')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Выбрать ресторан' })).toHaveAttribute('href', '/')
  })

  it('shows a refused change and reloads the cart', async () => {
    const api = mockApi().get('/cart', cart()).on('PATCH', '/cart/items/d-burger', apiError(422, 'QUANTITY_OUT_OF_RANGE'))
    const { user } = renderApp(routes, { url: '/cart', user: customer })
    await user.click(within(await waitFor(() => line('Бургер'))).getByRole('button', { name: 'Увеличить' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('от 1 до 50')
    await waitFor(() => expect(api.sent('GET', '/cart')).toHaveLength(2))
  })

  it('shows a load error', async () => {
    mockApi().on('GET', '/cart', apiError(500, 'INTERNAL_ERROR'))
    renderApp(routes, { url: '/cart', user: customer })
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})
