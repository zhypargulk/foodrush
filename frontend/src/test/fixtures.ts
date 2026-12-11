import type {
  AdminRestaurantOut,
  AdminUserOut,
  CartOut,
  DishOut,
  ManagerRestaurant,
  OrderOut,
  OrderSummary,
  RestaurantCard,
  RestaurantDetail,
  StaffOrderOut,
  UserOut,
} from '../api/types'

// Shapes follow the generated API types, so a schema change breaks the tests at compile time

const user = (role: UserOut['role'], extra: Partial<UserOut> = {}): UserOut => ({
  id: `u-${role.toLowerCase()}`,
  email: `${role.toLowerCase()}@foodrush.local`,
  full_name: { CUSTOMER: 'Демо Клиент', MANAGER: 'Менеджер Бургеров', ADMIN: 'Администратор' }[role],
  role,
  phone: null,
  default_address: null,
  restaurant: null,
  created_at: '2026-12-01T10:00:00Z',
  ...extra,
})

export const customer = user('CUSTOMER', { phone: '+420777123456', default_address: 'Praha 1, Václavské náměstí 1' })
export const manager = user('MANAGER', { restaurant: { id: 'r-burger', name: 'Burger Point' } })
export const admin = user('ADMIN')

export const burgerPoint: RestaurantCard = {
  id: 'r-burger',
  name: 'Burger Point',
  cuisine: 'Американская',
  description: 'Бургеры и салаты',
  image_url: '/images/cover-burger-point.jpg',
  accepting_orders: true,
}
export const pizzaRoma: RestaurantCard = { id: 'r-pizza', name: 'Pizza Roma', cuisine: 'Итальянская', description: '', image_url: null, accepting_orders: true }
export const sushiGo: RestaurantCard = { id: 'r-sushi', name: 'Sushi Go', cuisine: 'Японская', description: 'Роллы', image_url: null, accepting_orders: false }

export const burger: DishOut = { id: 'd-burger', name: 'Бургер', description: 'Говяжья котлета', price_minor: 15000, image_url: '/images/burger.jpg', is_available: true }
export const salad: DishOut = { id: 'd-salad', name: 'Салат', description: '', price_minor: 12000, image_url: null, is_available: true }
export const pizza: DishOut = { id: 'd-pizza', name: 'Пицца', description: '', price_minor: 20000, image_url: null, is_available: true }

export const burgerMenu: RestaurantDetail = { ...burgerPoint, menu: [burger, salad] }
export const pizzaMenu: RestaurantDetail = { ...pizzaRoma, menu: [pizza] }

export const page = <T>(items: T[], total = items.length, pageNumber = 1, pageSize = 20) => ({ items, total, page: pageNumber, page_size: pageSize })

/** Scenario A cart: 2 × burger + 1 × salad = 420 Kč. */
export function cart(overrides: Partial<CartOut> = {}): CartOut {
  return {
    restaurant: { id: 'r-burger', name: 'Burger Point', can_order: true },
    items: [
      { dish_id: 'd-burger', name: 'Бургер', image_url: '/images/burger.jpg', unit_price_minor: 15000, quantity: 2, line_total_minor: 30000, is_available: true },
      { dish_id: 'd-salad', name: 'Салат', image_url: null, unit_price_minor: 12000, quantity: 1, line_total_minor: 12000, is_available: true },
    ],
    total_minor: 42000,
    currency: 'CZK',
    can_checkout: true,
    problems: [],
    ...overrides,
  }
}

export const emptyCart: CartOut = {
  restaurant: null,
  items: [],
  total_minor: 0,
  currency: 'CZK',
  can_checkout: false,
  problems: [{ code: 'CART_EMPTY', dish_id: null }],
}

export function order(overrides: Partial<OrderOut> = {}): OrderOut {
  return {
    id: 'o-1',
    order_number: 'FR-000001',
    restaurant: { id: 'r-burger', name: 'Burger Point' },
    status: 'PLACED',
    items: [
      { dish_name: 'Бургер', unit_price_minor: 15000, quantity: 2, line_total_minor: 30000 },
      { dish_name: 'Салат', unit_price_minor: 12000, quantity: 1, line_total_minor: 12000 },
    ],
    total_minor: 42000,
    currency: 'CZK',
    delivery_address: 'Praha 1, Václavské náměstí 1',
    contact_phone: '+420777123456',
    status_reason: null,
    version: 1,
    created_at: '2026-12-10T12:40:00Z',
    history: [{ status: 'PLACED', at: '2026-12-10T12:40:00Z', reason: null }],
    allowed_actions: ['CANCELLED'],
    ...overrides,
  }
}

export function summary(overrides: Partial<OrderSummary> = {}): OrderSummary {
  const { history: _h, allowed_actions: _a, ...rest } = order()
  return { ...rest, ...overrides }
}

export function staffOrder(overrides: Partial<StaffOrderOut> = {}): StaffOrderOut {
  return { ...order({ allowed_actions: ['ACCEPTED', 'REJECTED'] }), customer_name: 'Демо Клиент', ...overrides }
}

export function managerRestaurant(overrides: Partial<ManagerRestaurant> = {}): ManagerRestaurant {
  return { ...burgerMenu, is_active: true, ...overrides }
}

export function adminRestaurant(overrides: Partial<AdminRestaurantOut> = {}): AdminRestaurantOut {
  return {
    ...burgerPoint,
    is_active: true,
    managers: [{ id: 'u-manager', full_name: 'Менеджер Бургеров', email: 'manager@foodrush.local' }],
    created_at: '2026-12-01T10:00:00Z',
    ...overrides,
  }
}

export function adminUser(overrides: Partial<AdminUserOut> = {}): AdminUserOut {
  const { id, email, full_name, role, phone, restaurant, created_at } = customer
  return { id, email, full_name, role, phone, restaurant, created_at, is_active: true, ...overrides }
}
