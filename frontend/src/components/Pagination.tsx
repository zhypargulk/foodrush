/** Назад / N из M / Вперёд; renders nothing for a single page. */
export function Pagination({ page, total, pageSize, onPage }: { page: number; total: number; pageSize: number; onPage: (page: number) => void }) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  if (pageCount <= 1) return null
  const button = 'rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-50 disabled:opacity-40'
  return (
    <nav aria-label="Страницы" className="mt-6 flex items-center justify-center gap-4 text-sm">
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className={button}>
        Назад
      </button>
      <span className="text-stone-600">
        {page} из {pageCount}
      </span>
      <button type="button" disabled={page >= pageCount} onClick={() => onPage(page + 1)} className={button}>
        Вперёд
      </button>
    </nav>
  )
}
