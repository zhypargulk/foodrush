import { describe, expect, it } from 'vitest'
import { formatMoney, moneyInput, parseMoney } from './formatMoney'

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

describe('parseMoney', () => {
  it('reads korunas and halers in Czech and English notation', () => {
    expect(parseMoney('150')).toBe(15000)
    expect(parseMoney('149,90')).toBe(14990)
    expect(parseMoney('149.9')).toBe(14990)
    expect(parseMoney(' 1 500 ')).toBe(150000)
    expect(parseMoney('0,01')).toBe(1)
  })

  it('rejects anything that is not a price', () => {
    for (const bad of ['', 'abc', '-5', '1,234', '1.2.3', '12,', '1e3']) expect(parseMoney(bad)).toBeNull()
  })
})

describe('moneyInput', () => {
  it('round-trips with parseMoney', () => {
    expect(moneyInput(15000)).toBe('150')
    expect(moneyInput(14990)).toBe('149,90')
    for (const minor of [1, 99, 15000, 14990, 10000000]) expect(parseMoney(moneyInput(minor))).toBe(minor)
  })
})
