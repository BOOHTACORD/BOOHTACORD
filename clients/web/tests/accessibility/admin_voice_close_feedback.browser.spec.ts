import { expect, test, type Page } from '@playwright/test'
import { dangerRetryOf, dangerSubmitOf, mountDestructiveReadback, serverTopology } from './admin_destructive_readback_fixture'

// Issue #956 U15 B packet 2a: the admin voice-close command keeps its own failure contract on the
// real admin shell. A definite 503/429 rejection keeps the selection and the deliberate retry
// (no automatic readback); a 403 retires the command with no state-check path and no blind retry;
// a lost response is an unconfirmed outcome that disables the command behind the explicit
// «Проверить состояние» topology readback — no POST before the check — and a check proving the
// channel still open re-admits one deliberate retry at the current revision, while a check proving
// the closure moves the surface to the server-confirmed pending phase. Exact POST/GET counters.

const voiceCloseTopology = (revision: number, admissionClosed = false) => serverTopology(revision, 'VOICE', admissionClosed)
const errorOf = (page: Page) => page.locator('.admin-topology-danger form .admin-topology-error')
const statusOf = (page: Page) => page.locator('.admin-topology-danger form .admin-topology-status')
const phaseRegionOf = (page: Page) => page.getByRole('region', { name: 'Серверные фазы закрытия голосовой комнаты' })

async function confirmClose(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Подтверждение закрытия' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Закрыть вход', exact: true }).click()
}

async function submitForm(page: Page): Promise<void> {
  await page.locator('.admin-topology-danger form').evaluate(form =>
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
}

test('a definite 503 keeps the selection and the deliberate retry without an automatic readback', async ({ page }) => {
  let posts = 0, reads = 0
  const bodies: string[] = []
  await page.route('**/api/v1/admin/voice-channels/*/close-admission', async route => {
    posts++
    bodies.push(route.request().postData() ?? '')
    await route.fulfill({ status: 503, body: '' })
  })
  await page.route('**/api/v1/channels', async route => { reads++; await route.fulfill({ json: voiceCloseTopology(7) }) })
  await mountDestructiveReadback(page, { kind: 'VOICE' })
  await dangerSubmitOf(page).click()
  await confirmClose(page)
  await expect(errorOf(page)).toHaveText('Сервис временно не отвечает. Попробуйте позже.')
  await expect(dangerSubmitOf(page)).toBeEnabled()
  expect(reads, 'a definite rejection never triggers an automatic readback').toBe(0)
  await dangerSubmitOf(page).click()
  await confirmClose(page)
  expect(posts, 'the deliberate retry is exactly one more mutation').toBe(2)
  expect(bodies[1], 'the retry carries the same confirmed revision').toBe(JSON.stringify({ expected_revision: 7 }))
  expect(reads, 'no state check is pulled for a definite rejection').toBe(0)
})

test('a lost response blocks the command behind an explicit state check and re-admits one deliberate retry', async ({ page }) => {
  let posts = 0, reads = 0
  const bodies: string[] = []
  await page.route('**/api/v1/admin/voice-channels/*/close-admission', async route => {
    posts++
    bodies.push(route.request().postData() ?? '')
    if (posts === 1) await route.abort()
    else await route.fulfill({ json: { id: 'voice-a', revision: 8, revoked_leases: 0 } })
  })
  await page.route('**/api/v1/channels', async route => {
    reads++
    await route.fulfill({ json: voiceCloseTopology(reads >= 2 ? 8 : 7, reads >= 2) })
  })
  await page.route('**/api/v1/admin/voice-channels/*/closure', async route => {
    await route.fulfill({ json: { phase: 'revoke_pending', admission_closed: true, pending_revocations: 1, room_empty: null, checked_at: new Date().toISOString() } })
  })
  await mountDestructiveReadback(page, { kind: 'VOICE' })
  await dangerSubmitOf(page).click()
  await confirmClose(page)
  await expect(errorOf(page)).toHaveText('Не удалось подтвердить результат действия. Проверьте текущее состояние перед повтором.')
  await expect(dangerSubmitOf(page)).toBeDisabled()
  const recheck = dangerRetryOf(page)
  await expect(recheck).toBeVisible()
  await submitForm(page)
  expect(posts, 'the unconfirmed outcome issues no POST before the state check').toBe(1)
  expect(reads, 'the unconfirmed outcome never auto-reads; the check is explicit').toBe(0)
  await recheck.click()
  await expect(dangerSubmitOf(page)).toBeEnabled()
  expect(reads, 'the explicit state check is exactly one topology GET').toBe(1)
  await dangerSubmitOf(page).click()
  await confirmClose(page)
  expect(posts, 'the re-admitted retry is exactly one more mutation').toBe(2)
  expect(bodies[1], 'the retry carries the confirmed current revision').toBe(JSON.stringify({ expected_revision: 7 }))
  await expect(statusOf(page)).toHaveText('Вход в голосовой канал закрыт. Отключаем текущих участников — окончание отключения ещё ожидается.')
  await expect(phaseRegionOf(page)).toBeVisible()
  await expect(dangerSubmitOf(page)).toBeDisabled()
  expect(reads, 'the success tail refreshes the topology exactly once more').toBe(2)
})

test('a state check that proves the closure moves the surface to the server-confirmed pending phase', async ({ page }) => {
  let posts = 0, reads = 0
  await page.route('**/api/v1/admin/voice-channels/*/close-admission', async route => {
    posts++
    await route.abort()
  })
  await page.route('**/api/v1/channels', async route => { reads++; await route.fulfill({ json: voiceCloseTopology(7, true) }) })
  await page.route('**/api/v1/admin/voice-channels/*/closure', async route => {
    await route.fulfill({ json: { phase: 'revoke_pending', admission_closed: true, pending_revocations: 1, room_empty: null, checked_at: new Date().toISOString() } })
  })
  await mountDestructiveReadback(page, { kind: 'VOICE' })
  await dangerSubmitOf(page).click()
  await confirmClose(page)
  await expect(errorOf(page)).toHaveText('Не удалось подтвердить результат действия. Проверьте текущее состояние перед повтором.')
  const recheck = dangerRetryOf(page)
  await expect(recheck).toBeVisible()
  await recheck.click()
  await expect(statusOf(page)).toHaveText('Вход в голосовой канал закрыт. Отключаем текущих участников — окончание отключения ещё ожидается.')
  await expect(phaseRegionOf(page)).toBeVisible()
  await expect(dangerSubmitOf(page)).toBeDisabled()
  expect(reads, 'the proving check is exactly one topology GET').toBe(1)
  expect(posts, 'a proven closure never re-mutates the channel').toBe(1)
})

test('a 403 retires the command with no state-check path and no blind retry', async ({ page }) => {
  let posts = 0, reads = 0
  await page.route('**/api/v1/admin/voice-channels/*/close-admission', async route => {
    posts++
    await route.fulfill({ status: 403, body: '' })
  })
  await page.route('**/api/v1/channels', async route => { reads++; await route.fulfill({ json: voiceCloseTopology(7) }) })
  await mountDestructiveReadback(page, { kind: 'VOICE' })
  await dangerSubmitOf(page).click()
  await confirmClose(page)
  await expect(errorOf(page)).toHaveText('Нет доступа к этому действию.')
  await expect(dangerSubmitOf(page)).toBeDisabled()
  await expect(dangerRetryOf(page)).toHaveCount(0)
  await submitForm(page)
  expect(posts, 'a retired command never blindly retries').toBe(1)
  expect(reads, 'a retired command pulls no readback').toBe(0)
})

// Issue #956 U15 B packet 2a review correction: the failure announcement is an owned-focus
// announcement — the command records whether it owned focus when the attempt started and moves
// focus to the announcement only when focus actually fell to the body (the disabled/removed
// control), so a held failure never steals a focus position the user moved to an independent
// control, while the normal body-drop fallback still announces.
const settleFrame = (page: Page) => page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())))

test('a held failure never steals a focus the user moved to an independent control', async ({ page }) => {
  let posts = 0
  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  await page.route('**/api/v1/admin/voice-channels/*/close-admission', async route => {
    posts++
    await held
    await route.fulfill({ status: 503, body: '' })
  })
  await page.route('**/api/v1/channels', async route => { await route.fulfill({ json: voiceCloseTopology(7) }) })
  await mountDestructiveReadback(page, { kind: 'VOICE' })
  await dangerSubmitOf(page).click()
  await confirmClose(page)
  await page.evaluate(() => {
    const probe = document.createElement('button')
    probe.id = 'external-focus-probe'
    probe.textContent = 'Внешний контроль'
    document.body.appendChild(probe)
    probe.focus()
  })
  release()
  await expect(errorOf(page)).toHaveText('Сервис временно не отвечает. Попробуйте позже.')
  await settleFrame(page)
  expect(await page.evaluate(() => document.activeElement?.id), 'the independent focus is never stolen by the announcement').toBe('external-focus-probe')
  expect(posts).toBe(1)
})

test('a failure announcement takes the focus when it fell to the body after the disabled control', async ({ page }) => {
  await page.route('**/api/v1/admin/voice-channels/*/close-admission', async route => { await route.fulfill({ status: 503, body: '' }) })
  await page.route('**/api/v1/channels', async route => { await route.fulfill({ json: voiceCloseTopology(7) }) })
  await mountDestructiveReadback(page, { kind: 'VOICE' })
  await dangerSubmitOf(page).click()
  await confirmClose(page)
  await expect(errorOf(page)).toHaveText('Сервис временно не отвечает. Попробуйте позже.')
  await settleFrame(page)
  await expect(errorOf(page)).toBeFocused()
})