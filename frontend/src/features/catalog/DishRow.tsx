import type { DishOut } from '../../api/types'
import { Money } from '../../components/Money'

/** The "В корзину" button arrives with the cart (stage 5); unavailable dishes never get one. */
export function DishRow({ dish }: { dish: DishOut }) {
  return (
    <li className={`flex items-start justify-between gap-4 py-4 ${dish.is_available ? '' : 'text-stone-400'}`}>
      <div className="min-w-0">
        <h3 className={`font-medium ${dish.is_available ? 'text-stone-900' : ''}`}>{dish.name}</h3>
        {dish.description && <p className={`mt-0.5 text-sm ${dish.is_available ? 'text-stone-600' : ''}`}>{dish.description}</p>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <Money minor={dish.price_minor} className="font-medium" />
        {!dish.is_available && <span className="text-xs font-medium">Недоступно</span>}
      </div>
    </li>
  )
}
