const MIN = 1
const MAX = 50

/** − / number / + within 1–50 (A13); removing a line is a separate button. */
export function QuantityStepper({ value, onChange, disabled, label }: { value: number; onChange: (value: number) => void; disabled?: boolean; label: string }) {
  const button =
    'flex size-8 items-center justify-center rounded-md text-lg font-medium text-stone-700 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40'
  return (
    <div role="group" aria-label={label} className="inline-flex items-center rounded-lg border border-stone-300 bg-white">
      <button type="button" aria-label="Уменьшить" disabled={disabled || value <= MIN} onClick={() => onChange(value - 1)} className={button}>
        −
      </button>
      <output aria-live="polite" className="w-8 text-center text-sm font-medium tabular-nums">
        {value}
      </output>
      <button type="button" aria-label="Увеличить" disabled={disabled || value >= MAX} onClick={() => onChange(value + 1)} className={button}>
        +
      </button>
    </div>
  )
}
