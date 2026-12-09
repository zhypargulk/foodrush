import { expect, test } from '@playwright/test'

// Acceptance criterion 1: registration, login, profile
test('register, log out, log in, edit profile', async ({ page }) => {
  const email = `e2e.${Date.now()}@example.com`

  await page.goto('/register')
  await page.getByLabel('Имя').fill('Тест Тестов')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Пароль').fill('secret123')
  await page.getByRole('button', { name: 'Создать учётную запись' }).click()
  await expect(page.getByRole('link', { name: 'Тест Тестов' })).toBeVisible()

  await page.getByRole('button', { name: 'Выйти' }).click()
  await expect(page.getByRole('link', { name: 'Войти' })).toBeVisible()

  await page.goto('/login')
  await page.getByLabel('Email').fill(email.toUpperCase())
  await page.getByLabel('Пароль').fill('secret123')
  await page.getByRole('button', { name: 'Войти' }).click()

  await page.getByRole('link', { name: 'Тест Тестов' }).click()
  await expect(page.getByText(email)).toBeVisible()
  await page.getByLabel('Телефон').fill('+420777000111')
  await page.getByRole('button', { name: 'Сохранить' }).click()
  await expect(page.getByText('Сохранено')).toBeVisible()

  // The session survives a reload (refresh cookie)
  await page.reload()
  await expect(page.getByLabel('Телефон')).toHaveValue('+420777000111')
})

test('wrong password is rejected', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('customer@foodrush.local')
  await page.getByLabel('Пароль').fill('not-the-password1')
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.getByRole('alert')).toContainText('Неверный email или пароль')
})
