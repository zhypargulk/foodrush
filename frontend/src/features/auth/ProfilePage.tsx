import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'
import { api } from '../../api/client'
import type { MeUpdate, UserOut } from '../../api/types'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Field } from '../../components/Field'
import { roleLabels } from '../../i18n/ru'
import { applyServerErrors } from './applyServerErrors'
import { useAuth } from './AuthContext'
import { profileSchema } from './schemas'

type ProfileForm = z.infer<typeof profileSchema>

function toForm(user: UserOut): ProfileForm {
  return { full_name: user.full_name, phone: user.phone ?? '', default_address: user.default_address ?? '' }
}

export function ProfilePage() {
  const auth = useAuth()
  const user = auth.user!
  const [error, setError] = useState<unknown>(null)
  const [saved, setSaved] = useState(false)
  const {
    register,
    handleSubmit,
    reset,
    setError: setFieldError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ProfileForm>({ resolver: zodResolver(profileSchema), defaultValues: toForm(user) })

  const onSubmit = handleSubmit(async (data) => {
    setError(null)
    setSaved(false)
    const body: MeUpdate = {
      full_name: data.full_name,
      phone: data.phone || null,
      default_address: data.default_address || null,
    }
    try {
      const updated = await api<UserOut>('/me', { method: 'PATCH', body })
      auth.setUser(updated)
      reset(toForm(updated))
      setSaved(true)
    } catch (e) {
      if (!applyServerErrors(e, setFieldError, ['full_name', 'phone', 'default_address'])) setError(e)
    }
  })

  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Профиль</h1>

      <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-stone-500">Email</dt>
        <dd className="break-all">{user.email}</dd>
        <dt className="text-stone-500">Роль</dt>
        <dd>{roleLabels[user.role]}</dd>
        {user.restaurant && (
          <>
            <dt className="text-stone-500">Ресторан</dt>
            <dd>{user.restaurant.name}</dd>
          </>
        )}
      </dl>

      <form onSubmit={onSubmit} noValidate className="mt-8 space-y-4 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <ErrorBanner error={error} />
        <Field label="Имя" autoComplete="name" error={errors.full_name?.message} {...register('full_name')} />
        <Field label="Телефон" type="tel" autoComplete="tel" placeholder="+420777123456" error={errors.phone?.message} {...register('phone')} />
        <Field
          label="Адрес доставки по умолчанию"
          autoComplete="street-address"
          error={errors.default_address?.message}
          {...register('default_address')}
        />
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
