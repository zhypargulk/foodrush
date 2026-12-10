import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import { Dialog } from './Dialog'
import { ErrorBanner } from './ErrorBanner'
import { Field, SubmitButton, TextAreaField } from './Field'
import { Money } from './Money'
import { OrderStatusBadge } from './OrderStatusBadge'
import { Pagination } from './Pagination'
import { QuantityStepper } from './QuantityStepper'
import { Switch } from './Switch'

const text = (el: HTMLElement) => el.textContent?.replace(/\s/g, ' ')

describe('Money', () => {
  it('formats minor units as Czech korunas', () => {
    render(<Money minor={42000} />)
    expect(text(screen.getByText(/Kč/))).toBe('420 Kč')
  })
})

describe('QuantityStepper', () => {
  function Stepper({ initial }: { initial: number }) {
    const [value, setValue] = useState(initial)
    return <QuantityStepper label="Количество" value={value} onChange={setValue} />
  }

  it('changes the value within 1–50', async () => {
    const user = userEvent.setup()
    render(<Stepper initial={1} />)
    expect(screen.getByRole('button', { name: 'Уменьшить' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Увеличить' }))
    expect(screen.getByRole('status')).toHaveTextContent('2')
    await user.click(screen.getByRole('button', { name: 'Уменьшить' }))
    expect(screen.getByRole('status')).toHaveTextContent('1')
  })

  it('stops at 50', () => {
    render(<Stepper initial={50} />)
    expect(screen.getByRole('button', { name: 'Увеличить' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Уменьшить' })).toBeEnabled()
  })

  it('can be disabled entirely', () => {
    render(<QuantityStepper label="Количество" value={3} onChange={vi.fn()} disabled />)
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled()
  })
})

describe('Switch', () => {
  it('reports the new state', async () => {
    const onChange = vi.fn()
    render(<Switch checked={false} onChange={onChange} label="Принимаем заказы" />)
    const toggle = screen.getByRole('switch', { name: 'Принимаем заказы' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(toggle)
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('keeps a hidden label for screen readers', () => {
    render(<Switch checked onChange={vi.fn()} label="Салат: доступно" hideLabel />)
    expect(screen.getByRole('switch', { name: 'Салат: доступно' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('Салат: доступно')).toHaveClass('sr-only')
  })
})

describe('Dialog', () => {
  function Demo() {
    const [open, setOpen] = useState(false)
    return (
      <>
        <button onClick={() => setOpen(true)}>Открыть</button>
        <Dialog open={open} onClose={() => setOpen(false)} title="Подтвердите">
          <button onClick={() => setOpen(false)}>Закрыть</button>
        </Dialog>
      </>
    )
  }

  it('renders content only while open', async () => {
    const user = userEvent.setup()
    render(<Demo />)
    expect(screen.queryByRole('heading', { name: 'Подтвердите' })).not.toBeInTheDocument()
    await user.click(screen.getByText('Открыть'))
    expect(screen.getByRole('dialog', { name: 'Подтвердите' })).toBeVisible()
    await user.click(screen.getByText('Закрыть'))
    expect(screen.queryByRole('heading', { name: 'Подтвердите' })).not.toBeInTheDocument()
  })

  it('reports a close by the browser (Escape)', () => {
    const onClose = vi.fn()
    render(
      <Dialog open onClose={onClose} title="Окно">
        …
      </Dialog>,
    )
    screen.getByRole('dialog', { hidden: true }).dispatchEvent(new Event('close'))
    expect(onClose).toHaveBeenCalled()
  })
})

describe('ErrorBanner', () => {
  it('renders nothing without an error', () => {
    const { container } = render(<ErrorBanner error={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it.each([
    [new ApiError(409, 'CART_RESTAURANT_CONFLICT', 'raw'), 'В одном заказе могут быть блюда только из одного ресторана'],
    [new ApiError(418, 'SOMETHING_NEW', 'Сообщение сервера'), 'Сообщение сервера'],
    [new TypeError('Failed to fetch'), 'Нет связи с сервером'],
    [new Error('boom'), 'Что-то пошло не так. Попробуйте ещё раз'],
  ])('translates %s', (error, message) => {
    render(<ErrorBanner error={error} />)
    expect(screen.getByRole('alert')).toHaveTextContent(message)
  })
})

describe('OrderStatusBadge', () => {
  it.each([
    ['PLACED', 'Оформлен'],
    ['ACCEPTED', 'Принят'],
    ['PREPARING', 'Готовится'],
    ['READY', 'Готов'],
    ['COMPLETED', 'Выполнен'],
    ['CANCELLED', 'Отменён'],
    ['REJECTED', 'Отклонён'],
  ] as const)('%s → %s', (status, label) => {
    render(<OrderStatusBadge status={status} />)
    expect(screen.getByText(label)).toBeInTheDocument()
  })
})

describe('Pagination', () => {
  it('hides itself for a single page', () => {
    const { container } = render(<Pagination page={1} total={5} pageSize={20} onPage={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('moves between pages and disables the edges', async () => {
    const onPage = vi.fn()
    const { rerender } = render(<Pagination page={1} total={45} pageSize={20} onPage={onPage} />)
    expect(screen.getByText('1 из 3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Назад' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Вперёд' }))
    expect(onPage).toHaveBeenCalledWith(2)
    rerender(<Pagination page={3} total={45} pageSize={20} onPage={onPage} />)
    expect(screen.getByRole('button', { name: 'Вперёд' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Назад' }))
    expect(onPage).toHaveBeenCalledWith(2)
  })
})

describe('Field', () => {
  it('links the label, error and hint to the input', () => {
    render(
      <>
        <Field label="Email" error="Некорректный email" />
        <Field label="Пароль" hint="Минимум 8 символов" />
        <TextAreaField label="Описание" error="Слишком длинно" />
      </>,
    )
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Некорректный email')
    expect(screen.getByLabelText('Email')).toBeInvalid()
    expect(screen.getByLabelText('Пароль')).toHaveAccessibleDescription('Минимум 8 символов')
    expect(screen.getByLabelText('Описание')).toHaveAccessibleDescription('Слишком длинно')
  })

  it('SubmitButton shows a pending state', () => {
    render(<SubmitButton pending>Войти</SubmitButton>)
    expect(screen.getByRole('button', { name: 'Подождите…' })).toBeDisabled()
  })
})
