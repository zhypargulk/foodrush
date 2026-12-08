import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { DishCreate, DishOut, DishUpdate, ManagerRestaurant, RestaurantUpdate } from '../../api/types'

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
