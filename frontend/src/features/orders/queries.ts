import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { OrderCreate, OrderOut, OrderPage, OrderScope } from '../../api/types'
import { cartKey } from '../cart/queries'
import { orderPollInterval } from './status'

export const PAGE_SIZE = 10

export function useOrders(scope: OrderScope, page: number) {
  return useQuery({
    queryKey: ['orders', { scope, page }],
    queryFn: () => api<OrderPage>(`/orders?scope=${scope}&page=${page}&page_size=${PAGE_SIZE}`),
    placeholderData: keepPreviousData,
    refetchInterval: scope === 'active' ? 15_000 : false, // paused while the tab is hidden (13)
  })
}

export function useOrder(id: string) {
  return useQuery({
    queryKey: ['order', id],
    queryFn: () => api<OrderOut>(`/orders/${encodeURIComponent(id)}`),
    refetchInterval: (query) => orderPollInterval(query.state.data?.status),
  })
}

export function usePlaceOrder() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ body, idempotencyKey }: { body: OrderCreate; idempotencyKey: string }) =>
      api<OrderOut>('/orders', { method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey } }),
    onSuccess: (order) => {
      client.setQueryData(['order', order.id], order)
      // Not awaited: the page navigates to the order before the emptied cart arrives
      void client.invalidateQueries({ queryKey: cartKey })
      void client.invalidateQueries({ queryKey: ['orders'] })
    },
    // 409: the cart changed under us; reload it so the page shows why (10.2, step 7)
    onError: () => client.invalidateQueries({ queryKey: cartKey }),
  })
}

export function useCancelOrder(id: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (reason: string) =>
      api<OrderOut>(`/orders/${id}/cancel`, { method: 'POST', body: { reason: reason.trim() || null } }),
    onSuccess: (order) => {
      client.setQueryData(['order', id], order)
      return client.invalidateQueries({ queryKey: ['orders'] })
    },
    // Usually the restaurant accepted it a moment ago: show the new status (10.4)
    onError: () => client.invalidateQueries({ queryKey: ['order', id] }),
  })
}
