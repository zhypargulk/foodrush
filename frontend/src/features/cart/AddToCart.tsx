import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { ApiError } from '../../api/client'
import type { DishOut } from '../../api/types'
import { ErrorBanner } from '../../components/ErrorBanner'
import { useAuth } from '../auth/AuthContext'
import { useAddToCart, useCart } from './queries'
import { SwitchRestaurantDialog } from './SwitchRestaurantDialog'

type Conflict = { dish: DishOut; restaurantName: string }

/**
 * "В корзину" for every dish of one menu, plus the scenario C dialog shared by them.
 * Guests are sent to log in and come back; staff roles see no button.
 */
export function useAddToCartAction() {
  const auth = useAuth()
  const location = useLocation()
  const cart = useCart()
  const add = useAddToCart()
  const [conflict, setConflict] = useState<Conflict | null>(null)

  const submit = (dish: DishOut, replaceCart: boolean) =>
    add.mutate(
      { dish_id: dish.id, quantity: 1, replace_cart: replaceCart },
      {
        onSuccess: () => setConflict(null),
        onError: (error) => {
          if (error instanceof ApiError && error.code === 'CART_RESTAURANT_CONFLICT') {
            const current = error.details.current_restaurant as { name?: string } | undefined
            setConflict({ dish, restaurantName: current?.name ?? 'другого ресторана' })
          }
        },
      },
    )

  const actionFor = (dish: DishOut) => {
    if (auth.status === 'anonymous') {
      const next = encodeURIComponent(location.pathname)
      return (
        <Link to={`/login?next=${next}`} className="rounded-lg border border-brand-600 px-3 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50">
          В корзину
        </Link>
      )
    }
    if (auth.user?.role !== 'CUSTOMER') return null
    const inCart = cart.data?.items.find((i) => i.dish_id === dish.id)?.quantity
    const pending = add.isPending && add.variables?.dish_id === dish.id
    return (
      <div className="flex items-center gap-2">
        {inCart ? <span className="text-xs font-medium text-green-700">В корзине: {inCart}</span> : null}
        <button
          type="button"
          onClick={() => submit(dish, false)}
          disabled={pending}
          className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-wait disabled:opacity-60"
        >
          {pending ? 'Добавляем…' : 'В корзину'}
        </button>
      </div>
    )
  }

  const failed = conflict || (add.error instanceof ApiError && add.error.code === 'CART_RESTAURANT_CONFLICT') ? null : add.error
  const ui = (
    <>
      {failed ? (
        <div className="mt-6">
          <ErrorBanner error={failed} />
        </div>
      ) : null}
      <SwitchRestaurantDialog
        currentRestaurant={conflict?.restaurantName ?? null}
        pending={add.isPending}
        onCancel={() => setConflict(null)}
        onConfirm={() => conflict && submit(conflict.dish, true)}
      />
    </>
  )
  return { actionFor, ui }
}
