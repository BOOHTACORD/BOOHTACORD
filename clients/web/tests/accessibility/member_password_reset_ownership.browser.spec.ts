import { expect, test } from '@playwright/test'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { tabTo } from './action_button_fixture'
import { assertLabelParity } from './guild_settings_fixture'
import { accountsBody, memberAccount, mobileCardReset, mobileCardSave, mountMemberShell, openMobileCard, visibleSaveLabel } from './member_save_fixture'

// Ownership and qualifying edges of the held reset: the synchronous per-account gate rejects
// the same-target save and the competing reset in one task while an independent save on
// another account runs and finishes without clearing the held reset, and the mobile reset
// keeps whole rings, qualifying edges and label fit at 100% and 200% root text. The one-POST
// lifecycle and the owned dialog live in member_password_reset.browser.spec.ts.

const SYNTHETIC_LINK = 'https://example.invalid/reset#synthetic-packet-3c2'
const linkBody = JSON.stringify({ url: SYNTHETIC_LINK, expires_at: '2026-10-02T12:00:00Z' })

test('a held reset rejects the same-target save and the competing reset in one task while an independent save on B runs and finishes', async ({ page }) => {
  const accountB = memberAccount({ account_id: '22222222-2222-4222-8222-222222222222', login: 'daria', display_name: 'Дарья' })
  let resetPosts = 0, patchPosts = 0, releaseReset!: () => void, releaseSave!: () => void
  const heldReset = new Promise<void>(resolve => { releaseReset = resolve })
  const heldSave = new Promise<void>(resolve => { releaseSave = resolve })
  await page.route('**/api/v1/admin/password-reset-links**', async route => {
    resetPosts++
    if (resetPosts === 1) await heldReset
    await route.fulfill({ status: 200, contentType: 'application/json', body: linkBody })
  })
  await page.route('**/api/v1/admin/accounts**', async route => {
    const request = route.request()
    if (request.method() === 'GET') { await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount(), accountB]) }); return }
    patchPosts++; await heldSave
    await route.fulfill({ status: 200, body: '' })
  })
  await mountMemberShell(page, { width: 393, height: 852 })
  await openMobileCard(page, 0); await openMobileCard(page, 1)
  const resetA = mobileCardReset(page).nth(0), resetB = mobileCardReset(page).nth(1)
  const saveA = mobileCardSave(page).nth(0), saveB = mobileCardSave(page).nth(1)
  // One task: A's reset is admitted, then A's save and B's reset arrive before the rendered gate
  // flushes. The synchronous per-account gate rejects the same-target save and the single-dialog
  // owner gate rejects the competing reset, so only A's link creation stays in flight.
  await page.evaluate(() => {
    const resets = document.querySelectorAll('.admin-mobile-actions > button.action-button--secondary')
    const saves = document.querySelectorAll('.admin-mobile-actions > button.action-button--primary')
    ;(resets[0] as HTMLButtonElement).click()
    ;(saves[0] as HTMLButtonElement).dispatchEvent(new MouseEvent('click', { bubbles: true }))
    ;(resets[1] as HTMLButtonElement).dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await expect(resetA).toHaveAttribute('aria-busy', 'true')
  expect(resetPosts, 'the competing reset is rejected before rendering').toBe(1)
  expect(patchPosts, 'the same-target save is rejected before rendering').toBe(0)
  await expect(resetB).toBeDisabled()
  await expect(saveA).toBeDisabled()
  await saveB.click()
  await expect(saveB).toHaveAttribute('aria-busy', 'true')
  expect(patchPosts, 'the independent save on B is allowed').toBe(1)
  // B finishes while A's reset is still held: B's completion must not clear A's busy identity.
  releaseSave()
  await expect(saveB).toBeEnabled()
  await expect(saveB).not.toHaveAttribute('aria-busy')
  await expect(saveA).toBeDisabled()
  await expect(resetA).toHaveAttribute('aria-busy', 'true')
  await expect(resetA).toBeDisabled()
  releaseReset()
  await expect(page.getByRole('dialog', { name: 'Одноразовая ссылка для @member' })).toBeVisible()
  expect([resetPosts, patchPosts]).toEqual([1, 1])
  await page.getByRole('button', { name: 'Закрыть и удалить ссылку' }).click()
  await expect(resetB).toBeEnabled()
})

test('the mobile reset keeps qualifying edges, whole rings and label fit at mobile root 100% and 200%', async ({ page }) => {
  await page.route('**/api/v1/admin/accounts**', route => route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) }))
  await mountMemberShell(page, { width: 393, height: 852 })
  await openMobileCard(page)
  await assertEdgeContract(mobileCardReset(page), page, 'member-reset-393')
  await assertLabelParity(mobileCardReset(page), 'mobile member reset')
  for (const [width, height] of [[393, 852], [320, 640]] as const) {
    await mountMemberShell(page, { width, height, scale: 2 })
    await openMobileCard(page, 0)
    const target = mobileCardReset(page).nth(0), tag = `member-reset-${width}x${height}-200`
    const excess = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!
      return [root.scrollWidth - root.clientWidth, panel.scrollWidth - panel.clientWidth]
    })
    expect(excess[0], `${width}px no horizontal document overflow`).toBeLessThanOrEqual(1)
    expect(excess[1], `${width}px no horizontal scroller overflow`).toBeLessThanOrEqual(1)
    await tabTo(page, target, tag)
    await expect(target).toBeFocused()
    await assertRingFullyVisible(target, tag)
    expect(await target.evaluate(element => {
      const box = element.getBoundingClientRect()
      const range = document.createRange(); range.selectNodeContents(element)
      return box.height >= 44 && [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1)
    }), `${tag} the control keeps its full size and the visible label stays inside its box`).toBe(true)
    await expect(visibleSaveLabel(target)).toHaveText('Сбросить пароль')
    expect(await visibleSaveLabel(target).evaluate(element => element.getClientRects().length), `${tag}: the visible label stays on one line at large text`).toBe(1)
    // The card stacks the voice control back-to-back with the edit block, so the 2+3px ring reach
    // must clear the gray voice button below — the same sibling the save round measured.
    const voiceBox = (await page.locator('.admin-mobile-card').nth(0).locator('.voice-timeout-control > button').boundingBox())!
    const targetBox = (await target.boundingBox())!
    expect(voiceBox.y - (targetBox.y + targetBox.height), `${tag}: the ring reach clears the adjacent voice control`).toBeGreaterThanOrEqual(5)
  }
})