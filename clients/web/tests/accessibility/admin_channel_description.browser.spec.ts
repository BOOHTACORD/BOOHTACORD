import { expect, test } from '@playwright/test'
import { assertLabelParity } from './guild_settings_fixture'
import { descriptionErrorOf, descriptionFormOf, descriptionInputOf, descriptionStatusOf, descriptionSubmitOf, mountDescriptionShell, patchedDescription, topologyChangesOf } from './admin_channel_description_fixture'

// U05 shared action contract on the real admin channel-description save trigger: the native submit
// renders through the shared primary ActionButton with the busy pair 'Сохраняем…' over
// 'Сохранить описание', while the move/order/archive controls stay for the following packets. The
// owner-local pending ref remains the synchronous admission authority: same-task duplicate native
// submits and a rendered-busy click never re-issue the held PATCH. The keyboard Enter from the save
// button after a 503 returns the focus the baseline dropped to BODY; the explicit retry sends the
// exact {description, expected_revision} body; an admitted request never steals independent focus.

test('the description save is the shared primary action button and sends the exact body', async ({ page }) => {
  const bodies: Array<Record<string, unknown>> = []
  await page.route('**/api/v1/admin/channels/*/description', async route => { bodies.push(route.request().postDataJSON()); await route.fulfill({ status: 200, contentType: 'application/json', body: patchedDescription('Новое описание', 8) }) })
  await mountDescriptionShell(page)
  const submit = descriptionSubmitOf(page)
  await expect(submit).toHaveCount(1)
  await expect(submit).toHaveAttribute('type', 'submit')
  await assertLabelParity(submit, 'channel-description')
  await expect(descriptionFormOf(page).locator('button[type=submit]:not(.action-button)')).toHaveCount(0)
  // maxlength is a UI hint: the owner bound is proven by putting the overlong value in directly.
  await descriptionInputOf(page).evaluate(element => { element.value = 'а'.repeat(201); element.dispatchEvent(new Event('input', { bubbles: true })) })
  await submit.click()
  await expect(descriptionErrorOf(page)).toHaveText('Описание канала не должно превышать 200 символов.')
  expect(bodies, 'the overlong draft never reaches the network').toHaveLength(0)
  await expect(submit).not.toHaveAttribute('aria-busy', 'true')
  await descriptionInputOf(page).fill('Новое описание')
  await submit.click()
  await expect.poll(() => bodies.length).toBe(1)
  expect(bodies[0], 'the idle submit sends the exact body').toEqual({ description: 'Новое описание', expected_revision: 7 })
  await expect(descriptionInputOf(page)).toHaveValue('Новое описание')
  await expect(descriptionStatusOf(page)).toHaveText('Описание сохранено.')
  expect(await topologyChangesOf(page), 'the success emits the unchanged changed event once').toBe(1)
})

test('one held save admits a single PATCH, keeps the draft and returns the focus after 503', async ({ page }) => {
  let patches = 0
  const bodies: Array<Record<string, unknown>> = []
  let release!: () => void
  let beginHeld!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  const heldStarted = new Promise<void>(resolve => { beginHeld = resolve })
  await page.route('**/api/v1/admin/channels/*/description', async route => {
    patches++
    bodies.push(route.request().postDataJSON())
    if (patches === 1) { beginHeld(); await held; await route.fulfill({ status: 503 }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: patchedDescription('Черновик описания', 8) })
  })
  await mountDescriptionShell(page)
  const submit = descriptionSubmitOf(page), input = descriptionInputOf(page)
  await expect(submit).toHaveCount(1)
  const idle = await submit.boundingBox()
  await input.fill('Черновик описания')
  await input.press('Tab')
  await expect(submit).toBeFocused()
  await submit.press('Enter')
  await expect(submit).toHaveAttribute('aria-busy', 'true')
  await expect(submit).toBeDisabled()
  await expect(submit).toHaveAccessibleName('Сохраняем…')
  const heldBox = await submit.boundingBox()
  expect(Math.abs(idle!.width - heldBox!.width), 'the held save keeps its width').toBeLessThanOrEqual(1)
  expect(Math.abs(idle!.height - heldBox!.height), 'the held save keeps its height').toBeLessThanOrEqual(1)
  await expect(input).toBeDisabled()
  await heldStarted
  // Synchronous duplicate native submits land in one task: the pending gate rejects both extras.
  await descriptionFormOf(page).evaluate(form => { form.requestSubmit(); form.requestSubmit() })
  expect(patches, 'synchronous duplicate submits never re-issue the held save').toBe(1)
  await submit.dispatchEvent('click')
  expect(patches, 'the rendered busy gate never re-issue the held save').toBe(1)
  release()
  await expect(descriptionErrorOf(page)).toContainText('Сервис временно не отвечает. Попробуйте позже.')
  await expect(input).toHaveValue('Черновик описания')
  await expect(submit).toBeFocused()
  await expect(submit).toBeEnabled()
  await expect(submit).not.toHaveAttribute('aria-busy', 'true')
  expect(await topologyChangesOf(page), 'the failed save emits no changed').toBe(0)
  await submit.click()
  await expect.poll(() => patches).toBe(2)
  expect(bodies[1], 'the explicit retry sends the exact same body').toEqual({ description: 'Черновик описания', expected_revision: 7 })
  await expect(descriptionStatusOf(page)).toHaveText('Описание сохранено.')
  expect(await topologyChangesOf(page), 'the success emits the unchanged changed event once').toBe(1)
})

test('the admitted request returns the focus only when it fell to the body and never steals an independent target', async ({ page }) => {
  let patches = 0
  let releaseFirst!: () => void, releaseSecond!: () => void
  const first = new Promise<void>(resolve => { releaseFirst = resolve })
  const second = new Promise<void>(resolve => { releaseSecond = resolve })
  await page.route('**/api/v1/admin/channels/*/description', async route => {
    patches++
    await (patches === 1 ? first : second)
    if (patches === 1) { await route.fulfill({ status: 503 }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: patchedDescription('Черновик описания', 8) })
  })
  await mountDescriptionShell(page)
  const submit = descriptionSubmitOf(page), input = descriptionInputOf(page)
  const treeButton = page.locator('.admin-topology-tree__category-button').first()
  await input.fill('Черновик описания')
  await input.press('Tab')
  await expect(submit).toBeFocused()
  await submit.press('Enter')
  await expect(submit).toHaveAttribute('aria-busy', 'true')
  await treeButton.focus()
  releaseFirst()
  await expect(descriptionErrorOf(page)).toContainText('Сервис временно не отвечает. Попробуйте позже.')
  await expect(treeButton).toBeFocused()
  await expect(input).not.toBeFocused()
  await expect(submit).not.toBeFocused()
  await submit.focus()
  await submit.press('Enter')
  await expect(submit).toHaveAttribute('aria-busy', 'true')
  await treeButton.focus()
  releaseSecond()
  await expect(descriptionStatusOf(page)).toHaveText('Описание сохранено.')
  await expect(treeButton).toBeFocused()
  await expect(input).toHaveValue('Черновик описания')
  expect(patches, 'exactly the two admitted requests').toBe(2)
  expect(await topologyChangesOf(page), 'only the success emits the unchanged changed').toBe(1)
})