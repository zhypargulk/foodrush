import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import type { z } from 'zod'
import type { AdminRestaurantOut } from '../../api/types'
import { Dialog } from '../../components/Dialog'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Field, TextAreaField } from '../../components/Field'
import { ImageUrlField } from '../../components/ImageUrlField'
import { Pagination } from '../../components/Pagination'
import { Photo } from '../../components/Photo'
import { toImageUrl } from '../../components/imageUrl'
import { PageSpinner } from '../auth/RequireRole'
import { applyServerErrors } from '../auth/applyServerErrors'
import { PAGE_SIZE, useAdminRestaurants, useAdminUsers, useAssignManager, useCreateRestaurant, useUpdateRestaurant, type RestaurantFilters } from './queries'
import { restaurantSchema } from './schemas'

type RestaurantForm = z.infer<typeof restaurantSchema>
type Modal = { kind: 'create' } | { kind: 'edit' | 'assign' | 'deactivate'; restaurant: AdminRestaurantOut } | null

const inputClass =
  'block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-stone-900 shadow-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20'

export function AdminRestaurantsPage() {
  const [filters, setFilters] = useState<RestaurantFilters>({ q: '', active: '', page: 1 })
  const restaurants = useAdminRestaurants(filters)
  const update = useUpdateRestaurant()
  const managers = useAssignManager()
  const [modal, setModal] = useState<Modal>(null)
  const close = () => setModal(null)

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Рестораны</h1>
        <button
          type="button"
          onClick={() => setModal({ kind: 'create' })}
          className="rounded-lg bg-brand-600 px-4 py-2 font-medium text-white shadow-sm hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          Добавить ресторан
        </button>
      </div>

      <div role="search" className="mt-6 grid gap-3 sm:grid-cols-[1fr_14rem]">
        <input
          type="search"
          aria-label="Поиск по названию"
          placeholder="Поиск по названию"
          value={filters.q}
          onChange={(e) => setFilters({ ...filters, q: e.target.value, page: 1 })}
          className={inputClass}
        />
        <select
          aria-label="Статус"
          value={filters.active}
          onChange={(e) => setFilters({ ...filters, active: e.target.value as RestaurantFilters['active'], page: 1 })}
          className={inputClass}
        >
          <option value="">Все рестораны</option>
          <option value="true">Активные</option>
          <option value="false">Деактивированные</option>
        </select>
      </div>

      <div className="mt-6 space-y-4">
        <ErrorBanner error={update.error ?? managers.error} />
        {restaurants.isPending ? (
          <PageSpinner />
        ) : restaurants.isError ? (
          <ErrorBanner error={restaurants.error} />
        ) : restaurants.data.items.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-stone-300 px-6 py-12 text-center text-stone-500">Ничего не нашлось</p>
        ) : (
          <ul className={`space-y-3 ${restaurants.isPlaceholderData ? 'opacity-60' : ''}`}>
            {restaurants.data.items.map((r) => (
              <li key={r.id} className={`rounded-2xl border bg-white p-5 shadow-sm ${r.is_active ? 'border-stone-200' : 'border-dashed border-stone-300 bg-stone-50'}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex gap-4">
                    <Photo src={r.image_url} alt="" hint={`${r.name} ${r.cuisine}`} className={`size-16 shrink-0 rounded-xl ${r.is_active ? '' : 'grayscale'}`} />
                    <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold">{r.name}</h2>
                      {r.is_active ? (
                        <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700 ring-1 ring-green-600/20 ring-inset">Активен</span>
                      ) : (
                        <span className="rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium text-stone-700">Деактивирован</span>
                      )}
                      {r.is_active && !r.accepting_orders && <span className="text-xs text-stone-500">заказы не принимает</span>}
                    </div>
                    <p className="text-sm text-brand-700">{r.cuisine}</p>
                    {r.description && <p className="mt-1 text-sm text-stone-600">{r.description}</p>}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 text-sm">
                    <button type="button" onClick={() => setModal({ kind: 'edit', restaurant: r })} className="rounded-md px-2 py-1 font-medium text-brand-700 hover:bg-brand-50">
                      Изменить
                    </button>
                    {r.is_active ? (
                      <button type="button" onClick={() => setModal({ kind: 'deactivate', restaurant: r })} className="rounded-md px-2 py-1 font-medium text-red-700 hover:bg-red-50">
                        Деактивировать
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={update.isPending}
                        onClick={() => update.mutate({ id: r.id, body: { is_active: true } })}
                        className="rounded-md px-2 py-1 font-medium text-green-700 hover:bg-green-50"
                      >
                        Активировать
                      </button>
                    )}
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3 text-sm">
                  <span className="text-stone-500">Менеджеры:</span>
                  {r.managers.length === 0 && <span className="text-stone-500">не назначены</span>}
                  {r.managers.map((m) => (
                    <span key={m.id} className="inline-flex items-center gap-1 rounded-full bg-stone-100 py-0.5 pr-1 pl-3">
                      {m.full_name} <span className="text-stone-500">({m.email})</span>
                      <button
                        type="button"
                        aria-label={`Снять ${m.full_name}`}
                        disabled={managers.isPending}
                        onClick={() => managers.mutate({ restaurantId: r.id, userId: m.id, assign: false })}
                        className="rounded-full px-1.5 text-stone-500 hover:bg-stone-200 hover:text-red-700"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  <button type="button" onClick={() => setModal({ kind: 'assign', restaurant: r })} className="rounded-md px-2 py-1 font-medium text-brand-700 hover:bg-brand-50">
                    + Назначить
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {restaurants.data && <Pagination page={filters.page} total={restaurants.data.total} pageSize={PAGE_SIZE} onPage={(page) => setFilters({ ...filters, page })} />}
      </div>

      <Dialog open={modal?.kind === 'create' || modal?.kind === 'edit'} onClose={close} title={modal?.kind === 'edit' ? 'Изменить ресторан' : 'Новый ресторан'}>
        <RestaurantForm key={modal && 'restaurant' in modal ? modal.restaurant.id : 'new'} restaurant={modal?.kind === 'edit' ? modal.restaurant : undefined} onDone={close} />
      </Dialog>

      <Dialog open={modal?.kind === 'deactivate'} onClose={close} title="Деактивировать ресторан?">
        {modal?.kind === 'deactivate' && (
          <div className="space-y-4">
            <p className="text-stone-600">
              «{modal.restaurant.name}» исчезнет из каталога и перестанет принимать заказы. Уже оформленные заказы менеджер сможет довести до конца, история клиентов сохранится.
            </p>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={close} className="rounded-lg px-4 py-2.5 font-medium text-stone-600 hover:text-stone-900">
                Отмена
              </button>
              <button
                type="button"
                onClick={() => update.mutate({ id: modal.restaurant.id, body: { is_active: false } }, { onSettled: close })}
                className="rounded-lg bg-red-600 px-4 py-2.5 font-medium text-white shadow-sm hover:bg-red-700"
              >
                Деактивировать
              </button>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog open={modal?.kind === 'assign'} onClose={close} title="Назначить менеджера">
        {modal?.kind === 'assign' && <AssignManager restaurant={modal.restaurant} onDone={close} />}
      </Dialog>
    </div>
  )
}

function RestaurantForm({ restaurant, onDone }: { restaurant?: AdminRestaurantOut; onDone: () => void }) {
  const create = useCreateRestaurant()
  const update = useUpdateRestaurant()
  const [error, setError] = useState<unknown>(null)
  const {
    register,
    handleSubmit,
    control,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm<RestaurantForm>({
    resolver: zodResolver(restaurantSchema),
    defaultValues: {
      name: restaurant?.name ?? '',
      cuisine: restaurant?.cuisine ?? '',
      description: restaurant?.description ?? '',
      image_url: restaurant?.image_url ?? '',
    },
  })

  const [name, imageUrl] = useWatch({ control, name: ['name', 'image_url'] })

  const onSubmit = handleSubmit(async (values) => {
    setError(null)
    const body = { ...values, image_url: toImageUrl(values.image_url) }
    try {
      if (restaurant) await update.mutateAsync({ id: restaurant.id, body })
      else await create.mutateAsync(body)
      onDone()
    } catch (e) {
      if (!applyServerErrors(e, setFieldError, ['name', 'cuisine', 'description', 'image_url'])) setError(e)
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <ErrorBanner error={error} />
      <Field label="Название" autoFocus error={errors.name?.message} {...register('name')} />
      <Field label="Кухня" placeholder="Итальянская" error={errors.cuisine?.message} {...register('cuisine')} />
      <TextAreaField label="Описание" error={errors.description?.message} {...register('description')} />
      <ImageUrlField subject={name} value={imageUrl} error={errors.image_url?.message} {...register('image_url')} />
      {!restaurant && <p className="text-xs text-stone-500">Ресторан появится в каталоге; приём заказов включит его менеджер.</p>}
      <div className="flex justify-end gap-3">
        <button type="button" onClick={onDone} className="rounded-lg px-4 py-2.5 font-medium text-stone-600 hover:text-stone-900">
          Отмена
        </button>
        <button type="submit" disabled={isSubmitting} className="rounded-lg bg-brand-600 px-4 py-2.5 font-medium text-white shadow-sm hover:bg-brand-700 disabled:opacity-60">
          {isSubmitting ? 'Сохраняем…' : restaurant ? 'Сохранить' : 'Создать'}
        </button>
      </div>
    </form>
  )
}

/** Find a user by email or name, then PUT them as a manager (A4). */
function AssignManager({ restaurant, onDone }: { restaurant: AdminRestaurantOut; onDone: () => void }) {
  const [q, setQ] = useState('')
  const users = useAdminUsers({ q: q.trim(), role: '', page: 1 }, q.trim().length >= 2)
  const assign = useAssignManager()
  const candidates = users.data?.items.filter((u) => u.role !== 'ADMIN') ?? []

  return (
    <div className="space-y-4">
      <p className="text-sm text-stone-600">
        Найдите пользователя по email или имени. Он получит роль менеджера ресторана «{restaurant.name}». Нового сотрудника сначала создайте на странице «Пользователи».
      </p>
      <input type="search" autoFocus aria-label="Email или имя" placeholder="Email или имя" value={q} onChange={(e) => setQ(e.target.value)} className={inputClass} />
      <ErrorBanner error={assign.error} />
      {q.trim().length >= 2 && (
        <ul className="max-h-64 divide-y divide-stone-100 overflow-y-auto rounded-lg border border-stone-200">
          {candidates.length === 0 && <li className="px-3 py-3 text-sm text-stone-500">{users.isFetching ? 'Ищем…' : 'Никого не нашли'}</li>}
          {candidates.map((u) => (
            <li key={u.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span>
                {u.full_name} <span className="text-stone-500">{u.email}</span>
                {u.restaurant && <span className="block text-xs text-amber-700">уже менеджер «{u.restaurant.name}»</span>}
              </span>
              <button
                type="button"
                disabled={assign.isPending}
                onClick={() => assign.mutate({ restaurantId: restaurant.id, userId: u.id, assign: true }, { onSuccess: onDone })}
                className="shrink-0 rounded-md bg-brand-600 px-3 py-1 font-medium text-white hover:bg-brand-700 disabled:opacity-60"
              >
                Назначить
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
