import { type Locator, type Page, expect, test } from '@playwright/test'
import { holdGate } from './admin_channel_rename_refresh_fixture'
import { applyServerOrder, mountOrderShell, orderComparisonOf, orderDownOf, orderErrorOf, orderUpOf } from './admin_channel_order_fixture'

// The Comparison decision pair on the real channel-order trigger: the reviewed apply owns the busy
// pair while both direction triggers stay honestly disabled and idle (the reviewed apply never
// marks a moving direction), the held PUT refuses every synthetic decision, the failed apply
// returns the focus it actually held, and the discard never re-issues the PUT: it closes the
// review and returns the focus to the first valid direction.

const applyOf = (page: Page): Locator => orderComparisonOf(page).locator('button').filter({ hasText: /Проверено — применить моё изменение|Применяем/ })
const visibleLabelOf = (button: Locator): Promise<string> => button.evaluate(element => [...element.querySelectorAll('.action-button__label')].filter(span => getComputedStyle(span).visibility === 'visible').map(span => span.textContent).join(''))

test('the order reviewed apply owns the busy pair, keeps the directions honestly idle and returns the focus after 503', async ({ page }) => {
  const bodies: unknown[] = []
  const held = holdGate()
  await page.route('**/api/v1/admin/categories/qa-category/channels/order', async route => {
    bodies.push(route.request().postDataJSON())
    if (bodies.length === 1) { await route.fulfill({ status: 409, body: '' }); return }
    if (bodies.length === 2) { held.fire(); await held.held; await route.fulfill({ status: 503, body: '' }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 9 }) })
  })
  await mountOrderShell(page)
  const up = orderUpOf(page), down = orderDownOf(page), comparison = orderComparisonOf(page), apply = applyOf(page)
  await up.click()
  await expect(orderErrorOf(page)).toContainText('изменился')
  await applyServerOrder(page, ['qa-b', 'qa-a', 'qa-c'], 8)
  await expect(apply).toBeEnabled()
  await expect(apply).toHaveClass(/action-button--primary/)
  expect(await apply.evaluate(element => element.querySelectorAll('.action-button__label--hidden').length), 'the busy label stays reserved while idle').toBe(1)
  await apply.click()
  await held.started
  expect(await apply.evaluate(element => ({ disabled: (element as HTMLButtonElement).disabled, busy: element.getAttribute('aria-busy') }))).toEqual({ disabled: true, busy: 'true' })
  expect(await visibleLabelOf(apply), 'the order apply announces the busy pair').toBe('Применяем…')
  for (const [name, direction, label] of [['up', up, 'Выше'], ['down', down, 'Ниже']] as const) {
    await expect(direction).toBeDisabled()
    expect(await direction.evaluate(element => element.getAttribute('aria-busy')), `the ${name} direction never announces busy`).toBeNull()
    expect(await visibleLabelOf(direction), `the ${name} direction stays honestly idle`).toBe(label)
  }
  await comparison.evaluate(element => {
    for (const control of element.querySelectorAll('button')) control.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await page.waitForTimeout(100)
  expect(bodies, 'the held reviewed apply refuses every synthetic decision').toHaveLength(2)
  held.release()
  await expect(orderErrorOf(page)).toContainText('503')
  await expect(comparison).toBeVisible()
  await expect(apply).toBeEnabled()
  await expect(apply).toBeFocused()
  expect(bodies[1], 'the first reviewed apply carries the refreshed revision').toEqual({ ids: ['qa-b', 'qa-a', 'qa-c'], expected_revision: 8 })
})

test('the order discard never re-issues the PUT and returns the focus to the first valid direction', async ({ page }) => {
  let puts = 0
  await page.route('**/api/v1/admin/categories/qa-category/channels/order', route => { puts++; return route.fulfill({ status: 409, body: '' }) })
  await mountOrderShell(page)
  const up = orderUpOf(page), comparison = orderComparisonOf(page)
  await up.click()
  await expect(orderErrorOf(page)).toContainText('изменился')
  await applyServerOrder(page, ['qa-c', 'qa-b', 'qa-a'], 8)
  await expect(comparison).toBeVisible()
  await comparison.getByRole('button', { name: 'Принять серверные данные' }).click()
  await expect(comparison).toHaveCount(0)
  expect(puts, 'the discard never issues another PUT').toBe(1)
  await expect(up).toBeEnabled()
  await expect(orderDownOf(page)).toBeEnabled()
  await expect(up).toBeFocused()
})