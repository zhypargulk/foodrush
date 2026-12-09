import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end scenarios A–F (section 17.1) against a running app with seed data:
 * `docker compose up` (default, port 8080) or the dev servers via E2E_BASE_URL=http://localhost:5173.
 * The scenarios share the seed restaurants, so they run one at a time.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 60_000,
  expect: { timeout: 10_000 }, // status polling runs every 5 s
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8080',
    locale: 'ru-RU',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
