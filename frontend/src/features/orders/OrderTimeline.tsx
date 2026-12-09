import type { OrderOut } from '../../api/types'
import { formatDateTime } from '../../components/formatDate'
import { statusLabels } from '../../i18n/ru'

export function OrderTimeline({ history }: { history: OrderOut['history'] }) {
  return (
    <ol className="space-y-4 border-l-2 border-stone-200 pl-5">
      {history.map((event, index) => {
        const current = index === history.length - 1
        return (
          <li key={`${event.status}-${event.at}`} className="relative">
            <span
              aria-hidden
              className={`absolute top-1.5 -left-[1.6rem] size-3 rounded-full ring-4 ring-white ${current ? 'bg-brand-600' : 'bg-stone-300'}`}
            />
            <p className={`font-medium ${current ? 'text-stone-900' : 'text-stone-600'}`}>{statusLabels[event.status]}</p>
            <p className="text-sm text-stone-500">
              <time dateTime={event.at}>{formatDateTime(event.at)}</time>
            </p>
            {event.reason && <p className="mt-1 text-sm text-stone-600">Причина: {event.reason}</p>}
          </li>
        )
      })}
    </ol>
  )
}
