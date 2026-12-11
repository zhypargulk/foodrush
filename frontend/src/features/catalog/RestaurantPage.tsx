import { Link, useParams } from 'react-router'
import { ApiError } from '../../api/client'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Photo } from '../../components/Photo'
import { Skeleton } from '../../components/Skeleton'
import { useAddToCartAction } from '../cart/AddToCart'
import { CartBar } from '../cart/CartBar'
import { AcceptingBadge } from './AcceptingBadge'
import { DishCard } from './DishCard'
import { useRestaurant } from './queries'

const back = (
  <Link to="/" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
    ← Все рестораны
  </Link>
)

function dishesWord(n: number): string {
  const tens = n % 100
  if (tens >= 11 && tens <= 14) return 'блюд'
  if (n % 10 === 1) return 'блюдо'
  if (n % 10 >= 2 && n % 10 <= 4) return 'блюда'
  return 'блюд'
}

export function RestaurantPage() {
  const { id } = useParams<{ id: string }>()
  const restaurant = useRestaurant(id!)
  const addToCart = useAddToCartAction()

  if (restaurant.isPending) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8" role="status" aria-label="Загружаем меню">
        {back}
        <Skeleton className="mt-4 h-56 rounded-3xl sm:h-72" />
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-32 rounded-2xl" />
          ))}
        </div>
      </div>
    )
  }

  if (restaurant.isError) {
    const notFound = restaurant.error instanceof ApiError && (restaurant.error.status === 404 || restaurant.error.status === 422)
    return (
      <div className="mx-auto max-w-5xl px-4 py-8">
        {back}
        <div className="mt-6">
          {notFound ? (
            <div className="rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-16 text-center">
              <p aria-hidden className="text-5xl">
                🤷
              </p>
              <h1 className="mt-3 text-2xl font-bold tracking-tight">Ресторан не найден</h1>
            </div>
          ) : (
            <ErrorBanner error={restaurant.error} />
          )}
        </div>
      </div>
    )
  }

  const { name, cuisine, description, accepting_orders, image_url, menu } = restaurant.data
  const available = menu.filter((d) => d.is_available).length

  return (
    <div className="mx-auto max-w-5xl px-4 pt-6 pb-28">
      {back}
      <header className="relative mt-4 h-56 overflow-hidden rounded-3xl shadow-lg sm:h-72">
        <Photo src={image_url} alt="" hint={`${name} ${cuisine}`} className="absolute inset-0 size-full" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 space-y-2 p-6 text-white sm:p-8">
          <AcceptingBadge accepting={accepting_orders} />
          <h1 className="text-3xl font-extrabold tracking-tight drop-shadow sm:text-4xl">{name}</h1>
          <p className="text-sm font-medium text-orange-100">
            {cuisine} · {available} {dishesWord(available)} в меню
          </p>
          {description && <p className="max-w-2xl text-sm text-stone-100">{description}</p>}
        </div>
      </header>

      {!accepting_orders && (
        <div role="status" className="mt-6 flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
          <span aria-hidden className="text-2xl">
            🌙
          </span>
          Ресторан сейчас не принимает заказы. Меню можно посмотреть, но заказать пока нельзя.
        </div>
      )}

      {addToCart.ui}

      <section aria-labelledby="menu-heading" className="mt-8">
        <h2 id="menu-heading" className="mb-4 text-xl font-bold tracking-tight">
          Меню
        </h2>
        {menu.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-stone-300 bg-white py-12 text-center text-stone-500">Меню пока пустое</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {menu.map((dish) => (
              <DishCard key={dish.id} dish={dish} action={accepting_orders ? addToCart.actionFor(dish) : null} />
            ))}
          </ul>
        )}
      </section>

      <CartBar restaurantId={restaurant.data.id} />
    </div>
  )
}
