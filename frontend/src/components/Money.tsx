import { formatMoney } from './formatMoney'

export function Money({ minor, className }: { minor: number; className?: string }) {
  return <span className={`whitespace-nowrap tabular-nums ${className ?? ''}`}>{formatMoney(minor)}</span>
}
