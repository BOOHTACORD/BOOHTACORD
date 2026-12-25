import { expect, test } from '@playwright/test'
import { accountsBody, desktopMenuSave, memberAccount, mobileCardReset, mobileCardSave, mountMemberShell, openDesktopMenu, openMobileCard, visibleSaveLabel } from './member_save_fixture'

// Ownership of the synchronous per-account save gate: cross-account saves keep independent
// busy/disabled truth while another account's PATCH is held and a stale same-target repeat is
// rejected; a save held on the target rejects the reset command in the same task before the
// rendered gate lands. The production shell fixture and the render/lifecycle cases live in
// member_save_action_button.browser.spec.ts.

test('busy identifies the running command per account: cross-account saves stay allowed while a stale repeat is rejected', async ({ page }) => {
  const accountA = memberAccount()
  const accountB = memberAccount({ account_id: '22222222-2222-4222-8222-222222222222', login: 'daria', display_name: 'Дарья' })
  const patches: string[] = []
  let releaseA!: () => void, releaseB!: () => void
  const heldA = new Promise<void>(resolve => { releaseA = resolve })
  const heldB = new Promise<void>(resolve => { releaseB = resolve })
  await page.route('**/api/v1/admin/accounts**', async route => {
    const request = route.request()
    if (request.method() === 'GET') { await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([accountA, accountB]) }); return }
    const path = new URL(request.url()).pathname
    patches.push(path)
    if (path.endsWith(accountA.account_id)) await heldA
    if (path.endsWith(accountB.account_id)) await heldB
    await route.fulfill({ status: 200, body: '' })
  })
  await mountMemberShell(page, { width: 393, height: 852 })
  await openMobileCard(page, 0); await openMobileCard(page, 1)
  const saveA = mobileCardSave(page).nth(0), saveB = mobileCardSave(page).nth(1)
  const roleA = page.getByLabel('Роль: member', { exact: true })
  const resetA = mobileCardReset(page).nth(0)
  const savePending = page.locator('.admin-directory .admin-status').filter({ hasText: 'Сохраняем изменения участника…' })
  await roleA.selectOption('ADMINISTRATOR')
  await saveA.click()
  await expect(saveA).toHaveAttribute('aria-busy', 'true')
  await expect(saveB).toBeEnabled()
  await expect(saveB).not.toHaveAttribute('aria-busy')
  await page.getByLabel('Роль: daria', { exact: true }).selectOption('ADMINISTRATOR')
  await saveB.click()
  // Both PATCHes are held: each account owns its busy truth, and neither B's start nor B's finish
  // may flip A. The first save is still held although the second command overwrote the shared busy
  // ref: the owner's synchronous per-account gate, not the rendered props, rejects the stale repeat.
  await expect(saveA).toHaveAttribute('aria-busy', 'true')
  await expect(saveB).toHaveAttribute('aria-busy', 'true')
  await expect(visibleSaveLabel(saveA)).toHaveText('Сохраняем…')
  await expect(visibleSaveLabel(saveB)).toHaveText('Сохраняем…')
  await expect(roleA).toBeDisabled()
  await expect(resetA).toBeDisabled()
  await expect(saveA).toBeDisabled()
  await expect(savePending).toBeVisible()
  releaseB()
  await expect(page.locator('.admin-directory .admin-status').filter({ hasText: 'daria сохранены' })).toBeVisible()
  await expect(saveB).not.toHaveAttribute('aria-busy', 'true')
  await expect(visibleSaveLabel(saveB)).toHaveText('Сохранить')
  await expect(saveB).toBeEnabled()
  // B finished while A is still held: A keeps its busy label, its disabled role/reset/save and the
  // truthful pending line, and A's completion must not steal the focus B's trigger holds.
  await expect(saveA).toHaveAttribute('aria-busy', 'true')
  await expect(visibleSaveLabel(saveA)).toHaveText('Сохраняем…')
  await expect(roleA).toBeDisabled()
  await expect(resetA).toBeDisabled()
  await expect(saveA).toBeDisabled()
  await expect(savePending).toBeVisible()
  await saveA.dispatchEvent('click')
  expect(patches.filter(path => path.endsWith(accountA.account_id)), 'the stale same-target repeat is rejected').toHaveLength(1)
  releaseA()
  await expect(savePending).toHaveCount(0)
  await expect(page.locator('.admin-directory .admin-status')).toHaveText('Права аккаунта member сохранены.')
  await expect(saveB).toBeFocused()
  expect(patches.filter(path => path.endsWith(accountA.account_id))).toHaveLength(1)
  expect(patches.filter(path => path.endsWith(accountB.account_id))).toHaveLength(1)
})

test('a save held on the target rejects the reset command in the same task before the render gate lands', async ({ page }) => {
  let resetPosts = 0, patches = 0
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/password-reset-links**', async route => {
    resetPosts++
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ url: 'https://example.invalid/reset', expires_at: '2026-10-02T12:00:00Z' }) })
  })
  await page.route('**/api/v1/admin/accounts**', async route => {
    const request = route.request()
    if (request.method() === 'GET') { await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) }); return }
    patches++
    await held
    await route.fulfill({ status: 200, body: '' })
  })
  await mountMemberShell(page)
  await openDesktopMenu(page)
  const save = desktopMenuSave(page)
  await page.locator('.admin-account-actions-menu').getByLabel('Роль: member', { exact: true }).selectOption('ADMINISTRATOR')
  // One task: the save admits synchronously and the reset click lands while the rendered disabled
  // gate has not flushed yet. The synchronous per-account gate must reject the reset, and the
  // pending line must keep reporting the held save, not the reset command.
  await page.evaluate(() => {
    const saveButton = document.querySelector('.admin-account-actions-menu .action-button--primary') as HTMLButtonElement
    const resetButton = document.querySelector('.admin-account-actions-menu > button.action-button--secondary') as HTMLButtonElement
    saveButton.click()
    resetButton.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  expect(patches, 'the save itself is admitted').toBe(1)
  expect(resetPosts, 'the save-pending target rejects the reset before rendering').toBe(0)
  await expect(save).toHaveAttribute('aria-busy', 'true')
  await expect(page.locator('.admin-directory .admin-status')).toHaveText('Сохраняем изменения участника…')
  release()
  await expect(page.locator('.admin-directory .admin-status')).toHaveText('Права аккаунта member сохранены.')
})