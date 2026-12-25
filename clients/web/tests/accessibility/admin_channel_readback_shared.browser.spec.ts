import { expect, test } from '@playwright/test'
import { busyStateOf, holdGate, mountReadbackSharedShell, moveRetryOf, moveSubmitOf, moveTargetOf, orderComparisonRefreshOf, orderRetryOf, orderUpOf, serverTopology } from './admin_channel_readback_shared_fixture'

// The cross-owner family on the real AdminPanel and the actual Pinia store: the move 409 and the
// order 409 issue exactly two failed automatic GETs, and during the held second automatic read
// every visible refresh control of the family — the move retry, the order retry and the order
// Comparison refresh — is disabled and truthfully busy. The deliberate same-task move + order +
// Comparison activations admit exactly one third explicit GET (the shared admission refuses the
// cross-owner duplicates before the prop flush, so the store tail read is never queued), the held
// third refuses further synthetic duplicates, and the successful revision-8 readback hides the
// admitted retry and hands the focus to the retained move destination instead of the body.

const tripleInOneTask = (page: import('@playwright/test').Page) => page.evaluate(() => {
  const move = document.querySelector('select[name="target-category"]')!.closest('form')!
  const moveRetry = move.querySelector<HTMLButtonElement>(':scope > button[type="button"]')!
  const order = document.querySelector('.admin-channel-order')!
  const orderRetry = order.querySelector<HTMLButtonElement>(':scope > button[type="button"]')!
  const comparisonRefresh = order.querySelector('.admin-conflict-review button')!
  moveRetry.click(); orderRetry.click(); comparisonRefresh.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
})

test('two failed automatic GETs hold the whole family and the same-task triple admits one third GET', async ({ page }) => {
  let reads = 0
  const automatic = holdGate(), explicit = holdGate()
  await page.route('**/api/v1/admin/channels/*/category', async route => { await route.fulfill({ status: 409, body: '' }) })
  await page.route('**/api/v1/admin/categories/cat-a/channels/order', async route => { await route.fulfill({ status: 409, body: '' }) })
  await page.route('**/api/v1/channels', async route => {
    reads++
    if (reads === 1) { await route.fulfill({ status: 503, body: '' }); return }
    if (reads === 2) { automatic.fire(); await automatic.held; await route.fulfill({ status: 503, body: '' }); return }
    explicit.fire(); await explicit.held
    await route.fulfill({ json: serverTopology(8) })
  })
  await mountReadbackSharedShell(page)
  const moveRetry = moveRetryOf(page), orderRetry = orderRetryOf(page), comparisonRefresh = orderComparisonRefreshOf(page)
  // The two failed automatic GETs: the move 409 settles its read, the order 409 holds the second.
  await moveTargetOf(page).selectOption('cat-b')
  await moveSubmitOf(page).click()
  await expect.poll(() => reads).toBe(1)
  await orderUpOf(page).click()
  await automatic.started
  // During the held automatic read the whole family shares one disabled+busy state.
  for (const [name, control] of [['move retry', moveRetry], ['order retry', orderRetry], ['comparison refresh', comparisonRefresh]] as const) {
    await expect(control).toBeVisible()
    expect(await busyStateOf(control), `the held automatic GET holds the ${name}`).toEqual({ disabled: true, busy: 'true' })
  }
  automatic.release()
  await expect(moveRetry).toBeEnabled()
  await expect(orderRetry).toBeEnabled()
  await expect(comparisonRefresh).toBeEnabled()
  // The deliberate same-task triple: the move retry holds the focus, so the admitted explicit GET
  // records it and the refused cross-owner duplicates never queue the store tail read.
  await moveRetry.focus()
  await tripleInOneTask(page)
  await explicit.started
  expect(reads, 'the same-task duplicates issue exactly one third read').toBe(3)
  expect(await busyStateOf(moveRetry), 'the admitted owner stays truthfully busy').toEqual({ disabled: true, busy: 'true' })
  // The held third refuses every synthetic duplicate of the family.
  await page.evaluate(() => document.querySelector('.admin-channel-order')!
    .querySelector<HTMLButtonElement>(':scope > button[type="button"]')!
    .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  await page.waitForTimeout(100)
  expect(reads, 'the held third read issues no extra GET yet').toBe(3)
  explicit.release()
  // The successful revision-8 readback hides both retries and hands the focus to the retained
  // move destination: the removed trigger never leaves the focus on the body.
  await expect(moveRetry).toHaveCount(0)
  await expect(orderRetry).toHaveCount(0)
  await expect(moveTargetOf(page)).toBeFocused()
  expect(reads, 'the family issues exactly three GETs in total').toBe(3)
})
