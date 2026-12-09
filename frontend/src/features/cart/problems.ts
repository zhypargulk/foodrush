import type { CartOut, CartProblem } from '../../api/types'

/** Text for one CartOut.problems entry (section 9.4). */
export function problemText(problem: CartProblem, cart: CartOut): string {
  switch (problem.code) {
    case 'CART_EMPTY':
      return 'Корзина пуста'
    case 'RESTAURANT_NOT_ACCEPTING':
      return `«${cart.restaurant?.name ?? 'Ресторан'}» сейчас не принимает заказы`
    case 'DISH_UNAVAILABLE': {
      const name = cart.items.find((i) => i.dish_id === problem.dish_id)?.name
      return name ? `«${name}» больше недоступно — удалите его из корзины` : 'Одно из блюд больше недоступно'
    }
  }
}
