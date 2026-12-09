import type { ReactNode } from 'react'
import type { CartOut } from '../../api/types'
import { Money } from '../../components/Money'
import { problemText } from './problems'

/** Total and the reasons checkout is blocked; the total always comes from the server. */
export function CartSummary({ cart, children }: { cart: CartOut; children?: ReactNode }) {
  const problems = cart.problems.filter((p) => p.code !== 'CART_EMPTY')
  return (
    <aside aria-label="Итог" className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex items-baseline justify-between">
        <span className="text-stone-600">Итого</span>
        <Money minor={cart.total_minor} className="text-xl font-semibold" />
      </div>
      <p className="text-xs text-stone-500">Без доставки и налогов</p>
      {problems.length > 0 && (
        <ul role="alert" className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {problems.map((p) => (
            <li key={`${p.code}-${p.dish_id ?? ''}`}>{problemText(p, cart)}</li>
          ))}
        </ul>
      )}
      {children}
    </aside>
  )
}
