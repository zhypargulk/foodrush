import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { OrderTimeline } from './OrderTimeline'

describe('OrderTimeline', () => {
  it('lists each status with its time and reason', () => {
    render(
      <OrderTimeline
        history={[
          { status: 'PLACED', at: '2026-12-10T12:40:00Z', reason: null },
          { status: 'REJECTED', at: '2026-12-10T12:45:00Z', reason: 'Закрываемся' },
        ]}
      />,
    )
    const items = screen.getAllByRole('listitem')
    expect(items.map((i) => i.querySelector('p')?.textContent)).toEqual(['Оформлен', 'Отклонён'])
    expect(items[1]).toHaveTextContent('Причина: Закрываемся')
    expect(items[0].querySelector('time')).toHaveAttribute('dateTime', '2026-12-10T12:40:00Z')
  })
})
