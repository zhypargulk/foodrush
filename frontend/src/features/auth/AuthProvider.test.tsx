import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { customer } from '../../test/fixtures'
import { apiError, mockApi } from '../../test/render'

// AuthProvider keeps one bootstrap per page load in module state: load a fresh copy per test
beforeEach(() => vi.resetModules())

async function mount() {
  const { AuthProvider } = await import('./AuthProvider')
  const { useAuth } = await import('./AuthContext')
  function Probe() {
    const auth = useAuth()
    return (
      <div>
        <p>status: {auth.status}</p>
        <p>user: {auth.user?.full_name ?? '-'}</p>
        <button onClick={() => auth.login({ email: customer.email, password: 'demo12345' })}>login</button>
        <button onClick={() => auth.register({ full_name: 'Анна', email: 'anna@example.com', password: 'secret123' })}>register</button>
        <button onClick={() => auth.logout()}>logout</button>
        <button onClick={() => auth.setUser({ ...customer, full_name: 'Новое Имя' })}>rename</button>
      </div>
    )
  }
  const queryClient = new QueryClient()
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  )
  return { queryClient, user: userEvent.setup() }
}

const session = { access_token: 't', token_type: 'bearer', user: customer }

describe('AuthProvider', () => {
  it('restores the session from the refresh cookie', async () => {
    mockApi().on('POST', '/auth/refresh', { body: session })
    await mount()
    expect(screen.getByText('status: loading')).toBeInTheDocument()
    expect(await screen.findByText('status: authenticated')).toBeInTheDocument()
    expect(screen.getByText('user: Демо Клиент')).toBeInTheDocument()
  })

  it('becomes anonymous without a valid cookie, then logs in', async () => {
    const api = mockApi().on('POST', '/auth/refresh', apiError(401, 'INVALID_REFRESH')).on('POST', '/auth/login', { body: session })
    const { user } = await mount()
    expect(await screen.findByText('status: anonymous', {}, { timeout: 2000 })).toBeInTheDocument()

    await user.click(screen.getByText('login'))
    expect(await screen.findByText('status: authenticated')).toBeInTheDocument()
    expect(api.sent('POST', '/auth/login')[0].body).toEqual({ email: customer.email, password: 'demo12345' })
  })

  it('registers, renames and logs out, clearing cached data', async () => {
    const api = mockApi()
      .on('POST', '/auth/refresh', apiError(401, 'INVALID_REFRESH'))
      .on('POST', '/auth/register', { status: 201, body: session })
      .on('POST', '/auth/logout', { status: 204 })
    const { user, queryClient } = await mount()
    await screen.findByText('status: anonymous', {}, { timeout: 2000 })

    await user.click(screen.getByText('register'))
    expect(await screen.findByText('user: Демо Клиент')).toBeInTheDocument()
    await user.click(screen.getByText('rename'))
    expect(screen.getByText('user: Новое Имя')).toBeInTheDocument()

    queryClient.setQueryData(['cart'], { items: [] })
    await user.click(screen.getByText('logout'))
    await waitFor(() => expect(screen.getByText('status: anonymous')).toBeInTheDocument())
    expect(queryClient.getQueryData(['cart'])).toBeUndefined()
    expect(api.sent('POST', '/auth/logout')).toHaveLength(1)
  })

  it('logs out locally even if the server is unreachable', async () => {
    mockApi().on('POST', '/auth/refresh', { body: session }).on('POST', '/auth/logout', apiError(500, 'INTERNAL_ERROR'))
    const { user } = await mount()
    await screen.findByText('status: authenticated')
    await user.click(screen.getByText('logout'))
    await waitFor(() => expect(screen.getByText('status: anonymous')).toBeInTheDocument())
  })
})
