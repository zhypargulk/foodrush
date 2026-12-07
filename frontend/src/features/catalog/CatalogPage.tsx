import { useEffect, useId, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ErrorBanner } from '../../components/ErrorBanner'
import { PAGE_SIZE, useCuisines, useRestaurants, type CatalogFilters } from './queries'
import { RestaurantCard } from './RestaurantCard'

// Filters live in the URL so a search can be shared and survives going back from a menu
function readFilters(params: URLSearchParams): CatalogFilters {
  const page = Number(params.get('page'))
  return {
    q: params.get('q') ?? '',
    cuisine: params.get('cuisine') ?? '',
    accepting: params.get('accepting') === '1',
    page: Number.isInteger(page) && page > 0 ? page : 1,
  }
}

export function CatalogPage() {
  const [params, setParams] = useSearchParams()
  const filters = readFilters(params)
  const [search, setSearch] = useState(filters.q)
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const searchId = useId()
  const cuisineId = useId()

  const update = (changes: Partial<Record<'q' | 'cuisine' | 'accepting' | 'page', string>>) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        // Any filter change starts from the first page
        if (!('page' in changes)) next.delete('page')
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value)
          else next.delete(key)
        }
        return next
      },
      { replace: !('page' in changes) },
    )
  }

  useEffect(() => () => clearTimeout(searchTimer.current), [])

  // Typing updates the URL (and the request) once the user pauses
  const onSearchChange = (value: string) => {
    setSearch(value)
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => {
      if (value.trim() !== filters.q) update({ q: value.trim() })
    }, 300)
  }

  const restaurants = useRestaurants(filters)
  const cuisines = useCuisines()
  const data = restaurants.data
  const pageCount = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1
  const hasFilters = Boolean(filters.q || filters.cuisine || filters.accepting)

  const resetFilters = () => {
    clearTimeout(searchTimer.current)
    setSearch('')
    setParams({}, { replace: true })
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Рестораны</h1>

      <form role="search" onSubmit={(e) => e.preventDefault()} className="mt-6 grid gap-3 sm:grid-cols-[1fr_14rem_auto] sm:items-end">
        <div className="space-y-1">
          <label htmlFor={searchId} className="block text-sm font-medium text-stone-700">
            Поиск
          </label>
          <input
            id={searchId}
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Название ресторана или кухня"
            maxLength={120}
            className="block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-stone-900 shadow-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={cuisineId} className="block text-sm font-medium text-stone-700">
            Кухня
          </label>
          <select
            id={cuisineId}
            value={filters.cuisine}
            onChange={(e) => update({ cuisine: e.target.value })}
            className="block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-stone-900 shadow-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
          >
            <option value="">Все кухни</option>
            {cuisines.data?.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 py-2 text-sm text-stone-700">
          <input
            type="checkbox"
            checked={filters.accepting}
            onChange={(e) => update({ accepting: e.target.checked ? '1' : '' })}
            className="size-4 rounded border-stone-300 accent-brand-600"
          />
          Только принимающие заказы
        </label>
      </form>

      <div className="mt-6">
        {restaurants.isPending ? (
          <p className="text-stone-500">Загружаем рестораны…</p>
        ) : restaurants.isError ? (
          <ErrorBanner error={restaurants.error} />
        ) : data!.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 px-6 py-12 text-center">
            <p className="font-medium">{hasFilters ? 'Ничего не нашлось' : 'Рестораны пока не добавлены'}</p>
            {hasFilters && (
              <button type="button" onClick={resetFilters} className="mt-3 text-sm font-medium text-brand-700 hover:underline">
                Сбросить фильтры
              </button>
            )}
          </div>
        ) : (
          <>
            <p aria-live="polite" className="mb-3 text-sm text-stone-500">
              Найдено: {data!.total}
            </p>
            <ul className={`grid gap-4 sm:grid-cols-2 lg:grid-cols-3 ${restaurants.isPlaceholderData ? 'opacity-60' : ''}`}>
              {data!.items.map((r) => (
                <li key={r.id}>
                  <RestaurantCard restaurant={r} />
                </li>
              ))}
            </ul>
            {pageCount > 1 && (
              <nav aria-label="Страницы" className="mt-8 flex items-center justify-center gap-4 text-sm">
                <button
                  type="button"
                  disabled={filters.page <= 1}
                  onClick={() => update({ page: String(filters.page - 1) })}
                  className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-50 disabled:opacity-40"
                >
                  Назад
                </button>
                <span className="text-stone-600">
                  {filters.page} из {pageCount}
                </span>
                <button
                  type="button"
                  disabled={filters.page >= pageCount}
                  onClick={() => update({ page: String(filters.page + 1) })}
                  className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-50 disabled:opacity-40"
                >
                  Вперёд
                </button>
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  )
}
