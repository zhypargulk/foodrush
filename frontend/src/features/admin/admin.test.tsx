import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { admin, adminRestaurant, adminUser, page } from '../../test/fixtures'
import { apiError, mockApi, renderApp } from '../../test/render'
import { AdminRestaurantsPage } from './AdminRestaurantsPage'
import { AdminUsersPage } from './AdminUsersPage'

const restaurantCard = (name: string) => screen.getByRole('heading', { name }).closest('li')!

describe('AdminRestaurantsPage', () => {
  it('lists active and deactivated restaurants with their managers', async () => {
    mockApi().get(/^\/admin\/restaurants\?/, page([adminRestaurant(), adminRestaurant({ id: 'r-x', name: 'Closed Diner', is_active: false, managers: [] })]))
    renderApp(<AdminRestaurantsPage />, { user: admin })

    expect(await screen.findByRole('heading', { name: 'Burger Point' })).toBeInTheDocument()
    expect(restaurantCard('Burger Point')).toHaveTextContent('Активен')
    expect(restaurantCard('Burger Point')).toHaveTextContent('Менеджер Бургеров (manager@foodrush.local)')
    expect(restaurantCard('Closed Diner')).toHaveTextContent('Деактивирован')
    expect(restaurantCard('Closed Diner')).toHaveTextContent('не назначены')
  })

  it('filters by name and status', async () => {
    const api = mockApi().get(/^\/admin\/restaurants\?/, page([adminRestaurant()]))
    const { user } = renderApp(<AdminRestaurantsPage />, { user: admin })
    await screen.findByRole('heading', { name: 'Burger Point' })
    await user.type(screen.getByRole('searchbox', { name: 'Поиск по названию' }), 'bur')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Статус' }), 'false')
    await waitFor(() => expect(api.calls.at(-1)?.path).toBe('/admin/restaurants?page_size=20&q=bur&is_active=false&page=1'))
  })

  it('creates a restaurant', async () => {
    const api = mockApi()
      .get(/^\/admin\/restaurants\?/, page([]))
      .on('POST', '/admin/restaurants', { status: 201, body: adminRestaurant({ name: 'Taco Loco', managers: [] }) })
    const { user } = renderApp(<AdminRestaurantsPage />, { user: admin })

    expect(await screen.findByText('Ничего не нашлось')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Добавить ресторан' }))
    const dialog = screen.getByRole('dialog', { name: 'Новый ресторан' })
    await user.click(within(dialog).getByRole('button', { name: 'Создать' }))
    expect(await within(dialog).findAllByText('Минимум 2 символа')).toHaveLength(2)

    await user.type(within(dialog).getByLabelText('Название'), 'Taco Loco')
    await user.type(within(dialog).getByLabelText('Кухня'), 'Мексиканская')
    await user.click(within(dialog).getByRole('button', { name: 'Создать' }))
    await waitFor(() => expect(api.sent('POST', '/admin/restaurants')[0]?.body).toEqual({ name: 'Taco Loco', cuisine: 'Мексиканская', description: '', image_url: null }))
  })

  it('edits a restaurant and shows server field errors', async () => {
    const api = mockApi()
      .get(/^\/admin\/restaurants\?/, page([adminRestaurant()]))
      .on('PATCH', '/admin/restaurants/r-burger', apiError(422, 'VALIDATION_ERROR', { fields: { name: 'Занято' } }), { once: true })
    const { user } = renderApp(<AdminRestaurantsPage />, { user: admin })

    await user.click(within(await waitFor(() => restaurantCard('Burger Point'))).getByRole('button', { name: 'Изменить' }))
    const dialog = screen.getByRole('dialog', { name: 'Изменить ресторан' })
    expect(within(dialog).getByLabelText('Кухня')).toHaveValue('Американская')
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
    expect(await within(dialog).findByText('Занято')).toBeInTheDocument()

    api.on('PATCH', '/admin/restaurants/r-burger', { body: adminRestaurant() })
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
    await waitFor(() => expect(api.sent('PATCH', '/admin/restaurants/r-burger')).toHaveLength(2))
  })

  it('deactivates only after confirmation, and reactivates in one click', async () => {
    const api = mockApi()
      .get(/^\/admin\/restaurants\?/, page([adminRestaurant(), adminRestaurant({ id: 'r-x', name: 'Closed Diner', is_active: false })]))
      .on('PATCH', /^\/admin\/restaurants\//, { body: adminRestaurant() })
    const { user } = renderApp(<AdminRestaurantsPage />, { user: admin })

    await user.click(within(await waitFor(() => restaurantCard('Burger Point'))).getByRole('button', { name: 'Деактивировать' }))
    const dialog = screen.getByRole('dialog', { name: 'Деактивировать ресторан?' })
    expect(dialog).toHaveTextContent('Уже оформленные заказы менеджер сможет довести до конца')
    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }))
    expect(api.sent('PATCH', '/admin/restaurants')).toHaveLength(0)

    await user.click(within(restaurantCard('Burger Point')).getByRole('button', { name: 'Деактивировать' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Деактивировать' }))
    await user.click(within(restaurantCard('Closed Diner')).getByRole('button', { name: 'Активировать' }))
    await waitFor(() => expect(api.sent('PATCH', '/admin/restaurants').map((c) => [c.path, c.body])).toEqual([
      ['/admin/restaurants/r-burger', { is_active: false }],
      ['/admin/restaurants/r-x', { is_active: true }],
    ]))
  })

  it('assigns a manager found by email and removes one', async () => {
    const api = mockApi()
      .get(/^\/admin\/restaurants\?/, page([adminRestaurant()]))
      .get(/^\/admin\/users\?/, page([
        adminUser({ id: 'u-new', full_name: 'Новый Сотрудник', email: 'new@example.com' }),
        adminUser({ id: 'u-busy', full_name: 'Занятой', email: 'busy@example.com', role: 'MANAGER', restaurant: { id: 'r-pizza', name: 'Pizza Roma' } }),
        adminUser({ id: 'u-root', full_name: 'Root', email: 'root@example.com', role: 'ADMIN' }),
      ]))
      .on('PUT', '/admin/restaurants/r-burger/managers/u-new', { status: 204 })
      .on('DELETE', '/admin/restaurants/r-burger/managers/u-manager', { status: 204 })
    const { user } = renderApp(<AdminRestaurantsPage />, { user: admin })

    await user.click(within(await waitFor(() => restaurantCard('Burger Point'))).getByRole('button', { name: '+ Назначить' }))
    const dialog = screen.getByRole('dialog', { name: 'Назначить менеджера' })
    await user.type(within(dialog).getByRole('searchbox'), 'ne')
    const list = await within(dialog).findByRole('list')
    expect(list).toHaveTextContent('уже менеджер «Pizza Roma»')
    expect(list).not.toHaveTextContent('Root') // admins can't be managers
    await user.click(within(within(list).getByText('Новый Сотрудник').closest('li')!).getByRole('button', { name: 'Назначить' }))
    await waitFor(() => expect(api.sent('PUT', '/admin/restaurants/r-burger/managers/u-new')).toHaveLength(1))

    await user.click(screen.getByRole('button', { name: 'Снять Менеджер Бургеров' }))
    await waitFor(() => expect(api.sent('DELETE', '/admin/restaurants/r-burger/managers/u-manager')).toHaveLength(1))
  })

  it('shows assignment errors and an empty search', async () => {
    mockApi()
      .get(/^\/admin\/restaurants\?/, page([adminRestaurant({ managers: [] })]))
      .get(/^\/admin\/users\?/, page([adminUser({ id: 'u-busy' })]))
      .on('PUT', /\/managers\//, apiError(409, 'MANAGER_ALREADY_ASSIGNED'))
    const { user } = renderApp(<AdminRestaurantsPage />, { user: admin })
    await user.click(within(await waitFor(() => restaurantCard('Burger Point'))).getByRole('button', { name: '+ Назначить' }))
    await user.type(screen.getByRole('searchbox', { name: 'Email или имя' }), 'demo')
    await user.click(await screen.findByRole('button', { name: 'Назначить' }))
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('уже работает в другом ресторане')
  })

  it('shows load errors', async () => {
    mockApi().on('GET', /^\/admin\/restaurants\?/, apiError(500, 'INTERNAL_ERROR'))
    renderApp(<AdminRestaurantsPage />, { user: admin })
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})

describe('AdminUsersPage', () => {
  it('lists users with roles, restaurants and status', async () => {
    mockApi().get(/^\/admin\/users\?/, page([
      adminUser(),
      adminUser({ id: 'u-m', full_name: 'Мария', email: 'm@example.com', role: 'MANAGER', restaurant: { id: 'r', name: 'Burger Point' } }),
      adminUser({ id: 'u-b', full_name: 'Блок', email: 'b@example.com', is_active: false }),
      adminUser({ id: admin.id, full_name: 'Администратор', email: admin.email, role: 'ADMIN' }),
    ]))
    renderApp(<AdminUsersPage />, { user: admin })

    expect(await screen.findByRole('row', { name: /Мария/ })).toHaveTextContent('Менеджер ресторанаBurger Point')
    expect(screen.getByRole('row', { name: /Блок/ })).toHaveTextContent('Заблокирован')
    expect(within(screen.getByRole('row', { name: /Блок/ })).getByRole('button', { name: 'Разблокировать' })).toBeInTheDocument()
    // An admin cannot block themselves
    expect(within(screen.getByRole('row', { name: /admin@foodrush.local/ })).getByText('это вы')).toBeInTheDocument()
  })

  it('blocks after confirmation and unblocks in one click', async () => {
    const api = mockApi()
      .get(/^\/admin\/users\?/, page([adminUser(), adminUser({ id: 'u-b', full_name: 'Блок', email: 'b@example.com', is_active: false })]))
      .on('PATCH', /^\/admin\/users\//, { body: adminUser() })
    const { user } = renderApp(<AdminUsersPage />, { user: admin })

    await user.click(within(await screen.findByRole('row', { name: /Демо Клиент/ })).getByRole('button', { name: 'Заблокировать' }))
    const dialog = screen.getByRole('dialog', { name: 'Заблокировать пользователя?' })
    expect(dialog).toHaveTextContent('все сессии будут завершены')
    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }))
    await user.click(within(screen.getByRole('row', { name: /Демо Клиент/ })).getByRole('button', { name: 'Заблокировать' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Заблокировать' }))
    await user.click(within(screen.getByRole('row', { name: /Блок/ })).getByRole('button', { name: 'Разблокировать' }))

    await waitFor(() => expect(api.sent('PATCH', '/admin/users').map((c) => [c.path, c.body])).toEqual([
      ['/admin/users/u-customer', { is_active: false }],
      ['/admin/users/u-b', { is_active: true }],
    ]))
  })

  it('searches and filters by role', async () => {
    const api = mockApi().get(/^\/admin\/users\?/, page([adminUser()]))
    const { user } = renderApp(<AdminUsersPage />, { user: admin })
    await screen.findByRole('row', { name: /Демо Клиент/ })
    await user.type(screen.getByRole('searchbox', { name: 'Email или имя' }), 'demo')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Роль' }), 'MANAGER')
    await waitFor(() => expect(api.calls.at(-1)?.path).toBe('/admin/users?page_size=20&q=demo&role=MANAGER&page=1'))
  })

  it('creates a manager account', async () => {
    const api = mockApi()
      .get(/^\/admin\/users\?/, page([]))
      .on('POST', '/admin/users', apiError(409, 'EMAIL_TAKEN'), { once: true })
    const { user } = renderApp(<AdminUsersPage />, { user: admin })

    expect(await screen.findByText('Никого не нашли')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Создать пользователя' }))
    const dialog = screen.getByRole('dialog', { name: 'Новый пользователь' })
    expect(within(dialog).getByLabelText('Роль')).toHaveValue('MANAGER')
    await user.type(within(dialog).getByLabelText('Имя'), 'Мария Новая')
    await user.type(within(dialog).getByLabelText('Email'), 'maria@example.com')
    await user.type(within(dialog).getByLabelText('Пароль'), 'secret123')
    await user.click(within(dialog).getByRole('button', { name: 'Создать' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Этот email уже зарегистрирован')

    api.on('POST', '/admin/users', { status: 201, body: adminUser({ role: 'MANAGER' }) })
    await user.click(within(dialog).getByRole('button', { name: 'Создать' }))
    await waitFor(() => expect(api.sent('POST', '/admin/users')).toHaveLength(2))
    expect(api.sent('POST', '/admin/users')[1].body).toEqual({ full_name: 'Мария Новая', email: 'maria@example.com', password: 'secret123', role: 'MANAGER' })
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Новый пользователь' })).not.toBeInTheDocument())
  })

  it('validates the new account before sending', async () => {
    const api = mockApi().get(/^\/admin\/users\?/, page([]))
    const { user } = renderApp(<AdminUsersPage />, { user: admin })
    await user.click(await screen.findByRole('button', { name: 'Создать пользователя' }))
    await user.type(screen.getByLabelText('Пароль'), 'short')
    await user.click(screen.getByRole('button', { name: 'Создать' }))
    expect(await screen.findByText('Минимум 8 символов')).toBeInTheDocument()
    expect(api.sent('POST', '/admin/users')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Отмена' }))
  })

  it('shows load and block errors', async () => {
    mockApi()
      .get(/^\/admin\/users\?/, page([adminUser()]))
      .on('PATCH', /^\/admin\/users\//, apiError(409, 'CANNOT_BLOCK_SELF'))
    const { user } = renderApp(<AdminUsersPage />, { user: admin })
    await user.click(within(await screen.findByRole('row', { name: /Демо Клиент/ })).getByRole('button', { name: 'Заблокировать' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Заблокировать' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Нельзя заблокировать собственную учётную запись')
  })
})
