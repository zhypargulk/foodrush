import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import type {
  DishCreate,
  DishOut,
  DishUpdate,
  ManagerRestaurant,
  OrderScope,
  RestaurantUpdate,
  StaffOrderOut,
  StaffOrderPage,
  StatusChange,
} from '../../api/types'

const restaurantKey = ['manager', 'restaurant']
const dishesKey = ['manager', 'dishes']

/** Menu edits also change what customers see in the catalog (section 14.2 keys). */
function invalidateMenu(client: QueryClient) {
  return Promise.all([
    client.invalidateQueries({ queryKey: dishesKey }),
    client.invalidateQueries({ queryKey: restaurantKey }),
    client.invalidateQueries({ queryKey: ['restaurant'] }),
    client.invalidateQueries({ queryKey: ['restaurants'] }),
    client.invalidateQueries({ queryKey: ['cuisines'] }),
  ])
}

export function useManagerRestaurant() {
  return useQuery({ queryKey: restaurantKey, queryFn: () => api<ManagerRestaurant>('/manager/restaurant') })
}

export function useManagerDishes() {
  return useQuery({ queryKey: dishesKey, queryFn: () => api<DishOut[]>('/manager/dishes') })
}

export function useUpdateRestaurant() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: RestaurantUpdate) => api<ManagerRestaurant>('/manager/restaurant', { method: 'PATCH', body }),
    onSuccess: (restaurant) => {
      client.setQueryData(restaurantKey, restaurant)
      return invalidateMenu(client)
    },
  })
}

export function useCreateDish() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: DishCreate) => api<DishOut>('/manager/dishes', { method: 'POST', body }),
    onSuccess: () => invalidateMenu(client),
  })
}

export function useUpdateDish() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: DishUpdate }) =>
      api<DishOut>(`/manager/dishes/${id}`, { method: 'PATCH', body }),
    onSuccess: (dish) => {
      client.setQueryData<DishOut[]>(dishesKey, (list) => list?.map((d) => (d.id === dish.id ? dish : d)))
      return invalidateMenu(client)
    },
  })
}

export function useDeleteDish() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<void>(`/manager/dishes/${id}`, { method: 'DELETE' }),
    onSuccess: () => invalidateMenu(client),
  })
}

// --- Order board (section 10.3) ---

export function useBoard(scope: OrderScope) {
  const active = scope === 'active'
  return useQuery({
    queryKey: ['manager', 'orders', scope],
    queryFn: () => api<StaffOrderPage>(`/manager/orders?scope=${scope}&page_size=100`),
    // Section 13: the active board polls every 5 s even in a background tab
    refetchInterval: active ? 5000 : false,
    refetchIntervalInBackground: active,
  })
}

export function useChangeStatus() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ order, body }: { order: StaffOrderOut; body: Omit<StatusChange, 'expected_version'> }) =>
      api<StaffOrderOut>(`/manager/orders/${order.id}/status`, {
        method: 'POST',
        body: { ...body, expected_version: order.version },
      }),
    // Success or a 409 from a stale board: either way, redraw from the server
    onSettled: () => client.invalidateQueries({ queryKey: ['manager', 'orders'] }),
  })
}
