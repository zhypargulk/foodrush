import { useState } from 'react'
import type { OrderStatus, StaffOrderOut } from '../../api/types'
import { Dialog } from '../../components/Dialog'
import { TextAreaField } from '../../components/Field'

const labels: Partial<Record<OrderStatus, string>> = {
  ACCEPTED: 'Принять',
  PREPARING: 'Начать готовить',
  READY: 'Готов к выдаче',
  COMPLETED: 'Выполнен',
  REJECTED: 'Отклонить',
}

/** Buttons only for allowed_actions; rejecting asks for confirmation and a reason (14.3). */
export function OrderActions({
  order,
  pending,
  onChange,
}: {
  order: StaffOrderOut
  pending: boolean
  onChange: (status: OrderStatus, reason?: string) => void
}) {
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  if (order.allowed_actions.length === 0) return null

  return (
    <div className="flex flex-wrap gap-2">
      {order.allowed_actions.map((status) =>
        status === 'REJECTED' ? (
          <button
            key={status}
            type="button"
            disabled={pending}
            onClick={() => {
              setReason('')
              setRejecting(true)
            }}
            className="rounded-lg border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
          >
            {labels[status]}
          </button>
        ) : (
          <button
            key={status}
            type="button"
            disabled={pending}
            onClick={() => onChange(status)}
            className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-wait disabled:opacity-60"
          >
            {labels[status] ?? status}
          </button>
        ),
      )}
      <Dialog open={rejecting} onClose={() => setRejecting(false)} title={`Отклонить заказ ${order.order_number}?`}>
        <div className="space-y-4">
          <p className="text-stone-600">Клиент увидит, что заказ отклонён, и причину, если вы её укажете.</p>
          <TextAreaField label="Причина (необязательно)" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setRejecting(false)} className="rounded-lg px-4 py-2.5 font-medium text-stone-600 hover:text-stone-900">
              Не отклонять
            </button>
            <button
              type="button"
              onClick={() => {
                setRejecting(false)
                onChange('REJECTED', reason.trim() || undefined)
              }}
              className="rounded-lg bg-red-600 px-4 py-2.5 font-medium text-white shadow-sm hover:bg-red-700"
            >
              Отклонить
            </button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
