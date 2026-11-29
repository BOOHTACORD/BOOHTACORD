import { test, expect } from '@playwright/test'

test('unavailable login keeps masked editable credentials and waits for deliberate retry', async ({ page }) => {
  let requests = 0
  await page.route('**/api/v1/auth/login', async route => {
    requests++
    await route.fulfill({ status: 503, headers: { 'retry-after': '1', 'cache-control': 'no-store' },
      contentType: 'application/json', body: JSON.stringify({ error: { code: 'AUTH_UNAVAILABLE',
        message: 'Вход недоступен. Повторите вручную через 1 с.' } }) })
  })
  await page.goto('/tests/password_generation/fixture.html')
  await page.getByLabel('Логин').fill('synthetic-user')
  const password = page.getByLabel('Пароль', { exact: true })
  await password.fill('synthetic password')
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('вручную через 1 с.')
  await expect(password).toHaveValue('synthetic password')
  await expect(password).toHaveAttribute('type', 'password')
  await expect(password).toBeEditable()
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeEnabled()
  await page.waitForTimeout(1200)
  expect(requests).toBe(1)
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0)
  await page.screenshot({ path: test.info().outputPath('auth-unavailable.png'), fullPage: true })
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect.poll(() => requests).toBe(2)
})
