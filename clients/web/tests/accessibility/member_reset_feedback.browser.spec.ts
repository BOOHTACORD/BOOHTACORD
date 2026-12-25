import { expect, test, type Page } from '@playwright/test'
import { accountsBody, desktopMenuReset, desktopMenuSave, memberAccount, mountMemberShell, openDesktopMenu } from './member_save_fixture'

// Issue #956 U15 B packet 2b-reset: the admin reset-link command keeps its own per-account failure
// contract on the real members shell, separated from the directory's shared error/status slots. A
// definite 503/429 rejection keeps the list and offers one deliberate retry with no automatic
// readback; a lost response (transport abort) is an unconfirmed outcome persisted as a per-account
// gate — no directory read can resolve it (the endpoint discloses the URL once and offers no
// read-back), the row command stays disabled against synthetic activations, and the only recovery is
// the explicit confirmation in the feedback slot, which issues exactly one additional POST (the
// server never rotates prior links, so the fresh link is independent of the uncertain one). A late
// success of a removed target discards the link: no dialog, no reveal, no focus steal, no readback.
// 401/403 retire the command with the owner's exact denial strings until an explicit refresh clears
// the denial. One account's gated outcome is never erased by another account's reset; a read that
// returns the guarded origin re-surfaces its uncertainty.
//
// Review correction (packet 2b-reset-review): the recovery control is per gated target, so when two
// accounts are gated each keeps its own explicitly-labelled recovery reachable from either (the
// single-slot activeResetID used to collapse them and a directory read could strand the first); the
// unconfirmed wording is truthful about the verified no-read-back contract (the result cannot be
// rechecked, the old link may still work, a fresh action creates another independent link); the
// recovery control is scrolled into view so it is visible in the fixture viewport; and a deferred
// success only focuses the result input when the trigger still owns focus — focus the user moved to
// another control is never stolen, while a plain keyboard activation (focus fallen to body) still
// focuses the result. The retained member_password_reset and member_password_reset_ownership specs
// pin the one-POST lifecycle, the held gate and the dialog.
//
// Label correction (packet 2b-reset-label): two visually identical «Создать новую ссылку» recovery
// buttons are ambiguous for a sighted admin — only the invisible aria-label identified the account,
// so the wrong target could be reset. Each visible label must carry its own gated account's login,
// and every recovery still admits exactly one POST for its own origin only.

const UNCONFIRMED = 'Не удалось подтвердить результат действия. Ссылка могла быть создана и может оставаться действующей, но проверить это невозможно. Новое действие создаст ещё одну независимую ссылку, не отменяя прежнюю.'
const SYNTHETIC_LINK = 'https://example.invalid/reset#synthetic-packet-3c2'
const linkBody = JSON.stringify({ url: SYNTHETIC_LINK, expires_at: '2026-10-02T12:00:00Z' })
const daria = memberAccount({ account_id: '22222222-2222-4222-8222-222222222222', login: 'daria', display_name: 'Дарья' })

const resetFeedbackError = (page: Page) => page.locator('.admin-directory .admin-reset-feedback.admin-error')
const resetFeedbackStatus = (page: Page) => page.locator('.admin-directory .admin-reset-feedback.admin-status')
const resetRecovery = (page: Page) => page.locator('.admin-directory .admin-reset-recovery')
const directoryError = (page: Page) => page.locator('.admin-directory .admin-error:not(.admin-save-feedback):not(.admin-reset-feedback)')
const refreshButton = (page: Page) => page.locator('.admin-section-heading button.action-button--secondary')

async function openRowMenu(page: Page, index: number): Promise<void> {
  await page.locator('.admin-account-actions > button').nth(index).click()
  await expect(page.locator('.admin-account-actions-menu')).toBeVisible()
}

test('a definite 503 keeps the list, renders the shared classifier wording in the separated slot and never touches the shared error slot', async ({ page }) => {
  let resetPosts = 0, reads = 0
  const bodies: unknown[] = []
  await page.route('**/api/v1/admin/password-reset-links**', async route => {
    resetPosts++
    bodies.push(route.request().postDataJSON())
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'FIXTURE_503', message: 'Fixture HTTP 503' } }) })
  })
  await page.route('**/api/v1/admin/accounts**', route => {
    reads++
    return route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) })
  })
  await mountMemberShell(page)
  await openDesktopMenu(page)
  const reset = desktopMenuReset(page)
  await reset.click()
  await expect(resetFeedbackError(page)).toHaveText('Сервис временно не отвечает. Попробуйте позже.')
  await expect(directoryError(page)).toHaveCount(0)
  await expect(resetFeedbackStatus(page)).toHaveCount(0)
  await expect(reset).toBeEnabled()
  expect(reads, 'a definite rejection never triggers an automatic readback').toBe(1)
  await reset.click()
  expect(resetPosts, 'the deliberate retry is exactly one more POST').toBe(2)
  expect(bodies).toEqual([{ account_id: memberAccount().account_id }, { account_id: memberAccount().account_id }])
})

test('a lost response persists a per-account gate that no directory read can resolve', async ({ page }) => {
  let resetPosts = 0, reads = 0
  await page.route('**/api/v1/admin/password-reset-links**', async route => {
    resetPosts++
    await route.abort()
  })
  await page.route('**/api/v1/admin/accounts**', route => {
    reads++
    return route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) })
  })
  await mountMemberShell(page)
  await openDesktopMenu(page)
  const reset = desktopMenuReset(page)
  await reset.click()
  await expect(resetFeedbackError(page)).toHaveText(UNCONFIRMED)
  await expect(directoryError(page)).toHaveCount(0)
  await expect(reset).toBeDisabled()
  await reset.dispatchEvent('click')
  expect(resetPosts, 'the gated row command is inert against a synthetic activation').toBe(1)
  // The directory read carries no reset state: it re-surfaces the persisted gate and resolves nothing.
  await refreshButton(page).click()
  await expect(resetFeedbackError(page)).toHaveText(UNCONFIRMED)
  await expect(reset).toBeDisabled()
  expect(resetPosts, 'no repeat POST ran against the unconfirmed gate').toBe(1)
  expect(reads, 'the explicit refresh is exactly one more GET').toBe(2)
})

test('the guarded recovery control creates exactly one additional link and clears the gate', async ({ page }) => {
  let resetPosts = 0, reads = 0
  let failFirst = true, releaseSecond!: () => void
  const heldSecond = new Promise<void>(resolve => { releaseSecond = resolve })
  const bodies: unknown[] = []
  await page.route('**/api/v1/admin/password-reset-links**', async route => {
    resetPosts++
    bodies.push(route.request().postDataJSON())
    if (failFirst) { failFirst = false; await route.abort(); return }
    await heldSecond
    await route.fulfill({ status: 200, contentType: 'application/json', body: linkBody })
  })
  await page.route('**/api/v1/admin/accounts**', route => {
    reads++
    return route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) })
  })
  await mountMemberShell(page)
  await openDesktopMenu(page)
  await desktopMenuReset(page).click()
  await expect(resetFeedbackError(page)).toHaveText(UNCONFIRMED)
  const recovery = resetRecovery(page)
  await expect(recovery).toBeVisible()
  // The admitted attempt supersedes the gate for its pending window (the control unmounts), and a
  // duplicate activation while the POST is held is refused by the synchronous in-flight admission.
  const recoveryHandle = (await recovery.elementHandle())!
  await recovery.click()
  await expect.poll(() => resetPosts).toBe(2)
  await recoveryHandle.evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  expect(resetPosts, 'the duplicate activation of the held recovery is refused').toBe(2)
  expect(bodies[1]).toEqual({ account_id: memberAccount().account_id })
  releaseSecond()
  await expect(page.getByRole('dialog', { name: 'Одноразовая ссылка для @member' })).toBeVisible()
  expect(reads, 'the recovery never reads back: the endpoint discloses the URL once and offers no read-back').toBe(1)
  await page.getByRole('button', { name: 'Закрыть и удалить ссылку' }).click()
  await expect(page.getByRole('dialog', { name: 'Одноразовая ссылка для @member' })).toHaveCount(0)
  expect(await page.evaluate(() => document.body.innerText)).not.toContain(SYNTHETIC_LINK)
})

test('a late success of a removed target discards the link: no dialog, no reveal, no focus steal, no readback', async ({ page }) => {
  let resetPosts = 0, reads = 0, emptied = false
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/password-reset-links**', async route => {
    resetPosts++
    await held
    await route.fulfill({ status: 200, contentType: 'application/json', body: linkBody })
  })
  await page.route('**/api/v1/admin/accounts**', route => {
    reads++
    return route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody(emptied ? [] : [memberAccount()]) })
  })
  await mountMemberShell(page)
  await openDesktopMenu(page)
  await desktopMenuReset(page).click()
  emptied = true
  await refreshButton(page).click()
  await expect(page.locator('.admin-table tbody tr')).toHaveCount(0)
  release()
  await page.waitForTimeout(300)
  await expect(page.getByRole('dialog', { name: 'Одноразовая ссылка для @member' })).toHaveCount(0)
  await expect(resetFeedbackError(page)).toHaveCount(0)
  await expect(resetFeedbackStatus(page)).toHaveCount(0)
  expect(await page.evaluate(() => document.body.innerText)).not.toContain(SYNTHETIC_LINK)
  expect(await page.evaluate(() => document.activeElement === document.querySelector('.admin-section-heading button.action-button--secondary'))).toBe(true)
  expect(resetPosts, 'the discarded outcome issues no automatic readback').toBe(1)
  expect(reads).toBe(2)
})

test('403 retires the command with the owner denial and no blind retry until an explicit refresh clears it', async ({ page }) => {
  let resetPosts = 0, reads = 0
  await page.route('**/api/v1/admin/password-reset-links**', async route => {
    resetPosts++
    await route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: { code: 'FORBIDDEN', message: 'Нет доступа к этому действию.' } }) })
  })
  await page.route('**/api/v1/admin/accounts**', route => {
    reads++
    return route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) })
  })
  await mountMemberShell(page)
  await openDesktopMenu(page)
  const reset = desktopMenuReset(page), save = desktopMenuSave(page)
  await reset.click()
  await expect(resetFeedbackError(page)).toHaveText('Нет доступа к этому действию.')
  await expect(reset).toBeDisabled()
  await expect(save).toBeDisabled()
  await reset.dispatchEvent('click')
  expect(resetPosts, 'a denied command is never blindly repeated').toBe(1)
  await refreshButton(page).click()
  await expect(reset).toBeEnabled()
  expect(resetPosts, 'the explicit refresh re-admits nothing by itself').toBe(1)
  expect(reads).toBe(2)
})

test("one account's gated outcome is never erased by another account's reset, and a read returning the origin re-surfaces it", async ({ page }) => {
  let resetPosts = 0, reads = 0
  const bodies: unknown[] = []
  await page.route('**/api/v1/admin/password-reset-links**', async route => {
    resetPosts++
    bodies.push(route.request().postDataJSON())
    if ((route.request().postDataJSON() as { account_id: string }).account_id === memberAccount().account_id) { await route.abort(); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: linkBody })
  })
  await page.route('**/api/v1/admin/accounts**', route => {
    reads++
    return route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount(), daria]) })
  })
  await mountMemberShell(page)
  await openRowMenu(page, 0)
  await desktopMenuReset(page).click()
  await expect(resetFeedbackError(page)).toHaveText(UNCONFIRMED)
  await page.locator('.admin-account-actions > button').nth(0).click()
  await openRowMenu(page, 1)
  await desktopMenuReset(page).click()
  await expect(page.getByRole('dialog', { name: 'Одноразовая ссылка для @daria' })).toBeVisible()
  expect(resetPosts, 'only the two admitted creations ran').toBe(2)
  expect(bodies[1]).toEqual({ account_id: daria.account_id })
  await page.getByRole('button', { name: 'Закрыть и удалить ссылку' }).click()
  // B's success never touched A's record; the explicit read that returns the guarded origin
  // re-surfaces A's persisted uncertainty instead of leaving the blocked row unexplained.
  await refreshButton(page).click()
  await expect(resetFeedbackError(page)).toHaveText(UNCONFIRMED)
  await openRowMenu(page, 0)
  await expect(desktopMenuReset(page)).toBeDisabled()
  expect(resetPosts, 'the gated origin stays gated').toBe(2)
  expect(reads).toBe(2)
})

test('both gated accounts keep their own reachable recovery; the chosen one admits exactly one POST and the other stays gated', async ({ page }) => {
  let resetPosts = 0, reads = 0, memberAttempts = 0
  const bodies: unknown[] = []
  await page.route('**/api/v1/admin/password-reset-links**', async route => {
    resetPosts++
    const body = route.request().postDataJSON() as { account_id: string }
    bodies.push(body)
    if (body.account_id === daria.account_id) { await route.abort(); return }
    memberAttempts++
    if (memberAttempts === 1) { await route.abort(); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: linkBody })
  })
  await page.route('**/api/v1/admin/accounts**', route => {
    reads++
    return route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount(), daria]) })
  })
  await mountMemberShell(page)
  await openRowMenu(page, 0)
  await desktopMenuReset(page).click()
  await expect(resetFeedbackError(page)).toHaveText(UNCONFIRMED)
  await page.locator('.admin-account-actions > button').nth(0).click()
  await openRowMenu(page, 1)
  await desktopMenuReset(page).click()
  await expect(resetFeedbackError(page)).toHaveText(UNCONFIRMED)
  // A directory read re-surfaces the gates but must never collapse the two recoveries into one slot.
  await refreshButton(page).click()
  await expect(resetFeedbackError(page)).toHaveText(UNCONFIRMED)
  const memberRecovery = page.locator('.admin-reset-recovery[aria-label="Создать новую ссылку восстановления для member"]')
  const dariaRecovery = page.locator('.admin-reset-recovery[aria-label="Создать новую ссылку восстановления для daria"]')
  await expect(memberRecovery).toHaveCount(1)
  await expect(dariaRecovery).toHaveCount(1)
  // Packet 2b-reset-label: the visible text must distinguish the targets on its own — the
  // aria-label alone is invisible to a sighted admin facing two identical-looking buttons.
  await expect(memberRecovery).toHaveText('Создать новую ссылку для @member')
  await expect(dariaRecovery).toHaveText('Создать новую ссылку для @daria')
  // The deliberately chosen recovery admits exactly one additional POST for its own origin.
  await memberRecovery.click()
  await expect(page.getByRole('dialog', { name: 'Одноразовая ссылка для @member' })).toBeVisible()
  expect(resetPosts, 'the chosen recovery admits exactly one POST').toBe(3)
  expect(bodies[2]).toEqual({ account_id: memberAccount().account_id })
  await page.getByRole('button', { name: 'Закрыть и удалить ссылку' }).click()
  // The other account stays gated: its recovery remains and its row command stays inert.
  await expect(dariaRecovery).toHaveCount(1)
  await expect(desktopMenuReset(page)).toBeDisabled()
  await expect(desktopMenuSave(page)).toBeEnabled()
  await desktopMenuReset(page).dispatchEvent('click')
  expect(resetPosts, 'the still-gated account issues no blind request').toBe(3)
  expect(reads).toBe(2)
  expect(await page.evaluate(() => document.body.innerText)).not.toContain(SYNTHETIC_LINK)
  // Packet 2b-reset-label: the disambiguated labels must not change admission — the still-gated
  // account's own recovery admits exactly one POST for that account, never the other's target.
  await dariaRecovery.click()
  expect(resetPosts, 'the daria recovery admits exactly one POST for its own origin').toBe(4)
  expect(bodies[3], 'the daria recovery sends daria, never the member target').toEqual({ account_id: daria.account_id })
})

test('a deferred success never steals focus the user moved to another control', async ({ page }) => {
  let resetPosts = 0
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/password-reset-links**', async route => {
    resetPosts++
    await held
    await route.fulfill({ status: 200, contentType: 'application/json', body: linkBody })
  })
  await page.route('**/api/v1/admin/accounts**', route => route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) }))
  await mountMemberShell(page)
  await openDesktopMenu(page)
  await desktopMenuReset(page).click()
  const search = page.locator('.admin-member-filters input')
  await search.focus()
  await expect(search).toBeFocused()
  release()
  await expect(page.getByRole('dialog', { name: 'Одноразовая ссылка для @member' })).toBeVisible()
  await page.waitForTimeout(200)
  expect(await page.evaluate(() => document.activeElement === document.querySelector('.admin-member-filters input')), 'the deferred success must not steal focus away from the control the user moved to').toBe(true)
  expect(resetPosts).toBe(1)
})

test('keyboard activation of the reset trigger still focuses the result input on success', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/password-reset-links**', async route => {
    await held
    await route.fulfill({ status: 200, contentType: 'application/json', body: linkBody })
  })
  await page.route('**/api/v1/admin/accounts**', route => route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) }))
  await mountMemberShell(page)
  await openDesktopMenu(page)
  const reset = desktopMenuReset(page)
  await reset.focus()
  await expect(reset).toBeFocused()
  await page.keyboard.press('Enter')
  release()
  await expect(page.getByRole('dialog', { name: 'Одноразовая ссылка для @member' })).toBeVisible()
  await page.waitForTimeout(200)
  expect(await page.evaluate(() => document.activeElement === document.querySelector('.admin-reset-result input')), 'keyboard activation with the focus fallen to body still focuses the result').toBe(true)
})