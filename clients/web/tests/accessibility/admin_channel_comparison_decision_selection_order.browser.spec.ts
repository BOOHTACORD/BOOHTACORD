import { expect, test } from '@playwright/test'
import { holdGate } from './admin_channel_rename_refresh_fixture'
import { orderUpOf } from './admin_channel_order_fixture'
import { activeTagOf, blurActive, comparisonSelectionOf, mountComparisonSelectionShell, selectionApplyOf, selectionInspectorOf, selectionServerTopology, selectionSettled, selectSelectionChannel } from './admin_channel_comparison_selection_fixture'

// The selection-change regressions of the reviewed order decision: the owner captures the
// selected channel and the actually focused apply trigger before the first await, and accepts no
// arbitrary active element outside its own apply decision. The order editor keeps the review open
// on a channel selection change inside the category, so a stale focus handoff stays observable:
// after the selection moves, neither the successful readback tail nor a refused apply may give
// focus back to the old decision trigger or to a direction button of the new selection.

test('a completed reviewed order after a tree selection change never hands focus to a direction button', async ({ page }) => {
  let puts = 0, reads = 0
  const hold = holdGate()
  await page.route('**/api/v1/admin/categories/qa-category/channels/order', async route => {
    puts++
    if (puts === 1) { await route.fulfill({ status: 409, body: '' }); return }
    hold.fire(); await hold.held
    await route.fulfill({ json: { revision: 9 } })
  })
  await page.route('**/api/v1/channels', async route => {
    reads++
    await route.fulfill({ json: reads === 1 ? selectionServerTopology(8, 'Серверное имя') : selectionServerTopology(9, 'QA канал', ['qa-channel', 'qa-a', 'qa-c']) })
  })
  await mountComparisonSelectionShell(page)
  await orderUpOf(page).click()
  const apply = selectionApplyOf(page)
  await expect(apply).toBeEnabled()
  await apply.focus()
  await page.keyboard.press('Enter')
  await hold.started
  await selectSelectionChannel(page, 'Канал А')
  await expect(selectionInspectorOf(page)).toHaveText('Канал А')
  await blurActive(page)
  expect(await activeTagOf(page)).toBe('BODY')
  hold.release()
  await expect.poll(() => reads).toBe(2)
  await selectionSettled(page)
  await page.waitForTimeout(100)
  expect(await activeTagOf(page), 'the completed decision never steals focus').toBe('BODY')
  expect(puts).toBe(2)
})

test('a refused reviewed order after a tree selection change never restores the old decision focus', async ({ page }) => {
  let puts = 0, reads = 0
  const hold = holdGate()
  await page.route('**/api/v1/admin/categories/qa-category/channels/order', async route => {
    puts++
    if (puts === 1) { await route.fulfill({ status: 409, body: '' }); return }
    hold.fire(); await hold.held
    await route.fulfill({ status: 503, body: '' })
  })
  await page.route('**/api/v1/channels', route => { reads++; return route.fulfill({ json: selectionServerTopology(8, 'Серверное имя') }) })
  await mountComparisonSelectionShell(page)
  await orderUpOf(page).click()
  const apply = selectionApplyOf(page)
  await expect(apply).toBeEnabled()
  await apply.focus()
  await page.keyboard.press('Enter')
  await hold.started
  await selectSelectionChannel(page, 'Канал А')
  await expect(selectionInspectorOf(page)).toHaveText('Канал А')
  await blurActive(page)
  hold.release()
  await expect(page.locator('.admin-channel-order .admin-topology-error')).toContainText('503')
  await expect(comparisonSelectionOf(page)).toBeVisible()
  await page.waitForTimeout(100)
  expect(await activeTagOf(page), 'a stale decision never restores its focus').toBe('BODY')
  expect(puts).toBe(2)
  expect(reads).toBe(1)
})