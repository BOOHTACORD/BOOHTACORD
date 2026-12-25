import { expect, test } from '@playwright/test'
import { busyStateOf, closurePayload, expandTechnicalDetails, hasSharedClassOf, mountPhasePanel, mountSettledPhase, phaseButtonOf, phaseRegionOf, rectOf, routeClosure, routeTraps, selectChannel, visibleLabelOf } from './voice_closure_phase_fixture'

// Issue #965 U18 B packet 1: the measured phase details moved behind the collapsed «Технические
// сведения» disclosure — every #952 assertion below keeps its exact text and only reaches the
// evidence through an explicit expansion of the details; nothing is dropped or weakened.

// Issue #952 packet-3g: the explicit phase inspection of a pending voice closure is a held shared
// secondary ActionButton with the reserved «Проверяем…» pair — a real busy disabled and aria-busy,
// a stable reserved box, an owner-synchronous admission refusing same-task duplicates and synthetic
// re-dispatch, prior evidence plus an explicit alert on a failed GET, focus back to the admitted
// trigger only when it actually fell to the body, and a channel switch cancelling only the old
// generation while the new readback stays truthful. The inspection stays an independent read-only
// GET family: zero topology GETs and zero close-admission mutations throughout.

test('the phase control is a held shared control that refuses duplicate and synthetic re-dispatch', async ({ page }) => {
  const { traps, closure, control, region } = await mountSettledPhase(page)
  expect(await hasSharedClassOf(control), 'the control renders through the shared secondary ActionButton').toBe(true)
  expect(await visibleLabelOf(control)).toBe('Проверить серверные фазы')
  expect(await busyStateOf(control)).toEqual({ disabled: false, busy: null })
  const idle = await rectOf(control)
  await control.evaluate(element => { element.click(); element.click() })
  await expect.poll(() => closure.requests.length).toBe(2)
  await expect.poll(() => busyStateOf(control)).toEqual({ disabled: true, busy: 'true' })
  expect(await visibleLabelOf(control)).toBe('Проверяем…')
  const held = await rectOf(control)
  expect(Math.abs(held.width - idle.width)).toBeLessThanOrEqual(1, 'the busy swap keeps the reserved width')
  expect(Math.abs(held.height - idle.height)).toBeLessThanOrEqual(1, 'the busy swap keeps the reserved height')
  await control.evaluate(element => { element.dispatchEvent(new MouseEvent('click', { bubbles: true })); element.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
  expect(closure.requests, 'duplicate and synthetic re-dispatch issue no extra request').toHaveLength(2)
  expect(closure.requests.every(request => !request.aborted), 'the held inspection is never aborted by re-dispatch').toBe(true)
  closure.release('voice-a')
  await expect(control).toBeEnabled()
  expect(await visibleLabelOf(control)).toBe('Проверить серверные фазы')
  expect(traps.mutations, 'the phase control never mutates the room').toHaveLength(0)
  expect(traps.topology, 'the phase inspection is separate from the topology GET family').toBe(0)
})

test('a held initial inspection and a successful deliberate re-check keep the server truth', async ({ page }) => {
  const traps = await routeTraps(page)
  const closure = await routeClosure(page)
  await mountPhasePanel(page)
  await selectChannel(page, 'Голосовой А')
  const control = phaseButtonOf(page)
  await expect.poll(() => closure.requests.length).toBe(1)
  expect(await busyStateOf(control), 'the initial automatic inspection is held truthfully').toEqual({ disabled: true, busy: 'true' })
  expect(await visibleLabelOf(control)).toBe('Проверяем…')
  const region = phaseRegionOf(page)
  await expect(region.locator('ol')).toHaveCount(0)
  closure.release('voice-a')
  await expandTechnicalDetails(region)
  await expect(region.getByText('Отзыв в SFU: ожидается (1)')).toBeVisible()
  await expect(region.getByText('Комната пуста: не подтверждено')).toBeVisible()
  await control.click()
  await expect.poll(() => closure.requests.length).toBe(2)
  closure.release('voice-a', closurePayload({ revocations: 2, roomEmpty: true }))
  await expandTechnicalDetails(region)
  await expect(region.getByText('Комната пуста: подтверждено SFU')).toBeVisible()
  await expect(region.getByText('Отзыв в SFU: ожидается (2)')).toBeVisible()
  await expect(region.getByText('Завершение: ожидается')).toBeVisible()
  await expect(region.getByText('Завершение: подтверждено сервером')).toHaveCount(0)
  expect(await busyStateOf(control)).toEqual({ disabled: false, busy: null })
  expect(traps.mutations).toHaveLength(0)
  expect(traps.topology).toBe(0)
})

test('a failed re-check keeps the prior evidence, alerts explicitly and restores focus only from the body', async ({ page }) => {
  const { traps, closure, control, region } = await mountSettledPhase(page)
  await control.focus()
  await control.click()
  await expect.poll(() => closure.requests.length).toBe(2)
  await expect.poll(async () => page.evaluate(() => document.activeElement?.tagName)).toBe('BODY')
  closure.fail('voice-a')
  const alert = region.getByRole('alert')
  await expect(alert).toContainText('Состояние закрытия недоступно. Завершение не подтверждено.')
  await expandTechnicalDetails(region)
  await expect(region.getByText('Отзыв в SFU: ожидается (1)')).toBeVisible()
  await expect.poll(async () => control.evaluate(element => element === document.activeElement)).toBe(true)
  await control.click()
  await expect.poll(() => closure.requests.length).toBe(3)
  const retry = page.locator('.admin-topology-danger form.admin-topology-form > button[type="button"]')
  await retry.focus()
  closure.fail('voice-a')
  await expect(control).toBeEnabled()
  expect(await retry.evaluate(element => element === document.activeElement), 'an independent focus is never stolen back').toBe(true)
  expect(traps.mutations).toHaveLength(0)
  expect(traps.topology).toBe(0)
})

test('a channel switch cancels only the held old generation and the new readback stays truthful', async ({ page }) => {
  const traps = await routeTraps(page)
  const closure = await routeClosure(page)
  await mountPhasePanel(page)
  await selectChannel(page, 'Голосовой А')
  const control = phaseButtonOf(page)
  const region = phaseRegionOf(page)
  await expect.poll(() => closure.requests.length).toBe(1)
  expect(await busyStateOf(control), 'the held first generation is truthfully busy').toEqual({ disabled: true, busy: 'true' })
  await selectChannel(page, 'Голосовой Б')
  await expect.poll(() => closure.requests.map(request => request.id).join(',')).toBe('voice-a,voice-b')
  await expect.poll(() => closure.requests[0].aborted).toBe(true)
  expect(closure.requests[1].aborted, 'the new generation is not cancelled').toBe(false)
  expect(await busyStateOf(control), 'the new generation holds truthfully').toEqual({ disabled: true, busy: 'true' })
  await expect(region.locator('ol')).toHaveCount(0)
  await expect(region.getByRole('alert')).toHaveCount(0)
  closure.release('voice-b', closurePayload({ revocations: 2, roomEmpty: true }))
  await expandTechnicalDetails(region)
  await expect(region.getByText('Комната пуста: подтверждено SFU')).toBeVisible()
  await expect(region.getByText('Отзыв в SFU: ожидается (2)')).toBeVisible()
  expect(await busyStateOf(control)).toEqual({ disabled: false, busy: null })
  expect(traps.mutations).toHaveLength(0)
  expect(traps.topology).toBe(0)
})