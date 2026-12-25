import { expect, test, type Page } from '@playwright/test'
import { accountsBody, desktopMenuSave, memberAccount, mountMemberShell, openDesktopMenu } from './member_save_fixture'

// Issue #956 U15 B packet 2b-save: the admin member save command keeps its own per-account failure
// contract on the real members shell. A definite 503/429 rejection keeps the draft, the list and one
// deliberate retry with no automatic readback; a lost response (transport abort) is an unconfirmed
// outcome that gates only its own account behind the explicit directory refresh — a synthetic
// activation stays inert — and the refresh resolves the gate attempt-aware: a read proving the
// captured attempted state confirms it, an unproven read keeps the (possibly edited) draft and
// advances the revision so the deliberate retry runs against the current revision. A late outcome of
// a removed target surfaces nothing, yet its gate persists for the returning origin; a directory read
// started before the outcome settled never resolves the gate. A directory read failure never erases
// the command feedback, and one account never erases another. The retained
// member_save_failure_contract/ownership/fixture-matrix specs pin the 401/403/409 owner semantics,
// the busy gate and the focus contract.

const UNCONFIRMED = 'Не удалось подтвердить результат действия. Проверьте текущее состояние перед повтором.'
const daria = memberAccount({ account_id: '22222222-2222-4222-8222-222222222222', login: 'daria', display_name: 'Дарья' })

const saveFeedbackError = (page: Page) => page.locator('.admin-directory .admin-save-feedback.admin-error')
const saveFeedbackStatus = (page: Page) => page.locator('.admin-directory .admin-save-feedback.admin-status')
const directoryError = (page: Page) => page.locator('.admin-directory .admin-error:not(.admin-save-feedback)')
const refreshButton = (page: Page) => page.locator('.admin-section-heading button.action-button--secondary')
const roleOf = (page: Page, login: string) => page.locator('.admin-account-actions-menu').getByLabel(`Роль: ${login}`, { exact: true })

async function openRowMenu(page: Page, index: number): Promise<void> {
  await page.locator('.admin-account-actions > button').nth(index).click()
  await expect(page.locator('.admin-account-actions-menu')).toBeVisible()
}

test('a definite 503 keeps the draft and the list, offers one deliberate retry and never auto-reads', async ({ page }) => {
  let patches = 0, reads = 0
  await page.route('**/api/v1/admin/accounts**', async route => {
    const request = route.request()
    if (request.method() === 'GET') { reads++; await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) }); return }
    patches++
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'FIXTURE_503', message: 'Fixture HTTP 503' } }) })
  })
  await mountMemberShell(page)
  await openDesktopMenu(page)
  const save = desktopMenuSave(page)
  const role = roleOf(page, 'member')
  await role.selectOption('ADMINISTRATOR')
  await save.click()
  await expect(saveFeedbackError(page)).toHaveText('Сервис временно не отвечает. Попробуйте позже.')
  await expect(save).toBeEnabled()
  await expect(role).toHaveValue('ADMINISTRATOR')
  expect(reads, 'a definite rejection never triggers an automatic readback').toBe(1)
  await save.click()
  expect(patches, 'the deliberate retry is exactly one more mutation').toBe(2)
  expect(reads).toBe(1)
})

test('a lost response gates the account behind an explicit refresh and the unproven check re-admits one informed retry', async ({ page }) => {
  let patches = 0, reads = 0
  let serverRole: 'MEMBER' | 'ADMINISTRATOR' = 'MEMBER'
  const bodies: unknown[] = []
  await page.route('**/api/v1/admin/accounts**', async route => {
    const request = route.request()
    if (request.method() === 'GET') { reads++; await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount({ role: serverRole })]) }); return }
    patches++
    bodies.push(request.postDataJSON())
    if (patches === 1) { await route.abort(); return }
    serverRole = (request.postDataJSON() as { role: 'MEMBER' | 'ADMINISTRATOR' }).role
    await route.fulfill({ status: 200, body: '' })
  })
  await mountMemberShell(page)
  await openDesktopMenu(page)
  const save = desktopMenuSave(page)
  const role = roleOf(page, 'member')
  await role.selectOption('ADMINISTRATOR')
  await save.click()
  await expect(saveFeedbackError(page)).toHaveText(UNCONFIRMED)
  await expect(save).toBeDisabled()
  await expect(role).toHaveValue('ADMINISTRATOR')
  await save.dispatchEvent('click')
  expect(patches, 'the gated command is inert against a synthetic activation').toBe(1)
  await refreshButton(page).click()
  await expect(saveFeedbackStatus(page)).toHaveText('Изменения не применены. Повторите сохранение, если оно нужно.')
  expect(reads, 'the explicit state check is exactly one GET').toBe(2)
  await expect(save).toBeEnabled()
  await expect(role).toHaveValue('ADMINISTRATOR')
  await save.click()
  expect(patches, 'the re-admitted retry is exactly one more mutation').toBe(2)
  expect(bodies[1], 'the retry carries the current server revision').toEqual({ role: 'ADMINISTRATOR', blocked: false, expected_updated_at: '2026-10-01T12:00:00Z' })
  await expect(saveFeedbackStatus(page)).toHaveText('Права аккаунта member сохранены.')
  expect(reads, 'the success tail refreshes exactly once more').toBe(3)
})

test('a check that proves the requested state confirms it without re-mutating', async ({ page }) => {
  let patches = 0, reads = 0
  let applied = false
  await page.route('**/api/v1/admin/accounts**', async route => {
    const request = route.request()
    if (request.method() === 'GET') { reads++; await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount(applied ? { role: 'ADMINISTRATOR' } : {})]) }); return }
    patches++
    applied = true
    await route.abort()
  })
  await mountMemberShell(page)
  await openDesktopMenu(page)
  const save = desktopMenuSave(page)
  const role = roleOf(page, 'member')
  await role.selectOption('ADMINISTRATOR')
  await save.click()
  await expect(saveFeedbackError(page)).toHaveText(UNCONFIRMED)
  await expect(save).toBeDisabled()
  await refreshButton(page).click()
  await expect(saveFeedbackStatus(page)).toHaveText('Изменения подтверждены сервером.')
  await expect(role).toHaveValue('ADMINISTRATOR')
  expect(patches, 'a proven state never re-mutates the account').toBe(1)
  expect(reads, 'the proving check is exactly one GET').toBe(2)
})

test('a late unconfirmed outcome of a removed target surfaces nothing', async ({ page }) => {
  let patches = 0, reads = 0, emptied = false
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/accounts**', async route => {
    const request = route.request()
    if (request.method() === 'GET') { reads++; await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody(emptied ? [] : [memberAccount()]) }); return }
    patches++
    await held
    await route.abort()
  })
  await mountMemberShell(page)
  await openDesktopMenu(page)
  await roleOf(page, 'member').selectOption('ADMINISTRATOR')
  await desktopMenuSave(page).click()
  emptied = true
  await refreshButton(page).click()
  await expect(page.locator('.admin-table tbody tr')).toHaveCount(0)
  release()
  await page.waitForTimeout(300)
  await expect(page.locator('.admin-directory [role=alert]')).toHaveCount(0)
  await expect(saveFeedbackStatus(page)).toHaveCount(0)
  expect(patches).toBe(1)
  expect(reads).toBe(2)
})

test('a late success of a removed target surfaces no success and issues no automatic readback', async ({ page }) => {
  let patches = 0, reads = 0, emptied = false
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/accounts**', async route => {
    const request = route.request()
    if (request.method() === 'GET') { reads++; await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody(emptied ? [] : [memberAccount()]) }); return }
    patches++
    await held
    await route.fulfill({ status: 200, body: '' })
  })
  await mountMemberShell(page)
  await openDesktopMenu(page)
  await roleOf(page, 'member').selectOption('ADMINISTRATOR')
  await desktopMenuSave(page).click()
  emptied = true
  await refreshButton(page).click()
  await expect(page.locator('.admin-table tbody tr')).toHaveCount(0)
  release()
  await page.waitForTimeout(300)
  await expect(page.locator('.admin-directory .admin-status')).toHaveCount(0)
  await expect(page.locator('.admin-directory .admin-error')).toHaveCount(0)
  expect(patches).toBe(1)
  expect(reads, 'a removed target gets no automatic readback').toBe(2)
})

test('a directory read failure never erases the gated command feedback and accounts stay independent', async ({ page }) => {
  let patches = 0, reads = 0, failRefresh = false
  let dariaRole: 'MEMBER' | 'ADMINISTRATOR' = 'MEMBER'
  await page.route('**/api/v1/admin/accounts**', async route => {
    const request = route.request()
    if (request.method() === 'GET') {
      reads++
      if (failRefresh && reads === 2) { await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'FIXTURE_503', message: 'Fixture HTTP 503' } }) }); return }
      await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount(), { ...daria, role: dariaRole }]) })
      return
    }
    patches++
    if (new URL(request.url()).pathname.endsWith(memberAccount().account_id)) { await route.abort(); return }
    dariaRole = (request.postDataJSON() as { role: 'MEMBER' | 'ADMINISTRATOR' }).role
    await route.fulfill({ status: 200, body: '' })
  })
  await mountMemberShell(page)
  await openRowMenu(page, 0)
  await roleOf(page, 'member').selectOption('ADMINISTRATOR')
  const saveA = page.getByRole('button', { name: 'Сохранить изменения для member', exact: true })
  await saveA.click()
  await expect(saveFeedbackError(page)).toHaveText(UNCONFIRMED)
  await expect(saveA).toBeDisabled()
  failRefresh = true
  await refreshButton(page).click()
  await expect(directoryError(page)).toHaveText('Fixture HTTP 503')
  await expect(saveFeedbackError(page)).toHaveText(UNCONFIRMED)
  await expect(saveA).toBeDisabled()
  failRefresh = false
  // Close the first row's menu through its own toggle: the open dropdown overlaps the next row's
  // trigger and would intercept the click.
  await page.locator('.admin-account-actions > button').nth(0).click()
  await openRowMenu(page, 1)
  await roleOf(page, 'daria').selectOption('ADMINISTRATOR')
  await desktopMenuSave(page).click()
  // B's success lands in the visible slot without touching A's record: A stays gated, and only the
  // readback that actually returns A — the authoritative read inside B's success tail — may resolve it.
  await expect(saveFeedbackStatus(page)).toHaveText('Права аккаунта daria сохранены.')
  await expect(roleOf(page, 'daria')).toHaveValue('ADMINISTRATOR')
  expect(patches, 'only the two admitted mutations ran').toBe(2)
})

test('a paginated read without the gated target cannot resolve the gate', async ({ page }) => {
  let patches = 0, reads = 0
  await page.route('**/api/v1/admin/accounts**', async route => {
    const request = route.request()
    if (request.method() === 'GET') {
      reads++
      if (reads === 1 || reads === 3) { await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accounts: [memberAccount()], next_cursor: 'c2' }) }); return }
      await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([daria]) })
      return
    }
    patches++
    await route.abort()
  })
  await mountMemberShell(page)
  await page.locator('.admin-more').click()
  await expect(page.locator('.admin-table tbody tr')).toHaveCount(2)
  expect(reads).toBe(2)
  await openRowMenu(page, 1)
  await roleOf(page, 'daria').selectOption('ADMINISTRATOR')
  await desktopMenuSave(page).click()
  await expect(saveFeedbackError(page)).toHaveText(UNCONFIRMED)
  await refreshButton(page).click()
  await expect(page.locator('.admin-table tbody tr')).toHaveCount(1)
  await expect(saveFeedbackStatus(page)).toHaveCount(0)
  await expect(saveFeedbackError(page)).toHaveText(UNCONFIRMED)
  await page.locator('.admin-more').click()
  await expect(saveFeedbackStatus(page)).toHaveText('Изменения не применены. Повторите сохранение, если оно нужно.')
  await expect(saveFeedbackError(page)).toHaveCount(0)
  const saveB = page.getByRole('button', { name: 'Сохранить изменения для daria', exact: true })
  await expect(saveB).toBeEnabled()
  expect(patches, 'no mutation ran before the gate resolved').toBe(1)
  expect(reads, 'the gate resolved only through a read that returned the target').toBe(4)
})

// Issue #956 U15 B packet 2b-save review: the unconfirmed gate survives the origin's absence, the
// resolution compares the immutable captured attempt (never the mutable draft), and only a read
// initiated after the outcome settled may resolve the gate.

test('a lost outcome of a target removed mid-flight still guards the returning account against the captured attempt', async ({ page }) => {
  let patches = 0, reads = 0, emptied = false
  const bodies: unknown[] = []
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/accounts**', async route => {
    const request = route.request()
    if (request.method() === 'GET') { reads++; await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody(emptied ? [] : [memberAccount()]) }); return }
    patches++
    bodies.push(request.postDataJSON())
    if (patches === 1) { await held; await route.abort(); return }
    await route.fulfill({ status: 200, body: '' })
  })
  await mountMemberShell(page)
  await openDesktopMenu(page)
  await roleOf(page, 'member').selectOption('ADMINISTRATOR')
  await desktopMenuSave(page).click()
  emptied = true
  await refreshButton(page).click()
  await expect(page.locator('.admin-table tbody tr')).toHaveCount(0)
  release()
  await page.waitForTimeout(300)
  await expect(page.locator('.admin-directory [role=alert]')).toHaveCount(0)
  emptied = false
  await refreshButton(page).click()
  // The returning origin is never reclassified as a post-success: the read compares the captured
  // attempt, keeps the draft and re-admits one deliberate retry against the current revision.
  await expect(saveFeedbackStatus(page)).toHaveText('Изменения не применены. Повторите сохранение, если оно нужно.')
  await expect(roleOf(page, 'member')).toHaveValue('ADMINISTRATOR')
  await expect(desktopMenuSave(page)).toBeEnabled()
  await desktopMenuSave(page).click()
  expect(patches, 'the re-admitted retry is exactly one more mutation').toBe(2)
  expect(bodies[1], 'the retry carries the retained draft against the current revision').toEqual({ role: 'ADMINISTRATOR', blocked: false, expected_updated_at: '2026-10-01T12:00:00Z' })
  await expect(saveFeedbackStatus(page)).toHaveText('Права аккаунта member сохранены.')
  expect(reads, 'mount, removal, returning check and the success tail').toBe(4)
})

test('a draft edited after the unconfirmed outcome is never falsely confirmed and is kept for the deliberate retry', async ({ page }) => {
  let patches = 0, reads = 0
  const bodies: unknown[] = []
  await page.route('**/api/v1/admin/accounts**', async route => {
    const request = route.request()
    if (request.method() === 'GET') { reads++; await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) }); return }
    patches++
    bodies.push(request.postDataJSON())
    if (patches === 1) { await route.abort(); return }
    await route.fulfill({ status: 200, body: '' })
  })
  await mountMemberShell(page)
  await openDesktopMenu(page)
  const role = roleOf(page, 'member')
  await role.selectOption('ADMINISTRATOR')
  await desktopMenuSave(page).click()
  await expect(saveFeedbackError(page)).toHaveText(UNCONFIRMED)
  await role.selectOption('MEMBER')
  await refreshButton(page).click()
  // The server never received the requested ADMINISTRATOR state: the mutated-then-edited draft must
  // not manufacture a confirmation from its own match with the unchanged server state.
  await expect(saveFeedbackStatus(page)).toHaveText('Изменения не применены. Повторите сохранение, если оно нужно.')
  await expect(role).toHaveValue('MEMBER')
  expect(patches, 'no mutation ran before the proper read').toBe(1)
  await expect(desktopMenuSave(page)).toBeEnabled()
  await desktopMenuSave(page).click()
  expect(patches, 'the re-admitted retry is exactly one more mutation').toBe(2)
  expect(bodies[1], 'the retry carries the edited draft against the current revision').toEqual({ role: 'MEMBER', blocked: false, expected_updated_at: '2026-10-01T12:00:00Z' })
  await expect(saveFeedbackStatus(page)).toHaveText('Права аккаунта member сохранены.')
})

test('a committed mutation confirms even when the draft was edited afterwards, and keeps the edited draft', async ({ page }) => {
  let patches = 0, reads = 0, applied = false
  await page.route('**/api/v1/admin/accounts**', async route => {
    const request = route.request()
    if (request.method() === 'GET') { reads++; await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount(applied ? { role: 'ADMINISTRATOR' } : {})]) }); return }
    patches++
    applied = true
    await route.abort()
  })
  await mountMemberShell(page)
  await openDesktopMenu(page)
  const block = page.locator('.admin-account-actions-menu .admin-block-toggle input')
  await roleOf(page, 'member').selectOption('ADMINISTRATOR')
  await desktopMenuSave(page).click()
  await expect(saveFeedbackError(page)).toHaveText(UNCONFIRMED)
  await block.check()
  await refreshButton(page).click()
  // The request committed on the server before its response was lost: the check proves the captured
  // attempted state, so the outcome confirms and the later draft edit survives.
  await expect(saveFeedbackStatus(page)).toHaveText('Изменения подтверждены сервером.')
  await expect(block).toBeChecked()
  expect(patches, 'a proven state never re-mutates the account').toBe(1)
  expect(reads, 'the proving check is exactly one GET').toBe(2)
})

test('a directory read started before the outcome cannot resolve the gate', async ({ page }) => {
  let patches = 0, reads = 0, holdGet = false
  let releasePatch!: () => void, releaseGet!: () => void
  const patchHeld = new Promise<void>(resolve => { releasePatch = resolve })
  const getHeld = new Promise<void>(resolve => { releaseGet = resolve })
  await page.route('**/api/v1/admin/accounts**', async route => {
    const request = route.request()
    if (request.method() === 'GET') {
      reads++
      if (holdGet) { holdGet = false; await getHeld; await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) }); return }
      await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) })
      return
    }
    patches++
    await patchHeld
    await route.abort()
  })
  await mountMemberShell(page)
  await openDesktopMenu(page)
  await roleOf(page, 'member').selectOption('ADMINISTRATOR')
  await desktopMenuSave(page).click()
  holdGet = true
  await refreshButton(page).click()
  await expect.poll(() => reads).toBe(2)
  releasePatch()
  await page.waitForTimeout(200)
  await expect(saveFeedbackError(page)).toHaveText(UNCONFIRMED)
  await expect(desktopMenuSave(page)).toBeDisabled()
  releaseGet()
  await page.waitForTimeout(300)
  // The held read was issued before the outcome settled: it resolves nothing and cannot clear the gate.
  await expect(saveFeedbackError(page)).toHaveText(UNCONFIRMED)
  await expect(saveFeedbackStatus(page)).toHaveCount(0)
  await expect(desktopMenuSave(page)).toBeDisabled()
  await refreshButton(page).click()
  await expect(saveFeedbackStatus(page)).toHaveText('Изменения не применены. Повторите сохранение, если оно нужно.')
  await expect(desktopMenuSave(page)).toBeEnabled()
  expect(patches, 'no repeat mutation ran before the genuinely new read').toBe(1)
  expect(reads, 'the held stale read plus the deliberate check').toBe(3)
})