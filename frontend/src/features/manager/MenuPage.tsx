import { useState } from 'react'
import type { DishOut } from '../../api/types'
import { Dialog } from '../../components/Dialog'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Money } from '../../components/Money'
import { Photo } from '../../components/Photo'
import { Switch } from '../../components/Switch'
import { PageSpinner } from '../auth/RequireRole'
import { DishForm } from './DishForm'
import { useDeleteDish, useManagerDishes, useUpdateDish } from './queries'

type Editing = { mode: 'create' } | { mode: 'edit'; dish: DishOut } | null

export function MenuPage() {
  const dishes = useManagerDishes()
  const updateDish = useUpdateDish()
  const deleteDish = useDeleteDish()
  const [editing, setEditing] = useState<Editing>(null)
  const [deleting, setDeleting] = useState<DishOut | null>(null)

  const toggleAvailability = (dish: DishOut, isAvailable: boolean) =>
    updateDish.mutate({ id: dish.id, body: { is_available: isAvailable } })

  const confirmDelete = async () => {
    if (!deleting) return
    try {
      await deleteDish.mutateAsync(deleting.id)
      setDeleting(null)
    } catch {
      // the error is shown inside the dialog
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Меню</h1>
        <button
          type="button"
          onClick={() => setEditing({ mode: 'create' })}
          className="rounded-lg bg-brand-600 px-4 py-2 font-medium text-white shadow-sm hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          Добавить блюдо
        </button>
      </div>

      <div className="mt-6 space-y-4">
        <ErrorBanner error={updateDish.error} />
        {dishes.isPending ? (
          <PageSpinner />
        ) : dishes.isError ? (
          <ErrorBanner error={dishes.error} />
        ) : dishes.data.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 px-6 py-12 text-center">
            <p className="font-medium">В меню пока нет блюд</p>
            <p className="mt-1 text-sm text-stone-500">Добавьте первое блюдо — оно сразу появится в каталоге.</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 text-stone-500">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Блюдо
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Цена
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Доступно
                  </th>
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">Действия</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {dishes.data.map((dish) => (
                  <tr key={dish.id} className={dish.is_available ? '' : 'text-stone-500'}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Photo src={dish.image_url} alt="" hint={dish.name} className={`size-12 shrink-0 rounded-lg ${dish.is_available ? '' : 'grayscale'}`} />
                        <div className="min-w-0">
                          <div className={`font-medium ${dish.is_available ? 'text-stone-900' : ''}`}>{dish.name}</div>
                          {dish.description && <div className="mt-0.5 line-clamp-1 max-w-md">{dish.description}</div>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Money minor={dish.price_minor} />
                    </td>
                    <td className="px-4 py-3">
                      <Switch
                        checked={dish.is_available}
                        onChange={(value) => toggleAvailability(dish, value)}
                        disabled={updateDish.isPending && updateDish.variables?.id === dish.id}
                        label={`${dish.name}: доступно для заказа`}
                        hideLabel
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setEditing({ mode: 'edit', dish })}
                          className="rounded-md px-2 py-1 font-medium text-brand-700 hover:bg-brand-50"
                        >
                          Изменить
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            deleteDish.reset()
                            setDeleting(dish)
                          }}
                          className="rounded-md px-2 py-1 font-medium text-red-700 hover:bg-red-50"
                        >
                          Удалить
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing?.mode === 'edit' ? 'Изменить блюдо' : 'Новое блюдо'}>
        <DishForm key={editing?.mode === 'edit' ? editing.dish.id : 'new'} dish={editing?.mode === 'edit' ? editing.dish : undefined} onDone={() => setEditing(null)} />
      </Dialog>

      <Dialog open={deleting !== null} onClose={() => setDeleting(null)} title="Удалить блюдо?">
        <div className="space-y-4">
          <ErrorBanner error={deleteDish.error} />
          <p className="text-stone-600">
            «{deleting?.name}» исчезнет из меню и из корзин клиентов. Уже оформленные заказы не изменятся.
          </p>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setDeleting(null)} className="rounded-lg px-4 py-2.5 font-medium text-stone-600 hover:text-stone-900">
              Отмена
            </button>
            <button
              type="button"
              onClick={confirmDelete}
              disabled={deleteDish.isPending}
              className="rounded-lg bg-red-600 px-4 py-2.5 font-medium text-white shadow-sm hover:bg-red-700 disabled:cursor-wait disabled:opacity-60"
            >
              {deleteDish.isPending ? 'Удаляем…' : 'Удалить'}
            </button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
