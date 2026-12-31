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
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeEnabled()
  await page.waitForTimeout(1200)
  expect(requests).toBe(1)
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0)
  await page.screenshot({ path: test.info().outputPath('auth-unavailable.png'), fullPage: true })
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect.poll(() => requests).toBe(2)
})

test('account creation switches to login and retries only login', async ({ page }) => {
  let registrations = 0
  let logins = 0
  await page.route('**/api/v1/auth/register', async route => {
    registrations++
    await route.fulfill({ status: 201 })
  })
  await page.route('**/api/v1/auth/login', async route => {
    logins++
    await route.fulfill({ status: 401 })
  })
  await page.goto('/tests/password_generation/fixture.html')
  await page.getByRole('button', { name: 'Создать аккаунт' }).click()
  await expect(page.getByRole('heading')).toContainText('Создать аккаунт')
  const login = page.getByLabel('Логин', { exact: true })
  const password = page.getByLabel('Пароль', { exact: true })
  await login.fill('!')
  await password.fill('example-for-test')
  await password.press('Enter')
  await expect(login).toBeFocused()
  await expect(login).toHaveAccessibleDescription(/Логин/)
  await expect(password).toHaveAttribute('aria-invalid', 'false')
  await login.fill('member')
  await password.press('Enter')
  await expect(page.getByRole('alert')).toContainText('Не удалось войти')
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0)
  await expect(password).toHaveAttribute('autocomplete', 'current-password')
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect.poll(() => logins).toBe(2)
  expect(registrations).toBe(1)
})

test('network loss keeps each auth mode distinct from field errors', async ({ page }) => {
  const calls: string[] = []
  await page.route('**/api/v1/auth/*', async route => {
    calls.push(new URL(route.request().url()).pathname.split('/').pop()!)
    await route.abort('internetdisconnected')
  })
  await page.goto('/tests/password_generation/fixture.html')
  for (const create of [false, true]) {
    const title = create ? 'Создать аккаунт' : 'Вход'
    const action = create ? 'Создать аккаунт' : 'Войти'
    if (create) await page.getByRole('button', { name: title, exact: true }).click()
    const heading = page.getByRole('heading', { name: title, exact: true })
    const submit = page.getByRole('button', { name: action, exact: true })
    const password = page.getByLabel('Пароль', { exact: true })
    const login = page.getByLabel('Логин', { exact: true })
    await expect(heading).toBeVisible()
    await login.fill('!')
    await password.fill('synthetic sample text')
    await submit.click()
    await expect(login).toBeFocused()
    await expect(login).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByRole('alert')).toHaveCount(0)
    await login.fill('synthetic-user')
    await submit.click()
    await expect(page.getByRole('alert')).toContainText('Нет соединения с сервером')
    await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0)
    await expect(heading).toBeVisible()
    await expect(submit).toBeEnabled()
    await expect(password).toHaveAttribute('autocomplete', create ? 'new-password' : 'current-password')
    await expect(password).toHaveAttribute('type', 'password')
    await expect(password).toHaveValue('synthetic sample text')
    await password.fill('')
    await login.fill('')
  }
  expect(calls).toEqual(['login', 'register'])
})
