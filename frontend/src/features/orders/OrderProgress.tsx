import type { OrderStatus } from '../../api/types'

const steps: { status: OrderStatus; label: string; icon: string }[] = [
  { status: 'PLACED', label: 'Оформлен', icon: '🧾' },
  { status: 'ACCEPTED', label: 'Принят', icon: '👍' },
  { status: 'PREPARING', label: 'Готовится', icon: '👨‍🍳' },
  { status: 'READY', label: 'Готов', icon: '🛍️' },
  { status: 'COMPLETED', label: 'Выполнен', icon: '🎉' },
]

/** The happy path of section 7 as a progress bar; cancelled and rejected orders stop on a red step. */
export function OrderProgress({ status }: { status: OrderStatus }) {
  const stopped = status === 'CANCELLED' || status === 'REJECTED'
  const current = stopped ? 0 : steps.findIndex((s) => s.status === status)
  const percent = stopped ? 0 : (current / (steps.length - 1)) * 100

  if (stopped) {
    return (
      <div className="flex items-center gap-4 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-red-900">
        <span aria-hidden className="grid size-11 place-items-center rounded-full bg-red-100 text-2xl">
          {status === 'CANCELLED' ? '✋' : '🚫'}
        </span>
        <p className="font-semibold">{status === 'CANCELLED' ? 'Заказ отменён' : 'Ресторан отклонил заказ'}</p>
      </div>
    )
  }

  return (
    <div className="rounded-2xl border border-stone-200 bg-white px-4 py-5 shadow-sm sm:px-6">
      <div className="relative">
        <div aria-hidden className="absolute top-5 right-5 left-5 h-1 rounded-full bg-stone-200">
          <div className="h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-600 transition-[width] duration-700 ease-out" style={{ width: `${percent}%` }} />
        </div>
        <ol aria-label="Ход заказа" className="relative flex justify-between">
          {steps.map((step, i) => {
            const done = i < current
            const active = i === current
            return (
              <li key={step.status} aria-current={active ? 'step' : undefined} className="flex w-16 flex-col items-center gap-2 text-center sm:w-24">
                <span
                  aria-hidden
                  className={`relative grid size-10 place-items-center rounded-full text-lg transition duration-500 ${
                    active ? 'scale-110 bg-brand-600 shadow-lg ring-4 ring-brand-200' : done ? 'bg-brand-600' : 'bg-stone-100 grayscale'
                  }`}
                >
                  {active && status !== 'COMPLETED' && <span className="absolute inset-0 animate-ping rounded-full bg-brand-500 opacity-30" />}
                  {done ? <span className="text-sm font-bold text-white">✓</span> : step.icon}
                </span>
                <span className={`text-xs font-semibold sm:text-sm ${active ? 'text-brand-700' : done ? 'text-stone-800' : 'text-stone-500'}`}>{step.label}</span>
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}
