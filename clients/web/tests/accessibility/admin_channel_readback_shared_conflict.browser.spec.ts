import { expect, test } from '@playwright/test'
import { busyStateOf, holdGate, mountReadbackSharedShell, moveRetryOf, moveSubmitOf, moveTargetOf, renameInputOf, renameRetryOf, renameSubmitOf } from './admin_channel_readback_shared_fixture'

// The rename+move cross-owner shared gate on the real AdminPanel: both 409s issue their automatic
// GETs (the second coalescing as the store tail), and during the held tail both owners' retry
// controls share one disabled+busy state. The same-task move+rename activation admits exactly one
// explicit GET — the shared admission refuses the cross-owner duplicate before the prop flush —
// and the failed explicit readback hands the focus back to the admitted trigger that still holds
// it, while the accepted rename behaviour stays intact: a failed readback keeps the dirty draft
// and the move keeps its draft destination.

const pairInOneTask = (page: import('@playwright/test').Page) => page.evaluate(() => {
  const move = document.querySelector('select[name="target-category"]')!.closest('form')!
  const rename = document.querySelector('input[name="channel-new-name"]')!.closest('form')!
  const moveRetry = move.querySelector<HTMLButtonElement>(':scope > button[type="button"]')!
  const renameRetry = rename.querySelector<HTMLButtonElement>(':scope > button[type="button"]')!
  moveRetry.click(); renameRetry.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
})

test('the rename+move pair shares one gate, one explicit GET and the admitted focus', async ({ page }) => {
  let reads = 0
  const first = holdGate(), tail = holdGate(), explicit = holdGate()
  await page.route('**/api/v1/admin/channels/text-b', async route => { await route.fulfill({ status: 409, body: '' }) })
  await page.route('**/api/v1/admin/channels/*/category', async route => { await route.fulfill({ status: 409, body: '' }) })
  await page.route('**/api/v1/channels', async route => {
    reads++
    if (reads === 1) { first.fire(); await first.held; await route.fulfill({ status: 503, body: '' }); return }
    if (reads === 2) { tail.fire(); await tail.held; await route.fulfill({ status: 503, body: '' }); return }
    explicit.fire(); await explicit.held
    await route.fulfill({ status: 503, body: '' })
  })
  await mountReadbackSharedShell(page)
  const renameRetry = renameRetryOf(page), moveRetry = moveRetryOf(page), input = renameInputOf(page)
  // Both 409s: the rename's automatic GET is held first, the move's coalesces into the tail.
  await input.fill('Новое имя')
  await renameSubmitOf(page).click()
  await expect.poll(() => reads).toBe(1)
  await moveTargetOf(page).selectOption('cat-b')
  await moveSubmitOf(page).click()
  await expect(moveRetry).toBeVisible()
  first.release()
  await tail.started
  // During the held tail the whole pair shares one disabled+busy state.
  expect(await busyStateOf(renameRetry), 'the held tail holds the rename retry').toEqual({ disabled: true, busy: 'true' })
  expect(await busyStateOf(moveRetry), 'the held tail holds the move retry').toEqual({ disabled: true, busy: 'true' })
  tail.release()
  await expect(renameRetry).toBeEnabled()
  await expect(moveRetry).toBeEnabled()
  // The deliberate same-task pair: the move retry holds the focus, so the admitted explicit GET
  // records it and the refused rename duplicate never queues the store tail read.
  await moveRetry.focus()
  await pairInOneTask(page)
  await explicit.started
  expect(reads, 'the pair issues exactly one explicit read').toBe(3)
  expect(await busyStateOf(moveRetry), 'the admitted owner stays truthfully busy').toEqual({ disabled: true, busy: 'true' })
  // The held explicit read refuses the synthetic rename duplicate of the family.
  await renameRetry.evaluate(control => control.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  await page.waitForTimeout(100)
  expect(reads, 'the held explicit read issues no extra GET yet').toBe(3)
  explicit.release()
  // The failed explicit readback hands the focus to the admitted trigger that is still enabled,
  // and the accepted behaviours stay intact: the dirty draft and the draft destination survive.
  await expect(moveRetry).toBeFocused()
  await expect(input).toHaveValue('Новое имя')
  expect(await moveTargetOf(page).inputValue(), 'the move draft destination stays').toBe('cat-b')
  expect(reads, 'the pair issues exactly three GETs in total').toBe(3)
})
