import { Link } from 'react-router'
import type { CartOut } from '../../api/types'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Money } from '../../components/Money'
import { Photo } from '../../components/Photo'
import { QuantityStepper } from '../../components/QuantityStepper'
import { PageSpinner } from '../auth/RequireRole'
import { CartSummary } from './CartSummary'
import { useCart, useClearCart, useRemoveFromCart, useSetQuantity } from './queries'

export function CartPage() {
  const cart = useCart()

  if (cart.isPending) return <PageSpinner />
  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Корзина</h1>
      <div className="mt-6">{cart.isError ? <ErrorBanner error={cart.error} /> : <CartContents cart={cart.data} />}</div>
    </div>
  )
}

function CartContents({ cart }: { cart: CartOut }) {
  const setQuantity = useSetQuantity()
  const remove = useRemoveFromCart()
  const clear = useClearCart()

  if (cart.items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-stone-300 px-6 py-12 text-center">
        <p className="font-medium">Корзина пуста</p>
        <Link to="/" className="mt-3 inline-block text-sm font-medium text-brand-700 hover:underline">
          Выбрать ресторан
        </Link>
      </div>
    )
  }

  const busy = (dishId: string) =>
    (setQuantity.isPending && setQuantity.variables?.dishId === dishId) || (remove.isPending && remove.variables === dishId)

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem] lg:items-start">
      <section aria-label="Позиции" className="space-y-4">
        <ErrorBanner error={setQuantity.error ?? remove.error ?? clear.error} />
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-stone-600">
            Ресторан:{' '}
            {cart.restaurant && (
              <Link to={`/restaurants/${cart.restaurant.id}`} className="font-medium text-brand-700 hover:underline">
                {cart.restaurant.name}
              </Link>
            )}
          </p>
          <button
            type="button"
            onClick={() => clear.mutate()}
            disabled={clear.isPending}
            className="text-sm font-medium text-stone-500 hover:text-red-700 disabled:opacity-50"
          >
            Очистить корзину
          </button>
        </div>
        <ul className="divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white px-5 shadow-sm">
          {cart.items.map((item) => (
            <li key={item.dish_id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4">
              <Photo src={item.image_url} alt="" hint={item.name} className={`size-16 shrink-0 rounded-xl ${item.is_available ? '' : 'grayscale'}`} />
              <div className="min-w-0 flex-1">
                <p className={`font-medium ${item.is_available ? '' : 'text-stone-500 line-through'}`}>{item.name}</p>
                {item.is_available ? (
                  <p className="text-sm text-stone-500">
                    <Money minor={item.unit_price_minor} /> за шт.
                  </p>
                ) : (
                  <p className="text-sm font-medium text-red-700">Больше недоступно — удалите из корзины</p>
                )}
              </div>
              <QuantityStepper
                label={`Количество: ${item.name}`}
                value={item.quantity}
                disabled={!item.is_available || busy(item.dish_id)}
                onChange={(quantity) => setQuantity.mutate({ dishId: item.dish_id, quantity })}
              />
              <Money minor={item.line_total_minor} className="w-24 text-right font-medium" />
              <button
                type="button"
                onClick={() => remove.mutate(item.dish_id)}
                disabled={busy(item.dish_id)}
                aria-label={`Удалить ${item.name}`}
                className="rounded-md px-2 py-1 text-sm font-medium text-stone-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
              >
                Удалить
              </button>
            </li>
          ))}
        </ul>
      </section>
      <CartSummary cart={cart}>
        {cart.can_checkout ? (
          <Link
            to="/checkout"
            className="block w-full rounded-lg bg-brand-600 px-4 py-2.5 text-center font-medium text-white shadow-sm hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          >
            Оформить заказ
          </Link>
        ) : (
          <button type="button" disabled className="w-full cursor-not-allowed rounded-lg bg-brand-600 px-4 py-2.5 font-medium text-white opacity-50">
            Оформить заказ
          </button>
        )}
      </CartSummary>
    </div>
  )
}
