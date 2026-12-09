import type { OrderStatus } from '../api/types'
import { statusLabels } from '../i18n/ru'

const colors: Record<OrderStatus, string> = {
  PLACED: 'bg-sky-50 text-sky-800 ring-sky-600/20',
  ACCEPTED: 'bg-indigo-50 text-indigo-800 ring-indigo-600/20',
  PREPARING: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  READY: 'bg-teal-50 text-teal-800 ring-teal-600/20',
  COMPLETED: 'bg-green-50 text-green-800 ring-green-600/20',
  CANCELLED: 'bg-stone-100 text-stone-600 ring-stone-500/20',
  REJECTED: 'bg-red-50 text-red-800 ring-red-600/20',
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${colors[status]}`}>
      {statusLabels[status]}
    </span>
  )
}
