import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import type { z } from 'zod'
import { ApiError } from '../../api/client'
import type { DishOut } from '../../api/types'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Field, TextAreaField } from '../../components/Field'
import { moneyInput, parseMoney } from '../../components/formatMoney'
import { ImageUrlField } from '../../components/ImageUrlField'
import { toImageUrl } from '../../components/imageUrl'
import { Switch } from '../../components/Switch'
import { errorMessages } from '../../i18n/ru'
import { useCreateDish, useUpdateDish } from './queries'
import { dishSchema } from './schemas'

type DishFormValues = z.infer<typeof dishSchema>

/** Create (no dish) or edit form; lives inside a Dialog and closes itself on success. */
export function DishForm({ dish, onDone }: { dish?: DishOut; onDone: () => void }) {
  const create = useCreateDish()
  const update = useUpdateDish()
  const [error, setError] = useState<unknown>(null)
  const {
    register,
    control,
    handleSubmit,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm<DishFormValues>({
    resolver: zodResolver(dishSchema),
    defaultValues: dish
      ? { name: dish.name, description: dish.description, price: moneyInput(dish.price_minor), image_url: dish.image_url ?? '', is_available: dish.is_available }
      : { name: '', description: '', price: '', image_url: '', is_available: true },
  })

  const [name, imageUrl] = useWatch({ control, name: ['name', 'image_url'] })

  const onSubmit = handleSubmit(async (values) => {
    setError(null)
    const body = {
      name: values.name,
      description: values.description,
      price_minor: parseMoney(values.price)!,
      image_url: toImageUrl(values.image_url),
      is_available: values.is_available,
    }
    try {
      if (dish) await update.mutateAsync({ id: dish.id, body })
      else await create.mutateAsync(body)
      onDone()
    } catch (e) {
      if (!(e instanceof ApiError)) return setError(e)
      if (e.code === 'DISH_NAME_TAKEN') return setFieldError('name', { message: errorMessages.DISH_NAME_TAKEN })
      // Server field names → form field names
      const fields = e.fieldErrors
      const mapped = { name: fields.name, description: fields.description, price: fields.price_minor, image_url: fields.image_url }
      let applied = false
      for (const [field, message] of Object.entries(mapped)) {
        if (message) {
          setFieldError(field as keyof typeof mapped, { message })
          applied = true
        }
      }
      if (!applied) setError(e)
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <ErrorBanner error={error} />
      <Field label="Название" autoFocus error={errors.name?.message} {...register('name')} />
      <TextAreaField label="Описание" error={errors.description?.message} {...register('description')} />
      <Field label="Цена, Kč" inputMode="decimal" placeholder="150" error={errors.price?.message} {...register('price')} />
      <ImageUrlField subject={name} value={imageUrl} error={errors.image_url?.message} {...register('image_url')} />
      <Controller
        control={control}
        name="is_available"
        render={({ field }) => <Switch checked={field.value} onChange={field.onChange} label="Доступно для заказа" />}
      />
      <div className="flex justify-end gap-3 pt-2">
        <button type="button" onClick={onDone} className="rounded-lg px-4 py-2.5 font-medium text-stone-600 hover:text-stone-900">
          Отмена
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-lg bg-brand-600 px-4 py-2.5 font-medium text-white shadow-sm hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-wait disabled:opacity-60"
        >
          {isSubmitting ? 'Сохраняем…' : dish ? 'Сохранить' : 'Добавить'}
        </button>
      </div>
    </form>
  )
}
