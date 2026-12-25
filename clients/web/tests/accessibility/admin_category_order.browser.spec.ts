import { expect, test } from '@playwright/test'
import { assertLabelParity } from './guild_settings_fixture'
import { createSubmitOf, errorOf, nameInputOf, renameSubmitOf, statusOf } from './admin_category_create_fixture'
import { deleteButtonOf, mountCategoryOrderShell, orderDownOf, orderUpOf } from './admin_category_order_fixture'

// U05 shared action contract on the real category-order triggers: both directed buttons render through
// the shared secondary ActionButton ('Перемещаем…' over 'Выше'/'Ниже') with the target-specific
// aria-labels unchanged, while delete and refresh migrated in the following packets. The owner wrapper is the synchronous admission
// authority — a dispatched order click while any command is pending or the structure needs a refresh
// issues no PUT — and the editor's movingDirection marks only an admitted valid move, so the moving
// direction alone is busy, the 503/409 retry carries the fresh expected_revision and siblings stay
// disabled but never busy.

const holdGate = () => {
  let fire!: () => void; let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve }), started = new Promise<void>(resolve => { fire = resolve })
  return { held, started, fire, release }
}

test('the category order buttons are shared secondary actions while delete is the shared destructive', async ({ page }) => {
  await mountCategoryOrderShell(page)
  for (const [name, button] of [['up', orderUpOf(page)], ['down', orderDownOf(page)]] as const) {
    await expect(button).toHaveCount(1)
    await expect(button).toHaveAttribute('type', 'button')
    await assertLabelParity(button, `category-order-${name}`)
    expect(await button.evaluate(element => element.classList.contains('action-button--secondary')), `the ${name} order control is the shared secondary`).toBe(true)
    expect(await button.evaluate(element => element.querySelectorAll('.action-button__label--hidden').length), 'the busy label stays reserved but hidden').toBe(1)
    await expect(button.locator('.action-button__label:not(.action-button__label--hidden)')).toHaveText(name === 'up' ? 'Выше' : 'Ниже')
    await expect(button.locator('.action-button__label--hidden')).toHaveText('Перемещаем…')
  }
  await expect(createSubmitOf(page)).toBeVisible()
  await expect(renameSubmitOf(page)).toBeVisible()
  expect(await deleteButtonOf(page).evaluate(element => element.classList.contains('action-button--destructive')), 'delete is the shared destructive').toBe(true)
  await expect(orderUpOf(page)).toBeEnabled()
  await expect(orderDownOf(page)).toBeEnabled()
})

test('one held order move admits a single directed PUT and retries with a fresh revision after 409', async ({ page }) => {
  let puts = 0
  const bodies: Array<Record<string, unknown>> = []
  const gate = holdGate()
  await page.route('**/api/v1/admin/categories/order', async route => {
    puts++
    bodies.push(route.request().postDataJSON())
    if (puts === 1) { gate.fire(); await gate.held; await route.fulfill({ status: 503, contentType: 'application/json', body: '' }); return }
    if (puts === 2) { await route.fulfill({ status: 409, contentType: 'application/json', body: '' }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 9 }) })
  })
  await mountCategoryOrderShell(page)
  const up = orderUpOf(page), down = orderDownOf(page)
  const idle = await up.boundingBox()
  await up.focus()
  await up.press('Enter')
  await gate.started
  await expect(up).toHaveAttribute('aria-busy', 'true')
  await expect(up).toBeDisabled()
  await expect(up.locator('.action-button__label:not(.action-button__label--hidden)')).toHaveText('Перемещаем…')
  const heldBox = await up.boundingBox()
  expect(Math.abs(idle!.width - heldBox!.width), 'the held move keeps its width').toBeLessThanOrEqual(1)
  expect(Math.abs(idle!.height - heldBox!.height), 'the held move keeps its height').toBeLessThanOrEqual(1)
  await expect(down).toBeDisabled()
  await expect(down).not.toHaveAttribute('aria-busy', 'true')
  await expect(createSubmitOf(page)).toBeDisabled()
  await expect(createSubmitOf(page)).not.toHaveAttribute('aria-busy', 'true')
  await expect(renameSubmitOf(page)).toBeDisabled()
  await expect(renameSubmitOf(page)).not.toHaveAttribute('aria-busy', 'true')
  // Synchronous same-direction duplicates and a competing direction in one task never re-issue the held PUT.
  await up.evaluate(element => { element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) })
  await down.evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  await page.waitForTimeout(100)
  expect(puts, 'duplicate and competing dispatches never re-issue the held move').toBe(1)
  gate.release()
  await expect(errorOf(page)).toHaveText('Не удалось изменить разделы (503).')
  await expect(errorOf(page)).toBeFocused()
  await expect(up).toBeEnabled()
  await expect(up).not.toHaveAttribute('aria-busy', 'true')
  await up.click()
  await expect(errorOf(page)).toContainText('Разделы изменились')
  await expect(up).toBeEnabled()
  await up.click()
  await expect(statusOf(page)).toHaveText('Порядок разделов сохранён. Обновляем список.')
  await expect(statusOf(page)).toBeFocused()
  expect(bodies, 'the retries carry the fresh revision after the parent readback').toEqual([
    { expected_revision: 7, ids: ['qa-b', 'qa-a', 'qa-c'] },
    { expected_revision: 7, ids: ['qa-b', 'qa-a', 'qa-c'] },
    { expected_revision: 8, ids: ['qa-b', 'qa-a', 'qa-c'] },
  ])
  await expect(up).toBeDisabled()
  await expect(down).toBeEnabled()
})

test('an order click is rejected while the separate category creation is held', async ({ page }) => {
  let posts = 0, puts = 0
  const gate = holdGate()
  await page.route('**/api/v1/admin/categories', async route => { posts++; gate.fire(); await gate.held; await route.fulfill({ status: 503, contentType: 'application/json', body: '' }) })
  await page.route('**/api/v1/admin/categories/order', async route => { puts++; return route.fulfill({ status: 503, contentType: 'application/json', body: '' }) })
  await mountCategoryOrderShell(page)
  await nameInputOf(page).fill('Новый')
  await createSubmitOf(page).click()
  await gate.started
  await expect(orderUpOf(page)).toBeDisabled()
  await expect(orderDownOf(page)).toBeDisabled()
  await expect(orderUpOf(page)).not.toHaveAttribute('aria-busy', 'true')
  await expect(orderDownOf(page)).not.toHaveAttribute('aria-busy', 'true')
  // The reproduced baseline defect: the first dispatched 503 resolves between the two evaluates, so
  // the second direction was admitted. The guarded wrapper rejects both dispatches synchronously.
  await orderUpOf(page).evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  await orderDownOf(page).evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  await page.waitForTimeout(100)
  expect(puts, 'the guarded wrapper never issues an order PUT while a create is held').toBe(0)
  expect(posts).toBe(1)
  gate.release()
  await expect(createSubmitOf(page)).toBeEnabled()
})