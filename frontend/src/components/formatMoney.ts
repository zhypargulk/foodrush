const whole = new Intl.NumberFormat('cs-CZ', { style: 'currency', currency: 'CZK', maximumFractionDigits: 0 })
const fractional = new Intl.NumberFormat('cs-CZ', { style: 'currency', currency: 'CZK', minimumFractionDigits: 2 })

/** Minor units → "420 Kč"; halers are shown only when present (section 6.3). */
export function formatMoney(minor: number): string {
  return minor % 100 === 0 ? whole.format(minor / 100) : fractional.format(minor / 100)
}
