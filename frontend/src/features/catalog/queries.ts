import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { RestaurantDetail, RestaurantPage } from '../../api/types'

export const PAGE_SIZE = 12

export type CatalogFilters = {
  q: string
  cuisine: string
  accepting: boolean
  page: number
}

function toQuery(filters: CatalogFilters): string {
  const params = new URLSearchParams({ page: String(filters.page), page_size: String(PAGE_SIZE) })
  if (filters.q) params.set('q', filters.q)
  if (filters.cuisine) params.set('cuisine', filters.cuisine)
  if (filters.accepting) params.set('accepting', 'true')
  return params.toString()
}

// Cache keys from section 14.2
export function useRestaurants(filters: CatalogFilters) {
  return useQuery({
    queryKey: ['restaurants', filters],
    queryFn: () => api<RestaurantPage>(`/restaurants?${toQuery(filters)}`),
    placeholderData: keepPreviousData,
  })
}

export function useRestaurant(id: string) {
  return useQuery({
    queryKey: ['restaurant', id],
    queryFn: () => api<RestaurantDetail>(`/restaurants/${encodeURIComponent(id)}`),
  })
}

export function useCuisines() {
  return useQuery({
    queryKey: ['cuisines'],
    queryFn: () => api<string[]>('/cuisines'),
    staleTime: 5 * 60_000,
  })
}
