import type { AuthOut } from './types'

const BASE = '/api/v1'

/** Error body of every failed request (section 9.1). */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details: Record<string, unknown>
  readonly requestId: string | null

  constructor(status: number, code: string, message: string, details: Record<string, unknown> = {}, requestId: string | null = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
    this.requestId = requestId
  }

  /** details.fields from 422 VALIDATION_ERROR: {"email": "message"} */
  get fieldErrors(): Record<string, string> {
    const fields = this.details.fields
    return fields && typeof fields === 'object' ? (fields as Record<string, string>) : {}
  }
}

// The access token lives only in memory, never in localStorage (section 8.1)
let accessToken: string | null = null
type SessionListener = (session: AuthOut | null) => void
const listeners = new Set<SessionListener>()

export function setSession(session: AuthOut | null): void {
  accessToken = session?.access_token ?? null
  listeners.forEach((listener) => listener(session))
}

export function onSessionChange(listener: SessionListener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function hasAccessToken(): boolean {
  return accessToken !== null
}

async function toApiError(response: Response): Promise<ApiError> {
  try {
    const { error } = await response.json()
    return new ApiError(response.status, error.code, error.message, error.details, error.request_id)
  } catch {
    return new ApiError(response.status, 'INTERNAL_ERROR', response.statusText)
  }
}

let refreshInFlight: Promise<AuthOut | null> | null = null

async function requestRefresh(): Promise<Response> {
  return fetch(`${BASE}/auth/refresh`, { method: 'POST', credentials: 'same-origin' })
}

/**
 * Exchanges the httpOnly refresh cookie for a new access token. Concurrent callers share one
 * request. A 401 is retried once: another tab may have rotated the cookie a moment earlier.
 * Resolves to null when there is no valid session.
 */
export function refreshSession(): Promise<AuthOut | null> {
  refreshInFlight ??= (async () => {
    try {
      let response = await requestRefresh()
      if (response.status === 401) {
        await new Promise((resolve) => setTimeout(resolve, 300))
        response = await requestRefresh()
      }
      const session = response.ok ? ((await response.json()) as AuthOut) : null
      setSession(session)
      return session
    } catch {
      return null
    } finally {
      refreshInFlight = null
    }
  })()
  return refreshInFlight
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  headers?: Record<string, string>
}

/**
 * fetch wrapper: adds Authorization, refreshes once on 401 and repeats the request,
 * and turns error responses into ApiError (section 14.2).
 */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const send = () => {
    const headers: Record<string, string> = { ...options.headers }
    if (options.body !== undefined) headers['Content-Type'] = 'application/json'
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`
    return fetch(`${BASE}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: 'same-origin',
    })
  }

  let response = await send()
  if (response.status === 401 && accessToken && !path.startsWith('/auth/')) {
    if (await refreshSession()) response = await send()
  }
  if (!response.ok) throw await toApiError(response)
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}
