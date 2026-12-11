import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ErrorBanner } from '../../components/ErrorBanner'
import { CardSkeletons } from '../../components/Skeleton'
import { foodEmoji } from '../../components/foodEmoji'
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

const chip = (active: boolean) =>
  `inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium whitespace-nowrap transition ${
    active ? 'border-brand-600 bg-brand-600 text-white shadow-md' : 'border-stone-200 bg-white text-stone-700 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-sm'
  }`

export function CatalogPage() {
  const [params, setParams] = useSearchParams()
  const filters = readFilters(params)
  const [search, setSearch] = useState(filters.q)
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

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
    <>
      <section className="relative overflow-hidden bg-gradient-to-br from-brand-700 via-brand-600 to-amber-600 text-white">
        {/* Decorative food confetti */}
        <div aria-hidden className="pointer-events-none absolute inset-0 select-none">
          {['🍕', '🍔', '🍣', '🍜', '🥗', '🍛'].map((emoji, i) => (
            <span
              key={emoji}
              className="absolute text-5xl opacity-20 sm:text-7xl"
              style={{ left: `${8 + i * 16}%`, top: `${i % 2 ? 55 : 10}%`, transform: `rotate(${i % 2 ? 12 : -12}deg)` }}
            >
              {emoji}
            </span>
          ))}
        </div>
        <div className="relative mx-auto max-w-6xl px-4 py-12 sm:py-16">
          <p className="text-sm font-semibold tracking-wide text-amber-100 uppercase">Доставка по Праге</p>
          <h1 className="mt-2 max-w-2xl text-3xl font-extrabold tracking-tight sm:text-5xl">Рестораны рядом с вами</h1>
          <p className="mt-3 max-w-xl text-orange-50 sm:text-lg">Соберите заказ из любимого ресторана и следите за ним в реальном времени.</p>
          <form role="search" onSubmit={(e) => e.preventDefault()} className="mt-8 max-w-2xl">
            <label className="relative block">
              <span className="sr-only">Поиск</span>
              <span aria-hidden className="pointer-events-none absolute top-1/2 left-5 -translate-y-1/2 text-xl">
                🔍
              </span>
              <input
                type="search"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Название ресторана или кухня"
                maxLength={120}
                className="block w-full rounded-2xl border-0 bg-white py-4 pr-5 pl-14 text-base text-stone-900 shadow-2xl outline-none ring-4 ring-white/20 placeholder:text-stone-500 focus:ring-amber-300"
              />
            </label>
          </form>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-8">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2" role="group" aria-label="Кухня">
          <button type="button" aria-pressed={!filters.cuisine} onClick={() => update({ cuisine: '' })} className={chip(!filters.cuisine)}>
            Все кухни
          </button>
          {cuisines.data?.map((c) => (
            <button key={c} type="button" aria-pressed={filters.cuisine === c} onClick={() => update({ cuisine: filters.cuisine === c ? '' : c })} className={chip(filters.cuisine === c)}>
              <span aria-hidden>{foodEmoji(c)}</span>
              {c}
            </button>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p aria-live="polite" className="text-sm text-stone-500">
            {data ? `Найдено: ${data.total}` : ''}
          </p>
          <label className="inline-flex cursor-pointer items-center gap-3 text-sm font-medium text-stone-700">
            <input
              type="checkbox"
              checked={filters.accepting}
              onChange={(e) => update({ accepting: e.target.checked ? '1' : '' })}
              className="peer sr-only"
            />
            <span
              aria-hidden
              className="relative h-6 w-11 rounded-full bg-stone-300 transition-colors peer-checked:bg-green-600 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-600 after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5"
            />
            Только принимающие заказы
          </label>
        </div>

        <div className="mt-6">
          {restaurants.isPending ? (
            <CardSkeletons label="Загружаем рестораны" />
          ) : restaurants.isError ? (
            <ErrorBanner error={restaurants.error} />
          ) : data!.items.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-16 text-center">
              <p aria-hidden className="text-5xl">
                🥡
              </p>
              <p className="mt-3 text-lg font-semibold">{hasFilters ? 'Ничего не нашлось' : 'Рестораны пока не добавлены'}</p>
              {hasFilters && (
                <button type="button" onClick={resetFilters} className="mt-4 rounded-full bg-brand-600 px-5 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-700">
                  Сбросить фильтры
                </button>
              )}
            </div>
          ) : (
            <>
              <ul className={`grid gap-5 sm:grid-cols-2 lg:grid-cols-3 ${restaurants.isPlaceholderData ? 'opacity-60' : ''}`}>
                {data!.items.map((r, i) => (
                  <li key={r.id} className="animate-fade-up" style={{ animationDelay: `${i * 50}ms` }}>
                    <RestaurantCard restaurant={r} />
                  </li>
                ))}
              </ul>
              {pageCount > 1 && (
                <nav aria-label="Страницы" className="mt-10 flex items-center justify-center gap-4 text-sm">
                  <button
                    type="button"
                    disabled={filters.page <= 1}
                    onClick={() => update({ page: String(filters.page - 1) })}
                    className="rounded-full border border-stone-300 bg-white px-4 py-2 font-medium hover:bg-stone-50 disabled:opacity-40"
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
                    className="rounded-full border border-stone-300 bg-white px-4 py-2 font-medium hover:bg-stone-50 disabled:opacity-40"
                  >
                    Вперёд
                  </button>
                </nav>
              )}
            </>
          )}
        </div>
      </div>
    </>
  )
}
