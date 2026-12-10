import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { cart } from '../../test/fixtures'
import { CartSummary } from './CartSummary'
import { SwitchRestaurantDialog } from './SwitchRestaurantDialog'

describe('CartSummary', () => {
  it('shows the server total and no problems for a good cart', () => {
    render(<CartSummary cart={cart()} />)
    expect(screen.getByRole('complementary', { name: 'Итог' })).toHaveTextContent(/420\sKč/)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('lists every reason checkout is blocked', () => {
    const blocked = cart({
      restaurant: { id: 'r-burger', name: 'Burger Point', can_order: false },
      can_checkout: false,
      problems: [
        { code: 'RESTAURANT_NOT_ACCEPTING', dish_id: null },
        { code: 'DISH_UNAVAILABLE', dish_id: 'd-salad' },
      ],
    })
    render(<CartSummary cart={blocked}>кнопка</CartSummary>)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('«Burger Point» сейчас не принимает заказы')
    expect(alert).toHaveTextContent('«Салат» больше недоступно')
    expect(screen.getByText('кнопка')).toBeInTheDocument()
  })

  it('does not repeat "cart is empty" as a problem', () => {
    render(<CartSummary cart={cart({ items: [], total_minor: 0, problems: [{ code: 'CART_EMPTY', dish_id: null }] })} />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('SwitchRestaurantDialog', () => {
  it('is closed without a conflicting restaurant', () => {
    render(<SwitchRestaurantDialog currentRestaurant={null} onConfirm={vi.fn()} onCancel={vi.fn()} pending={false} />)
    expect(screen.queryByText(/Очистить корзину/)).not.toBeInTheDocument()
  })

  it('names the current restaurant and offers both answers (scenario C)', async () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(<SwitchRestaurantDialog currentRestaurant="Burger Point" onConfirm={onConfirm} onCancel={onCancel} pending={false} />)
    expect(screen.getByRole('dialog', { name: 'Начать новую корзину?' })).toHaveTextContent('Очистить корзину из «Burger Point»')
    await userEvent.click(screen.getByRole('button', { name: 'Нет, оставить' }))
    expect(onCancel).toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Да, очистить и добавить' }))
    expect(onConfirm).toHaveBeenCalled()
  })

  it('blocks a double confirmation while the request runs', () => {
    render(<SwitchRestaurantDialog currentRestaurant="Burger Point" onConfirm={vi.fn()} onCancel={vi.fn()} pending />)
    expect(screen.getByRole('button', { name: 'Добавляем…' })).toBeDisabled()
  })
})
