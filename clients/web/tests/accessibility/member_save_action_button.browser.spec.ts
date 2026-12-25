import { expect, test } from '@playwright/test'
import { assertLabelParity } from './guild_settings_fixture'
import { accountsBody, desktopMenuReset, desktopMenuSave, memberAccount, mobileCardSave, mountMemberShell, openDesktopMenu, openMobileCard, visibleSaveLabel } from './member_save_fixture'

// The members save leaf on the production admin shell: the desktop menu and the mobile card Save
// render through the shared primary ActionButton while the password reset and the header refresh
// render through the shared secondary ActionButton and the filter reset control stays native. The owner keeps its domain semantics — role/blocked draft, one pending announcement,
// the expected updated_at version, 401/403 denial, 409 conflict, refresh-and-reload — and the
// synchronous per-account saveInFlight gate is the authority for every rendered busy and disabled
// state, because props.busy only reaches the component after Vue's render flush: a same-tick
// double click must never issue two PATCHes, and one account starting or finishing its save must
// never flip another account's busy, disabled or pending truth.

test('desktop and mobile Save render the shared primary button beside native siblings with label parity', async ({ page }) => {
  await page.route('**/api/v1/admin/accounts**', route => route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) }))
  await mountMemberShell(page)
  await openDesktopMenu(page)
  const desktopSave = desktopMenuSave(page)
  await expect(desktopSave).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Сохранить изменения для member', exact: true })).toHaveCount(1)
  await assertLabelParity(desktopSave, 'desktop member save')
  await expect(desktopMenuReset(page)).toHaveCount(1)
  await expect(visibleSaveLabel(desktopMenuReset(page))).toHaveText('Сбросить пароль')
  const headingRefresh = page.locator('.admin-directory .admin-section-heading > button.action-button--secondary')
  await expect(headingRefresh).toHaveCount(1)
  await expect(visibleSaveLabel(headingRefresh)).toHaveText('Обновить')
  await expect(page.getByRole('button', { name: 'Обновить', exact: true })).toBeVisible()
  await page.setViewportSize({ width: 393, height: 852 })
  await openMobileCard(page)
  const mobileSave = mobileCardSave(page)
  await expect(mobileSave).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Сохранить', exact: true })).toHaveCount(1)
  await assertLabelParity(mobileSave, 'mobile member save')
  await expect(page.locator('.admin-mobile-actions > button.action-button--secondary')).toHaveCount(1)
})

test('a held save announces one pending state, admits exactly one PATCH with the expected version and restores focus', async ({ page }) => {
  let patches = 0, reads = 0, saved = false, release!: () => void, beginArrival!: () => void
  const released = new Promise<void>(resolve => { release = resolve })
  const heldPatchStarted = new Promise<void>(resolve => { beginArrival = resolve })
  const bodies: unknown[] = []
  await page.route('**/api/v1/admin/accounts**', async route => {
    const request = route.request()
    if (request.method() === 'GET') {
      reads++
      await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount(saved ? { role: 'ADMINISTRATOR', updated_at: '2026-10-02T12:00:00Z' } : {})]) })
      return
    }
    patches++; bodies.push(request.postDataJSON())
    if (patches === 1) { beginArrival(); await released }
    saved = true
    await route.fulfill({ status: 200, body: '' })
  })
  await mountMemberShell(page)
  await openDesktopMenu(page)
  const save = desktopMenuSave(page)
  const role = page.locator('.admin-account-actions-menu').getByLabel('Роль: member', { exact: true })
  await role.selectOption('ADMINISTRATOR')
  await save.focus()
  const idleBox = await save.boundingBox()
  await save.click()
  await heldPatchStarted
  await expect(save).toHaveAttribute('aria-busy', 'true')
  await expect(visibleSaveLabel(save)).toHaveText('Сохраняем…')
  await expect(page.locator('.admin-directory .admin-status')).toHaveText('Сохраняем изменения участника…')
  const busyBox = await save.boundingBox()
  expect(Math.abs(busyBox!.width - idleBox!.width), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  expect(Math.abs(busyBox!.height - idleBox!.height), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  // Two real element.click() calls in one task, before the rendered busy prop can gate anything,
  // then one more dispatch after the busy prop is live: the target is admitted exactly once.
  await save.evaluate(element => { element.click(); element.click() })
  await save.dispatchEvent('click')
  expect(patches, 'the same target is admitted exactly once').toBe(1)
  expect(bodies[0]).toEqual({ role: 'ADMINISTRATOR', blocked: false, expected_updated_at: '2026-10-01T12:00:00Z' })
  release()
  await expect(page.locator('.admin-directory .admin-status')).toHaveText('Права аккаунта member сохранены.')
  await expect(save).not.toHaveAttribute('aria-busy', 'true')
  await expect(visibleSaveLabel(save)).toHaveText('Сохранить')
  await expect(save).toBeEnabled()
  await expect(save).toBeFocused()
  await expect(role).toHaveValue('ADMINISTRATOR')
  expect(patches).toBe(1)
  expect(reads).toBe(2)
})