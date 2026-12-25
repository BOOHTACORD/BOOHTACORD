import { expect, test } from '@playwright/test'
import { applyServerOrder, channelOrderChangesOf, mountOrderShell, orderComparisonOf, orderDownOf, orderErrorOf, orderStatusOf, orderUpOf } from './admin_channel_order_fixture'

// The protected 409 review on the real channel-order triggers: a 503 retry that meets the real 409
// keeps the selection and emits the unchanged changed event; the server readback at the fresh
// revision 8 refreshes the comparison through the existing watcher semantics; the explicit reviewed
// apply issues the third exact PUT at the refreshed revision while both original triggers stay
// disabled and idle (the reviewed apply never marks a moving direction); the discard reset clears
// the review without another PUT and re-admits both directions at the refreshed revision.

test('the 409 readback arms the explicit review and the applied order issues the third exact PUT at the refreshed revision', async ({ page }) => {
  const bodies: Array<Record<string, unknown>> = []
  let releaseApply!: () => void, applyStarted!: () => void
  const heldApply = new Promise<void>(resolve => { releaseApply = resolve })
  const applyHeld = new Promise<void>(resolve => { applyStarted = resolve })
  await page.route('**/api/v1/admin/categories/qa-category/channels/order', async route => {
    bodies.push(route.request().postDataJSON())
    if (bodies.length === 1) { await route.fulfill({ status: 503, body: '' }); return }
    if (bodies.length === 2) { await route.fulfill({ status: 409, body: '' }); return }
    applyStarted(); await heldApply
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 9 }) })
  })
  await mountOrderShell(page)
  const up = orderUpOf(page), down = orderDownOf(page)
  await expect(up).toHaveCount(1)
  await up.click()
  await expect(orderErrorOf(page)).toContainText('503')
  await up.click()
  await expect.poll(() => bodies.length).toBe(2)
  await expect(orderErrorOf(page)).toContainText('изменился')
  expect(await channelOrderChangesOf(page), 'the 409 emits the unchanged changed').toBe(1)
  await expect(up).toBeDisabled()
  await expect(down).toBeDisabled()
  await applyServerOrder(page, ['qa-a', 'qa-c', 'qa-b'], 8)
  const comparison = orderComparisonOf(page)
  await expect(comparison).toBeVisible()
  await expect(comparison).toContainText('Канал А → Канал В → QA канал')
  await expect(comparison).toContainText('QA канал → Канал А → Канал В')
  await comparison.getByRole('button', { name: 'Проверено — применить моё изменение' }).click()
  await applyHeld
  // Both original triggers stay disabled and idle while the reviewed apply is held.
  await expect(up).toBeDisabled()
  await expect(down).toBeDisabled()
  await expect(up).not.toHaveAttribute('aria-busy', 'true')
  await expect(down).not.toHaveAttribute('aria-busy', 'true')
  await expect(up.locator('.action-button__label:not(.action-button__label--hidden)')).toHaveText('Выше')
  await expect(down.locator('.action-button__label:not(.action-button__label--hidden)')).toHaveText('Ниже')
  await down.evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  await page.waitForTimeout(100)
  expect(bodies, 'the competing dispatch never re-issues the held reviewed apply').toHaveLength(3)
  releaseApply()
  await expect(comparison).toHaveCount(0)
  await expect(orderStatusOf(page)).toHaveText('Порядок каналов сохранён. Обновляем список.')
  expect(bodies, 'the exact bodies prove revisions 7, 7, 8').toEqual([
    { ids: ['qa-b', 'qa-a', 'qa-c'], expected_revision: 7 },
    { ids: ['qa-b', 'qa-a', 'qa-c'], expected_revision: 7 },
    { ids: ['qa-b', 'qa-a', 'qa-c'], expected_revision: 8 },
  ])
  expect(await channelOrderChangesOf(page), 'the 409 and the success each emit the unchanged changed').toBe(2)
  await applyServerOrder(page, ['qa-b', 'qa-a', 'qa-c'], 9)
  await expect(up).toBeDisabled()
  await expect(down).toBeEnabled()
})

test('the discard reset clears the review and re-admits both directions at the refreshed revision', async ({ page }) => {
  const bodies: Array<Record<string, unknown>> = []
  await page.route('**/api/v1/admin/categories/qa-category/channels/order', async route => {
    bodies.push(route.request().postDataJSON())
    await route.fulfill({ status: 409, body: '' })
  })
  await mountOrderShell(page)
  const up = orderUpOf(page), down = orderDownOf(page)
  await up.click()
  await expect(orderErrorOf(page)).toContainText('изменился')
  expect(await channelOrderChangesOf(page), 'the 409 emits the unchanged changed').toBe(1)
  await expect(up).toBeDisabled()
  await expect(down).toBeDisabled()
  await applyServerOrder(page, ['qa-c', 'qa-b', 'qa-a'], 8)
  const comparison = orderComparisonOf(page)
  await expect(comparison).toBeVisible()
  await comparison.getByRole('button', { name: 'Принять серверные данные' }).click()
  await expect(comparison).toHaveCount(0)
  await expect(orderErrorOf(page)).toHaveCount(0)
  await expect(up).toBeEnabled()
  await expect(down).toBeEnabled()
  expect(bodies, 'the discard never issues another PUT').toHaveLength(1)
  await up.click()
  await expect.poll(() => bodies.length).toBe(2)
  expect(bodies[1], 'the re-admitted move carries the refreshed revision').toEqual({ ids: ['qa-b', 'qa-c', 'qa-a'], expected_revision: 8 })
})