import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { staffOrder } from '../../test/fixtures'
import { OrderActions } from './OrderActions'

describe('OrderActions', () => {
  it('shows only the allowed transitions', () => {
    render(<OrderActions order={staffOrder({ status: 'ACCEPTED', allowed_actions: ['PREPARING'] })} pending={false} onChange={vi.fn()} />)
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Начать готовить'])
  })

  it('renders nothing for a finished order', () => {
    const { container } = render(<OrderActions order={staffOrder({ status: 'COMPLETED', allowed_actions: [] })} pending={false} onChange={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('accepts in one click', async () => {
    const onChange = vi.fn()
    render(<OrderActions order={staffOrder()} pending={false} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Принять' }))
    expect(onChange).toHaveBeenCalledWith('ACCEPTED')
  })

  it('asks before rejecting and passes the reason', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<OrderActions order={staffOrder()} pending={false} onChange={onChange} />)

    await user.click(screen.getByRole('button', { name: 'Отклонить' }))
    const dialog = screen.getByRole('dialog', { name: 'Отклонить заказ FR-000001?' })
    await user.click(within(dialog).getByRole('button', { name: 'Не отклонять' }))
    expect(onChange).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Отклонить' }))
    await user.type(screen.getByLabelText('Причина (необязательно)'), '  Нет говядины ')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Отклонить' }))
    expect(onChange).toHaveBeenCalledWith('REJECTED', 'Нет говядины')
  })

  it('sends no reason when the field is left empty', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<OrderActions order={staffOrder()} pending={false} onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Отклонить' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Отклонить' }))
    expect(onChange).toHaveBeenCalledWith('REJECTED', undefined)
  })

  it('disables the buttons while a change is in flight', () => {
    render(<OrderActions order={staffOrder()} pending onChange={vi.fn()} />)
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled()
  })
})
