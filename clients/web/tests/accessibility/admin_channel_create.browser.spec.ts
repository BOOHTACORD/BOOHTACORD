import { expect, test } from '@playwright/test'
import { assertLabelParity } from './guild_settings_fixture'
import { channelErrorOf, channelFormOf, channelKindOf, channelNameOf, channelStatusOf, channelSubmitOf, createdChannelBody, mountChannelShell, topologyChangesOf } from './admin_channel_create_fixture'

// U05 shared action contract on the real admin channel-create trigger: the native submit renders
// through the shared primary ActionButton with the busy pair 'Создаём…' over 'Создать канал', while
// the rename/move/order/description/archive controls stay native for the following packets. The
// owner-local pending ref is the admission authority: same-task duplicate native submits and a
// rendered-busy click never re-issue the held POST. The 503 keeps the draft and the chosen kind with
// the unchanged alert semantics; the explicit retry sends the exact {name, kind} body, clears only
// the name and emits the single unchanged @changed; and an admitted request hands the focus back to
// the form control it disabled when focus fell to the body, never stealing an independent target.

const unavailable = JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'Fixture HTTP 503' } })

test('the channel create submit is the shared primary action button and sends the exact body', async ({ page }) => {
  const bodies: Array<Record<string, unknown>> = []
  await page.route('**/api/v1/admin/categories/*/channels', async route => { bodies.push(route.request().postDataJSON()); await route.fulfill({ status: 200, contentType: 'application/json', body: createdChannelBody }) })
  await mountChannelShell(page)
  const submit = channelSubmitOf(page)
  await expect(submit).toHaveCount(1)
  await expect(submit).toHaveAttribute('type', 'submit')
  await assertLabelParity(submit, 'channel-create')
  await expect(channelFormOf(page).locator('button:not(.action-button)')).toHaveCount(0)
  await channelNameOf(page).fill('   ')
  await submit.click()
  await expect(channelErrorOf(page)).toHaveText('Введите имя канала до 80 символов.')
  expect(bodies, 'the invalid draft never reaches the network').toHaveLength(0)
  await channelNameOf(page).fill('Новый канал')
  await channelKindOf(page).selectOption('TEXT')
  await submit.click()
  await expect.poll(() => bodies.length).toBe(1)
  expect(bodies[0], 'the idle native submit sends the exact body').toEqual({ name: 'Новый канал', kind: 'TEXT' })
  await expect(channelNameOf(page)).toHaveValue('')
  await expect(channelKindOf(page)).toHaveValue('TEXT')
  await expect(channelStatusOf(page)).toHaveText('Канал создан. Топология обновляется.')
  expect(await topologyChangesOf(page), 'the success emits the unchanged changed event once').toBe(1)
})

test('one held create admits a single POST, keeps the draft and kind and retries the exact body after 503', async ({ page }) => {
  let posts = 0
  const bodies: Array<Record<string, unknown>> = []
  let release!: () => void
  let beginHeld!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  const heldStarted = new Promise<void>(resolve => { beginHeld = resolve })
  await page.route('**/api/v1/admin/categories/*/channels', async route => {
    posts++
    bodies.push(route.request().postDataJSON())
    if (posts === 1) { beginHeld(); await held; await route.fulfill({ status: 503, contentType: 'application/json', body: unavailable }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: createdChannelBody })
  })
  await mountChannelShell(page)
  const submit = channelSubmitOf(page), name = channelNameOf(page)
  await name.fill('Черновик канала')
  await channelKindOf(page).selectOption('TEXT')
  const idle = await submit.boundingBox()
  await name.press('Enter')
  await expect(submit).toHaveAttribute('aria-busy', 'true')
  await expect(submit).toBeDisabled()
  await expect(channelFormOf(page).getByRole('button', { name: 'Создаём…', exact: true })).toBeVisible()
  const heldBox = await submit.boundingBox()
  expect(Math.abs(idle!.width - heldBox!.width), 'the held create keeps its width').toBeLessThanOrEqual(1)
  expect(Math.abs(idle!.height - heldBox!.height), 'the held create keeps its height').toBeLessThanOrEqual(1)
  await expect(name).toBeDisabled()
  await expect(channelKindOf(page)).toBeDisabled()
  await heldStarted
  // Synchronous duplicate native submits land in one task: the pending gate rejects both extras.
  await channelFormOf(page).evaluate(form => { form.requestSubmit(); form.requestSubmit() })
  expect(posts, 'synchronous duplicate submits never re-issue the held create').toBe(1)
  await submit.dispatchEvent('click')
  expect(posts, 'the rendered busy gate never re-issues the held create').toBe(1)
  release()
  await expect(channelErrorOf(page)).toContainText('Fixture HTTP 503')
  await expect(name).toHaveValue('Черновик канала')
  await expect(channelKindOf(page)).toHaveValue('TEXT')
  await expect(name).toBeFocused()
  await expect(submit).toBeEnabled()
  await expect(submit).not.toHaveAttribute('aria-busy', 'true')
  expect(await topologyChangesOf(page), 'the failed create emits no changed').toBe(0)
  await submit.click()
  await expect.poll(() => posts).toBe(2)
  expect(bodies[1], 'the explicit retry sends the exact same body').toEqual({ name: 'Черновик канала', kind: 'TEXT' })
  await expect(name).toHaveValue('')
  await expect(channelStatusOf(page)).toHaveText('Канал создан. Топология обновляется.')
  expect(await topologyChangesOf(page), 'the success emits the unchanged changed event once').toBe(1)
})

test('the admitted request returns the focus only when it fell to the body and never steals an independent target', async ({ page }) => {
  let posts = 0
  let releaseFirst!: () => void, releaseSecond!: () => void
  const first = new Promise<void>(resolve => { releaseFirst = resolve })
  const second = new Promise<void>(resolve => { releaseSecond = resolve })
  await page.route('**/api/v1/admin/categories/*/channels', async route => {
    posts++
    await (posts === 1 ? first : second)
    await route.fulfill({ status: posts === 1 ? 503 : 200, contentType: 'application/json', body: posts === 1 ? unavailable : createdChannelBody })
  })
  await mountChannelShell(page)
  const name = channelNameOf(page), treeButton = page.locator('.admin-topology-tree__category-button').first()
  await name.fill('Черновик канала')
  await name.press('Enter')
  await expect(channelSubmitOf(page)).toHaveAttribute('aria-busy', 'true')
  await treeButton.focus()
  releaseFirst()
  await expect(channelErrorOf(page)).toContainText('Fixture HTTP 503')
  await expect(treeButton).toBeFocused()
  await expect(name).not.toBeFocused()
  await name.fill('Второй черновик')
  await name.press('Enter')
  await expect(channelSubmitOf(page)).toHaveAttribute('aria-busy', 'true')
  releaseSecond()
  await expect(name).toHaveValue('')
  await expect(name).toBeFocused()
  expect(posts, 'exactly the two admitted requests').toBe(2)
  expect(await topologyChangesOf(page), 'only the success emits the unchanged changed').toBe(1)
})