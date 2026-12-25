import { expect, test } from '@playwright/test'
import { busyStateOf, holdGate, mountReadbackSharedShell, orderComparisonOf, orderComparisonRefreshOf, orderRetryOf, orderUpOf, serverTopology, visibleLabelOf } from './admin_channel_readback_shared_fixture'

// Both order readback entry points on the real AdminPanel: the direct retry and the Comparison
// «Обновить сравнение» share the owner admission — during the held automatic GET both are
// disabled and truthfully busy, and the reviewed apply holds the refresh disabled but never busy
// with the idle label. The failed explicit GET returns the focus to the retry that actually held
// it; the successful readback hides the disappearing retry and hands the focus to the first valid
// direction instead of leaving it on the body.

test('the order family shares the held busy state and the reviewed apply stays busy-free', async ({ page }) => {
  let puts = 0, reads = 0
  const automatic = holdGate(), applied = holdGate()
  await page.route('**/api/v1/admin/categories/*/channels/order', async route => {
    puts++
    if (puts === 1) { await route.fulfill({ status: 409, body: '' }); return }
    applied.fire(); await applied.held
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 9 }) })
  })
  await page.route('**/api/v1/channels', async route => {
    reads++
    if (reads === 1) { automatic.fire(); await automatic.held; await route.fulfill({ json: serverTopology(8) }); return }
    await route.fulfill({ json: serverTopology(9) })
  })
  await mountReadbackSharedShell(page)
  const retry = orderRetryOf(page), refresh = orderComparisonRefreshOf(page)
  await orderUpOf(page).click()
  await expect(retry).toBeVisible()
  await automatic.started
  // During the held automatic GET the order retry and the Comparison refresh share one busy state.
  expect(await busyStateOf(retry), 'the held automatic GET holds the order retry').toEqual({ disabled: true, busy: 'true' })
  expect(await busyStateOf(refresh), 'the held automatic GET holds the comparison refresh').toEqual({ disabled: true, busy: 'true' })
  automatic.release()
  // The successful readback arms the review at revision 8 and retires the retry.
  await expect(retry).toHaveCount(0)
  await expect(refresh).toBeEnabled()
  // The reviewed apply is a mutation, not a readback: the refresh stays disabled without a busy.
  await orderComparisonOf(page).getByRole('button', { name: 'Проверено — применить моё изменение' }).click()
  await applied.started
  expect(await busyStateOf(refresh), 'the held reviewed apply is disabled without a busy').toEqual({ disabled: true, busy: null })
  expect(await visibleLabelOf(refresh), 'the refresh keeps its idle label during the apply').toBe('Обновить сравнение')
  applied.release()
  await expect(orderComparisonOf(page)).toHaveCount(0, 'the applied order clears the review')
  await expect(retry).toHaveCount(0, 'the final readback settles the retry')
  expect(puts).toBe(2)
  expect(reads).toBe(2)
})

test('the direct order retry owns one held GET and returns the focus on failure and success', async ({ page }) => {
  let puts = 0, reads = 0
  const failing = holdGate(), success = holdGate()
  await page.route('**/api/v1/admin/categories/*/channels/order', async route => {
    puts++
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 9 }) })
  })
  await page.route('**/api/v1/channels', async route => {
    reads++
    if (reads <= 2) {
      if (reads === 2) { failing.fire(); await failing.held }
      await route.fulfill({ status: 503, body: '' })
      return
    }
    success.fire(); await success.held
    await route.fulfill({ json: serverTopology(8) })
  })
  await mountReadbackSharedShell(page)
  const retry = orderRetryOf(page), up = orderUpOf(page)
  // The successful order issues its automatic readback; the failed read keeps the retry admissible.
  await orderUpOf(page).click()
  await expect(retry).toBeVisible()
  await expect.poll(() => reads).toBe(1)
  await retry.focus()
  await retry.click()
  await failing.started
  expect(await busyStateOf(retry), 'the held explicit GET keeps the retry truthfully busy').toEqual({ disabled: true, busy: 'true' })
  failing.release()
  // The failed explicit GET returns the focus to the retry that actually held it.
  await expect(retry).toBeFocused()
  await expect(retry).toBeEnabled()
  // The successful readback hides the disappearing retry and focuses the first valid direction.
  await retry.click()
  await success.started
  success.release()
  await expect(retry).toHaveCount(0)
  await expect(up).toBeFocused()
  expect(puts, 'the retries never re-issue the order PUT').toBe(1)
  expect(reads, 'the owner issues exactly three GETs in total').toBe(3)
})
