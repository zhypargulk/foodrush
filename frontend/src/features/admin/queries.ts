import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import type {
  AdminRestaurantCreate,
  AdminRestaurantOut,
  AdminRestaurantPage,
  AdminRestaurantUpdate,
  AdminUserCreate,
  AdminUserOut,
  AdminUserPage,
  UserRole,
} from '../../api/types'

export const PAGE_SIZE = 20

export type RestaurantFilters = { q: string; active: '' | 'true' | 'false'; page: number }
export type UserFilters = { q: string; role: '' | UserRole; page: number }

function query(params: Record<string, string | number>): string {
  const search = new URLSearchParams({ page_size: String(PAGE_SIZE) })
  for (const [key, value] of Object.entries(params)) if (value !== '') search.set(key, String(value))
  return search.toString()
}

/** Admin changes are visible in the catalog and on the admin pages. */
function refreshAll(client: QueryClient) {
  return Promise.all(
    [['admin'], ['restaurants'], ['restaurant'], ['cuisines']].map((queryKey) => client.invalidateQueries({ queryKey })),
  )
}

export function useAdminRestaurants(filters: RestaurantFilters) {
  return useQuery({
    queryKey: ['admin', 'restaurants', filters],
    queryFn: () => api<AdminRestaurantPage>(`/admin/restaurants?${query({ q: filters.q, is_active: filters.active, page: filters.page })}`),
    placeholderData: keepPreviousData,
  })
}

export function useAdminUsers(filters: UserFilters, enabled = true) {
  return useQuery({
    queryKey: ['admin', 'users', filters],
    queryFn: () => api<AdminUserPage>(`/admin/users?${query({ q: filters.q, role: filters.role, page: filters.page })}`),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useCreateRestaurant() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: AdminRestaurantCreate) => api<AdminRestaurantOut>('/admin/restaurants', { method: 'POST', body }),
    onSuccess: () => refreshAll(client),
  })
}

export function useUpdateRestaurant() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: AdminRestaurantUpdate }) =>
      api<AdminRestaurantOut>(`/admin/restaurants/${id}`, { method: 'PATCH', body }),
    onSuccess: () => refreshAll(client),
  })
}

export function useAssignManager() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ restaurantId, userId, assign }: { restaurantId: string; userId: string; assign: boolean }) =>
      api<void>(`/admin/restaurants/${restaurantId}/managers/${userId}`, { method: assign ? 'PUT' : 'DELETE' }),
    onSuccess: () => refreshAll(client),
  })
}

export function useCreateUser() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: AdminUserCreate) => api<AdminUserOut>('/admin/users', { method: 'POST', body }),
    onSuccess: () => refreshAll(client),
  })
}

export function useSetUserActive() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api<AdminUserOut>(`/admin/users/${id}`, { method: 'PATCH', body: { is_active: isActive } }),
    onSuccess: () => refreshAll(client),
  })
}
