import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router'
import type { z } from 'zod'
import type { ManagerRestaurant } from '../../api/types'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Field, TextAreaField } from '../../components/Field'
import { ImageUrlField } from '../../components/ImageUrlField'
import { Switch } from '../../components/Switch'
import { toImageUrl } from '../../components/imageUrl'
import { PageSpinner } from '../auth/RequireRole'
import { applyServerErrors } from '../auth/applyServerErrors'
import { useManagerRestaurant, useUpdateRestaurant } from './queries'
import { restaurantSchema } from './schemas'

type RestaurantForm = z.infer<typeof restaurantSchema>

export function RestaurantSettingsPage() {
  const restaurant = useManagerRestaurant()

  if (restaurant.isPending) return <PageSpinner />
  if (restaurant.isError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <ErrorBanner error={restaurant.error} />
      </div>
    )
  }
  return <Settings restaurant={restaurant.data} />
}

function Settings({ restaurant }: { restaurant: ManagerRestaurant }) {
  const accepting = useUpdateRestaurant()
  const profile = useUpdateRestaurant()
  const [error, setError] = useState<unknown>(null)
  const [saved, setSaved] = useState(false)
  const {
    register,
    handleSubmit,
    control,
    reset,
    setError: setFieldError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<RestaurantForm>({
    resolver: zodResolver(restaurantSchema),
    defaultValues: { cuisine: restaurant.cuisine, description: restaurant.description, image_url: restaurant.image_url ?? '' },
  })

  const imageUrl = useWatch({ control, name: 'image_url' })

  const onSubmit = handleSubmit(async (data) => {
    setError(null)
    setSaved(false)
    try {
      const updated = await profile.mutateAsync({ ...data, image_url: toImageUrl(data.image_url) })
      reset({ cuisine: updated.cuisine, description: updated.description, image_url: updated.image_url ?? '' })
      setSaved(true)
    } catch (e) {
      if (!applyServerErrors(e, setFieldError, ['cuisine', 'description', 'image_url'])) setError(e)
    }
  })

  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">{restaurant.name}</h1>
      <p className="mt-1 text-sm text-stone-500">
        Название меняет администратор.{' '}
        <Link to={`/restaurants/${restaurant.id}`} className="font-medium text-brand-700 hover:underline">
          Как видят клиенты →
        </Link>
      </p>

      <section aria-labelledby="accepting-heading" className="mt-8 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 id="accepting-heading" className="font-semibold">
          Приём заказов
        </h2>
        {!restaurant.is_active ? (
          <div role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Ресторан деактивирован администратором и скрыт из каталога. Принимать новые заказы нельзя; уже оформленные можно довести до конца.
          </div>
        ) : (
          <p className="mt-1 text-sm text-stone-600">
            {restaurant.accepting_orders
              ? 'Клиенты могут оформлять заказы.'
              : 'Ресторан виден в каталоге с пометкой «Не принимает заказы». Уже оформленные заказы можно довести до конца.'}
          </p>
        )}
        <div className="mt-4 space-y-3">
          <Switch
            checked={restaurant.accepting_orders}
            onChange={(value) => accepting.mutate({ accepting_orders: value })}
            disabled={accepting.isPending || (!restaurant.is_active && !restaurant.accepting_orders)}
            label="Принимаем заказы"
          />
          <ErrorBanner error={accepting.error} />
        </div>
      </section>

      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="font-semibold">Профиль ресторана</h2>
        <ErrorBanner error={error} />
        <Field label="Кухня" placeholder="Итальянская" error={errors.cuisine?.message} {...register('cuisine')} />
        <TextAreaField label="Описание" error={errors.description?.message} {...register('description')} />
        <ImageUrlField subject={restaurant.name} value={imageUrl} error={errors.image_url?.message} {...register('image_url')} />
        <div className="flex items-center gap-4">
          <button
            type="submit"
            disabled={isSubmitting || !isDirty}
            className="rounded-lg bg-brand-600 px-4 py-2.5 font-medium text-white shadow-sm hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:opacity-50"
          >
            {isSubmitting ? 'Сохраняем…' : 'Сохранить'}
          </button>
          <p aria-live="polite" className="text-sm text-green-700">
            {saved && !isDirty ? 'Сохранено' : ''}
          </p>
        </div>
      </form>
    </div>
  )
}
