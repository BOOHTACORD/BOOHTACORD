import { expect, test, type Page } from '@playwright/test'
import { dangerFormOf, dangerSubmitOf, mountDestructiveReadback, serverTopology } from './admin_destructive_readback_fixture'
import { closurePayload, mountPhasePanel, phaseRegionOf, routeClosure, routeTraps, selectChannel } from './voice_closure_phase_fixture'

// Issue #965 U18 B packet 2: the admin voice-close editor's primary display and confirmation are
// plain Russian — the accepted close states the approved pending vocabulary instead of a success-
// green technical SFU claim that can contradict the authoritative phase leaf's measured confirmation
// — and the ADR-005 lease caveat survives only inside the collapsed «Технические сведения» details.
// The phase leaf, the mutation fences and the failure policy are untouched.

const pendingLine = 'Вход в голосовой канал закрыт. Отключаем текущих участников — окончание отключения ещё ожидается.'
const successGreen = 'rgb(34, 197, 94)'
const secondaryText = 'rgb(182, 189, 206)'
const statusOf = (page: Page) => page.locator('.admin-topology-danger form .admin-topology-status')
const primaryTextOf = (page: Page) => dangerFormOf(page).evaluate(element => {
  const clone = element.cloneNode(true) as HTMLElement
  clone.querySelectorAll('details').forEach(node => node.remove())
  return clone.textContent ?? ''
})

async function confirmClose(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Подтверждение закрытия' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Закрыть вход', exact: true }).click()
}

test('the accepted close states the approved plain pending line, never the success green', async ({ page }, testInfo) => {
  let reads = 0
  await page.route('**/api/v1/admin/voice-channels/*/close-admission', async route => {
    await route.fulfill({ json: { id: 'voice-a', revision: 8, revoked_leases: 0 } })
  })
  await page.route('**/api/v1/channels', async route => {
    reads++
    await route.fulfill({ json: serverTopology(reads >= 1 ? 8 : 7, 'VOICE', reads >= 1) })
  })
  const closure = await routeClosure(page)
  await mountDestructiveReadback(page, { kind: 'VOICE' })
  await dangerSubmitOf(page).click()
  await confirmClose(page)
  const status = statusOf(page)
  await expect(status).toHaveText(pendingLine)
  await expect(status).not.toHaveCSS('color', successGreen)
  await expect(status).toHaveCSS('color', secondaryText)
  const primary = await primaryTextOf(page)
  expect(primary).not.toContain('SFU')
  expect(primary).not.toContain('leases')
  expect(primary).not.toContain('media')
  const details = dangerFormOf(page).locator('details')
  await expect(details.locator('summary')).toHaveText('Технические сведения')
  await expect(details.locator('p')).toBeHidden()
  await details.locator('summary').click()
  await expect(details.getByText('число отозванных leases')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('voice-close-pending-plain-1440.png'), fullPage: true })
  await expect.poll(() => closure.requests.length).toBe(1)
  closure.release('voice-a', closurePayload({ revocations: 1 }))
  await expect(phaseRegionOf(page).getByRole('status')).toHaveText('Вход в голосовую комнату закрыт. Отключаем текущих участников — окончание отключения ещё ожидается.')
})

test('the confirmation is plain Russian and a cancel issues no mutation', async ({ page }, testInfo) => {
  let posts = 0
  await page.route('**/api/v1/admin/voice-channels/*/close-admission', async route => {
    posts++
    await route.fulfill({ json: { id: 'voice-a', revision: 8, revoked_leases: 0 } })
  })
  await page.route('**/api/v1/channels', async route => { await route.fulfill({ json: serverTopology(7, 'VOICE') }) })
  await mountDestructiveReadback(page, { kind: 'VOICE' })
  await dangerSubmitOf(page).click()
  const dialog = page.getByRole('dialog', { name: 'Подтверждение закрытия' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Закрыть вход в голосовой канал «Голосовой А»?')
  await expect(dialog).toContainText('Участникам будет отправлена причина')
  const text = await dialog.innerText()
  expect(text).not.toContain('SFU')
  expect(text).not.toContain('media')
  expect(text).not.toContain('leases')
  await page.screenshot({ path: testInfo.outputPath('voice-close-confirm-plain-1440.png') })
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(dialog).toBeHidden()
  expect(posts, 'a cancelled confirmation never mutates').toBe(0)
})

test('the confirmed server closure no longer contradicts the parent mutation line', async ({ page }, testInfo) => {
  const traps = await routeTraps(page)
  const closure = await routeClosure(page)
  await mountPhasePanel(page)
  await selectChannel(page, 'Голосовой А')
  const region = phaseRegionOf(page)
  await expect.poll(() => closure.requests.length).toBe(1)
  closure.release('voice-a', closurePayload({ phase: 'finalized', revocations: 0, roomEmpty: true }))
  await expect(region.getByRole('status')).toHaveText('Завершение закрытия голосовой комнаты подтверждено сервером.')
  // Packet-2 follow-up: the same-channel finalized measurement retires the parent's pending promise —
  // the visible form never restates pending beside the confirmed line and keeps exactly one confirmed status.
  await expect(statusOf(page)).toHaveCount(0)
  const visible = await dangerFormOf(page).evaluate(element => element.innerText)
  expect(visible).not.toContain('Отключаем текущих участников')
  expect(visible).not.toContain('ожидается')
  await expect(dangerFormOf(page).locator('[role="status"]')).toHaveCount(1)
  const primary = await primaryTextOf(page)
  expect(primary).not.toContain('SFU')
  expect(primary).not.toContain('leases')
  expect(primary).not.toContain('media')
  await page.screenshot({ path: testInfo.outputPath('admin-voice-close-confirmed-1440.png'), fullPage: true })
  expect(traps.mutations, 'the inspection re-check never mutates').toHaveLength(0)
  expect(traps.topology, 'the phase inspection pulls no topology GET').toBe(0)
})