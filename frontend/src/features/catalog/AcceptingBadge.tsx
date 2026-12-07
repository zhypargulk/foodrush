export function AcceptingBadge({ accepting }: { accepting: boolean }) {
  return accepting ? (
    <span className="inline-flex items-center rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700 ring-1 ring-green-600/20 ring-inset">
      Принимает заказы
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-600 ring-1 ring-stone-500/20 ring-inset">
      Не принимает заказы
    </span>
  )
}
