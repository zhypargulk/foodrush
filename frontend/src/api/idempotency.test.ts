import { afterEach, describe, expect, it, vi } from 'vitest'
import { newIdempotencyKey } from './idempotency'

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

afterEach(() => vi.unstubAllGlobals())

describe('newIdempotencyKey', () => {
  it('returns a fresh UUID v4 each time', () => {
    const a = newIdempotencyKey()
    expect(a).toMatch(UUID_V4)
    expect(newIdempotencyKey()).not.toBe(a)
  })

  it('falls back to getRandomValues outside secure contexts', () => {
    const real = globalThis.crypto
    vi.stubGlobal('crypto', { getRandomValues: real.getRandomValues.bind(real) })
    expect(newIdempotencyKey()).toMatch(UUID_V4)
  })
})
