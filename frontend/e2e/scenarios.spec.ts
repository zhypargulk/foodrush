import { expect, test, type Page } from '@playwright/test'
import { Api, BURGER_MANAGER, CUSTOMER, dishRow, findDish, login, money, placeOrder } from './helpers.ts'

// PRD scenarios A–F on the seed data: Burger Point (burger 150, salad 120), Pizza Roma (pizza 200)

let customer: Api
let manager: Api
let burger: { restaurantId: string; dishId: string }
let salad: { restaurantId: string; dishId: string }

test.beforeEach(async ({ request }) => {
  customer = await Api.as(request, CUSTOMER)
  manager = await Api.as(request, BURGER_MANAGER)
  burger = await findDish(customer, 'Burger Point', 'Бургер')
  salad = await findDish(customer, 'Burger Point', 'Салат')
  await customer.call('DELETE', '/cart')
})

async function addFromMenu(page: Page, dish: string, times = 1) {
  for (let i = 1; i <= times; i++) {
    await dishRow(page, dish).getByRole('button', { name: 'В корзину' }).click()
    await expect(dishRow(page, dish).getByText(`В корзине: ${i}`)).toBeVisible()
  }
}

test('A: two burgers and a salad make 420 Kč, and the order is placed', async ({ page }) => {
  await login(page, CUSTOMER)
  await page.getByRole('link', { name: /Burger Point/ }).click()
  await addFromMenu(page, 'Бургер', 2)
  await addFromMenu(page, 'Салат')

  await page.getByRole('navigation', { name: 'Основная навигация' }).getByRole('link', { name: /Корзина/ }).click()
  await expect(page.getByRole('complementary', { name: 'Итог' })).toContainText(money(420))

  await page.getByRole('link', { name: 'Оформить заказ' }).click()
  await expect(page.getByLabel('Адрес доставки')).toHaveValue('Praha 1, Václavské náměstí 1')
  await page.getByRole('button', { name: 'Подтвердить и оплатить' }).click()

  await expect(page.getByRole('status')).toContainText(/Заказ FR-\d{6} оформлен/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Заказ FR-\d{6}/)
  await expect(page.getByText('Оформлен').first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Состав заказа' })).toContainText(money(420))
})

test('C: a dish from another restaurant asks before replacing the cart', async ({ page }) => {
  await customer.json('POST', '/cart/items', { dish_id: burger.dishId, quantity: 1 })
  await login(page, CUSTOMER)
  await page.getByRole('link', { name: /Pizza Roma/ }).click()

  await dishRow(page, 'Пицца').getByRole('button', { name: 'В корзину' }).click()
  const dialog = page.getByRole('dialog', { name: 'Начать новую корзину?' })
  await expect(dialog).toContainText('Burger Point')
  await dialog.getByRole('button', { name: 'Нет, оставить' }).click()
  await expect(dialog).toBeHidden()
  expect((await customer.json('GET', '/cart')).items.map((i: { name: string }) => i.name)).toEqual(['Бургер'])

  await dishRow(page, 'Пицца').getByRole('button', { name: 'В корзину' }).click()
  await dialog.getByRole('button', { name: 'Да, очистить и добавить' }).click()
  await expect(dishRow(page, 'Пицца').getByText('В корзине: 1')).toBeVisible()
  const cart = await customer.json('GET', '/cart')
  expect([cart.restaurant.name, cart.total_minor]).toEqual(['Pizza Roma', 20000])
})

test('D: the manager moves an order to Completed and the customer sees every status', async ({ browser }) => {
  const order = await placeOrder(customer, [[burger.dishId, 1]])

  const customerPage = await (await browser.newContext()).newPage()
  await login(customerPage, CUSTOMER)
  await customerPage.goto(`/orders/${order.id}`)
  await expect(customerPage.getByRole('heading', { level: 1 })).toContainText(order.order_number)

  const managerPage = await (await browser.newContext()).newPage()
  await login(managerPage, BURGER_MANAGER)
  await expect(managerPage).toHaveURL(/\/manager\/orders/)
  const card = managerPage.getByRole('article', { name: `Заказ ${order.order_number}` })

  for (const [button, label] of [
    ['Принять', 'Принят'],
    ['Начать готовить', 'Готовится'],
    ['Готов к выдаче', 'Готов'],
    ['Выполнен', 'Выполнен'],
  ]) {
    await card.getByRole('button', { name: button }).click()
    // The customer page polls every 5 s (section 13)
    await expect(customerPage.locator('header').getByText(label, { exact: true })).toBeVisible()
  }
  await expect(card).toBeHidden() // a completed order moves to the archive
  await expect(customerPage.getByRole('button', { name: 'Отменить заказ' })).toBeHidden()
})

test('E: invalid transitions are refused by the server', async ({ page }) => {
  const order = await placeOrder(customer, [[burger.dishId, 1]])

  // PLACED → COMPLETED straight through the API
  const jump = await manager.call('POST', `/manager/orders/${order.id}/status`, { status: 'COMPLETED', expected_version: 1 })
  expect(jump.status()).toBe(409)
  expect((await jump.json()).error.details).toEqual({ from: 'PLACED', to: 'COMPLETED', allowed: ['ACCEPTED', 'REJECTED'] })

  // Once accepted, the customer can no longer cancel: no button, and the API refuses
  await manager.json('POST', `/manager/orders/${order.id}/status`, { status: 'ACCEPTED', expected_version: 1 })
  const cancel = await customer.call('POST', `/orders/${order.id}/cancel`)
  expect(cancel.status()).toBe(409)
  expect((await cancel.json()).error.code).toBe('INVALID_STATUS_TRANSITION')

  await login(page, CUSTOMER)
  await page.goto(`/orders/${order.id}`)
  await expect(page.locator('header').getByText('Принят', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Отменить заказ' })).toBeHidden()
})

test('B: a price change does not touch an existing order', async ({ page }) => {
  const order = await placeOrder(customer, [[burger.dishId, 1]])
  try {
    await login(page, BURGER_MANAGER)
    await page.goto('/manager/menu')
    await page.getByRole('row', { name: /Бургер/ }).getByRole('button', { name: 'Изменить' }).click()
    const dialog = page.getByRole('dialog', { name: 'Изменить блюдо' })
    await dialog.getByLabel('Цена, Kč').fill('230')
    await dialog.getByRole('button', { name: 'Сохранить' }).click()
    await expect(page.getByRole('row', { name: /Бургер/ })).toContainText(money(230))

    const after = await customer.json('GET', `/orders/${order.id}`)
    expect([after.total_minor, after.items[0].unit_price_minor]).toEqual([15000, 15000])

    await page.getByRole('button', { name: 'Выйти' }).click()
    await login(page, CUSTOMER)
    await page.goto('/orders?scope=active')
    await expect(page.getByRole('link', { name: new RegExp(order.order_number) })).toContainText(money(150))
  } finally {
    await manager.json('PATCH', `/manager/dishes/${burger.dishId}`, { price_minor: 15000 })
  }
})

test('F: an unavailable dish blocks checkout until it is removed', async ({ page }) => {
  await customer.json('POST', '/cart/items', { dish_id: burger.dishId, quantity: 2 })
  await customer.json('POST', '/cart/items', { dish_id: salad.dishId, quantity: 1 })
  try {
    // The manager switches the salad off while it sits in the customer's cart
    await login(page, BURGER_MANAGER)
    await page.goto('/manager/menu')
    await page.getByRole('switch', { name: 'Салат: доступно для заказа' }).click()
    await expect(page.getByRole('switch', { name: 'Салат: доступно для заказа' })).toHaveAttribute('aria-checked', 'false')
    await page.getByRole('button', { name: 'Выйти' }).click()

    await login(page, CUSTOMER)
    await page.goto('/checkout')
    await expect(page.getByRole('alert')).toContainText('«Салат» больше недоступно')
    await expect(page.getByRole('button', { name: 'Подтвердить и оплатить' })).toBeDisabled()

    await page.goto('/cart')
    await page.getByRole('button', { name: 'Удалить Салат' }).click()
    await expect(page.getByRole('complementary', { name: 'Итог' })).toContainText(money(300))
    await page.getByRole('link', { name: 'Оформить заказ' }).click()
    await page.getByRole('button', { name: 'Подтвердить и оплатить' }).click()
    await expect(page.getByRole('status')).toContainText('оформлен')
    await expect(page.getByRole('region', { name: 'Состав заказа' })).not.toContainText('Салат')
  } finally {
    await manager.json('PATCH', `/manager/dishes/${salad.dishId}`, { is_available: true })
  }
})
