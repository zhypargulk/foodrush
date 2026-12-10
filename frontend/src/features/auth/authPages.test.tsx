import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { admin, customer, manager } from '../../test/fixtures'
import { apiError, Landing, mockApi, renderApp } from '../../test/render'
import { homeFor, safeNext, type AuthContextValue } from './AuthContext'
import { LoginPage } from './LoginPage'
import { ProfilePage } from './ProfilePage'
import { RegisterPage } from './RegisterPage'
import { GuestOnly, RequireRole } from './RequireRole'

const landings = [
  { path: '/', element: <Landing name="catalog" /> },
  { path: '/manager/orders', element: <Landing name="board" /> },
  { path: '/admin/restaurants', element: <Landing name="admin" /> },
  { path: '/cart', element: <Landing name="cart" /> },
]

function auth(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return { status: 'anonymous', user: null, login: vi.fn(), register: vi.fn(), logout: vi.fn(), setUser: vi.fn(), ...overrides } as AuthContextValue
}

describe('homeFor / safeNext', () => {
  it('sends each role to its start page', () => {
    expect(homeFor('CUSTOMER')).toBe('/')
    expect(homeFor('MANAGER')).toBe('/manager/orders')
    expect(homeFor('ADMIN')).toBe('/admin/restaurants')
  })

  it('allows only same-site paths in ?next=', () => {
    expect(safeNext('/cart')).toBe('/cart')
    expect(safeNext('//evil.example')).toBeNull()
    expect(safeNext('https://evil.example')).toBeNull()
    expect(safeNext(null)).toBeNull()
  })
})

describe('LoginPage', () => {
  it.each([
    [customer, 'catalog'],
    [manager, 'board'],
    [admin, 'admin'],
  ])('lands %s.role on the start page', async (user, landing) => {
    const login = vi.fn().mockResolvedValue(user)
    const { user: ui } = renderApp([{ path: '/login', element: <LoginPage /> }, ...landings], { url: '/login', auth: auth({ login }) })
    await ui.type(screen.getByLabelText('Email'), user.email)
    await ui.type(screen.getByLabelText('Пароль'), 'demo12345')
    await ui.click(screen.getByRole('button', { name: 'Войти' }))
    expect(await screen.findByText(`landed: ${landing}`)).toBeInTheDocument()
    expect(login).toHaveBeenCalledWith({ email: user.email, password: 'demo12345' })
  })

  it('returns to ?next= after logging in', async () => {
    const login = vi.fn().mockResolvedValue(customer)
    const { user } = renderApp([{ path: '/login', element: <LoginPage /> }, ...landings], { url: '/login?next=%2Fcart', auth: auth({ login }) })
    expect(screen.getByRole('link', { name: 'Зарегистрироваться' })).toHaveAttribute('href', '/register?next=%2Fcart')
    await user.type(screen.getByLabelText('Email'), 'a@b.cz')
    await user.type(screen.getByLabelText('Пароль'), 'x')
    await user.click(screen.getByRole('button', { name: 'Войти' }))
    expect(await screen.findByText('landed: cart')).toBeInTheDocument()
  })

  it('shows required fields and server errors', async () => {
    const login = vi.fn().mockRejectedValueOnce(new ApiError(401, 'INVALID_CREDENTIALS', 'x')).mockRejectedValueOnce(new ApiError(429, 'RATE_LIMITED', 'x'))
    const { user } = renderApp(<LoginPage />, { url: '/login', path: '/login', auth: auth({ login }) })

    await user.click(screen.getByRole('button', { name: 'Войти' }))
    expect(await screen.findByText('Введите email')).toBeInTheDocument()
    expect(screen.getByText('Введите пароль')).toBeInTheDocument()
    expect(login).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('Email'), 'a@b.cz')
    await user.type(screen.getByLabelText('Пароль'), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Войти' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Неверный email или пароль')
    await user.click(screen.getByRole('button', { name: 'Войти' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Слишком много попыток')
  })
})

describe('RegisterPage', () => {
  it('registers a customer and goes to the catalog', async () => {
    const register = vi.fn().mockResolvedValue(customer)
    const { user } = renderApp([{ path: '/register', element: <RegisterPage /> }, ...landings], { url: '/register', auth: auth({ register }) })
    await user.type(screen.getByLabelText('Имя'), 'Анна')
    await user.type(screen.getByLabelText('Email'), 'anna@example.com')
    await user.type(screen.getByLabelText('Пароль'), 'secret123')
    await user.click(screen.getByRole('button', { name: 'Создать учётную запись' }))
    expect(await screen.findByText('landed: catalog')).toBeInTheDocument()
    expect(register).toHaveBeenCalledWith({ full_name: 'Анна', email: 'anna@example.com', password: 'secret123' })
  })

  it('checks the password rules before sending', async () => {
    const register = vi.fn()
    const { user } = renderApp(<RegisterPage />, { url: '/register', path: '/register', auth: auth({ register }) })
    await user.type(screen.getByLabelText('Имя'), 'А')
    await user.type(screen.getByLabelText('Email'), 'not-an-email')
    await user.type(screen.getByLabelText('Пароль'), 'onlyletters')
    await user.click(screen.getByRole('button', { name: 'Создать учётную запись' }))
    expect(await screen.findByText('Нужна хотя бы одна цифра')).toBeInTheDocument()
    expect(screen.getByText('Некорректный email')).toBeInTheDocument()
    expect(screen.getByText('Минимум 2 символа')).toBeInTheDocument()
    expect(register).not.toHaveBeenCalled()
  })

  it.each([
    [new ApiError(409, 'EMAIL_TAKEN', 'x'), 'Этот email уже зарегистрирован'],
    [new ApiError(422, 'VALIDATION_ERROR', 'x', { fields: { password: 'Слишком простой' } }), 'Слишком простой'],
    [new ApiError(500, 'INTERNAL_ERROR', 'x'), 'Что-то пошло не так. Попробуйте ещё раз'],
  ])('shows %s from the server', async (error, message) => {
    const register = vi.fn().mockRejectedValue(error)
    const { user } = renderApp(<RegisterPage />, { url: '/register', path: '/register', auth: auth({ register }) })
    await user.type(screen.getByLabelText('Имя'), 'Анна')
    await user.type(screen.getByLabelText('Email'), 'anna@example.com')
    await user.type(screen.getByLabelText('Пароль'), 'secret123')
    await user.click(screen.getByRole('button', { name: 'Создать учётную запись' }))
    expect(await screen.findByText(message)).toBeInTheDocument()
  })
})

describe('ProfilePage', () => {
  it('shows the account and saves changes', async () => {
    const api = mockApi().on('PATCH', '/me', (call) => ({ body: { ...manager, ...(call.body as object) } }))
    const setUser = vi.fn()
    const { user } = renderApp(<ProfilePage />, { auth: auth({ status: 'authenticated', user: manager, setUser }) as AuthContextValue })

    expect(screen.getByText('manager@foodrush.local')).toBeInTheDocument()
    expect(screen.getByText('Менеджер ресторана')).toBeInTheDocument()
    expect(screen.getByText('Burger Point')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled()

    await user.type(screen.getByLabelText('Телефон'), '+420777000111')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(await screen.findByText('Сохранено')).toBeInTheDocument()
    // Empty optional fields are sent as null so they can be cleared
    expect(api.sent('PATCH', '/me')[0].body).toEqual({ full_name: 'Менеджер Бургеров', phone: '+420777000111', default_address: null })
    expect(setUser).toHaveBeenCalledWith(expect.objectContaining({ phone: '+420777000111' }))
  })

  it('validates and shows server errors', async () => {
    mockApi()
      .on('PATCH', '/me', apiError(500, 'INTERNAL_ERROR'))
      .on('PATCH', '/me', apiError(422, 'VALIDATION_ERROR', { fields: { default_address: 'Адрес не найден' } }), { once: true })
    const { user } = renderApp(<ProfilePage />, { auth: auth({ status: 'authenticated', user: customer }) as AuthContextValue })

    await user.clear(screen.getByLabelText('Телефон'))
    await user.type(screen.getByLabelText('Телефон'), '123')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(await screen.findByText('Формат: +420777123456')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Телефон'))
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(await screen.findByText('Адрес не найден')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Что-то пошло не так')
  })
})

describe('RequireRole / GuestOnly', () => {
  const guarded = [
    { element: <RequireRole roles={['CUSTOMER']} />, children: [{ path: '/orders', element: <Landing name="orders" /> }] },
    { element: <GuestOnly />, children: [{ path: '/login', element: <Landing name="login" /> }] },
    ...landings,
  ]

  it('sends guests to log in with the page they wanted', async () => {
    const { router } = renderApp(guarded, { url: '/orders?scope=past' })
    expect(await screen.findByText('landed: login')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?next=%2Forders%3Fscope%3Dpast')
  })

  it('lets the right role in', async () => {
    renderApp(guarded, { url: '/orders', user: customer })
    expect(await screen.findByText('landed: orders')).toBeInTheDocument()
  })

  it('sends other roles to their own start page', async () => {
    renderApp(guarded, { url: '/orders', user: manager })
    expect(await screen.findByText('landed: board')).toBeInTheDocument()
  })

  it('keeps signed-in users away from the login page', async () => {
    renderApp(guarded, { url: '/login', user: admin })
    expect(await screen.findByText('landed: admin')).toBeInTheDocument()
  })

  it('waits while the session is being restored', () => {
    renderApp(guarded, { url: '/orders', auth: auth({ status: 'loading' } as Partial<AuthContextValue>) })
    expect(screen.getByRole('status', { name: 'Загрузка' })).toBeInTheDocument()
    renderApp(guarded, { url: '/login', auth: auth({ status: 'loading' } as Partial<AuthContextValue>) })
    expect(screen.getAllByRole('status', { name: 'Загрузка' })).toHaveLength(2)
  })
})

describe('session restore errors', () => {
  it('a 401 on a protected request does not crash the page', async () => {
    mockApi().on('PATCH', '/me', apiError(401, 'UNAUTHENTICATED')).on('POST', '/auth/refresh', apiError(401, 'INVALID_REFRESH'))
    const { user } = renderApp(<ProfilePage />, { auth: auth({ status: 'authenticated', user: customer }) as AuthContextValue })
    await user.type(screen.getByLabelText('Имя'), 'X')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Войдите, чтобы продолжить'))
  })
})
