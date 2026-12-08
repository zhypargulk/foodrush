const whole = new Intl.NumberFormat('cs-CZ', { style: 'currency', currency: 'CZK', maximumFractionDigits: 0 })
const fractional = new Intl.NumberFormat('cs-CZ', { style: 'currency', currency: 'CZK', minimumFractionDigits: 2 })

/** Minor units → "420 Kč"; halers are shown only when present (section 6.3). */
export function formatMoney(minor: number): string {
  return minor % 100 === 0 ? whole.format(minor / 100) : fractional.format(minor / 100)
}

/** "150", "149,90", "1 500.5" → minor units; null when the text is not a price. */
export function parseMoney(input: string): number | null {
  const normalized = input.replace(/\s/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null
  const [whole, fraction = ''] = normalized.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}

/** Minor units → text for a price input: 15000 → "150", 14990 → "149,90". */
export function moneyInput(minor: number): string {
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2).replace('.', ',')
}
