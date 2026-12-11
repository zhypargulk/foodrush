import { Link } from 'react-router'
import type { RestaurantCard as Restaurant } from '../../api/types'
import { Photo } from '../../components/Photo'
import { AcceptingBadge } from './AcceptingBadge'

export function RestaurantCard({ restaurant }: { restaurant: Restaurant }) {
  return (
    <Link
      to={`/restaurants/${restaurant.id}`}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm transition duration-300 hover:-translate-y-1 hover:border-brand-200 hover:shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
    >
      <div className="relative aspect-[16/10] overflow-hidden">
        <Photo
          src={restaurant.image_url}
          alt=""
          hint={`${restaurant.name} ${restaurant.cuisine}`}
          className={`size-full transition duration-500 group-hover:scale-105 ${restaurant.accepting_orders ? '' : 'grayscale-[60%]'}`}
        />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
        <div className="absolute top-3 left-3">
          <AcceptingBadge accepting={restaurant.accepting_orders} />
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-bold tracking-tight text-stone-900 transition-colors group-hover:text-brand-700">{restaurant.name}</h2>
          <span aria-hidden className="text-stone-500 transition-transform group-hover:translate-x-1">
            →
          </span>
        </div>
        <p className="text-sm font-semibold text-brand-700">{restaurant.cuisine}</p>
        {restaurant.description && <p className="line-clamp-2 text-sm text-stone-600">{restaurant.description}</p>}
      </div>
    </Link>
  )
}
