import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import type { OrderScope, OrderStatus, StaffOrderOut } from '../../api/types'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Money } from '../../components/Money'
import { OrderStatusBadge } from '../../components/OrderStatusBadge'
import { formatDateTime, formatTime } from '../../components/formatDate'
import { PageSpinner } from '../auth/RequireRole'
import { OrderActions } from './OrderActions'
import { findNewOrders, playChime } from './newOrders'
import { useBoard, useChangeStatus } from './queries'

const columns: { status: OrderStatus; title: string }[] = [
  { status: 'PLACED', title: 'Новые' },
  { status: 'ACCEPTED', title: 'Приняты' },
  { status: 'PREPARING', title: 'Готовятся' },
  { status: 'READY', title: 'Готовы' },
]

const HIGHLIGHT_MS = 15_000

export function OrdersBoardPage() {
  const [params, setParams] = useSearchParams()
  const scope: OrderScope = params.get('scope') === 'past' ? 'past' : 'active'

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Заказы</h1>
        <div role="tablist" aria-label="Заказы" className="inline-flex rounded-lg border border-stone-200 bg-white p-1">
          {(['active', 'past'] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={scope === s}
              onClick={() => setParams(s === 'active' ? {} : { scope: s })}
              className={`rounded-md px-4 py-1.5 text-sm font-medium ${scope === s ? 'bg-brand-50 text-brand-700' : 'text-stone-600 hover:text-stone-900'}`}
            >
              {s === 'active' ? 'В работе' : 'Архив'}
            </button>
          ))}
        </div>
      </div>
      <div role="tabpanel" className="mt-6">
        {scope === 'active' ? <ActiveBoard /> : <Archive />}
      </div>
    </div>
  )
}

function ActiveBoard() {
  const board = useBoard('active')
  const change = useChangeStatus()
  const seen = useRef<Set<string> | null>(null)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const [announcement, setAnnouncement] = useState('')
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  // Highlight and chime for orders that arrived since the previous poll (10.3, step 1)
  useEffect(() => {
    const orders = board.data?.items
    if (!orders) return
    const added = findNewOrders(seen.current, orders)
    seen.current = new Set(orders.map((o) => o.id))
    if (added.length === 0) return
    playChime()
    const numbers = orders.filter((o) => added.includes(o.id)).map((o) => o.order_number)
    setAnnouncement(`Новый заказ: ${numbers.join(', ')}`)
    setFresh((prev) => new Set([...prev, ...added]))
    timers.current.push(setTimeout(() => setFresh((prev) => new Set([...prev].filter((id) => !added.includes(id)))), HIGHLIGHT_MS))
  }, [board.data])

  // Each batch keeps its own timer; a later poll must not cut an earlier highlight short
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  if (board.isPending) return <PageSpinner />
  if (board.isError) return <ErrorBanner error={board.error} />

  const orders = board.data.items
  return (
    <>
      <p aria-live="assertive" className="sr-only">
        {announcement}
      </p>
      <div className="mb-4 space-y-2">
        <ErrorBanner error={change.error} />
        <p className="text-xs text-stone-500">Обновляется каждые 5 секунд. Старые заказы — сверху.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {columns.map((column) => {
          const inColumn = orders.filter((o) => o.status === column.status)
          return (
            <section key={column.status} aria-labelledby={`col-${column.status}`} className="rounded-2xl bg-stone-100 p-3">
              <h2 id={`col-${column.status}`} className="mb-3 flex items-center justify-between px-1 font-semibold">
                {column.title}
                <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-stone-600 tabular-nums">{inColumn.length}</span>
              </h2>
              {inColumn.length === 0 ? (
                <p className="px-1 py-6 text-center text-sm text-stone-500">Пусто</p>
              ) : (
                <ul className="space-y-3">
                  {inColumn.map((order) => (
                    <li key={order.id}>
                      <OrderCard
                        order={order}
                        highlighted={fresh.has(order.id)}
                        pending={change.isPending && change.variables?.order.id === order.id}
                        onChange={(status, reason) => change.mutate({ order, body: { status, reason } })}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )
        })}
      </div>
    </>
  )
}

function OrderCard({
  order,
  highlighted,
  pending,
  onChange,
}: {
  order: StaffOrderOut
  highlighted: boolean
  pending: boolean
  onChange: (status: OrderStatus, reason?: string) => void
}) {
  return (
    <article
      aria-label={`Заказ ${order.order_number}`}
      className={`space-y-3 rounded-xl border bg-white p-4 shadow-sm transition ${highlighted ? 'border-brand-600 ring-2 ring-brand-600/30' : 'border-stone-200'}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold tabular-nums">{order.order_number}</span>
        <time dateTime={order.created_at} className="text-sm text-stone-500">
          {formatTime(order.created_at)}
        </time>
      </div>
      {highlighted && <p className="text-xs font-semibold text-brand-700">Новый заказ</p>}
      <ul className="space-y-0.5 text-sm">
        {order.items.map((item) => (
          <li key={item.dish_name} className="flex justify-between gap-2">
            <span>
              {item.dish_name} <span className="text-stone-500">× {item.quantity}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="flex items-baseline justify-between border-t border-stone-100 pt-2 text-sm">
        <span className="text-stone-500">Итого</span>
        <Money minor={order.total_minor} className="font-semibold" />
      </div>
      <div className="text-xs text-stone-600">
        <p className="font-medium text-stone-800">{order.customer_name}</p>
        <p>{order.contact_phone}</p>
        <p>{order.delivery_address}</p>
      </div>
      <OrderActions order={order} pending={pending} onChange={onChange} />
    </article>
  )
}

function Archive() {
  const board = useBoard('past')
  if (board.isPending) return <PageSpinner />
  if (board.isError) return <ErrorBanner error={board.error} />
  if (board.data.items.length === 0) {
    return <p className="rounded-2xl border border-dashed border-stone-300 px-6 py-12 text-center text-stone-500">Завершённых заказов пока нет</p>
  }
  return (
    <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-stone-200 text-stone-500">
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">
              Заказ
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Время
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Клиент
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Статус
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium">
              Итого
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {board.data.items.map((order) => (
            <tr key={order.id}>
              <td className="px-4 py-3 font-medium tabular-nums">{order.order_number}</td>
              <td className="px-4 py-3 whitespace-nowrap text-stone-600">{formatDateTime(order.created_at)}</td>
              <td className="px-4 py-3">{order.customer_name}</td>
              <td className="px-4 py-3">
                <OrderStatusBadge status={order.status} />
                {order.status_reason && <p className="mt-1 text-xs text-stone-500">{order.status_reason}</p>}
              </td>
              <td className="px-4 py-3 text-right">
                <Money minor={order.total_minor} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
