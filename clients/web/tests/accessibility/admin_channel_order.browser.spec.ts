import { expect, test } from '@playwright/test'
import { assertLabelParity } from './guild_settings_fixture'
import { applyServerOrder, channelOrderChangesOf, mountOrderShell, orderDownOf, orderErrorOf, orderSelectionOf, orderStatusOf, orderUpOf } from './admin_channel_order_fixture'

// U05 shared action contract on the real admin channel-order triggers: both directed buttons render
// through the shared secondary ActionButton ('Перемещаем…' over 'Выше'/'Ниже') with the target-specific
// aria-labels unchanged, while the retry and Comparison controls stay for the following packets. The
// owner wrapper is the synchronous admission authority — canMove() refuses a same-task duplicate
// dispatch and the competing direction while a move is held — and the editor's movingDirection marks
// only an admitted normal move, so the moved direction alone is busy and the sibling stays disabled
// but idle. The keyboard Enter from the up button after a 503 returns the focus the baseline dropped
// to BODY; the explicit retry sends the exact {ids, expected_revision} body; the unchanged changed
// event fires once per admitted success. The focus handoff family lives in the focused spec.

const holdGate = () => {
  let fire!: () => void; let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve }), started = new Promise<void>(resolve => { fire = resolve })
  return { held, started, fire, release }
}

test('the directed order buttons are the shared secondary actions with the reserved busy pair', async ({ page }) => {
  await mountOrderShell(page)
  for (const [name, button] of [['up', orderUpOf(page)], ['down', orderDownOf(page)]] as const) {
    await expect(button).toHaveCount(1)
    await expect(button).toHaveAttribute('type', 'button')
    await assertLabelParity(button, `channel-order-${name}`)
    expect(await button.evaluate(element => element.classList.contains('action-button--secondary')), `the ${name} order control is the shared secondary`).toBe(true)
    expect(await button.evaluate(element => element.querySelectorAll('.action-button__label--hidden').length), 'the busy label stays reserved but hidden').toBe(1)
    await expect(button.locator('.action-button__label:not(.action-button__label--hidden)')).toHaveText(name === 'up' ? 'Выше' : 'Ниже')
    await expect(button.locator('.action-button__label--hidden')).toHaveText('Перемещаем…')
  }
  await expect(orderUpOf(page)).toBeEnabled()
  await expect(orderDownOf(page)).toBeEnabled()
})

test('one held up move admits a single PUT, keeps the selection and returns the focus after 503', async ({ page }) => {
  let puts = 0
  const bodies: Array<Record<string, unknown>> = []
  const gate = holdGate()
  await page.route('**/api/v1/admin/categories/qa-category/channels/order', async route => {
    puts++
    bodies.push(route.request().postDataJSON())
    if (puts === 1) { gate.fire(); await gate.held; await route.fulfill({ status: 503, body: '' }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 8 }) })
  })
  await mountOrderShell(page)
  const up = orderUpOf(page), down = orderDownOf(page)
  await expect(up).toHaveCount(1)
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
  // Synchronous duplicates and the competing direction in one task never re-issue the held PUT.
  await up.evaluate(element => { element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) })
  await down.evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  await page.waitForTimeout(100)
  expect(puts, 'duplicate and competing dispatches never re-issue the held move').toBe(1)
  gate.release()
  await expect(orderErrorOf(page)).toContainText('503')
  await expect(orderSelectionOf(page)).toHaveText('QA канал', 'the failed move keeps the selected channel')
  await expect(up).toBeFocused()
  await expect(up).not.toHaveAttribute('aria-busy', 'true')
  await expect(down).toBeEnabled()
  expect(bodies[0], 'the admitted up move sends the exact body').toEqual({ ids: ['qa-b', 'qa-a', 'qa-c'], expected_revision: 7 })
  expect(await channelOrderChangesOf(page), 'the failed move emits no changed').toBe(0)
  await up.click()
  await expect.poll(() => puts).toBe(2)
  expect(bodies[1], 'the explicit retry sends the exact same body').toEqual({ ids: ['qa-b', 'qa-a', 'qa-c'], expected_revision: 7 })
  await expect(orderStatusOf(page)).toHaveText('Порядок каналов сохранён. Обновляем список.')
  expect(await channelOrderChangesOf(page), 'the success emits the unchanged changed event once').toBe(1)
  await applyServerOrder(page, ['qa-b', 'qa-a', 'qa-c'], 8)
  await expect(up).toBeDisabled()
  await expect(down).toBeEnabled()
})

test('the down move keeps its own busy ownership and sends the exact opposite payload', async ({ page }) => {
  let puts = 0
  const bodies: Array<Record<string, unknown>> = []
  const gate = holdGate()
  await page.route('**/api/v1/admin/categories/qa-category/channels/order', async route => {
    puts++
    bodies.push(route.request().postDataJSON())
    gate.fire(); await gate.held
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 8 }) })
  })
  await mountOrderShell(page)
  const up = orderUpOf(page), down = orderDownOf(page)
  const idle = await down.boundingBox()
  await down.click()
  await gate.started
  await expect(down).toHaveAttribute('aria-busy', 'true')
  await expect(down).toBeDisabled()
  await expect(up).toBeDisabled()
  await expect(up).not.toHaveAttribute('aria-busy', 'true')
  await expect(up.locator('.action-button__label:not(.action-button__label--hidden)')).toHaveText('Выше')
  const heldBox = await down.boundingBox()
  expect(Math.abs(idle!.width - heldBox!.width), 'the held down move keeps its width').toBeLessThanOrEqual(1)
  expect(Math.abs(idle!.height - heldBox!.height), 'the held down move keeps its height').toBeLessThanOrEqual(1)
  await up.evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  await page.waitForTimeout(100)
  expect(puts, 'the competing direction never re-issues the held move').toBe(1)
  gate.release()
  await expect(orderStatusOf(page)).toHaveText('Порядок каналов сохранён. Обновляем список.')
  expect(bodies[0], 'the down move sends the exact opposite body').toEqual({ ids: ['qa-a', 'qa-c', 'qa-b'], expected_revision: 7 })
  expect(await channelOrderChangesOf(page), 'the success emits the unchanged changed event once').toBe(1)
})