export function AcceptingBadge({ accepting }: { accepting: boolean }) {
  return accepting ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-green-800 shadow-sm ring-1 ring-green-700/20">
      <span aria-hidden className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-green-500 opacity-60" />
        <span className="relative inline-flex size-2 rounded-full bg-green-600" />
      </span>
      Принимает заказы
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-stone-700 shadow-sm ring-1 ring-stone-500/20">
      <span aria-hidden className="size-2 rounded-full bg-stone-400" />
      Не принимает заказы
    </span>
  )
}
