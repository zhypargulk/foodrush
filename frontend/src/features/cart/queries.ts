import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { CartItemAdd, CartOut } from '../../api/types'
import { useAuth } from '../auth/AuthContext'

export const cartKey = ['cart']

/** The customer's cart; the header counter reads the same cache entry (section 14.2). */
export function useCart() {
  const auth = useAuth()
  return useQuery({
    queryKey: cartKey,
    queryFn: () => api<CartOut>('/cart'),
    enabled: auth.user?.role === 'CUSTOMER',
    refetchOnWindowFocus: true, // the menu may have changed while the tab was hidden (13)
  })
}

/** The server returns the whole cart; it goes straight into the cache, no optimistic updates. */
function useCartMutation<V>(mutationFn: (variables: V) => Promise<CartOut>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: (cart) => client.setQueryData(cartKey, cart),
    // A refused change usually means the menu moved on: show the cart as it is now
    onError: () => client.invalidateQueries({ queryKey: cartKey }),
  })
}

export function useAddToCart() {
  return useCartMutation((body: CartItemAdd) => api<CartOut>('/cart/items', { method: 'POST', body }))
}

export function useSetQuantity() {
  return useCartMutation(({ dishId, quantity }: { dishId: string; quantity: number }) =>
    api<CartOut>(`/cart/items/${dishId}`, { method: 'PATCH', body: { quantity } }),
  )
}

export function useRemoveFromCart() {
  return useCartMutation((dishId: string) => api<CartOut>(`/cart/items/${dishId}`, { method: 'DELETE' }))
}

export function useClearCart() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<void>('/cart', { method: 'DELETE' }),
    onSettled: () => client.invalidateQueries({ queryKey: cartKey }),
  })
}

export function cartCount(cart: CartOut | undefined): number {
  return cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0
}
