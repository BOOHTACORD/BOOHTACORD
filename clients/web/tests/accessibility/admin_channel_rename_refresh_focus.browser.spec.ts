import { expect, test } from '@playwright/test'
import { holdGate, mountRenameRefreshShell, renameFormOf, renameInputOf, renameSubmitOf, retryOf, serverTopology } from './admin_channel_rename_refresh_fixture'
import { mountRenameShell, topologyChangesOf } from './admin_channel_rename_fixture'

// The admitted-focus handoff of the readback family on the real store: a successful keyboard
// rename restores its input only once the actual asynchronous readback settles and re-enables it;
// an independently focused target is never stolen from while the GET is held; and a parent that
// never establishes the loading prop releases the synchronous admission on the next tick, so the
// fixture compatibility path neither hangs nor re-admits same-task duplicates.

test('a successful keyboard rename returns the focus after its actual asynchronous readback settles', async ({ page }) => {
  let reads = 0, patches = 0
  const readback = holdGate()
  await page.route('**/api/v1/admin/channels/qa-channel', async route => { patches++; await route.fulfill({ json: { id: 'qa-channel', name: 'Новое имя', revision: 8 } }) })
  await page.route('**/api/v1/channels', async route => { reads++; readback.fire(); await readback.held; await route.fulfill({ json: serverTopology('Новое имя') }) })
  await mountRenameRefreshShell(page)
  const input = renameInputOf(page)
  await input.fill('Новое имя')
  await input.press('Enter')
  await readback.started
  try {
    await expect(input).toBeDisabled()
    expect(reads, 'the success triggers exactly one automatic readback').toBe(1)
    expect(patches).toBe(1)
  } finally { readback.release() }
  await expect(input).toBeEnabled()
  await expect(input).toHaveValue('Новое имя')
  await expect(input).toBeFocused()
})

test('an independently focused target keeps its focus while the readback is held', async ({ page }) => {
  let reads = 0
  const automatic = holdGate(), explicit = holdGate()
  await page.route('**/api/v1/admin/channels/qa-channel', route => route.fulfill({ status: 409, body: '' }))
  await page.route('**/api/v1/channels', async route => {
    reads++
    if (reads === 1) { automatic.fire(); await automatic.held; await route.fulfill({ status: 503, body: '' }); return }
    explicit.fire(); await explicit.held; await route.fulfill({ status: 503, body: '' })
  })
  await mountRenameRefreshShell(page)
  const retry = retryOf(page), treeButton = page.locator('.admin-topology-tree__channel').first()
  await renameInputOf(page).fill('Моё изменение')
  await renameSubmitOf(page).click()
  await automatic.started
  automatic.release()
  await expect(retry).toBeEnabled()
  // The synthetic activation keeps the independent focus: the recorded trigger never held it.
  await treeButton.focus()
  await renameFormOf(page).evaluate(element => {
    element.querySelector<HTMLButtonElement>(':scope > button[type="button"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await explicit.started
  await expect(retry).toBeDisabled()
  await expect(treeButton).toBeFocused()
  explicit.release()
  await expect(retry).toBeEnabled()
  await expect(treeButton).toBeFocused()
})

test('a parent that never establishes loading releases the admission on the next tick', async ({ page }) => {
  await page.route('**/api/v1/admin/channels/*', route => route.fulfill({ status: 409, body: '' }))
  await mountRenameShell(page)
  const retry = retryOf(page)
  await renameInputOf(page).fill('Моё изменение')
  await renameSubmitOf(page).click()
  await expect(retry).toBeVisible()
  expect(await topologyChangesOf(page), 'the 409 emits the unchanged changed once').toBe(1)
  // Same-task duplicates are refused once the owner-local admission latches, even though no
  // loading prop exists to gate the rendered state.
  await retry.evaluate(element => { element.click(); element.click(); element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) })
  expect(await topologyChangesOf(page), 'the same-task duplicates queue no tail changed').toBe(2)
  await page.waitForTimeout(50)
  await retry.evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  expect(await topologyChangesOf(page), 'the released admission lets the next deliberate read through').toBe(3)
})