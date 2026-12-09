import { Link, useParams } from 'react-router'
import { ApiError } from '../../api/client'
import { ErrorBanner } from '../../components/ErrorBanner'
import { useAddToCartAction } from '../cart/AddToCart'
import { AcceptingBadge } from './AcceptingBadge'
import { DishRow } from './DishRow'
import { useRestaurant } from './queries'

export function RestaurantPage() {
  const { id } = useParams<{ id: string }>()
  const restaurant = useRestaurant(id!)
  const addToCart = useAddToCartAction()

  const back = (
    <Link to="/" className="text-sm font-medium text-brand-700 hover:underline">
      ← Все рестораны
    </Link>
  )

  if (restaurant.isPending) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        {back}
        <p className="mt-6 text-stone-500">Загружаем меню…</p>
      </div>
    )
  }

  if (restaurant.isError) {
    const notFound = restaurant.error instanceof ApiError && (restaurant.error.status === 404 || restaurant.error.status === 422)
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        {back}
        <div className="mt-6">
          {notFound ? <h1 className="text-2xl font-semibold tracking-tight">Ресторан не найден</h1> : <ErrorBanner error={restaurant.error} />}
        </div>
      </div>
    )
  }

  const { name, cuisine, description, accepting_orders, menu } = restaurant.data

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      {back}
      <header className="mt-4 space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{name}</h1>
          <AcceptingBadge accepting={accepting_orders} />
        </div>
        <p className="text-sm font-medium text-brand-700">{cuisine}</p>
        {description && <p className="text-stone-600">{description}</p>}
      </header>

      {!accepting_orders && (
        <div role="status" className="mt-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Ресторан сейчас не принимает заказы. Меню можно посмотреть, но заказать пока нельзя.
        </div>
      )}

      {addToCart.ui}

      <section aria-labelledby="menu-heading" className="mt-8 rounded-2xl border border-stone-200 bg-white px-5 shadow-sm">
        <h2 id="menu-heading" className="sr-only">
          Меню
        </h2>
        {menu.length === 0 ? (
          <p className="py-8 text-center text-stone-500">Меню пока пустое</p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {menu.map((dish) => (
              <DishRow key={dish.id} dish={dish} action={accepting_orders ? addToCart.actionFor(dish) : null} />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
