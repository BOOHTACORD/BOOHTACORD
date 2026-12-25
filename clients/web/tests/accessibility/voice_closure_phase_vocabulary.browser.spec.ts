import { expect, test, type Page } from '@playwright/test'
import { tabTo } from './action_button_fixture'
import { closurePayload, expandTechnicalDetails, mountPhasePanel, phaseButtonOf, phaseRegionOf, routeClosure, routeTraps, selectChannel } from './voice_closure_phase_fixture'

// Issue #965 U18 B packet 1: the honest main line names the object, the achieved state and the
// limit of the promise; the technical SFU phrases stay behind the collapsed «Технические сведения»
// disclosure; a failed check keeps one honest meaning over stale evidence and the tick is silent.

const summaryOf = (page: Page) => phaseRegionOf(page).getByRole('status')
const pendingSummary = 'Вход в голосовую комнату закрыт. Отключаем текущих участников — окончание отключения ещё ожидается.'

test('the main line walks the measured phases while the technical evidence stays collapsed', async ({ page }, testInfo) => {
  const traps = await routeTraps(page)
  const phases = [
    { payload: { revocations: 1 }, summary: pendingSummary },
    { payload: { phase: 'open' as const, revocations: 0 }, summary: 'Вход в голосовую комнату открыт. Комната не закрывается.' },
    { payload: { phase: 'room_empty' as const, revocations: 0, roomEmpty: true }, summary: 'Комната пуста по данным сервера. Окончательное удаление ещё не подтверждено.' },
    { payload: { phase: 'finalized' as const, revocations: 0, roomEmpty: true }, summary: 'Завершение закрытия голосовой комнаты подтверждено сервером.' },
  ]
  let served = 0
  await page.route('**/api/v1/admin/voice-channels/*/closure', route => route.fulfill({ json: closurePayload(phases[served++ % phases.length].payload) }))
  await mountPhasePanel(page)
  await selectChannel(page, 'Голосовой А')
  const region = phaseRegionOf(page)
  const control = phaseButtonOf(page)
  for (const [index, { summary }] of phases.entries()) {
    await expect(summaryOf(page)).toHaveText(summary)
    await expect(region.locator('details')).toBeVisible()
    await expect(region.locator('summary')).toHaveText('Технические сведения')
    await expect(region.locator('ol')).toBeHidden()
    await expect(region.getByRole('alert')).toHaveCount(0)
    if (index < phases.length - 1) await control.click()
  }
  await page.screenshot({ path: testInfo.outputPath('voice-closure-vocabulary-1440.png'), fullPage: true })
  expect(traps.mutations).toHaveLength(0)
  expect(traps.topology).toBe(0)
})

test('the technical details are Tab/Enter/Space operated and Escape returns focus to the summary', async ({ page }, testInfo) => {
  await routeTraps(page)
  const closure = await routeClosure(page)
  await mountPhasePanel(page)
  await selectChannel(page, 'Голосовой А')
  const region = phaseRegionOf(page)
  await expect.poll(() => closure.requests.length).toBe(1)
  closure.release('voice-a')
  const summary = region.locator('summary')
  await expect(summary).toBeVisible()
  await expect(region.locator('ol')).toBeHidden()
  const tag = 'voice-closure-details-summary'
  await tabTo(page, summary, tag)
  await expect(summary).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(region.locator('ol')).toBeVisible()
  await expect(region.getByText('Отзыв в SFU: ожидается (1)')).toBeVisible()
  await expect(region.getByText('Комната пуста: не подтверждено')).toBeVisible()
  const text = await region.locator('details').innerText()
  expect(text).not.toContain('voice-a')
  await page.screenshot({ path: testInfo.outputPath('voice-closure-details-expanded-1440.png') })
  await page.keyboard.press('Space')
  await expect(region.locator('ol')).toBeHidden()
  await expect(summary).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(region.locator('ol')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(region.locator('ol')).toBeHidden()
  await expect(summary).toBeFocused()
})

test('a service failure keeps the reserved unknown meaning over stale evidence and 403 denies without a blind retry', async ({ page }, testInfo) => {
  const traps = await routeTraps(page)
  const closure = await routeClosure(page)
  await mountPhasePanel(page)
  await selectChannel(page, 'Голосовой А')
  const region = phaseRegionOf(page)
  const control = phaseButtonOf(page)
  await expect.poll(() => closure.requests.length).toBe(1)
  closure.release('voice-a')
  await expect(summaryOf(page)).toHaveText(pendingSummary)
  await control.click()
  await expect.poll(() => closure.requests.length).toBe(2)
  closure.fail('voice-a', 503)
  await expect(region.getByRole('alert')).toContainText('Состояние закрытия недоступно. Завершение не подтверждено.')
  await expect(summaryOf(page)).toHaveText('Не удалось проверить, завершено ли отключение. Показан предыдущий результат.')
  await expandTechnicalDetails(region)
  await expect(region.getByText('Отзыв в SFU: ожидается (1)')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('voice-closure-stale-503-1440.png') })
  await control.click()
  await expect.poll(() => closure.requests.length).toBe(3)
  closure.fail('voice-a', 403)
  await expect(region.getByRole('alert')).toContainText('Нет доступа к проверке состояния закрытия.')
  await expect(summaryOf(page)).toHaveText('Не удалось проверить, завершено ли отключение. Показан предыдущий результат.')
  expect(traps.mutations).toHaveLength(0)
  expect(traps.topology).toBe(0)
})

test('a lost connection stays unknown and the clock tick never re-announces a status', async ({ page }) => {
  await routeTraps(page)
  const closure = await routeClosure(page)
  await mountPhasePanel(page)
  await selectChannel(page, 'Голосовой А')
  const region = phaseRegionOf(page)
  await expect.poll(() => closure.requests.length).toBe(1)
  closure.network('voice-a')
  await expect(region.getByRole('alert')).toContainText('Нет соединения с сервером')
  await expect(summaryOf(page)).toHaveText('Не удалось проверить, завершено ли отключение.')
  await phaseButtonOf(page).click()
  await expect.poll(() => closure.requests.length).toBe(2)
  closure.release('voice-a')
  await expect(summaryOf(page)).toHaveText(pendingSummary)
  await expect(region.locator('[role="status"]')).toHaveCount(1)
  await expandTechnicalDetails(region)
  const freshness = region.locator('details > p').last()
  const summaryText = await summaryOf(page).innerText()
  const before = await freshness.innerText()
  // The plain freshness line advances while the single status line stays put: the tick is silent.
  await expect(freshness).not.toHaveText(before, { timeout: 8000 })
  await expect(summaryOf(page)).toHaveText(summaryText)
  expect(await region.locator('details [role="status"], details [aria-live]').count()).toBe(0)
})