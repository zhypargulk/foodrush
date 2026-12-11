import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { ApiError } from '../../api/client'
import type { OrderOut } from '../../api/types'
import { Dialog } from '../../components/Dialog'
import { ErrorBanner } from '../../components/ErrorBanner'
import { TextAreaField } from '../../components/Field'
import { Money } from '../../components/Money'
import { OrderStatusBadge } from '../../components/OrderStatusBadge'
import { formatDateTime } from '../../components/formatDate'
import { PageSpinner } from '../auth/RequireRole'
import { OrderProgress } from './OrderProgress'
import { OrderTimeline } from './OrderTimeline'
import { useCancelOrder, useOrder } from './queries'
import { TERMINAL } from './status'

export function OrderPage() {
  const { id } = useParams<{ id: string }>()
  const order = useOrder(id!)
  const back = (
    <Link to="/orders" className="text-sm font-medium text-brand-700 hover:underline">
      ← Мои заказы
    </Link>
  )

  if (order.isPending) return <PageSpinner />
  if (order.isError) {
    const notFound = order.error instanceof ApiError && (order.error.status === 404 || order.error.status === 422)
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        {back}
        <div className="mt-6">{notFound ? <h1 className="text-2xl font-semibold tracking-tight">Заказ не найден</h1> : <ErrorBanner error={order.error} />}</div>
      </div>
    )
  }
  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      {back}
      <OrderDetails order={order.data} />
    </div>
  )
}

function OrderDetails({ order }: { order: OrderOut }) {
  const location = useLocation()
  const justPlaced = (location.state as { placed?: boolean } | null)?.placed === true
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('')
  const cancel = useCancelOrder(order.id)
  const canCancel = order.allowed_actions.includes('CANCELLED')

  const confirmCancel = () =>
    cancel.mutate(reason, {
      onSettled: () => setCancelling(false),
    })

  return (
    <>
      {justPlaced && (
        <div role="status" className="mt-4 flex animate-fade-up items-center gap-3 rounded-2xl border border-green-200 bg-green-50 px-5 py-4 text-green-900">
          <span aria-hidden className="text-2xl">
            🎉
          </span>
          <span>
            Заказ <strong>{order.order_number}</strong> оформлен и оплачен. Статус обновляется автоматически.
          </span>
        </div>
      )}

      <header className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">Заказ {order.order_number}</h1>
        <OrderStatusBadge status={order.status} />
      </header>
      <p className="mt-1 text-sm text-stone-500">
        {order.restaurant.name} · <time dateTime={order.created_at}>{formatDateTime(order.created_at)}</time>
      </p>

      <div className="mt-6">
        <OrderProgress status={order.status} />
      </div>

      <div className="mt-4 space-y-3">
        <ErrorBanner error={cancel.error} />
        {order.status_reason && (order.status === 'CANCELLED' || order.status === 'REJECTED') && (
          <p className="rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">
            {order.status === 'REJECTED' ? 'Ресторан отклонил заказ' : 'Заказ отменён'}: {order.status_reason}
          </p>
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_18rem] lg:items-start">
        <div className="space-y-6">
          <section aria-label="Состав заказа" className="rounded-2xl border border-stone-200 bg-white px-6 shadow-sm">
            <ul className="divide-y divide-stone-100">
              {order.items.map((item) => (
                <li key={item.dish_name} className="flex items-baseline justify-between gap-4 py-3 text-sm">
                  <span>
                    {item.dish_name} × {item.quantity}
                    <span className="ml-2 text-stone-500">
                      по <Money minor={item.unit_price_minor} />
                    </span>
                  </span>
                  <Money minor={item.line_total_minor} />
                </li>
              ))}
            </ul>
            <div className="flex items-baseline justify-between border-t border-stone-200 py-4">
              <span className="font-medium">Итого</span>
              <Money minor={order.total_minor} className="text-lg font-semibold" />
            </div>
          </section>

          <section className="rounded-2xl border border-stone-200 bg-white p-6 text-sm shadow-sm">
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
              <dt className="text-stone-500">Адрес</dt>
              <dd>{order.delivery_address}</dd>
              <dt className="text-stone-500">Телефон</dt>
              <dd>{order.contact_phone}</dd>
              <dt className="text-stone-500">Оплата</dt>
              <dd>Оплачено (имитация)</dd>
            </dl>
          </section>
        </div>

        <aside className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-semibold">История</h2>
          <OrderTimeline history={order.history} />
          {!TERMINAL.has(order.status) && <p className="text-xs text-stone-500">Обновляется каждые 5 секунд</p>}
          {canCancel && (
            <button
              type="button"
              onClick={() => {
                cancel.reset()
                setReason('')
                setCancelling(true)
              }}
              className="w-full rounded-lg border border-red-300 px-4 py-2 font-medium text-red-700 hover:bg-red-50"
            >
              Отменить заказ
            </button>
          )}
        </aside>
      </div>

      <Dialog open={cancelling} onClose={() => setCancelling(false)} title="Отменить заказ?">
        <div className="space-y-4">
          <p className="text-stone-600">Отменить можно, пока ресторан не принял заказ. Деньги вернутся автоматически.</p>
          <TextAreaField label="Причина (необязательно)" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setCancelling(false)} className="rounded-lg px-4 py-2.5 font-medium text-stone-600 hover:text-stone-900">
              Не отменять
            </button>
            <button
              type="button"
              onClick={confirmCancel}
              disabled={cancel.isPending}
              className="rounded-lg bg-red-600 px-4 py-2.5 font-medium text-white shadow-sm hover:bg-red-700 disabled:cursor-wait disabled:opacity-60"
            >
              {cancel.isPending ? 'Отменяем…' : 'Отменить заказ'}
            </button>
          </div>
        </div>
      </Dialog>
    </>
  )
}
