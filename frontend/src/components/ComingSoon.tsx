/** Placeholder for screens of later stages (section 19), so navigation already works. */
export function ComingSoon({ title, stage }: { title: string; stage?: number }) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {stage !== undefined && <p className="mt-2 text-stone-600">Раздел появится на этапе {stage}.</p>}
    </div>
  )
}
