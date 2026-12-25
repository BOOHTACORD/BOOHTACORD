import { expect, test } from '@playwright/test'
import { assertLabelParity } from './guild_settings_fixture'
import { applyServerTopology, mountRenameShell, patchedChannel, renameErrorOf, renameFormOf, renameInputOf, renameStatusOf, renameSubmitOf, topologyChangesOf } from './admin_channel_rename_fixture'

// U05 shared action contract on the real admin channel-rename trigger: the native submit renders
// through the shared primary ActionButton with the busy pair 'Сохраняем…' over 'Переименовать
// канал', while the description/move/order/danger controls stay native for the following packets.
// The editor's pending ref remains the synchronous admission authority: same-task duplicate native
// submits and a rendered-busy click never re-issue the held PATCH. The 503 keeps the draft with
// the unchanged alert semantics; the explicit retry sends the exact {name, expected_revision} body
// at the base revision and emits the single unchanged @changed; and an admitted request hands the
// focus back to the form control it disabled when focus fell to the body, never stealing an
// independently focused target.

test('the channel rename submit is the shared primary action button and sends the exact body', async ({ page }) => {
  const bodies: Array<Record<string, unknown>> = []
  await page.route('**/api/v1/admin/channels/*', async route => { bodies.push(route.request().postDataJSON()); await route.fulfill({ status: 200, contentType: 'application/json', body: patchedChannel('Новое имя', 8) }) })
  await mountRenameShell(page)
  const submit = renameSubmitOf(page)
  await expect(submit).toHaveCount(1)
  await expect(submit).toHaveAttribute('type', 'submit')
  await assertLabelParity(submit, 'channel-rename')
  await expect(renameFormOf(page).locator('button[type=submit]:not(.action-button)')).toHaveCount(0)
  await renameInputOf(page).fill('   ')
  await submit.click()
  await expect(renameErrorOf(page)).toHaveText('Введите имя канала до 80 символов.')
  expect(bodies, 'the invalid draft never reaches the network').toHaveLength(0)
  await renameInputOf(page).fill('Новое имя')
  await submit.click()
  await expect.poll(() => bodies.length).toBe(1)
  expect(bodies[0], 'the idle submit sends the exact body').toEqual({ name: 'Новое имя', expected_revision: 7 })
  await expect(renameInputOf(page)).toHaveValue('Новое имя')
  await expect(renameStatusOf(page)).toHaveText('Канал переименован. Обновляем список.')
  expect(await topologyChangesOf(page), 'the success emits the unchanged changed event once').toBe(1)
})

test('one held rename admits a single PATCH, keeps the draft and returns the focus after 503', async ({ page }) => {
  let patches = 0
  const bodies: Array<Record<string, unknown>> = []
  let release!: () => void
  let beginHeld!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  const heldStarted = new Promise<void>(resolve => { beginHeld = resolve })
  await page.route('**/api/v1/admin/channels/*', async route => {
    patches++
    bodies.push(route.request().postDataJSON())
    if (patches === 1) { beginHeld(); await held; await route.fulfill({ status: 503 }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: patchedChannel('Новое имя', 8) })
  })
  await mountRenameShell(page)
  const submit = renameSubmitOf(page), input = renameInputOf(page)
  await expect(submit).toHaveCount(1)
  const idle = await submit.boundingBox()
  await input.fill('Черновик имени')
  await input.press('Enter')
  await expect(submit).toHaveAttribute('aria-busy', 'true')
  await expect(submit).toBeDisabled()
  await expect(submit).toHaveAccessibleName('Сохраняем…')
  const heldBox = await submit.boundingBox()
  expect(Math.abs(idle!.width - heldBox!.width), 'the held rename keeps its width').toBeLessThanOrEqual(1)
  expect(Math.abs(idle!.height - heldBox!.height), 'the held rename keeps its height').toBeLessThanOrEqual(1)
  await expect(input).toBeDisabled()
  await heldStarted
  // Synchronous duplicate native submits land in one task: the pending gate rejects both extras.
  await renameFormOf(page).evaluate(form => { form.requestSubmit(); form.requestSubmit() })
  expect(patches, 'synchronous duplicate submits never re-issue the held rename').toBe(1)
  await submit.dispatchEvent('click')
  expect(patches, 'the rendered busy gate never re-issue the held rename').toBe(1)
  release()
  await expect(renameErrorOf(page)).toContainText('Не удалось переименовать канал (503)')
  await expect(input).toHaveValue('Черновик имени')
  await expect(input).toBeFocused()
  await expect(submit).toBeEnabled()
  await expect(submit).not.toHaveAttribute('aria-busy', 'true')
  expect(await topologyChangesOf(page), 'the failed rename emits no changed').toBe(0)
  await submit.click()
  await expect.poll(() => patches).toBe(2)
  expect(bodies[1], 'the explicit retry sends the exact same body').toEqual({ name: 'Черновик имени', expected_revision: 7 })
  await expect(renameStatusOf(page)).toHaveText('Канал переименован. Обновляем список.')
  expect(await topologyChangesOf(page), 'the success emits the unchanged changed event once').toBe(1)
})

test('the admitted request returns the focus only when it fell to the body and never steals an independent target', async ({ page }) => {
  let patches = 0
  let releaseFirst!: () => void, releaseSecond!: () => void
  const first = new Promise<void>(resolve => { releaseFirst = resolve })
  const second = new Promise<void>(resolve => { releaseSecond = resolve })
  await page.route('**/api/v1/admin/channels/*', async route => {
    patches++
    await (patches === 1 ? first : second)
    if (patches === 1) { await route.fulfill({ status: 503 }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: patchedChannel('Новое имя', 8) })
  })
  await mountRenameShell(page)
  const input = renameInputOf(page), treeButton = page.locator('.admin-topology-tree__category-button').first()
  await input.fill('Черновик имени')
  await input.press('Enter')
  await expect(renameSubmitOf(page)).toHaveAttribute('aria-busy', 'true')
  await treeButton.focus()
  releaseFirst()
  await expect(renameErrorOf(page)).toContainText('Не удалось переименовать канал (503)')
  await expect(treeButton).toBeFocused()
  await expect(input).not.toBeFocused()
  await input.fill('Второй черновик')
  await input.press('Enter')
  await expect(renameSubmitOf(page)).toHaveAttribute('aria-busy', 'true')
  await treeButton.focus()
  releaseSecond()
  await expect(input).toHaveValue('Новое имя')
  // The success keeps the input readback-disabled (needsRefresh), so the release never focuses it;
  // the readback re-enables it and the independently focused tree target keeps the focus.
  await applyServerTopology(page, [{ id: 'text-1', name: 'Новое имя', kind: 'TEXT', position: 0, admissionClosed: false }], 9)
  await expect(input).toBeEnabled()
  await expect(treeButton).toBeFocused()
  expect(patches, 'exactly the two admitted requests').toBe(2)
  expect(await topologyChangesOf(page), 'only the success emits the unchanged changed').toBe(1)
})