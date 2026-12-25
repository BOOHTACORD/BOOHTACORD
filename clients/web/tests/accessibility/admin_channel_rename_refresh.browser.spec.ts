import { expect, test } from '@playwright/test'
import { compareRefreshOf, comparisonOf, holdGate, mountRenameRefreshShell, renameFormOf, renameInputOf, renameSubmitOf, retryOf, serverTopology } from './admin_channel_rename_refresh_fixture'

// U05 shared readback admission on the real AdminPanel and the actual Pinia store: the rename 409
// triggers the held automatic GET, and both explicit triggers — the retry «Повторить обновление
// списка» and the Comparison «Обновить сравнение» — render through the shared secondary ActionButton
// ('Обновляем…' reserved pair) with one synchronous owner-local admission: same-task duplicates
// (including synthetic dispatches) and any click during the automatic or explicit GET are refused
// before the store-loading prop flush, while the failed or the successful readback releases both.

test('the automatic readback and both explicit triggers share one synchronous admission', async ({ page }) => {
  let reads = 0, patches = 0
  const automatic = holdGate(), explicit = holdGate()
  await page.route('**/api/v1/admin/channels/qa-channel', async route => { patches++; await route.fulfill({ status: 409, body: '' }) })
  await page.route('**/api/v1/channels', async route => {
    reads++
    if (reads === 1) { automatic.fire(); await automatic.held; await route.fulfill({ status: 503, body: '' }); return }
    explicit.fire(); await explicit.held
    await route.fulfill({ json: serverTopology('Серверное имя') })
  })
  await mountRenameRefreshShell(page)
  const form = renameFormOf(page), input = renameInputOf(page), retry = retryOf(page), refresh = compareRefreshOf(page)
  await input.fill('Новое имя')
  await renameSubmitOf(page).click()
  await automatic.started
  await expect(retry).toBeVisible()
  await expect(refresh).toBeVisible()
  const initial = await form.evaluate(element => {
    const own = element.querySelector<HTMLButtonElement>(':scope > button[type="button"]')!
    const other = element.querySelector<HTMLButtonElement>('.admin-conflict-review button')!
    return { retry: { disabled: own.disabled, busy: own.getAttribute('aria-busy') }, review: { disabled: other.disabled, busy: other.getAttribute('aria-busy') } }
  })
  expect(initial.retry.disabled, 'the held automatic GET keeps the retry natively disabled').toBe(true)
  expect(initial.review.disabled, 'the held automatic GET keeps the comparison refresh natively disabled').toBe(true)
  // Same-task synthetic activations of both triggers never queue the store's tail read.
  await form.evaluate(element => {
    const own = element.querySelector<HTMLButtonElement>(':scope > button[type="button"]')!
    const other = element.querySelector<HTMLButtonElement>('.admin-conflict-review button')!
    own.click(); other.click(); own.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  automatic.release()
  await expect(retry).toBeEnabled()
  await expect(refresh).toBeEnabled()
  expect(reads, 'the refused automatic-GET clicks queue no tail read').toBe(1)
  await expect(input).toHaveValue('Новое имя', 'the failed readback keeps the dirty draft')
  await expect(retry).toHaveClass(/action-button--secondary/)
  expect(await retry.evaluate(element => element.querySelectorAll('.action-button__label--hidden').length), 'the busy label stays reserved but hidden').toBe(1)
  const idle = await retry.boundingBox()
  await retry.focus()
  // The deliberate same-task triple retry admits exactly one second GET and holds it busy.
  await form.evaluate(element => {
    const own = element.querySelector<HTMLButtonElement>(':scope > button[type="button"]')!
    const other = element.querySelector<HTMLButtonElement>('.admin-conflict-review button')!
    own.click(); other.click(); own.click()
  })
  await explicit.started
  expect(reads, 'the same-task duplicates issue exactly one second read').toBe(2)
  await expect(retry).toHaveAttribute('aria-busy', 'true')
  await expect(retry).toBeDisabled()
  await expect(refresh).toBeDisabled()
  const held = await retry.boundingBox()
  expect(Math.abs(idle!.width - held!.width), 'the held retry keeps its width').toBeLessThanOrEqual(1)
  expect(Math.abs(idle!.height - held!.height), 'the held retry keeps its height').toBeLessThanOrEqual(1)
  await refresh.evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  await page.waitForTimeout(100)
  expect(reads, 'the held explicit GET refuses a third read').toBe(2)
  explicit.release()
  // The revision-8 readback hides the retry, keeps the draft, arms the reviewed apply and returns the focus.
  await expect(retry).toHaveCount(0)
  await expect(input).toHaveValue('Новое имя')
  await expect(comparisonOf(page)).toContainText('Серверное имя')
  await expect(comparisonOf(page).getByRole('button', { name: 'Проверено — применить моё изменение' })).toBeEnabled()
  expect(patches).toBe(1)
  expect(reads).toBe(2)
  expect(await form.evaluate(element => element.contains(document.activeElement)), 'the removed trigger hands the focus to the retained form target').toBe(true)
})