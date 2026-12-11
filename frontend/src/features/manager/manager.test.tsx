import { act, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { burger, manager, managerRestaurant, page, salad, staffOrder } from '../../test/fixtures'
import { apiError, mockApi, renderApp } from '../../test/render'
import { MenuPage } from './MenuPage'
import { OrdersBoardPage } from './OrdersBoardPage'
import { RestaurantSettingsPage } from './RestaurantSettingsPage'

const card = (number: string) => screen.getByRole('article', { name: `Заказ ${number}` })

describe('OrdersBoardPage', () => {
  it('puts orders into status columns with their details', async () => {
    mockApi().get(/^\/manager\/orders\?scope=active/, page([
      staffOrder(),
      staffOrder({ id: 'o-2', order_number: 'FR-000002', status: 'PREPARING', allowed_actions: ['READY'] }),
    ]))
    renderApp(<OrdersBoardPage />, { user: manager })

    const placed = await screen.findByRole('region', { name: /Новые/ })
    expect(within(placed).getByRole('article', { name: 'Заказ FR-000001' })).toHaveTextContent('Демо Клиент')
    expect(within(screen.getByRole('region', { name: /Готовятся/ })).getByText('FR-000002')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: /Готовы/ })).getByText('Пусто')).toBeInTheDocument()
    expect(card('FR-000001')).toHaveTextContent(/420\sKč/)
    expect(card('FR-000001')).toHaveTextContent('+420777123456')
  })

  it('sends the transition with the version the board showed', async () => {
    const api = mockApi()
      .get(/^\/manager\/orders\?scope=active/, page([staffOrder({ version: 3 })]))
      .on('POST', '/manager/orders/o-1/status', { body: staffOrder({ status: 'ACCEPTED', version: 4 }) })
    const { user } = renderApp(<OrdersBoardPage />, { user: manager })

    await user.click(within(await screen.findByRole('article', { name: 'Заказ FR-000001' })).getByRole('button', { name: 'Принять' }))
    await waitFor(() => expect(api.sent('POST', '/manager/orders/o-1/status')).toHaveLength(1))
    expect(api.sent('POST', '/manager/orders/o-1/status')[0].body).toEqual({ status: 'ACCEPTED', expected_version: 3 })
    await waitFor(() => expect(api.sent('GET', '/manager/orders')).toHaveLength(2)) // board redrawn
  })

  it('rejects with a reason', async () => {
    const api = mockApi()
      .get(/^\/manager\/orders\?scope=active/, page([staffOrder()]))
      .on('POST', '/manager/orders/o-1/status', { body: staffOrder({ status: 'REJECTED' }) })
    const { user } = renderApp(<OrdersBoardPage />, { user: manager })

    await user.click(within(await screen.findByRole('article', { name: 'Заказ FR-000001' })).getByRole('button', { name: 'Отклонить' }))
    await user.type(screen.getByLabelText('Причина (необязательно)'), 'Нет курьера')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Отклонить' }))
    await waitFor(() => expect(api.sent('POST', '/manager/orders/o-1/status')[0]?.body).toEqual({ status: 'REJECTED', reason: 'Нет курьера', expected_version: 1 }))
  })

  it('explains a stale board (scenario E / 12.1)', async () => {
    mockApi()
      .get(/^\/manager\/orders\?scope=active/, page([staffOrder()]))
      .on('POST', '/manager/orders/o-1/status', apiError(409, 'ORDER_VERSION_CONFLICT'))
    const { user } = renderApp(<OrdersBoardPage />, { user: manager })
    await user.click(within(await screen.findByRole('article', { name: 'Заказ FR-000001' })).getByRole('button', { name: 'Принять' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Заказ уже изменили в другой вкладке')
  })

  it('highlights and announces an order that arrives with a later poll', async () => {
    const api = mockApi().get(/^\/manager\/orders\?scope=active/, page([staffOrder()]))
    const { queryClient } = renderApp(<OrdersBoardPage />, { user: manager })
    await screen.findByRole('article', { name: 'Заказ FR-000001' })
    expect(card('FR-000001')).not.toHaveTextContent('Новый заказ') // the first load is not "new"

    api.get(/^\/manager\/orders\?scope=active/, page([staffOrder(), staffOrder({ id: 'o-9', order_number: 'FR-000009' })]))
    await act(() => queryClient.invalidateQueries({ queryKey: ['manager', 'orders'] }))

    expect(await screen.findByText('Новый заказ: FR-000009')).toBeInTheDocument()
    expect(within(card('FR-000009')).getByText('Новый заказ')).toBeInTheDocument()
    expect(card('FR-000001')).not.toHaveTextContent('Новый заказ')
  })

  it('shows the archive with reasons', async () => {
    mockApi()
      .get(/^\/manager\/orders\?scope=active/, page([]))
      .get(/^\/manager\/orders\?scope=past/, page([staffOrder({ status: 'REJECTED', status_reason: 'Закрыто', allowed_actions: [] })]))
    const { user } = renderApp(<OrdersBoardPage />, { user: manager })
    await user.click(await screen.findByRole('tab', { name: 'Архив' }))
    const row = await screen.findByRole('row', { name: /FR-000001/ })
    expect(row).toHaveTextContent('Отклонён')
    expect(row).toHaveTextContent('Закрыто')
  })

  it('shows an empty archive and load errors', async () => {
    mockApi().get(/^\/manager\/orders\?scope=past/, page([])).on('GET', /^\/manager\/orders\?scope=active/, apiError(500, 'INTERNAL_ERROR'))
    const { user } = renderApp(<OrdersBoardPage />, { user: manager })
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Архив' }))
    expect(await screen.findByText('Завершённых заказов пока нет')).toBeInTheDocument()
  })
})

describe('MenuPage', () => {
  it('lists dishes and toggles availability in place', async () => {
    let dishes = [burger, salad]
    const api = mockApi()
      .on('GET', '/manager/dishes', () => ({ body: dishes }))
      .on('PATCH', '/manager/dishes/d-salad', (call) => {
        dishes = [burger, { ...salad, ...(call.body as object) }]
        return { body: dishes[1] }
      })
    const { user } = renderApp(<MenuPage />, { user: manager })

    const toggle = await screen.findByRole('switch', { name: 'Салат: доступно для заказа' })
    expect(screen.getByRole('row', { name: /Бургер/ })).toHaveTextContent(/150\sKč/)
    await user.click(toggle)
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'))
    expect(api.sent('PATCH', '/manager/dishes/d-salad')[0].body).toEqual({ is_available: false })
  })

  it('creates a dish, converting the price to minor units', async () => {
    const api = mockApi()
      .get('/manager/dishes', [])
      .on('POST', '/manager/dishes', { status: 201, body: { ...burger, id: 'd-new', name: 'Картофель', price_minor: 6990 } })
    const { user } = renderApp(<MenuPage />, { user: manager })

    expect(await screen.findByText('В меню пока нет блюд')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Добавить блюдо' }))
    const dialog = screen.getByRole('dialog', { name: 'Новое блюдо' })
    await user.type(within(dialog).getByLabelText('Название'), 'Картофель')
    await user.type(within(dialog).getByLabelText('Цена, Kč'), '69,90')
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }))

    await waitFor(() => expect(api.sent('POST', '/manager/dishes')).toHaveLength(1))
    expect(api.sent('POST', '/manager/dishes')[0].body).toEqual({ name: 'Картофель', description: '', price_minor: 6990, image_url: null, is_available: true })
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Новое блюдо' })).not.toBeInTheDocument())
  })

  it('validates the price before sending', async () => {
    const api = mockApi().get('/manager/dishes', [])
    const { user } = renderApp(<MenuPage />, { user: manager })
    await user.click(await screen.findByRole('button', { name: 'Добавить блюдо' }))
    await user.type(screen.getByLabelText('Название'), 'Суп')
    await user.type(screen.getByLabelText('Цена, Kč'), 'дорого')
    await user.click(screen.getByRole('button', { name: 'Добавить' }))
    expect(await screen.findByText('Введите цену, например 150 или 149,90')).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Цена, Kč'))
    await user.type(screen.getByLabelText('Цена, Kč'), '100001')
    await user.click(screen.getByRole('button', { name: 'Добавить' }))
    expect(await screen.findByText('Цена от 0,01 до 100 000 Kč')).toBeInTheDocument()
    expect(api.sent('POST', '/manager/dishes')).toHaveLength(0)
  })

  it('edits a dish and shows a duplicate name next to the field', async () => {
    const api = mockApi()
      .get('/manager/dishes', [burger, salad])
      .on('PATCH', '/manager/dishes/d-salad', apiError(409, 'DISH_NAME_TAKEN'), { once: true })
    const { user } = renderApp(<MenuPage />, { user: manager })

    await user.click(within(await screen.findByRole('row', { name: /Салат/ })).getByRole('button', { name: 'Изменить' }))
    const name = screen.getByLabelText('Название')
    expect(name).toHaveValue('Салат')
    expect(screen.getByLabelText('Цена, Kč')).toHaveValue('120')
    await user.clear(name)
    await user.type(name, 'бургер')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(await screen.findByText('Блюдо с таким названием уже есть в меню')).toBeInTheDocument()

    api.on('PATCH', '/manager/dishes/d-salad', apiError(422, 'VALIDATION_ERROR', { fields: { price_minor: 'Слишком дорого' } }), { once: true })
    await user.clear(name)
    await user.type(name, 'Салат Цезарь')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(await screen.findByText('Слишком дорого')).toBeInTheDocument()

    api.on('PATCH', '/manager/dishes/d-salad', apiError(500, 'INTERNAL_ERROR'))
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('Что-то пошло не так')
    await user.click(screen.getByRole('button', { name: 'Отмена' }))
  })

  it('deletes after confirmation', async () => {
    const api = mockApi().get('/manager/dishes', [burger]).on('DELETE', '/manager/dishes/d-burger', { status: 204 })
    const { user } = renderApp(<MenuPage />, { user: manager })

    await user.click(within(await screen.findByRole('row', { name: /Бургер/ })).getByRole('button', { name: 'Удалить' }))
    const dialog = screen.getByRole('dialog', { name: 'Удалить блюдо?' })
    expect(dialog).toHaveTextContent('Уже оформленные заказы не изменятся')
    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }))
    expect(api.sent('DELETE', '/manager/dishes')).toHaveLength(0)

    await user.click(within(screen.getByRole('row', { name: /Бургер/ })).getByRole('button', { name: 'Удалить' }))
    api.get('/manager/dishes', [])
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить' }))
    expect(await screen.findByText('В меню пока нет блюд')).toBeInTheDocument()
  })

  it('keeps the delete dialog open with the error', async () => {
    mockApi().get('/manager/dishes', [burger]).on('DELETE', '/manager/dishes/d-burger', apiError(404, 'DISH_NOT_FOUND'))
    const { user } = renderApp(<MenuPage />, { user: manager })
    await user.click(within(await screen.findByRole('row', { name: /Бургер/ })).getByRole('button', { name: 'Удалить' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить' }))
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('Блюдо не найдено')
  })

  it('shows a load error', async () => {
    mockApi().on('GET', '/manager/dishes', apiError(500, 'INTERNAL_ERROR'))
    renderApp(<MenuPage />, { user: manager })
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})

describe('RestaurantSettingsPage', () => {
  it('switches orders off and on', async () => {
    let restaurant = managerRestaurant()
    const api = mockApi()
      .on('GET', '/manager/restaurant', () => ({ body: restaurant }))
      .on('PATCH', '/manager/restaurant', (call) => {
        restaurant = { ...restaurant, ...(call.body as object) }
        return { body: restaurant }
      })
    const { user } = renderApp(<RestaurantSettingsPage />, { user: manager })

    const toggle = await screen.findByRole('switch', { name: 'Принимаем заказы' })
    expect(screen.getByText('Клиенты могут оформлять заказы.')).toBeInTheDocument()
    await user.click(toggle)
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'))
    expect(api.sent('PATCH', '/manager/restaurant')[0].body).toEqual({ accepting_orders: false })
    expect(screen.getByText(/Ресторан виден в каталоге с пометкой/)).toBeInTheDocument()
  })

  it('explains a deactivated restaurant and blocks the switch', async () => {
    mockApi().get('/manager/restaurant', managerRestaurant({ is_active: false, accepting_orders: false }))
    renderApp(<RestaurantSettingsPage />, { user: manager })
    expect(await screen.findByText(/деактивирован администратором и скрыт из каталога/)).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Принимаем заказы' })).toBeDisabled()
  })

  it('shows a refused switch', async () => {
    mockApi().get('/manager/restaurant', managerRestaurant({ accepting_orders: false })).on('PATCH', '/manager/restaurant', apiError(409, 'RESTAURANT_INACTIVE'))
    const { user } = renderApp(<RestaurantSettingsPage />, { user: manager })
    await user.click(await screen.findByRole('switch', { name: 'Принимаем заказы' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ресторан деактивирован администратором')
  })

  it('saves the profile', async () => {
    const api = mockApi()
      .get('/manager/restaurant', managerRestaurant())
      .on('PATCH', '/manager/restaurant', (call) => ({ body: managerRestaurant(call.body as object) }))
    const { user } = renderApp(<RestaurantSettingsPage />, { user: manager })

    const save = await screen.findByRole('button', { name: 'Сохранить' })
    expect(save).toBeDisabled() // nothing changed yet
    await user.clear(screen.getByLabelText('Кухня'))
    await user.type(screen.getByLabelText('Кухня'), 'Фастфуд')
    await user.click(save)
    expect(await screen.findByText('Сохранено')).toBeInTheDocument()
    expect(api.sent('PATCH', '/manager/restaurant')[0].body).toEqual({ cuisine: 'Фастфуд', description: 'Бургеры и салаты', image_url: '/images/cover-burger-point.jpg' })
    expect(screen.getByRole('link', { name: 'Как видят клиенты →' })).toHaveAttribute('href', '/restaurants/r-burger')
  })

  it('validates and shows server errors on the profile', async () => {
    mockApi()
      .get('/manager/restaurant', managerRestaurant())
      .on('PATCH', '/manager/restaurant', apiError(422, 'VALIDATION_ERROR', { fields: { cuisine: 'Неверная кухня' } }), { once: true })
    const { user } = renderApp(<RestaurantSettingsPage />, { user: manager })
    const cuisine = await screen.findByLabelText('Кухня')
    await user.clear(cuisine)
    await user.type(cuisine, 'X')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(await screen.findByText('Минимум 2 символа')).toBeInTheDocument()
    await user.type(cuisine, 'YZ')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(await screen.findByText('Неверная кухня')).toBeInTheDocument()
  })

  it('shows a load error', async () => {
    mockApi().on('GET', '/manager/restaurant', apiError(403, 'FORBIDDEN'))
    renderApp(<RestaurantSettingsPage />, { user: manager })
    expect(await screen.findByRole('alert')).toHaveTextContent('Недостаточно прав')
  })
})
