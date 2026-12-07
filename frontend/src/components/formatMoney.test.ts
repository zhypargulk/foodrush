import { describe, expect, it } from 'vitest'
import { formatMoney } from './formatMoney'

// Intl uses non-breaking spaces; compare with plain ones
const plain = (minor: number) => formatMoney(minor).replace(/\s/g, ' ')

describe('formatMoney', () => {
  it('formats whole korunas without decimals', () => {
    expect(plain(42000)).toBe('420 Kč')
    expect(plain(15000)).toBe('150 Kč')
  })

  it('groups thousands', () => {
    expect(plain(10000000)).toBe('100 000 Kč')
  })

  it('shows halers when present', () => {
    expect(plain(1250)).toBe('12,50 Kč')
    expect(plain(1)).toBe('0,01 Kč')
  })
})
