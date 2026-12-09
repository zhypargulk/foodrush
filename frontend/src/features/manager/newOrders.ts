import type { StaffOrderOut } from '../../api/types'

/**
 * Ids of PLACED orders that were not on the board at the previous poll.
 * The first load (previous = null) announces nothing.
 */
export function findNewOrders(previous: ReadonlySet<string> | null, orders: StaffOrderOut[]): string[] {
  if (previous === null) return []
  return orders.filter((o) => o.status === 'PLACED' && !previous.has(o.id)).map((o) => o.id)
}

/** A short two-tone chime via Web Audio; silently does nothing if the browser blocks sound. */
export function playChime(): void {
  try {
    const context = new AudioContext()
    ;[880, 1320].forEach((frequency, i) => {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      const start = context.currentTime + i * 0.18
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.15, start)
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3)
      oscillator.connect(gain).connect(context.destination)
      oscillator.start(start)
      oscillator.stop(start + 0.3)
    })
    setTimeout(() => void context.close(), 1000)
  } catch {
    // no audio available
  }
}
