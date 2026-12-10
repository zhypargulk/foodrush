import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api, hasAccessToken, onSessionChange, refreshSession, setSession } from './client'
import type { AuthOut } from './types'

const user = {
  id: 'u1',
  email: 'anna@example.com',
  full_name: 'Анна',
  role: 'CUSTOMER',
  phone: null,
  default_address: null,
  restaurant: null,
  created_at: '2026-12-04T00:00:00Z',
} satisfies AuthOut['user']

const session = (token: string): AuthOut => ({ access_token: token, token_type: 'bearer', user })

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const apiError = (status: number, code: string) =>
  json(status, { error: { code, message: code, details: {}, request_id: 'r1' } })

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  setSession(null)
})

afterEach(() => {
  fetchMock.mockReset()
  vi.useRealTimers()
})

const authHeader = (call: number) => (fetchMock.mock.calls[call][1]!.headers as Record<string, string>).Authorization

describe('api', () => {
  it('sends the access token and parses JSON', async () => {
    setSession(session('t1'))
    fetchMock.mockResolvedValueOnce(json(200, { ok: true }))

    await expect(api('/me')).resolves.toEqual({ ok: true })
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/me')
    expect(authHeader(0)).toBe('Bearer t1')
  })

  it('turns the error body into ApiError with field errors', async () => {
    fetchMock.mockResolvedValueOnce(
      json(422, {
        error: { code: 'VALIDATION_ERROR', message: 'bad', details: { fields: { email: 'Некорректный email' } }, request_id: 'r9' },
      }),
    )

    const error = await api('/auth/register', { method: 'POST', body: {} }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 422, code: 'VALIDATION_ERROR', requestId: 'r9' })
    expect((error as ApiError).fieldErrors).toEqual({ email: 'Некорректный email' })
  })

  it('refreshes once on 401 and repeats the request with the new token', async () => {
    setSession(session('expired'))
    fetchMock
      .mockResolvedValueOnce(apiError(401, 'UNAUTHENTICATED'))
      .mockResolvedValueOnce(json(200, session('fresh')))
      .mockResolvedValueOnce(json(200, { ok: true }))

    await expect(api('/me')).resolves.toEqual({ ok: true })
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/auth/refresh')
    expect(authHeader(2)).toBe('Bearer fresh')
  })

  it('logs out when the refresh fails', async () => {
    vi.useFakeTimers()
    setSession(session('expired'))
    const listener = vi.fn()
    onSessionChange(listener)
    fetchMock
      .mockResolvedValueOnce(apiError(401, 'UNAUTHENTICATED'))
      .mockResolvedValueOnce(apiError(401, 'INVALID_REFRESH'))
      .mockResolvedValueOnce(apiError(401, 'INVALID_REFRESH'))

    const result = api('/me').catch((e: unknown) => e)
    await vi.runAllTimersAsync()

    expect(await result).toMatchObject({ code: 'UNAUTHENTICATED' })
    expect(hasAccessToken()).toBe(false)
    expect(listener).toHaveBeenLastCalledWith(null)
  })

  it('does not try to refresh for /auth/* requests', async () => {
    setSession(session('t1'))
    fetchMock.mockResolvedValueOnce(apiError(401, 'INVALID_CREDENTIALS'))

    await expect(api('/auth/login', { method: 'POST', body: {} })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('refreshSession', () => {
  it('shares one request between concurrent callers', async () => {
    fetchMock.mockResolvedValueOnce(json(200, session('t2')))

    const [a, b] = await Promise.all([refreshSession(), refreshSession()])
    expect(a?.access_token).toBe('t2')
    expect(b).toBe(a)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('retries once when another tab rotated the cookie first', async () => {
    vi.useFakeTimers()
    fetchMock.mockResolvedValueOnce(apiError(401, 'INVALID_REFRESH')).mockResolvedValueOnce(json(200, session('t3')))

    const result = refreshSession()
    await vi.runAllTimersAsync()

    expect((await result)?.access_token).toBe('t3')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('edge cases', () => {
  it('turns a non-JSON error (e.g. a proxy page) into INTERNAL_ERROR', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>Bad Gateway</html>', { status: 502, statusText: 'Bad Gateway' }))
    const error = await api('/restaurants').catch((e: unknown) => e)
    expect(error).toMatchObject({ status: 502, code: 'INTERNAL_ERROR', message: 'Bad Gateway' })
    expect((error as ApiError).fieldErrors).toEqual({})
  })

  it('returns undefined for 204 No Content', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await expect(api('/cart', { method: 'DELETE' })).resolves.toBeUndefined()
  })

  it('treats a network failure during refresh as "no session"', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(refreshSession()).resolves.toBeNull()
  })

  it('sends JSON bodies with a content type', async () => {
    fetchMock.mockResolvedValueOnce(json(200, {}))
    await api('/cart/items', { method: 'POST', body: { dish_id: 'd' }, headers: { 'Idempotency-Key': 'k' } })
    const init = fetchMock.mock.calls[0][1]!
    expect(init.body).toBe('{"dish_id":"d"}')
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json', 'Idempotency-Key': 'k' })
  })
})
