import type { ReactNode } from 'react'
import type { DishOut } from '../../api/types'
import { Money } from '../../components/Money'

/** Unavailable dishes never get an action; the page decides what the action is. */
export function DishRow({ dish, action }: { dish: DishOut; action?: ReactNode }) {
  return (
    <li className={`flex items-start justify-between gap-4 py-4 ${dish.is_available ? '' : 'text-stone-500'}`}>
      <div className="min-w-0">
        <h3 className={`font-medium ${dish.is_available ? 'text-stone-900' : ''}`}>{dish.name}</h3>
        {dish.description && <p className={`mt-0.5 text-sm ${dish.is_available ? 'text-stone-600' : ''}`}>{dish.description}</p>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <Money minor={dish.price_minor} className="font-medium" />
        {dish.is_available ? action : <span className="text-xs font-medium">Недоступно</span>}
      </div>
    </li>
  )
}
