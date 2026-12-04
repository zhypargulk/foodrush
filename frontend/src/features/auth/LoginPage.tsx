import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useSearchParams } from 'react-router'
import type { z } from 'zod'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Field, SubmitButton } from '../../components/Field'
import { AuthCard } from './AuthCard'
import { homeFor, safeNext, useAuth } from './AuthContext'
import { loginSchema } from './schemas'

type LoginForm = z.infer<typeof loginSchema>

export function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const [error, setError] = useState<unknown>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) })

  const onSubmit = handleSubmit(async (data) => {
    setError(null)
    try {
      const user = await login(data)
      navigate(next ?? homeFor(user.role), { replace: true })
    } catch (e) {
      setError(e)
    }
  })

  const registerLink = next ? `/register?next=${encodeURIComponent(next)}` : '/register'

  return (
    <AuthCard
      title="Вход"
      footer={
        <>
          Нет учётной записи?{' '}
          <Link to={registerLink} className="font-medium text-brand-700 hover:underline">
            Зарегистрироваться
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <ErrorBanner error={error} />
        <Field label="Email" type="email" autoComplete="email" autoFocus error={errors.email?.message} {...register('email')} />
        <Field label="Пароль" type="password" autoComplete="current-password" error={errors.password?.message} {...register('password')} />
        <SubmitButton pending={isSubmitting}>Войти</SubmitButton>
      </form>
    </AuthCard>
  )
}
