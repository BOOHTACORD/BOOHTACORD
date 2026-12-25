import { expect, test, type Locator, type Page } from '@playwright/test'
import { mountRoleShell } from './role_policy_shell_fixture'
import { desktopMenuSave, memberAccount, mountMemberShell, openDesktopMenu, visibleSaveLabel } from './member_save_fixture'
import { holdGate } from './admin_channel_rename_refresh_fixture'

// The owner busy-gate regressions of the shared comparison decision: the Comparison applyBusy
// announcement is reserved for the actually admitted reviewed mutation, so a held role review GET
// or a held member list GET can never paint «Применяем…» and aria-busy on the comparison apply
// while no write is in flight. The shared parent gate keeps both decisions disabled with their
// honest idle labels throughout the unrelated readback, and the synchronous member acceptance
// never advertises a write even after the gate lifts.

const comparisonRegion = (page: Page): Locator => page.getByRole('region', { name: 'Сравнение конфликтующих изменений' })
const comparisonApply = (page: Page): Locator => comparisonRegion(page).locator('button').filter({ hasText: /Проверено — применить моё изменение|Применяем/ })
const comparisonRefresh = (page: Page): Locator => comparisonRegion(page).getByRole('button', { name: 'Обновить сравнение', exact: true })
const emptyPermissions = { 'channel.text.create': false, 'channel.text.delete': false, 'channel.voice.create': false, 'channel.voice.delete': false, 'category.create': false, 'category.delete': false }
const roleBody = (revision: number): string => JSON.stringify({ revision, roles: [
  { role: 'ADMINISTRATOR', display_name: 'Администратор', editable: false, permissions: Object.fromEntries(Object.keys(emptyPermissions).map(key => [key, true])) },
  { role: 'MEMBER', display_name: 'Пользователь', editable: true, permissions: { ...emptyPermissions } } ] })

test('a held role review GET keeps the comparison apply honestly idle while the shared gate disables it', async ({ page }) => {
  let reads = 0, writes = 0
  const hold = holdGate()
  await page.route('**/api/v1/admin/roles**', async route => {
    if (route.request().method() === 'GET') {
      reads++
      if (reads === 3) { hold.fire(); await hold.held }
      await route.fulfill({ json: JSON.parse(roleBody(reads === 1 ? 7 : reads === 2 ? 8 : 9)) }); return
    }
    writes++
    await route.fulfill({ status: 409, json: { error: { code: 'CONFLICT', message: 'Версия изменилась' } } })
  })
  await mountRoleShell(page)
  await page.getByRole('checkbox', { name: 'Создавать текстовые каналы', exact: true }).check()
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  const apply = comparisonApply(page)
  await expect(apply).toBeEnabled()
  await comparisonRefresh(page).click()
  await hold.started
  await expect(apply).toBeDisabled()
  expect(await apply.evaluate(element => element.getAttribute('aria-busy'))).toBeNull()
  await expect(visibleSaveLabel(apply)).toHaveText('Проверено — применить моё изменение')
  expect(writes).toBe(1)
  hold.release()
  await expect(apply).toBeEnabled()
  await expect(page.getByRole('checkbox', { name: 'Создавать текстовые каналы', exact: true })).toBeChecked()
  expect(reads).toBe(3)
  expect(writes).toBe(1)
})

test('a held member list GET keeps the comparison apply honestly idle while the shared gate disables it', async ({ page }) => {
  let reads = 0, writes = 0
  const hold = holdGate()
  await page.route('**/api/v1/admin/accounts**', async route => {
    if (route.request().method() === 'GET') {
      reads++
      if (reads === 3) { hold.fire(); await hold.held }
      await route.fulfill({ json: { accounts: [memberAccount({ updated_at: `2026-10-0${reads}T12:00:00Z` })] } }); return
    }
    writes++
    await route.fulfill({ status: 409, json: { error: { code: 'CONFLICT', message: 'Версия изменилась' } } })
  })
  await mountMemberShell(page)
  const row = page.locator('.admin-table tbody tr').first()
  await openDesktopMenu(page)
  await row.getByLabel('Роль: member').selectOption('ADMINISTRATOR')
  await desktopMenuSave(page).click()
  const apply = comparisonApply(page)
  await expect(apply).toBeEnabled()
  await comparisonRefresh(page).click()
  await hold.started
  await expect(apply).toBeDisabled()
  expect(await apply.evaluate(element => element.getAttribute('aria-busy'))).toBeNull()
  await expect(visibleSaveLabel(apply)).toHaveText('Проверено — применить моё изменение')
  expect(writes).toBe(1)
  hold.release()
  await expect(apply).toBeEnabled()
  await apply.click()
  await expect(comparisonRegion(page)).toHaveCount(0)
  await expect(row.getByLabel('Роль: member')).toHaveValue('ADMINISTRATOR')
  expect(reads).toBe(3)
  expect(writes).toBe(1)
})