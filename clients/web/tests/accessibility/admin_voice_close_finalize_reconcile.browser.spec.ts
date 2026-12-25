import { expect, test, type Page } from '@playwright/test'
import { dangerFormOf, dangerSubmitOf, mountDestructiveReadback, serverTopology } from './admin_destructive_readback_fixture'
import { closurePayload, mountPhasePanel, phaseButtonOf, phaseRegionOf, routeClosure, routeTraps, selectChannel } from './voice_closure_phase_fixture'

// Issue #965 U18 B packet-2 follow-up (reconcile): the visible admin voice-close form must never
// announce the mutation-pending promise and the authoritative confirmed closure at the same time.
// The scoped measured inspection is display-only reconciliation input: a same-channel finalized
// measurement retires the parent's pending proof while the phase leaf keeps the single confirmed
// status. No second state machine, no additional request or mutation; the pending proof, its
// neutral paint and its focus announcement survive while only admission is accepted or the
// inspection is outstanding, and no admission result or lease count ever finalizes the display.

const pendingLine = 'Вход в голосовой канал закрыт. Отключаем текущих участников — окончание отключения ещё ожидается.'
const confirmedLine = 'Завершение закрытия голосовой комнаты подтверждено сервером.'
const secondaryText = 'rgb(182, 189, 206)'
const statusOf = (page: Page) => page.locator('.admin-topology-danger form .admin-topology-status')
const visibleTextOf = (page: Page) => dangerFormOf(page).evaluate(element => element.innerText)

async function confirmClose(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Подтверждение закрытия' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Закрыть вход', exact: true }).click()
}

test('a same-channel finalized inspection retires the pending proof and keeps exactly one confirmed status', async ({ page }, testInfo) => {
  const traps = await routeTraps(page)
  const closure = await routeClosure(page)
  await mountPhasePanel(page)
  await selectChannel(page, 'Голосовой А')
  const region = phaseRegionOf(page)
  await expect.poll(() => closure.requests.length).toBe(1)
  const status = statusOf(page)
  await expect(status).toHaveText(pendingLine)
  await expect(status).toHaveCSS('color', secondaryText)
  closure.release('voice-a', closurePayload({ phase: 'finalized', revocations: 0, roomEmpty: true }))
  await expect(region.getByRole('status')).toHaveText(confirmedLine)
  await expect(dangerFormOf(page).locator('[role="status"]')).toHaveCount(1)
  const visible = await visibleTextOf(page)
  expect(visible).not.toContain('Отключаем текущих участников')
  expect(visible).not.toContain('ожидается')
  expect(visible).toContain(confirmedLine)
  await dangerFormOf(page).screenshot({ path: testInfo.outputPath('voice-close-finalize-reconciled-1440.png') })
  expect(traps.mutations, 'the reconciliation issues no mutation').toHaveLength(0)
  expect(traps.topology, 'the reconciliation pulls no topology GET').toBe(0)
  expect(closure.requests, 'the reconciliation issues no additional inspection').toHaveLength(1)
})

test('a denied re-check keeps the reconciled display, states the uncertainty and offers no blind retry', async ({ page }) => {
  const traps = await routeTraps(page)
  const closure = await routeClosure(page)
  await mountPhasePanel(page)
  await selectChannel(page, 'Голосовой А')
  const region = phaseRegionOf(page)
  await expect.poll(() => closure.requests.length).toBe(1)
  closure.release('voice-a', closurePayload({ phase: 'finalized', revocations: 0, roomEmpty: true }))
  await expect(region.getByRole('status')).toHaveText(confirmedLine)
  await phaseButtonOf(page).click()
  await expect.poll(() => closure.requests.length).toBe(2)
  closure.fail('voice-a', 403)
  await expect(region.getByRole('alert')).toContainText('Нет доступа к проверке состояния закрытия. Завершение не подтверждено.')
  await expect(region.getByRole('status')).toHaveText('Не удалось проверить, завершено ли отключение. Показан предыдущий результат.')
  await expect(dangerFormOf(page).locator('[role="status"]')).toHaveCount(1)
  expect(await visibleTextOf(page)).not.toContain('Отключаем текущих участников')
  expect(closure.requests, 'a denial never invites a blind retry').toHaveLength(2)
  expect(traps.mutations).toHaveLength(0)
  expect(traps.topology).toBe(0)
})

test('the mutation-pending proof and its focus survive while only admission is accepted or the inspection is outstanding', async ({ page }) => {
  let posts = 0, reads = 0
  await page.route('**/api/v1/admin/voice-channels/*/close-admission', async route => {
    posts++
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
  await expect(status).toHaveAttribute('role', 'status')
  await expect(status).toHaveCSS('color', secondaryText)
  await expect(status).toBeFocused()
  await expect.poll(() => closure.requests.length).toBe(1)
  await expect(status).toHaveText(pendingLine)
  closure.release('voice-a', closurePayload({ revocations: 1 }))
  await expect(status).toHaveText(pendingLine)
  expect(posts, 'the reconciliation never issues a second mutation').toBe(1)
})