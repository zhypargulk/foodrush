import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { customer, order, page, summary } from '../../test/fixtures'
import { apiError, mockApi, renderApp } from '../../test/render'
import { OrderPage } from './OrderPage'
import { OrdersPage } from './OrdersPage'

const routes = [
  { path: '/orders', element: <OrdersPage /> },
  { path: '/orders/:id', element: <OrderPage /> },
]

describe('OrdersPage', () => {
  it('shows active orders with the FR-6 fields', async () => {
    mockApi().get(/^\/orders\?scope=active/, page([summary()]))
    renderApp(routes, { url: '/orders', user: customer })

    const card = await screen.findByRole('link', { name: /FR-000001/ })
    expect(card).toHaveTextContent('Оформлен')
    expect(card).toHaveTextContent('Burger Point')
    expect(card).toHaveTextContent('Бургер × 2, Салат × 1')
    expect(card).toHaveTextContent(/420\sKč/)
    expect(card).toHaveTextContent('Praha 1')
    expect(card).toHaveAttribute('href', '/orders/o-1')
  })

  it('lists cancelled and rejected orders under past (criterion 11)', async () => {
    mockApi()
      .get(/^\/orders\?scope=active/, page([]))
      .get(/^\/orders\?scope=past/, page([summary({ id: 'a', order_number: 'FR-000007', status: 'CANCELLED' }), summary({ id: 'b', order_number: 'FR-000008', status: 'REJECTED' })]))
    const { user, router } = renderApp(routes, { url: '/orders', user: customer })

    expect(await screen.findByText('Активных заказов нет')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Прошлые' }))
    expect(await screen.findByRole('link', { name: /FR-000007/ })).toHaveTextContent('Отменён')
    expect(screen.getByRole('link', { name: /FR-000008/ })).toHaveTextContent('Отклонён')
    expect(screen.getByRole('tab', { name: 'Прошлые' })).toHaveAttribute('aria-selected', 'true')
    expect(router.state.location.search).toBe('?scope=past')
  })

  it('pages through history', async () => {
    const ten = Array.from({ length: 10 }, (_, i) => summary({ id: `o${i}`, order_number: `FR-00010${i}` }))
    mockApi()
      .get(/^\/orders\?scope=past&page=1/, page(ten, 11))
      .get(/^\/orders\?scope=past&page=2/, page([summary({ id: 'last', order_number: 'FR-000999' })], 11, 2))
    const { user } = renderApp(routes, { url: '/orders?scope=past', user: customer })
    await user.click(await screen.findByRole('button', { name: 'Вперёд' }))
    expect(await screen.findByText('FR-000999')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Назад' }))
    expect(await screen.findByText('FR-000100')).toBeInTheDocument()
  })

  it('has its own empty text for past orders', async () => {
    mockApi().get(/^\/orders\?scope=past/, page([]))
    renderApp(routes, { url: '/orders?scope=past', user: customer })
    expect(await screen.findByText('Прошлых заказов пока нет')).toBeInTheDocument()
  })

  it('shows a load error', async () => {
    mockApi().on('GET', /^\/orders\?scope=active/, apiError(500, 'INTERNAL_ERROR'))
    renderApp(routes, { url: '/orders', user: customer })
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})

describe('OrderPage', () => {
  it('shows the details and the status history', async () => {
    mockApi().get('/orders/o-1', order({ status: 'ACCEPTED', allowed_actions: [], history: [order().history[0], { status: 'ACCEPTED', at: '2026-12-10T12:42:00Z', reason: null }] }))
    renderApp(routes, { url: '/orders/o-1', user: customer })

    expect(await screen.findByRole('heading', { name: 'Заказ FR-000001' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Состав заказа' })).toHaveTextContent(/420\sKč/)
    expect(screen.getByText('+420777123456')).toBeInTheDocument()
    expect(screen.getAllByText('Принят').length).toBeGreaterThan(0)
    // Accepted orders can no longer be cancelled (criterion 10)
    expect(screen.queryByRole('button', { name: 'Отменить заказ' })).not.toBeInTheDocument()
    expect(screen.getByText('Обновляется каждые 5 секунд')).toBeInTheDocument()
  })

  it('cancels a placed order with a reason', async () => {
    const api = mockApi()
      .get('/orders/o-1', order())
      .on('POST', '/orders/o-1/cancel', { body: order({ status: 'CANCELLED', status_reason: 'Передумал', allowed_actions: [], version: 2 }) })
    const { user } = renderApp(routes, { url: '/orders/o-1', user: customer })

    await user.click(await screen.findByRole('button', { name: 'Отменить заказ' }))
    const dialog = screen.getByRole('dialog', { name: 'Отменить заказ?' })
    await user.type(within(dialog).getByLabelText('Причина (необязательно)'), 'Передумал')
    await user.click(within(dialog).getByRole('button', { name: 'Отменить заказ' }))

    expect(await screen.findByText('Заказ отменён: Передумал')).toBeInTheDocument()
    expect(api.sent('POST', '/orders/o-1/cancel')[0].body).toEqual({ reason: 'Передумал' })
    expect(screen.queryByText('Обновляется каждые 5 секунд')).not.toBeInTheDocument()
  })

  it('keeps the order when the customer changes their mind', async () => {
    const api = mockApi().get('/orders/o-1', order())
    const { user } = renderApp(routes, { url: '/orders/o-1', user: customer })
    await user.click(await screen.findByRole('button', { name: 'Отменить заказ' }))
    await user.click(screen.getByRole('button', { name: 'Не отменять' }))
    expect(api.sent('POST', '/orders/o-1/cancel')).toHaveLength(0)
  })

  it('reloads the order when the restaurant accepted it first', async () => {
    const api = mockApi()
      .get('/orders/o-1', order())
      .on('POST', '/orders/o-1/cancel', apiError(409, 'INVALID_STATUS_TRANSITION', { from: 'ACCEPTED' }))
    const { user } = renderApp(routes, { url: '/orders/o-1', user: customer })

    await user.click(await screen.findByRole('button', { name: 'Отменить заказ' }))
    api.get('/orders/o-1', order({ status: 'ACCEPTED', allowed_actions: [] }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Отменить заказ' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Статус заказа уже изменился')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Отменить заказ' })).not.toBeInTheDocument())
  })

  it('shows the rejection reason', async () => {
    mockApi().get('/orders/o-1', order({ status: 'REJECTED', status_reason: 'Закрываемся', allowed_actions: [] }))
    renderApp(routes, { url: '/orders/o-1', user: customer })
    expect(await screen.findByText('Ресторан отклонил заказ: Закрываемся')).toBeInTheDocument()
  })

  it('handles an unknown or foreign order', async () => {
    mockApi().on('GET', '/orders/nope', apiError(404, 'ORDER_NOT_FOUND'))
    renderApp(routes, { url: '/orders/nope', user: customer })
    expect(await screen.findByRole('heading', { name: 'Заказ не найден' })).toBeInTheDocument()
  })

  it('shows a server error', async () => {
    mockApi().on('GET', '/orders/o-1', apiError(500, 'INTERNAL_ERROR'))
    renderApp(routes, { url: '/orders/o-1', user: customer })
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})
