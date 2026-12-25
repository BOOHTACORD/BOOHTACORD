import { expect, test } from '@playwright/test'
import { holdGate, inspectorHeadingOf, mountCategoryRefreshShell, refreshTopologyBody, renameInputOf, renameSubmitOf, retryOf } from './admin_category_refresh_fixture'

// U05 explicit category topology readback retry on the real AdminPanel and the actual Pinia store:
// the rename 409 triggers the held automatic GET, and the retry control renders through the shared
// secondary ActionButton ('Обновляем…' over 'Повторить обновление списка') with the synchronous
// owner-local admission — a same-task double click and any click during the automatic or explicit GET
// never queue the store's tail read — while the failed GET or the successful revision-8 readback
// releases it, retains the dirty draft and hands the focus back to the rename input.

const draft = 'Локальный черновик'

test('the explicit refresh retry is the shared secondary action and never queues a duplicate read on the actual store', async ({ page }) => {
  let reads = 0, patches = 0
  const automatic = holdGate(), explicit = holdGate()
  await page.route('**/api/v1/admin/categories/qa-category', async route => { patches++; await route.fulfill({ status: 409, body: '' }) })
  await page.route('**/api/v1/channels', async route => {
    reads++
    if (reads === 1) { automatic.fire(); await automatic.held; await route.fulfill({ status: 503, body: '' }); return }
    if (reads === 2) { explicit.fire(); await explicit.held }
    await route.fulfill({ json: refreshTopologyBody })
  })
  await mountCategoryRefreshShell(page)
  const retry = retryOf(page), input = renameInputOf(page)
  await input.fill(draft)
  await renameSubmitOf(page).click()
  await automatic.started
  await expect(retry).toBeVisible()
  await expect(retry).toHaveClass(/action-button--secondary/)
  await expect(retry).toHaveAttribute('aria-busy', 'true')
  expect(await retry.evaluate(element => (element as HTMLButtonElement).disabled), 'the held automatic GET keeps the retry natively disabled').toBe(true)
  await expect(page.locator('.admin-category-controls').getByRole('button', { name: 'Обновляем…', exact: true })).toBeVisible()
  // Two synthetic activations during the held automatic GET are refused: no tail read is queued.
  await retry.evaluate(element => { (element as HTMLButtonElement).click(); element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) })
  automatic.release()
  await expect(retry).toBeEnabled()
  expect(reads, 'the refused automatic-GET clicks queue no tail read').toBe(1)
  await expect(input).toHaveValue(draft)
  await expect(retry).not.toHaveAttribute('aria-busy', 'true')
  // The deliberate same-task double retry admits exactly one second GET and holds it busy.
  const idle = await retry.boundingBox()
  await retry.focus()
  await retry.evaluate(element => { (element as HTMLButtonElement).click(); (element as HTMLButtonElement).click() })
  await explicit.started
  expect(reads, 'the same-task double retry issues exactly one second read').toBe(2)
  await expect(retry).toHaveAttribute('aria-busy', 'true')
  await expect(retry).toBeDisabled()
  const held = await retry.boundingBox()
  expect(Math.abs(idle!.width - held!.width), 'the held retry keeps its width').toBeLessThanOrEqual(1)
  expect(Math.abs(idle!.height - held!.height), 'the held retry keeps its height').toBeLessThanOrEqual(1)
  await retry.evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  await page.waitForTimeout(100)
  expect(reads, 'the held explicit GET refuses a third read').toBe(2)
  explicit.release()
  // The revision-8 readback hides the retry, retains the dirty draft and returns the focus.
  await expect(retry).toHaveCount(0)
  await expect(input).toHaveValue(draft)
  await expect(input).toBeFocused()
  await expect(inspectorHeadingOf(page)).toHaveText('Серверное название')
  await expect(renameSubmitOf(page)).toBeEnabled()
  expect(patches).toBe(1)
  expect(reads).toBe(2)
})

test('a failed explicit retry stays available, a later success returns focus and an independent focus is never stolen', async ({ page }) => {
  let reads = 0
  const automatic = holdGate(), failing = holdGate(), succeeding = holdGate()
  await page.route('**/api/v1/admin/categories/qa-category', route => route.fulfill({ status: 409, body: '' }))
  await page.route('**/api/v1/channels', async route => {
    reads++
    if (reads === 1) { automatic.fire(); await automatic.held; await route.fulfill({ status: 503, body: '' }); return }
    if (reads === 2) { failing.fire(); await failing.held; await route.fulfill({ status: 503, body: '' }); return }
    succeeding.fire(); await succeeding.held; await route.fulfill({ json: refreshTopologyBody })
  })
  await mountCategoryRefreshShell(page)
  const retry = retryOf(page), input = renameInputOf(page)
  await input.fill(draft)
  await renameSubmitOf(page).click()
  await automatic.started; automatic.release()
  await expect(retry).toBeEnabled()
  // The failed explicit retry keeps the control available and gives back the focus it held.
  await retry.focus()
  await retry.click()
  await failing.started
  await expect(retry).toHaveAttribute('aria-busy', 'true')
  failing.release()
  await expect(retry).toHaveCount(1)
  await expect(retry).toBeEnabled()
  await expect(retry).toBeFocused()
  await expect(input).toHaveValue(draft)
  // An independently focused tree target (the shared busy gate keeps the owner inputs disabled)
  // keeps its focus while the later explicit GET is held and released.
  const treeButton = page.locator('.admin-topology-tree__category-button').first()
  await treeButton.focus()
  await retry.evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  await succeeding.started
  await expect(retry).toHaveAttribute('aria-busy', 'true')
  await expect(treeButton).toBeFocused()
  succeeding.release()
  await expect(retry).toHaveCount(0)
  await expect(treeButton).toBeFocused()
  expect(reads).toBe(3)
})