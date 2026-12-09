import { describe, expect, it } from 'vitest'
import { orderPollInterval } from './status'

describe('orderPollInterval', () => {
  it('polls every 5 s while the order is moving', () => {
    for (const status of ['PLACED', 'ACCEPTED', 'PREPARING', 'READY'] as const) expect(orderPollInterval(status)).toBe(5000)
    expect(orderPollInterval(undefined)).toBe(5000)
  })

  it('stops once the status is terminal', () => {
    for (const status of ['COMPLETED', 'CANCELLED', 'REJECTED'] as const) expect(orderPollInterval(status)).toBe(false)
  })
})
