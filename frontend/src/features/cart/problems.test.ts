import { describe, expect, it } from 'vitest'
import type { CartOut } from '../../api/types'
import { cartCount } from './queries'
import { problemText } from './problems'

const cart: CartOut = {
  restaurant: { id: 'r1', name: 'Burger Point', can_order: false },
  items: [
    { dish_id: 'd1', name: 'Бургер', image_url: null, unit_price_minor: 15000, quantity: 2, line_total_minor: 30000, is_available: true },
    { dish_id: 'd2', name: 'Салат', image_url: null, unit_price_minor: 12000, quantity: 1, line_total_minor: 12000, is_available: false },
  ],
  total_minor: 42000,
  currency: 'CZK',
  can_checkout: false,
  problems: [],
}

describe('problemText', () => {
  it('names the restaurant and the unavailable dish', () => {
    expect(problemText({ code: 'RESTAURANT_NOT_ACCEPTING', dish_id: null }, cart)).toBe('«Burger Point» сейчас не принимает заказы')
    expect(problemText({ code: 'DISH_UNAVAILABLE', dish_id: 'd2' }, cart)).toBe('«Салат» больше недоступно — удалите его из корзины')
    expect(problemText({ code: 'CART_EMPTY', dish_id: null }, cart)).toBe('Корзина пуста')
  })

  it('survives a dish that is no longer in the cart', () => {
    expect(problemText({ code: 'DISH_UNAVAILABLE', dish_id: 'gone' }, cart)).toBe('Одно из блюд больше недоступно')
  })
})

describe('cartCount', () => {
  it('sums quantities for the header badge', () => {
    expect(cartCount(cart)).toBe(3)
    expect(cartCount(undefined)).toBe(0)
  })
})
