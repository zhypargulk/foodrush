import { describe, expect, it } from 'vitest'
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
