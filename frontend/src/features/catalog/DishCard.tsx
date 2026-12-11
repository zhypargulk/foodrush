import type { ReactNode } from 'react'
import type { DishOut } from '../../api/types'
import { Money } from '../../components/Money'
import { Photo } from '../../components/Photo'

/** A menu card. Unavailable dishes never get an action; the page decides what the action is. */
export function DishCard({ dish, action }: { dish: DishOut; action?: ReactNode }) {
  return (
    <li
      className={`group flex overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm transition duration-300 ${
        dish.is_available ? 'hover:-translate-y-0.5 hover:shadow-lg' : 'opacity-75'
      }`}
    >
      <div className="relative w-32 shrink-0 overflow-hidden sm:w-40">
        <Photo
          src={dish.image_url}
          alt=""
          hint={dish.name}
          className={`size-full min-h-32 transition duration-500 group-hover:scale-105 ${dish.is_available ? '' : 'grayscale'}`}
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1 p-4">
        <h3 className={`font-semibold ${dish.is_available ? 'text-stone-900' : 'text-stone-500'}`}>{dish.name}</h3>
        {dish.description && <p className="line-clamp-2 text-sm text-stone-600">{dish.description}</p>}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
          <Money minor={dish.price_minor} className="text-lg font-bold text-stone-900" />
          {dish.is_available ? action : <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-semibold text-stone-600">Недоступно</span>}
        </div>
      </div>
    </li>
  )
}
