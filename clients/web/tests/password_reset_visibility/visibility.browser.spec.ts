import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/password_reset_visibility/fixture.html')
})

test('one control reveals and hides the new password and confirmation together', async ({ page }) => {
  const password = page.getByRole('textbox', { name: 'Новый пароль', exact: true })
  const confirmation = page.getByRole('textbox', { name: 'Повторите пароль', exact: true })

  await expect(password).toHaveAttribute('type', 'password')
  await expect(confirmation).toHaveAttribute('type', 'password')
  await page.screenshot({ path: test.info().outputPath('password-reset-form.png'), fullPage: true })

  await password.fill('SyntheticPassword123!')
  await confirmation.fill('SyntheticPassword123!')
  const showButton = page.getByRole('button', { name: 'Показать пароли' })
  await expect(showButton).toHaveCount(1)

  await showButton.click()
  await expect(password).toHaveAttribute('type', 'text')
  await expect(confirmation).toHaveAttribute('type', 'text')
  const hideButton = page.getByRole('button', { name: 'Скрыть пароли' })
  await expect(hideButton).toHaveCount(1)
  await expect(hideButton).toHaveAttribute('aria-pressed', 'true')

  await hideButton.click()
  await expect(password).toHaveAttribute('type', 'password')
  await expect(confirmation).toHaveAttribute('type', 'password')
})

test('busy reset keeps the form and retry delay without consuming the link', async ({ page }) => {
  let calls = 0
  await page.route('**/api/v1/auth/password-reset/complete', async route => {
    calls++
    await route.fulfill({ status: 503, headers: { 'retry-after': '7' }, contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'AUTH_BUSY' } }) })
  })
  await page.getByRole('textbox', { name: 'Новый пароль', exact: true }).fill('SyntheticPassword123!')
  await page.getByRole('textbox', { name: 'Повторите пароль', exact: true }).fill('SyntheticPassword123!')
  await page.getByRole('button', { name: 'Изменить пароль' }).click()
  await expect(page.getByRole('alert')).toContainText('вручную через 7 с.')
  await expect(page.getByRole('textbox', { name: 'Новый пароль', exact: true })).toHaveValue('SyntheticPassword123!')
  await expect(page.getByRole('textbox', { name: 'Новый пароль', exact: true })).toBeEditable()
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0)
  await expect(page.locator('#password-reset-confirmation')).toHaveValue('SyntheticPassword123!')
  expect(calls).toBe(1)
  await page.screenshot({ path: test.info().outputPath('reset-capacity.png'), fullPage: true })
})

test('invalid preflight uses the generic unavailable-link result without retry', async ({ page }) => {
  let calls = 0
  await page.route('**/api/v1/auth/password-reset/complete', async route => {
    calls++
    await route.fulfill({ status: 400, contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'VALIDATION_FAILED', message: 'synthetic private infrastructure detail' } }) })
  })
  await page.getByRole('textbox', { name: 'Новый пароль', exact: true }).fill('SyntheticPassword123!')
  await page.getByRole('textbox', { name: 'Повторите пароль', exact: true }).fill('SyntheticPassword123!')
  await page.getByRole('button', { name: 'Изменить пароль' }).click()
  await expect(page.getByRole('alert')).toContainText('Ссылка недействительна или срок её действия истёк')
  await expect(page.getByRole('alert')).not.toContainText('private infrastructure')
  await expect(page.getByRole('button', { name: 'Перейти ко входу' })).toBeVisible()
  await expect(page.locator('input[type="password"]')).toHaveCount(0)
  expect(calls).toBe(1)
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0)
  await page.screenshot({ path: test.info().outputPath('reset-preflight-invalid.png'), fullPage: true })
})

test('valid reset retains the existing success result and clears password inputs', async ({ page }) => {
  let calls = 0
  await page.route('**/api/v1/auth/password-reset/complete', async route => {
    calls++
    await route.fulfill({ status: 204 })
  })
  await page.getByRole('textbox', { name: 'Новый пароль', exact: true }).fill('SyntheticPassword123!')
  await page.getByRole('textbox', { name: 'Повторите пароль', exact: true }).fill('SyntheticPassword123!')
  await page.getByRole('button', { name: 'Изменить пароль' }).click()
  await expect(page.getByRole('status')).toContainText('Пароль изменён')
  await expect(page.getByRole('button', { name: 'Перейти ко входу' })).toBeVisible()
  await expect(page.locator('input')).toHaveCount(0)
  expect(calls).toBe(1)
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0)
  await page.screenshot({ path: test.info().outputPath('reset-preflight-success.png'), fullPage: true })
})

test('reset focuses only the field that needs correction', async ({ page }) => {
  const first = page.locator('#password-reset-password')
  const second = page.locator('#password-reset-confirmation')
  const submit = page.getByRole('button', { name: 'Изменить пароль' })
  await first.fill('short')
  await second.fill('different')
  await submit.click()
  await expect(first).toBeFocused()
  await expect(first).toHaveAccessibleDescription(/Пароль должен содержать/)
  await expect(second).toHaveAttribute('aria-invalid', 'false')
  await first.fill('SyntheticPassword123!')
  await submit.click()
  await expect(second).toBeFocused()
  await expect(second).toHaveAccessibleDescription('Пароли не совпадают.')
  await expect(first).toHaveAttribute('aria-invalid', 'false')
})
