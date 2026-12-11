import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { createMemoryRouter, Outlet, RouterProvider, type RouteObject } from 'react-router'
import { vi } from 'vitest'
import { setSession } from '../api/client'
import { ToastProvider } from '../components/Toast'
import type { UserOut } from '../api/types'
import { AuthContext, type AuthContextValue } from '../features/auth/AuthContext'

// --- Fake API ---------------------------------------------------------------

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
export type Call = { method: Method; path: string; body: unknown; headers: Record<string, string> }
type Reply = { status?: number; body?: unknown } | ((call: Call) => { status?: number; body?: unknown })
type Route = { method: Method; path: string | RegExp; reply: Reply; once?: boolean }

export function apiError(status: number, code: string, details: Record<string, unknown> = {}) {
  return { status, body: { error: { code, message: code, details, request_id: 'test' } } }
}

/**
 * Replaces fetch with a tiny router over /api/v1. The last matching route wins, so a test can
 * override a default; `once` routes are used a single time. Unknown requests fail the test.
 */
export function mockApi() {
  const routes: Route[] = []
  const calls: Call[] = []

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input), 'http://localhost')
    const path = url.pathname.replace(/^\/api\/v1/, '') + url.search
    const method = (init.method ?? 'GET') as Method
    const call: Call = {
      method,
      path,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      headers: (init.headers ?? {}) as Record<string, string>,
    }
    calls.push(call)
    const index = routes.findLastIndex(
      (r) => r.method === method && (typeof r.path === 'string' ? r.path === path || r.path === url.pathname.replace(/^\/api\/v1/, '') : r.path.test(path)),
    )
    if (index === -1) throw new Error(`Unexpected request: ${method} ${path}`)
    const route = routes[index]
    if (route.once) routes.splice(index, 1)
    const { status = 200, body } = typeof route.reply === 'function' ? route.reply(call) : route.reply
    return new Response(status === 204 ? null : JSON.stringify(body ?? null), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', fetchMock)

  const api = {
    calls,
    on(method: Method, path: string | RegExp, reply: Reply, options: { once?: boolean } = {}) {
      routes.push({ method, path, reply, once: options.once })
      return api
    },
    get: (path: string | RegExp, body: unknown) => api.on('GET', path, { body }),
    /** Calls with this method whose path starts with the prefix. */
    sent: (method: Method, prefix: string) => calls.filter((c) => c.method === method && c.path.startsWith(prefix)),
  }
  return api
}

// --- Rendering --------------------------------------------------------------

function authValue(user: UserOut | null): AuthContextValue {
  return {
    ...(user ? { status: 'authenticated' as const, user } : { status: 'anonymous' as const, user: null }),
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(async () => {}),
    setUser: vi.fn(),
  }
}

/**
 * Renders routes inside a memory router with a fresh query cache and a fixed auth state.
 * Pass a single element to mount it at `path`.
 */
export function renderApp(
  routes: RouteObject[] | ReactElement,
  { url = '/', path = '/', user = null as UserOut | null, auth }: { url?: string; path?: string; user?: UserOut | null; auth?: AuthContextValue } = {},
) {
  // Authenticated tests get a token so api() sends Authorization like the real app
  setSession(user ? { access_token: 'token', token_type: 'bearer', user } : null)
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const list = Array.isArray(routes) ? routes : [{ path, element: routes }]
  // Pages get toasts like under the real Layout
  const withToasts = [{ element: <ToastProvider><Outlet /></ToastProvider>, children: [...list, { path: '*', element: <p>route: other</p> }] }]
  const router = createMemoryRouter(withToasts, { initialEntries: [url] })
  const value = auth ?? authValue(user)
  const result = render(
    <QueryClientProvider client={queryClient}>
      <AuthContext value={value}>
        <RouterProvider router={router} />
      </AuthContext>
    </QueryClientProvider>,
  )
  return { ...result, router, queryClient, auth: value, user: userEvent.setup() }
}

/** A page that shows where the router ended up, for redirect assertions. */
export function Landing({ name }: { name: string }) {
  return <p>landed: {name}</p>
}
