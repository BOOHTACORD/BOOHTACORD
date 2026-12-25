import { expect, test, type Page } from '@playwright/test'
import { dangerFormOf } from './admin_destructive_readback_fixture'
import { closurePayload, phaseRegionOf, routeClosure, routeTraps, selectChannel } from './voice_closure_phase_fixture'
import { identityTopology, mixedTopology, mountIdentityPanel, refreshTopology, switchAccount } from './voice_closure_identity_fixture'

// Issue #965 U18 B packet-2 follow-up (identity fence): the scoped measured inspection is fenced by
// the account identity it was made under. On the real AdminPanel channels surface, an account switch
// on the same selected channel aborts the previous account's held inspection, keeps the new account's
// pending proof and issues the new account's own GET; a finalized measurement retires the pending
// proof only for the displayed channel and the account identity it measured. A removed owner leaves
// no stale result, a remount starts from fresh evidence and an ordinary refresh adds no inspection GET.

const pendingLine = 'Вход в голосовой канал закрыт. Отключаем текущих участников — окончание отключения ещё ожидается.'
const confirmedLine = 'Завершение закрытия голосовой комнаты подтверждено сервером.'
const inspectingLine = 'Проверяем состояние закрытия голосовой комнаты…'
const secondaryText = 'rgb(182, 189, 206)'
const statusOf = (page: Page) => page.locator('.admin-topology-danger form .admin-topology-status')
const visibleTextOf = (page: Page) => dangerFormOf(page).evaluate(element => element.innerText)
const finalized = () => closurePayload({ phase: 'finalized', revocations: 0, roomEmpty: true })

test('an account switch on the same selected channel fences the held inspection and keeps the new account pending proof', async ({ page }, testInfo) => {
  const traps = await routeTraps(page)
  const closure = await routeClosure(page)
  await mountIdentityPanel(page)
  await selectChannel(page, 'Голосовой А')
  await expect(statusOf(page)).toHaveText(pendingLine)
  await expect.poll(() => closure.requests.length).toBe(1)
  await switchAccount(page, 'qa-admin-b', identityTopology().categories)
  await expect.poll(() => closure.requests[0]?.aborted, { timeout: 3000 }).toBe(true)
  await expect.poll(() => closure.requests.length, { timeout: 3000 }).toBe(2)
  const status = statusOf(page)
  await expect(status).toHaveText(pendingLine)
  await expect(status).toHaveCSS('color', secondaryText)
  expect(await visibleTextOf(page)).not.toContain(confirmedLine)
  await dangerFormOf(page).screenshot({ path: testInfo.outputPath('voice-close-account-switch-pending-1440.png') })
  closure.release('voice-a', finalized())
  await expect(phaseRegionOf(page).getByRole('status')).toHaveText(confirmedLine)
  await expect(dangerFormOf(page).locator('[role="status"]')).toHaveCount(1)
  expect(await visibleTextOf(page)).not.toContain('Отключаем текущих участников')
  expect(traps.mutations, 'the account switch never mutates').toHaveLength(0)
  expect(traps.topology).toBe(0)
})

test('a finalized measurement of one account never retires another account pending proof', async ({ page }) => {
  const traps = await routeTraps(page)
  const closure = await routeClosure(page)
  await mountIdentityPanel(page)
  await selectChannel(page, 'Голосовой А')
  await expect.poll(() => closure.requests.length).toBe(1)
  closure.release('voice-a', finalized())
  await expect(phaseRegionOf(page).getByRole('status')).toHaveText(confirmedLine)
  await expect(dangerFormOf(page).locator('[role="status"]')).toHaveCount(1)
  await switchAccount(page, 'qa-admin-b', identityTopology().categories)
  await expect(statusOf(page)).toHaveText(pendingLine)
  await expect(dangerFormOf(page).locator('[role="status"]')).toHaveCount(2)
  expect(await visibleTextOf(page)).not.toContain(confirmedLine)
  await expect.poll(() => closure.requests.length, { timeout: 3000 }).toBe(2)
  expect(traps.mutations).toHaveLength(0)
  expect(traps.topology).toBe(0)
})

test('an A→B→A account round trip while the inspection is held keeps every generation fenced', async ({ page }) => {
  const traps = await routeTraps(page)
  const closure = await routeClosure(page)
  await mountIdentityPanel(page)
  await selectChannel(page, 'Голосовой А')
  await expect(statusOf(page)).toHaveText(pendingLine)
  await expect.poll(() => closure.requests.length).toBe(1)
  await switchAccount(page, 'qa-admin-b', identityTopology().categories)
  await expect(statusOf(page)).toHaveText(pendingLine)
  await expect.poll(() => closure.requests.length, { timeout: 3000 }).toBe(2)
  await switchAccount(page, 'qa-admin', identityTopology().categories)
  await expect(statusOf(page)).toHaveText(pendingLine)
  await expect.poll(() => closure.requests.map(entry => entry.aborted), { timeout: 3000 }).toEqual([true, true, false])
  closure.release('voice-a', finalized())
  await expect(phaseRegionOf(page).getByRole('status')).toHaveText(confirmedLine)
  await expect(dangerFormOf(page).locator('[role="status"]')).toHaveCount(1)
  expect(traps.mutations).toHaveLength(0)
  expect(traps.topology).toBe(0)
})

test('a removed owner leaves no stale inspection result and a remount starts from fresh evidence', async ({ page }) => {
  const traps = await routeTraps(page)
  const closure = await routeClosure(page)
  await mountIdentityPanel(page, mixedTopology().categories)
  await selectChannel(page, 'Голосовой А')
  await expect(statusOf(page)).toHaveText(pendingLine)
  await expect.poll(() => closure.requests.length).toBe(1)
  await page.getByRole('button', { name: 'Выбрать текстовый канал QA канал', exact: true }).click()
  await expect(phaseRegionOf(page)).toHaveCount(0)
  await expect.poll(() => closure.requests[0]?.aborted, { timeout: 3000 }).toBe(true)
  await selectChannel(page, 'Голосовой А')
  await expect(statusOf(page)).toHaveText(pendingLine)
  await expect(phaseRegionOf(page).getByRole('status')).toHaveText(inspectingLine)
  expect(await visibleTextOf(page)).not.toContain(confirmedLine)
  await expect.poll(() => closure.requests.length).toBe(2)
  closure.release('voice-a', finalized())
  await expect(phaseRegionOf(page).getByRole('status')).toHaveText(confirmedLine)
  await expect(dangerFormOf(page).locator('[role="status"]')).toHaveCount(1)
  expect(traps.mutations).toHaveLength(0)
  expect(traps.topology).toBe(0)
})

test('an ordinary topology refresh on the same account adds no inspection GET', async ({ page }) => {
  const traps = await routeTraps(page)
  const closure = await routeClosure(page)
  await mountIdentityPanel(page)
  await selectChannel(page, 'Голосовой А')
  await expect(statusOf(page)).toHaveText(pendingLine)
  await expect.poll(() => closure.requests.length).toBe(1)
  await refreshTopology(page, identityTopology().categories)
  await expect(statusOf(page)).toHaveText(pendingLine)
  expect(closure.requests, 'an ordinary refresh adds no inspection GET').toHaveLength(1)
  closure.release('voice-a', finalized())
  await expect(phaseRegionOf(page).getByRole('status')).toHaveText(confirmedLine)
  expect(traps.mutations).toHaveLength(0)
  expect(traps.topology).toBe(0)
})