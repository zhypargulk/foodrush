import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { cart, customer, emptyCart, order } from '../../test/fixtures'
import { apiError, mockApi, renderApp } from '../../test/render'
import { CheckoutPage } from './CheckoutPage'
import { OrderPage } from './OrderPage'

const routes = [
  { path: '/checkout', element: <CheckoutPage /> },
  { path: '/orders/:id', element: <OrderPage /> },
]
const UUID = /^[0-9a-f-]{36}$/

describe('CheckoutPage', () => {
  it('prefills the profile, places the order and opens it (scenario A)', async () => {
    const api = mockApi()
      .get('/cart', cart())
      .on('POST', '/orders', { status: 201, body: order() })
      .get('/orders/o-1', order())
    const { user } = renderApp(routes, { url: '/checkout', user: customer })

    expect(await screen.findByLabelText('Адрес доставки')).toHaveValue('Praha 1, Václavské náměstí 1')
    expect(screen.getByLabelText('Телефон для связи')).toHaveValue('+420777123456')
    expect(screen.getByText(/Оплата имитируется/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Подтвердить и оплатить' }))

    expect(await screen.findByText(/оформлен и оплачен/)).toBeInTheDocument()
    const [sent] = api.sent('POST', '/orders')
    expect(sent.body).toEqual({ delivery_address: 'Praha 1, Václavské náměstí 1', contact_phone: '+420777123456', expected_total_minor: 42000 })
    expect(sent.headers['Idempotency-Key']).toMatch(UUID)
  })

  it('keeps the same Idempotency-Key when the customer retries', async () => {
    const api = mockApi()
      .get('/cart', cart())
      .on('POST', '/orders', apiError(409, 'PRICE_CHANGED', { total_minor: 46000 }), { once: true })
    const { user } = renderApp(routes, { url: '/checkout', user: customer })

    await user.click(await screen.findByRole('button', { name: 'Подтвердить и оплатить' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Цены изменились, новый итог — 460\sKč/)

    api.on('POST', '/orders', apiError(409, 'RESTAURANT_NOT_ACCEPTING'))
    await user.click(screen.getByRole('button', { name: 'Подтвердить и оплатить' }))
    await screen.findByText('Ресторан сейчас не принимает заказы')
    const keys = api.sent('POST', '/orders').map((c) => c.headers['Idempotency-Key'])
    expect(keys[0]).toBe(keys[1])
  })

  it('reloads the cart after a refusal so the problem becomes visible (scenario F)', async () => {
    const api = mockApi().get('/cart', cart()).on('POST', '/orders', apiError(409, 'DISH_UNAVAILABLE', { dish_ids: ['d-salad'] }))
    const { user } = renderApp(routes, { url: '/checkout', user: customer })
    await screen.findByLabelText('Адрес доставки')
    api.get('/cart', cart({ can_checkout: false, problems: [{ code: 'DISH_UNAVAILABLE', dish_id: 'd-salad' }] }))

    await user.click(screen.getByRole('button', { name: 'Подтвердить и оплатить' }))
    expect(await screen.findByText(/«Салат» больше недоступно/)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Подтвердить и оплатить' })).toBeDisabled())
  })

  it('validates address and phone before sending', async () => {
    const api = mockApi().get('/cart', cart())
    const { user } = renderApp(routes, { url: '/checkout', user: { ...customer, phone: null, default_address: null } })

    await user.type(await screen.findByLabelText('Телефон для связи'), '777')
    await user.click(screen.getByRole('button', { name: 'Подтвердить и оплатить' }))
    expect(await screen.findByText('Минимум 5 символов')).toBeInTheDocument()
    expect(screen.getByText('Формат: +420777123456')).toBeInTheDocument()
    expect(api.sent('POST', '/orders')).toHaveLength(0)
  })

  it('puts server field errors next to the fields', async () => {
    mockApi()
      .get('/cart', cart())
      .on('POST', '/orders', apiError(422, 'VALIDATION_ERROR', { fields: { delivery_address: 'Адрес слишком короткий' } }))
    const { user } = renderApp(routes, { url: '/checkout', user: customer })
    await user.click(await screen.findByRole('button', { name: 'Подтвердить и оплатить' }))
    expect(await screen.findByText('Адрес слишком короткий')).toBeInTheDocument()
  })

  it('has nothing to check out with an empty cart', async () => {
    mockApi().get('/cart', emptyCart)
    renderApp(routes, { url: '/checkout', user: customer })
    expect(await screen.findByText('Корзина пуста.')).toBeInTheDocument()
  })

  it('shows a load error', async () => {
    mockApi().on('GET', '/cart', apiError(500, 'INTERNAL_ERROR'))
    renderApp(routes, { url: '/checkout', user: customer })
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})
