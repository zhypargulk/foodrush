import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { z } from 'zod'
import { ApiError } from '../../api/client'
import { newIdempotencyKey } from '../../api/idempotency'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Field } from '../../components/Field'
import { Money } from '../../components/Money'
import { formatMoney } from '../../components/formatMoney'
import { PageSpinner } from '../auth/RequireRole'
import { useAuth } from '../auth/AuthContext'
import { applyServerErrors } from '../auth/applyServerErrors'
import { address, phone } from '../auth/schemas'
import { CartSummary } from '../cart/CartSummary'
import { useCart } from '../cart/queries'
import { usePlaceOrder } from './queries'

const checkoutSchema = z.object({ delivery_address: address, contact_phone: phone })
type CheckoutForm = z.infer<typeof checkoutSchema>

export function CheckoutPage() {
  const auth = useAuth()
  const cart = useCart()
  const navigate = useNavigate()
  const place = usePlaceOrder()
  // One key per visit to this page, reused for retries until the order exists (10.2, step 2)
  const [idempotencyKey] = useState(newIdempotencyKey)
  const [error, setError] = useState<unknown>(null)
  const {
    register,
    handleSubmit,
    setError: setFieldError,
    formState: { errors },
  } = useForm<CheckoutForm>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: { delivery_address: auth.user?.default_address ?? '', contact_phone: auth.user?.phone ?? '' },
  })

  if (cart.isPending) return <PageSpinner />
  if (cart.isError) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <ErrorBanner error={cart.error} />
      </div>
    )
  }

  const data = cart.data
  if (data.items.length === 0 && !place.isPending && !place.isSuccess) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <h1 className="text-2xl font-semibold tracking-tight">Оформление заказа</h1>
        <p className="mt-4 text-stone-600">Корзина пуста.</p>
        <Link to="/" className="mt-3 inline-block font-medium text-brand-700 hover:underline">
          Выбрать ресторан
        </Link>
      </div>
    )
  }

  const onSubmit = handleSubmit(async (form) => {
    setError(null)
    try {
      const order = await place.mutateAsync({
        idempotencyKey,
        body: { ...form, expected_total_minor: data.total_minor },
      })
      navigate(`/orders/${order.id}`, { replace: true, state: { placed: true } })
    } catch (e) {
      if (!applyServerErrors(e, setFieldError, ['delivery_address', 'contact_phone'])) setError(e)
    }
  })

  const priceChanged = error instanceof ApiError && error.code === 'PRICE_CHANGED'
  const newTotal = priceChanged ? (error.details.total_minor as number | undefined) : undefined

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <Link to="/cart" className="text-sm font-medium text-brand-700 hover:underline">
        ← Вернуться в корзину
      </Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">Оформление заказа</h1>

      <form onSubmit={onSubmit} noValidate className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem] lg:items-start">
        <div className="space-y-6">
          {priceChanged ? (
            <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Цены изменились{newTotal !== undefined ? `, новый итог — ${formatMoney(newTotal)}` : ''}. Проверьте заказ и подтвердите ещё раз.
            </div>
          ) : (
            <ErrorBanner error={error} />
          )}

          <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="font-semibold">Доставка</h2>
            <Field label="Адрес доставки" autoComplete="street-address" error={errors.delivery_address?.message} {...register('delivery_address')} />
            <Field label="Телефон для связи" type="tel" autoComplete="tel" placeholder="+420777123456" error={errors.contact_phone?.message} {...register('contact_phone')} />
            <p className="text-xs text-stone-500">Адрес и телефон сохранятся только в этом заказе; профиль не изменится.</p>
          </section>

          <section aria-label="Состав заказа" className="rounded-2xl border border-stone-200 bg-white px-6 shadow-sm">
            <h2 className="pt-5 font-semibold">{data.restaurant?.name}</h2>
            <ul className="divide-y divide-stone-100">
              {data.items.map((item) => (
                <li key={item.dish_id} className="flex items-baseline justify-between gap-4 py-3 text-sm">
                  <span className={item.is_available ? '' : 'text-stone-500 line-through'}>
                    {item.name} × {item.quantity}
                  </span>
                  <Money minor={item.line_total_minor} />
                </li>
              ))}
            </ul>
          </section>
        </div>

        <CartSummary cart={data}>
          <p className="rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-600">
            Оплата имитируется: деньги не списываются, заказ сразу считается оплаченным.
          </p>
          <button
            type="submit"
            disabled={!data.can_checkout || place.isPending}
            className="w-full rounded-lg bg-brand-600 px-4 py-2.5 font-medium text-white shadow-sm hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {place.isPending ? 'Оформляем…' : 'Подтвердить и оплатить'}
          </button>
        </CartSummary>
      </form>
    </div>
  )
}
