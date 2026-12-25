import { expect, test } from '@playwright/test'
import { accountsBody, desktopMenuReset, desktopMenuSave, memberAccount, mobileCardReset, mountMemberShell, openDesktopMenu, openMobileCard, visibleSaveLabel } from './member_save_fixture'

// The migrated reset-link command on the real members shell: the desktop menu and the mobile card
// reset render through the shared secondary ActionButton with the busy pair 'Создаём…'. The
// synchronous per-account resetInFlight gate is the admission authority — a same-tick duplicate
// and a post-busy dispatch issue exactly one POST with the exact account_id body. A held reset
// keeps its own busy/pending identity (never Save's), disables its target's save/role/blocked and
// gates competing reset creation across accounts — one result dialog owns the single generated
// link — while an independent save on another account stays allowed and its finish never clears
// the held reset. 503 keeps an explicit retry with focus return; the dialog owns the link until
// Esc/close returns focus to the real opener.

const SYNTHETIC_LINK = 'https://example.invalid/reset#synthetic-packet-3c2'; const resetBodies = (posts: number): unknown[] => Array.from({ length: posts }, () => ({ account_id: memberAccount().account_id }))
const linkBody = JSON.stringify({ url: SYNTHETIC_LINK, expires_at: '2026-10-02T12:00:00Z' })

test('the desktop reset runs the shared secondary lifecycle: one admitted POST, busy identity, 503 retry and the owned dialog', async ({ page }) => {
  let resetPosts = 0, release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  const bodies: unknown[] = []
  await page.route('**/api/v1/admin/password-reset-links**', async route => {
    resetPosts++; bodies.push(route.request().postDataJSON())
    if (resetPosts === 1) { await held; await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'FIXTURE_503', message: 'Fixture HTTP 503' } }) }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: linkBody })
  })
  await page.route('**/api/v1/admin/accounts**', route => route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) }))
  await mountMemberShell(page)
  await openDesktopMenu(page)
  const reset = desktopMenuReset(page), save = desktopMenuSave(page)
  await expect(reset).toHaveClass(/action-button--secondary/)
  await expect(reset).toHaveAttribute('aria-label', 'Сбросить пароль для member')
  const idleBox = await reset.boundingBox()
  await reset.click()
  // Two real clicks in one task after the first POST started, then one dispatch once the rendered
  // busy prop is live: the target is admitted exactly once through both gates.
  await reset.evaluate(element => { element.click(); element.click() })
  await reset.dispatchEvent('click')
  await expect(reset).toHaveAttribute('aria-busy', 'true')
  await expect(visibleSaveLabel(reset)).toHaveText('Создаём…')
  await expect(page.locator('.admin-directory .admin-status')).toHaveText('Создаём ссылку восстановления…')
  const busyBox = await reset.boundingBox()
  expect(Math.abs(busyBox!.width - idleBox!.width), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  expect(Math.abs(busyBox!.height - idleBox!.height), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  expect(resetPosts, 'the held reset admits exactly one POST').toBe(1)
  await expect(save).toBeDisabled()
  await expect(save).not.toHaveAttribute('aria-busy')
  await expect(visibleSaveLabel(save)).toHaveText('Сохранить')
  release()
  await expect(page.locator('.admin-directory [role=alert]')).toBeVisible()
  await expect(reset).toBeEnabled()
  await expect(reset).toBeFocused()
  await reset.click()
  await expect(page.getByRole('dialog', { name: 'Одноразовая ссылка для @member' })).toBeVisible()
  const field = page.getByLabel('Одноразовая ссылка сброса пароля')
  await expect(field).toHaveValue(SYNTHETIC_LINK)
  await expect(field).toBeFocused()
  expect(bodies).toEqual(resetBodies(2))
  await field.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Одноразовая ссылка для @member' })).toHaveCount(0)
  await expect(field).toHaveCount(0)
  await expect(reset).toBeFocused()
  expect(await page.evaluate(() => document.body.innerText)).not.toContain(SYNTHETIC_LINK)
})

test('the mobile card reset runs the same one-POST lifecycle and closes the owned dialog back to its opener', async ({ page }) => {
  let resetPosts = 0, release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  const bodies: unknown[] = []
  await page.route('**/api/v1/admin/password-reset-links**', async route => {
    resetPosts++; bodies.push(route.request().postDataJSON())
    if (resetPosts === 1) await held
    await route.fulfill({ status: 200, contentType: 'application/json', body: linkBody })
  })
  await page.route('**/api/v1/admin/accounts**', route => route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) }))
  await mountMemberShell(page, { width: 393, height: 852 })
  await openMobileCard(page)
  const reset = mobileCardReset(page)
  await expect(reset).toHaveClass(/action-button--secondary/)
  await reset.click()
  await reset.evaluate(element => { element.click(); element.click() })
  await expect(reset).toHaveAttribute('aria-busy', 'true')
  await expect(visibleSaveLabel(reset)).toHaveText('Создаём…')
  await expect(page.locator('.admin-directory .admin-status')).toHaveText('Создаём ссылку восстановления…')
  expect(resetPosts, 'the held reset admits exactly one POST').toBe(1)
  release()
  await expect(page.getByRole('dialog', { name: 'Одноразовая ссылка для @member' })).toBeVisible()
  await expect(page.getByLabel('Одноразовая ссылка сброса пароля')).toHaveValue(SYNTHETIC_LINK)
  expect(bodies).toEqual(resetBodies(1))
  await page.getByRole('button', { name: 'Закрыть и удалить ссылку' }).click()
  await expect(page.getByRole('dialog', { name: 'Одноразовая ссылка для @member' })).toHaveCount(0)
  await expect(reset).toBeFocused()
  expect(await page.evaluate(() => document.body.innerText)).not.toContain(SYNTHETIC_LINK)
})