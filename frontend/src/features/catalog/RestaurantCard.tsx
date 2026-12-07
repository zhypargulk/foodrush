import { Link } from 'react-router'
import type { RestaurantCard as Restaurant } from '../../api/types'
import { AcceptingBadge } from './AcceptingBadge'

export function RestaurantCard({ restaurant }: { restaurant: Restaurant }) {
  return (
    <Link
      to={`/restaurants/${restaurant.id}`}
      className={`flex h-full flex-col gap-2 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm transition hover:border-brand-600/40 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${restaurant.accepting_orders ? '' : 'opacity-75'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight text-stone-900">{restaurant.name}</h2>
        <AcceptingBadge accepting={restaurant.accepting_orders} />
      </div>
      <p className="text-sm font-medium text-brand-700">{restaurant.cuisine}</p>
      {restaurant.description && <p className="line-clamp-2 text-sm text-stone-600">{restaurant.description}</p>}
    </Link>
  )
}
