import type { OrderStatus } from '../../api/types'

export const TERMINAL: ReadonlySet<OrderStatus> = new Set(['COMPLETED', 'CANCELLED', 'REJECTED'])

/** Polling interval of one order page (section 13): every 5 s until the status is terminal. */
export function orderPollInterval(status: OrderStatus | undefined): number | false {
  return status && TERMINAL.has(status) ? false : 5000
}
