import { describe, expect, it, vi } from 'vitest'
import type { StaffOrderOut } from '../../api/types'
import { findNewOrders } from './newOrders'

const order = (id: string, status: StaffOrderOut['status'] = 'PLACED') => ({ id, status }) as StaffOrderOut

describe('findNewOrders', () => {
  it('announces nothing on the first load', () => {
    expect(findNewOrders(null, [order('a')])).toEqual([])
  })

  it('finds placed orders that were not seen before', () => {
    expect(findNewOrders(new Set(['a']), [order('a'), order('b'), order('c', 'ACCEPTED')])).toEqual(['b'])
  })
})

describe('playChime', () => {
  it('plays two tones through Web Audio', async () => {
    const { playChime } = await import('./newOrders')
    const started: number[] = []
    class FakeContext {
      currentTime = 0
      destination = {}
      createOscillator() {
        return { frequency: { value: 0 }, connect: (node: unknown) => node, start: (t: number) => started.push(t), stop: vi.fn() }
      }
      createGain() {
        return { gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: (node: unknown) => node }
      }
      close = vi.fn(async () => {})
    }
    vi.stubGlobal('AudioContext', FakeContext)
    playChime()
    expect(started).toEqual([0, 0.18])
  })

  it('stays silent when the browser has no audio', async () => {
    const { playChime } = await import('./newOrders')
    vi.stubGlobal('AudioContext', undefined)
    expect(() => playChime()).not.toThrow()
  })
})
