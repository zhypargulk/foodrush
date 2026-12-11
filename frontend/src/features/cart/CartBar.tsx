import { Link } from 'react-router'
import { Money } from '../../components/Money'
import { cartCount, useCart } from './queries'

/** Floating "go to cart" bar on a menu, shown while the cart holds dishes from this restaurant. */
export function CartBar({ restaurantId }: { restaurantId: string }) {
  const cart = useCart()
  const count = cartCount(cart.data)
  if (!cart.data || count === 0 || cart.data.restaurant?.id !== restaurantId) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-4">
      <Link
        to="/cart"
        className="pointer-events-auto flex w-full max-w-md animate-slide-in items-center gap-3 rounded-2xl bg-brand-600 px-5 py-3.5 text-white shadow-2xl transition hover:-translate-y-0.5 hover:bg-brand-700"
      >
        <span key={count} className="grid size-8 animate-pop place-items-center rounded-full bg-white/20 text-sm font-bold tabular-nums">
          {count}
        </span>
        <span className="flex-1 font-semibold">Перейти в корзину</span>
        <Money minor={cart.data.total_minor} className="font-bold" />
      </Link>
    </div>
  )
}
