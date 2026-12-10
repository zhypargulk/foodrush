import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { applyServerErrors } from './applyServerErrors'

describe('applyServerErrors', () => {
  it('attaches 422 field messages to known form fields only', () => {
    const setError = vi.fn()
    const error = new ApiError(422, 'VALIDATION_ERROR', 'x', { fields: { email: 'Плохой email', role: 'Нельзя' } })
    expect(applyServerErrors(error, setError, ['email'])).toBe(true)
    expect(setError).toHaveBeenCalledExactlyOnceWith('email', { message: 'Плохой email' })
  })

  it('reports false when nothing could be attached', () => {
    const setError = vi.fn()
    expect(applyServerErrors(new ApiError(409, 'EMAIL_TAKEN', 'x'), setError, ['email'])).toBe(false)
    expect(applyServerErrors(new TypeError('offline'), setError, ['email'])).toBe(false)
    expect(setError).not.toHaveBeenCalled()
  })
})
