import { expect, test } from '@playwright/test'
import { accountsBody, desktopMenuReset, desktopMenuSave, memberAccount, mountMemberShell, openDesktopMenu, visibleSaveLabel } from './member_save_fixture'

// The owner busy model on the members leaf: the single busy ref distinguishes the running
// command by the pending announcement, so a pending password reset never marks Save busy even
// though both controls share the disabled gate. The denied and conflict paths keep their exact
// owner behavior behind the shared button: 401/403 denial with the draft retained until an
// explicit refresh, and 409 captured into the untouched Comparison leaf with a reload.

test('a pending password reset keeps Save un-busy while both controls share the disabled gate', async ({ page }) => {
  let release!: () => void, resetPosts = 0
  const released = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/password-reset-links**', async route => {
    resetPosts++
    await released
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ url: 'https://example.invalid/reset', expires_at: '2026-10-02T12:00:00Z' }) })
  })
  await page.route('**/api/v1/admin/accounts**', route => route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) }))
  await mountMemberShell(page)
  await openDesktopMenu(page)
  const save = desktopMenuSave(page)
  await expect(save).toBeEnabled()
  await desktopMenuReset(page).click()
  await expect(page.locator('.admin-directory .admin-status')).toHaveText('Создаём ссылку восстановления…')
  await expect(save).toBeDisabled()
  await expect(save).not.toHaveAttribute('aria-busy')
  await expect(visibleSaveLabel(save)).toHaveText('Сохранить')
  release()
  await expect(page.getByRole('dialog', { name: 'Одноразовая ссылка для @member' })).toBeVisible()
  expect(resetPosts).toBe(1)
})

test('denied and conflict responses keep the owner semantics behind the shared save button', async ({ page }) => {
  let fault = 403
  await page.route('**/api/v1/admin/accounts**', async route => {
    const request = route.request()
    if (request.method() === 'GET') { await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) }); return }
    if (fault === 200) { await route.fulfill({ status: 200, body: '' }); return }
    await route.fulfill({ status: fault, contentType: 'application/json', body: JSON.stringify({ error: { code: `FIXTURE_${fault}`, message: `Fixture HTTP ${fault}` } }) })
  })
  await mountMemberShell(page)
  await openDesktopMenu(page)
  const save = desktopMenuSave(page)
  const role = page.locator('.admin-account-actions-menu').getByLabel('Роль: member', { exact: true })
  await role.selectOption('ADMINISTRATOR')
  await save.click()
  await expect(page.locator('.admin-directory .admin-error')).toHaveText('Нет доступа к этому действию.')
  await expect(save).toBeDisabled()
  await expect(role).toHaveValue('ADMINISTRATOR')
  fault = 200
  await page.getByRole('button', { name: 'Обновить', exact: true }).click()
  await expect(save).toBeEnabled()
  await expect(page.locator('.admin-directory .admin-error')).toHaveCount(0)
  fault = 409
  await save.click()
  await expect(page.locator('.admin-directory .admin-error')).toContainText('Fixture HTTP 409')
  await expect(page.getByRole('region', { name: 'Сравнение конфликтующих изменений' })).toBeVisible()
  await expect(role).toHaveValue('ADMINISTRATOR')
})