import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'
import type { AdminUserOut } from '../../api/types'
import { Dialog } from '../../components/Dialog'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Field } from '../../components/Field'
import { Pagination } from '../../components/Pagination'
import { roleLabels } from '../../i18n/ru'
import { useAuth } from '../auth/AuthContext'
import { PageSpinner } from '../auth/RequireRole'
import { applyServerErrors } from '../auth/applyServerErrors'
import { PAGE_SIZE, useAdminUsers, useCreateUser, useSetUserActive, type UserFilters } from './queries'
import { userSchema } from './schemas'

type UserForm = z.infer<typeof userSchema>

const inputClass =
  'block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-stone-900 shadow-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20'

export function AdminUsersPage() {
  const auth = useAuth()
  const [filters, setFilters] = useState<UserFilters>({ q: '', role: '', page: 1 })
  const users = useAdminUsers({ ...filters, q: filters.q.trim() })
  const setActive = useSetUserActive()
  const [creating, setCreating] = useState(false)
  const [blocking, setBlocking] = useState<AdminUserOut | null>(null)

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Пользователи</h1>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="rounded-lg bg-brand-600 px-4 py-2 font-medium text-white shadow-sm hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          Создать пользователя
        </button>
      </div>

      <div role="search" className="mt-6 grid gap-3 sm:grid-cols-[1fr_14rem]">
        <input
          type="search"
          aria-label="Email или имя"
          placeholder="Email или имя"
          value={filters.q}
          onChange={(e) => setFilters({ ...filters, q: e.target.value, page: 1 })}
          className={inputClass}
        />
        <select
          aria-label="Роль"
          value={filters.role}
          onChange={(e) => setFilters({ ...filters, role: e.target.value as UserFilters['role'], page: 1 })}
          className={inputClass}
        >
          <option value="">Все роли</option>
          <option value="CUSTOMER">{roleLabels.CUSTOMER}</option>
          <option value="MANAGER">{roleLabels.MANAGER}</option>
          <option value="ADMIN">{roleLabels.ADMIN}</option>
        </select>
      </div>

      <div className="mt-6 space-y-4">
        <ErrorBanner error={setActive.error} />
        {users.isPending ? (
          <PageSpinner />
        ) : users.isError ? (
          <ErrorBanner error={users.error} />
        ) : users.data.items.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-stone-300 px-6 py-12 text-center text-stone-500">Никого не нашли</p>
        ) : (
          <div className={`overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm ${users.isPlaceholderData ? 'opacity-60' : ''}`}>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 text-stone-500">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Пользователь
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Роль
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Статус
                  </th>
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">Действия</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {users.data.items.map((u) => (
                  <tr key={u.id} className={u.is_active ? '' : 'bg-stone-50 text-stone-500'}>
                    <td className="px-4 py-3">
                      <div className="font-medium">{u.full_name}</div>
                      <div className="break-all text-stone-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      {roleLabels[u.role]}
                      {u.restaurant && <div className="text-xs text-stone-500">{u.restaurant.name}</div>}
                    </td>
                    <td className="px-4 py-3">{u.is_active ? 'Активен' : <span className="font-medium text-red-700">Заблокирован</span>}</td>
                    <td className="px-4 py-3 text-right">
                      {u.id === auth.user?.id ? (
                        <span className="text-xs text-stone-500">это вы</span>
                      ) : u.is_active ? (
                        <button type="button" onClick={() => setBlocking(u)} className="rounded-md px-2 py-1 font-medium text-red-700 hover:bg-red-50">
                          Заблокировать
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={setActive.isPending}
                          onClick={() => setActive.mutate({ id: u.id, isActive: true })}
                          className="rounded-md px-2 py-1 font-medium text-green-700 hover:bg-green-50"
                        >
                          Разблокировать
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {users.data && <Pagination page={filters.page} total={users.data.total} pageSize={PAGE_SIZE} onPage={(page) => setFilters({ ...filters, page })} />}
      </div>

      <Dialog open={creating} onClose={() => setCreating(false)} title="Новый пользователь">
        <CreateUserForm onDone={() => setCreating(false)} />
      </Dialog>

      <Dialog open={blocking !== null} onClose={() => setBlocking(null)} title="Заблокировать пользователя?">
        {blocking && (
          <div className="space-y-4">
            <p className="text-stone-600">
              {blocking.full_name} ({blocking.email}) сразу потеряет доступ: все сессии будут завершены. Заказы и история сохранятся.
            </p>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setBlocking(null)} className="rounded-lg px-4 py-2.5 font-medium text-stone-600 hover:text-stone-900">
                Отмена
              </button>
              <button
                type="button"
                onClick={() => setActive.mutate({ id: blocking.id, isActive: false }, { onSettled: () => setBlocking(null) })}
                className="rounded-lg bg-red-600 px-4 py-2.5 font-medium text-white shadow-sm hover:bg-red-700"
              >
                Заблокировать
              </button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  )
}

function CreateUserForm({ onDone }: { onDone: () => void }) {
  const create = useCreateUser()
  const [error, setError] = useState<unknown>(null)
  const {
    register,
    handleSubmit,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm<UserForm>({ resolver: zodResolver(userSchema), defaultValues: { full_name: '', email: '', password: '', role: 'MANAGER' } })

  const onSubmit = handleSubmit(async (body) => {
    setError(null)
    try {
      await create.mutateAsync(body)
      onDone()
    } catch (e) {
      if (!applyServerErrors(e, setFieldError, ['full_name', 'email', 'password', 'role'])) setError(e)
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <ErrorBanner error={error} />
      <Field label="Имя" autoFocus autoComplete="off" error={errors.full_name?.message} {...register('full_name')} />
      <Field label="Email" type="email" autoComplete="off" error={errors.email?.message} {...register('email')} />
      <Field label="Пароль" type="password" autoComplete="new-password" hint="Передайте его сотруднику" error={errors.password?.message} {...register('password')} />
      <div className="space-y-1">
        <label htmlFor="new-user-role" className="block text-sm font-medium text-stone-700">
          Роль
        </label>
        <select id="new-user-role" className={inputClass} {...register('role')}>
          <option value="MANAGER">{roleLabels.MANAGER}</option>
          <option value="CUSTOMER">{roleLabels.CUSTOMER}</option>
        </select>
      </div>
      <p className="text-xs text-stone-500">Менеджера затем назначьте ресторану на странице «Рестораны».</p>
      <div className="flex justify-end gap-3">
        <button type="button" onClick={onDone} className="rounded-lg px-4 py-2.5 font-medium text-stone-600 hover:text-stone-900">
          Отмена
        </button>
        <button type="submit" disabled={isSubmitting} className="rounded-lg bg-brand-600 px-4 py-2.5 font-medium text-white shadow-sm hover:bg-brand-700 disabled:opacity-60">
          {isSubmitting ? 'Создаём…' : 'Создать'}
        </button>
      </div>
    </form>
  )
}
