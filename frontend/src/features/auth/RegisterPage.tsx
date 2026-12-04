import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useSearchParams } from 'react-router'
import type { z } from 'zod'
import { ApiError } from '../../api/client'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Field, SubmitButton } from '../../components/Field'
import { applyServerErrors } from './applyServerErrors'
import { AuthCard } from './AuthCard'
import { homeFor, safeNext, useAuth } from './AuthContext'
import { registerSchema } from './schemas'

type RegisterForm = z.infer<typeof registerSchema>

export function RegisterPage() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const [error, setError] = useState<unknown>(null)
  const {
    register,
    handleSubmit,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm>({ resolver: zodResolver(registerSchema) })

  const onSubmit = handleSubmit(async (data) => {
    setError(null)
    try {
      const user = await auth.register(data)
      navigate(next ?? homeFor(user.role), { replace: true })
    } catch (e) {
      if (e instanceof ApiError && e.code === 'EMAIL_TAKEN') {
        setFieldError('email', { message: 'Этот email уже зарегистрирован' })
      } else if (!applyServerErrors(e, setFieldError, ['full_name', 'email', 'password'])) {
        setError(e)
      }
    }
  })

  const loginLink = next ? `/login?next=${encodeURIComponent(next)}` : '/login'

  return (
    <AuthCard
      title="Регистрация"
      footer={
        <>
          Уже есть учётная запись?{' '}
          <Link to={loginLink} className="font-medium text-brand-700 hover:underline">
            Войти
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <ErrorBanner error={error} />
        <Field label="Имя" autoComplete="name" autoFocus error={errors.full_name?.message} {...register('full_name')} />
        <Field label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <Field
          label="Пароль"
          type="password"
          autoComplete="new-password"
          hint="Не менее 8 символов, хотя бы одна буква и одна цифра"
          error={errors.password?.message}
          {...register('password')}
        />
        <SubmitButton pending={isSubmitting}>Создать учётную запись</SubmitButton>
      </form>
    </AuthCard>
  )
}
