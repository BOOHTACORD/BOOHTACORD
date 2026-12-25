import { expect, test } from '@playwright/test'
import { assertLabelParity } from './guild_settings_fixture'
import { mountMoveShell, moveErrorOf, moveFormOf, moveStatusOf, moveSubmitOf, moveTargetOf, patchedMove, topologyChangesOf } from './admin_channel_move_fixture'

// U05 shared action contract on the real admin channel-move trigger: the native submit renders
// through the shared primary ActionButton with the busy pair 'Переносим…' over 'Перенести канал',
// while the order/description/danger controls stay for the following packets. The editor's pending
// ref and the synchronous canMove gate remain the admission authority: same-task duplicate native
// submits and a rendered-busy click never re-issue the held PATCH. The keyboard Enter from the
// move button after a 503 returns the focus the baseline dropped to BODY; the explicit retry sends
// the exact {category_id, expected_revision} body; an admitted request never steals independent focus.

test('the channel move submit is the shared primary action button and sends the exact body', async ({ page }) => {
  const bodies: Array<Record<string, unknown>> = []
  await page.route('**/api/v1/admin/channels/*/category', async route => { bodies.push(route.request().postDataJSON()); await route.fulfill({ status: 200, contentType: 'application/json', body: patchedMove('cat-b', 8) }) })
  await mountMoveShell(page)
  const submit = moveSubmitOf(page)
  await expect(submit).toHaveCount(1)
  await expect(submit).toHaveAttribute('type', 'submit')
  await assertLabelParity(submit, 'channel-move')
  await expect(moveFormOf(page).locator('button[type=submit]:not(.action-button)')).toHaveCount(0)
  // The same-category default is the invalid case: the gate blocks it and synthetic submits never reach the network.
  await expect(moveTargetOf(page)).toHaveValue('cat-a')
  await expect(submit).toBeDisabled()
  await moveFormOf(page).evaluate(form => { form.requestSubmit(); form.requestSubmit() })
  expect(bodies, 'the same-category synthetic submits never reach the network').toHaveLength(0)
  await moveTargetOf(page).selectOption('cat-b')
  await expect(submit).toBeEnabled()
  await submit.click()
  await expect.poll(() => bodies.length).toBe(1)
  expect(bodies[0], 'the idle submit sends the exact body').toEqual({ category_id: 'cat-b', expected_revision: 7 })
  await expect(moveStatusOf(page)).toHaveText('Канал перенесён. Обновляем список.')
  expect(await topologyChangesOf(page), 'the success emits the unchanged changed event once').toBe(1)
})

test('one held move admits a single PATCH, keeps the destination and returns the focus after 503', async ({ page }) => {
  let patches = 0
  const bodies: Array<Record<string, unknown>> = []
  let release!: () => void
  let beginHeld!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  const heldStarted = new Promise<void>(resolve => { beginHeld = resolve })
  await page.route('**/api/v1/admin/channels/*/category', async route => {
    patches++
    bodies.push(route.request().postDataJSON())
    if (patches === 1) { beginHeld(); await held; await route.fulfill({ status: 503 }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: patchedMove('cat-b', 8) })
  })
  await mountMoveShell(page)
  const submit = moveSubmitOf(page), target = moveTargetOf(page)
  await expect(submit).toHaveCount(1)
  const idle = await submit.boundingBox()
  await target.selectOption('cat-b')
  await submit.focus()
  await submit.press('Enter')
  await expect(submit).toHaveAttribute('aria-busy', 'true')
  await expect(submit).toBeDisabled()
  await expect(submit).toHaveAccessibleName('Переносим…')
  const heldBox = await submit.boundingBox()
  expect(Math.abs(idle!.width - heldBox!.width), 'the held move keeps its width').toBeLessThanOrEqual(1)
  expect(Math.abs(idle!.height - heldBox!.height), 'the held move keeps its height').toBeLessThanOrEqual(1)
  await expect(target).toBeDisabled()
  await heldStarted
  // Synchronous duplicate native submits land in one task: the canMove gate rejects both extras.
  await moveFormOf(page).evaluate(form => { form.requestSubmit(); form.requestSubmit() })
  expect(patches, 'synchronous duplicate submits never re-issue the held move').toBe(1)
  await submit.dispatchEvent('click')
  expect(patches, 'the rendered busy gate never re-issue the held move').toBe(1)
  release()
  await expect(moveErrorOf(page)).toContainText('Не удалось перенести канал (503)')
  await expect(target).toHaveValue('cat-b')
  await expect(submit).toBeFocused()
  await expect(submit).toBeEnabled()
  await expect(submit).not.toHaveAttribute('aria-busy', 'true')
  expect(await topologyChangesOf(page), 'the failed move emits no changed').toBe(0)
  await submit.click()
  await expect.poll(() => patches).toBe(2)
  expect(bodies[1], 'the explicit retry sends the exact same body').toEqual({ category_id: 'cat-b', expected_revision: 7 })
  await expect(moveStatusOf(page)).toHaveText('Канал перенесён. Обновляем список.')
  expect(await topologyChangesOf(page), 'the success emits the unchanged changed event once').toBe(1)
})

test('the admitted request returns the focus only when it fell to the body and never steals an independent target', async ({ page }) => {
  let patches = 0
  let releaseFirst!: () => void, releaseSecond!: () => void
  const first = new Promise<void>(resolve => { releaseFirst = resolve })
  const second = new Promise<void>(resolve => { releaseSecond = resolve })
  await page.route('**/api/v1/admin/channels/*/category', async route => {
    patches++
    await (patches === 1 ? first : second)
    if (patches === 1) { await route.fulfill({ status: 503 }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: patchedMove('cat-b', 8) })
  })
  await mountMoveShell(page)
  const submit = moveSubmitOf(page), treeButton = page.locator('.admin-topology-tree__category-button').first()
  await moveTargetOf(page).selectOption('cat-b')
  await submit.focus()
  await submit.press('Enter')
  await expect(submit).toHaveAttribute('aria-busy', 'true')
  await treeButton.focus()
  releaseFirst()
  await expect(moveErrorOf(page)).toContainText('Не удалось перенести канал (503)')
  await expect(treeButton).toBeFocused()
  await expect(submit).not.toBeFocused()
  await submit.focus()
  await submit.press('Enter')
  await expect(submit).toHaveAttribute('aria-busy', 'true')
  await treeButton.focus()
  releaseSecond()
  await expect(moveStatusOf(page)).toHaveText('Канал перенесён. Обновляем список.')
  await expect(treeButton).toBeFocused()
  await expect(moveTargetOf(page)).toHaveValue('cat-b')
  expect(patches, 'exactly the two admitted requests').toBe(2)
  expect(await topologyChangesOf(page), 'only the success emits the unchanged changed').toBe(1)
})