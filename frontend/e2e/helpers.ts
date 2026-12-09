import { expect, type APIRequestContext, type Page } from '@playwright/test'

// Seed accounts (section 17.3); the password comes from SEED_DEMO_PASSWORD
export const PASSWORD = process.env.E2E_PASSWORD ?? 'demo12345'
export const CUSTOMER = 'customer@foodrush.local'
export const BURGER_MANAGER = 'manager.burger@foodrush.local'

export const money = (koruny: number) => new RegExp(`${koruny}\\s*Kč`)

export async function login(page: Page, email: string) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Пароль').fill(PASSWORD)
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.getByRole('button', { name: 'Выйти' })).toBeVisible()
}

/** Thin API client for setup and clean-up that the scenario itself is not about. */
export class Api {
  private readonly request: APIRequestContext
  private readonly token: string

  private constructor(request: APIRequestContext, token: string) {
    this.request = request
    this.token = token
  }

  static async as(request: APIRequestContext, email: string): Promise<Api> {
    const r = await request.post('/api/v1/auth/login', { data: { email, password: PASSWORD } })
    expect(r.ok(), await r.text()).toBeTruthy()
    return new Api(request, (await r.json()).access_token)
  }

  async call(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, data?: unknown, headers: Record<string, string> = {}) {
    return this.request.fetch(`/api/v1${path}`, {
      method,
      data,
      headers: { Authorization: `Bearer ${this.token}`, ...headers },
    })
  }

  async json<T = any>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, data?: unknown, headers?: Record<string, string>): Promise<T> {
    const r = await this.call(method, path, data, headers)
    expect(r.ok(), `${method} ${path}: ${await r.text()}`).toBeTruthy()
    return r.status() === 204 ? (undefined as T) : r.json()
  }
}

export async function findDish(api: Api, restaurant: string, dish: string): Promise<{ restaurantId: string; dishId: string }> {
  const page = await api.json('GET', `/restaurants?q=${encodeURIComponent(restaurant)}`)
  const restaurantId = page.items[0].id
  const detail = await api.json('GET', `/restaurants/${restaurantId}`)
  return { restaurantId, dishId: detail.menu.find((d: { name: string }) => d.name === dish).id }
}

/** Places an order through the API: the cart is emptied first, then filled with `lines`. */
export async function placeOrder(customer: Api, lines: [dishId: string, quantity: number][]) {
  await customer.call('DELETE', '/cart')
  let total = 0
  for (const [dishId, quantity] of lines) {
    total = (await customer.json('POST', '/cart/items', { dish_id: dishId, quantity })).total_minor
  }
  return customer.json(
    'POST',
    '/orders',
    { delivery_address: 'Praha 1, Václavské náměstí 1', contact_phone: '+420777123456', expected_total_minor: total },
    { 'Idempotency-Key': crypto.randomUUID() },
  )
}

export function dishRow(page: Page, name: string) {
  return page.getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) })
}
