import { Link, useSearchParams } from 'react-router'
import type { OrderScope, OrderSummary } from '../../api/types'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Money } from '../../components/Money'
import { OrderStatusBadge } from '../../components/OrderStatusBadge'
import { formatDateTime } from '../../components/formatDate'
import { PageSpinner } from '../auth/RequireRole'
import { PAGE_SIZE, useOrders } from './queries'

const tabs: { scope: OrderScope; label: string }[] = [
  { scope: 'active', label: 'Активные' },
  { scope: 'past', label: 'Прошлые' },
]

export function OrdersPage() {
  const [params, setParams] = useSearchParams()
  const scope: OrderScope = params.get('scope') === 'past' ? 'past' : 'active'
  const page = Math.max(1, Number(params.get('page')) || 1)
  const orders = useOrders(scope, page)
  const pageCount = orders.data ? Math.max(1, Math.ceil(orders.data.total / PAGE_SIZE)) : 1

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Мои заказы</h1>

      <div role="tablist" aria-label="Заказы" className="mt-6 inline-flex rounded-lg border border-stone-200 bg-white p-1">
        {tabs.map((tab) => (
          <button
            key={tab.scope}
            type="button"
            role="tab"
            aria-selected={scope === tab.scope}
            onClick={() => setParams(tab.scope === 'active' ? {} : { scope: tab.scope })}
            className={`rounded-md px-4 py-1.5 text-sm font-medium ${scope === tab.scope ? 'bg-brand-50 text-brand-700' : 'text-stone-600 hover:text-stone-900'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="mt-6">
        {orders.isPending ? (
          <PageSpinner />
        ) : orders.isError ? (
          <ErrorBanner error={orders.error} />
        ) : orders.data.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 px-6 py-12 text-center">
            <p className="font-medium">{scope === 'active' ? 'Активных заказов нет' : 'Прошлых заказов пока нет'}</p>
            {scope === 'active' && (
              <Link to="/" className="mt-3 inline-block text-sm font-medium text-brand-700 hover:underline">
                Выбрать ресторан
              </Link>
            )}
          </div>
        ) : (
          <>
            <ul className={`space-y-3 ${orders.isPlaceholderData ? 'opacity-60' : ''}`}>
              {orders.data.items.map((order) => (
                <li key={order.id}>
                  <OrderCard order={order} />
                </li>
              ))}
            </ul>
            {pageCount > 1 && (
              <nav aria-label="Страницы" className="mt-8 flex items-center justify-center gap-4 text-sm">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setParams({ ...(scope === 'past' && { scope }), page: String(page - 1) })}
                  className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-50 disabled:opacity-40"
                >
                  Назад
                </button>
                <span className="text-stone-600">
                  {page} из {pageCount}
                </span>
                <button
                  type="button"
                  disabled={page >= pageCount}
                  onClick={() => setParams({ ...(scope === 'past' && { scope }), page: String(page + 1) })}
                  className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-50 disabled:opacity-40"
                >
                  Вперёд
                </button>
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function OrderCard({ order }: { order: OrderSummary }) {
  return (
    <Link
      to={`/orders/${order.id}`}
      className="block rounded-2xl border border-stone-200 bg-white p-5 shadow-sm transition hover:border-brand-600/40 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="font-semibold tabular-nums">{order.order_number}</span>
          <OrderStatusBadge status={order.status} />
        </div>
        <Money minor={order.total_minor} className="font-semibold" />
      </div>
      <p className="mt-2 text-sm text-stone-600">
        {order.restaurant.name} · <time dateTime={order.created_at}>{formatDateTime(order.created_at)}</time>
      </p>
      <p className="mt-1 line-clamp-1 text-sm text-stone-500">{order.items.map((i) => `${i.dish_name} × ${i.quantity}`).join(', ')}</p>
      <p className="mt-1 line-clamp-1 text-xs text-stone-500">{order.delivery_address}</p>
    </Link>
  )
}
