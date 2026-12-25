import { expect, test } from '@playwright/test'
import { holdGate, renameInputOf, renameSubmitOf } from './admin_channel_rename_refresh_fixture'
import { activeTagOf, blurActive, comparisonSelectionOf, mountComparisonSelectionShell, selectionApplyOf, selectionInspectorOf, selectionServerTopology, selectionSettled, selectSelectionChannel } from './admin_channel_comparison_selection_fixture'

// The selection-change regressions of the reviewed rename decision: the owner captures the
// selected channel and the actually focused apply trigger before the first await, so a tree
// selection change during the held mutation can never latch the new identity into the readback
// and can never hand focus back to the newly selected channel's control — the focus stays
// wherever the user independently left it. The shell is the real AdminPanel over the real
// topology store with three channels, so the automatic GET and the revision sync re-enable the
// fallback rename input exactly when the product would, making a stale handoff observable.

test('a completed reviewed rename after a tree selection change never hands focus to the newly selected channel', async ({ page }) => {
  let patches = 0, reads = 0
  const hold = holdGate()
  await page.route('**/api/v1/admin/channels/qa-channel', async route => {
    patches++
    if (patches === 1) { await route.fulfill({ status: 409, body: '' }); return }
    hold.fire(); await hold.held
    await route.fulfill({ json: { id: 'qa-channel', name: 'Новое имя', revision: 9 } })
  })
  await page.route('**/api/v1/channels', async route => {
    reads++
    await route.fulfill({ json: reads === 1 ? selectionServerTopology(8, 'Серверное имя') : selectionServerTopology(9, 'Новое имя') })
  })
  await mountComparisonSelectionShell(page)
  await renameInputOf(page).fill('Новое имя')
  await renameSubmitOf(page).click()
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
  expect(await renameInputOf(page).inputValue()).toBe('Канал А')
  expect(patches).toBe(2)
})

test('a refused reviewed rename after a tree selection change never restores the old decision focus', async ({ page }) => {
  let patches = 0, reads = 0
  const hold = holdGate()
  await page.route('**/api/v1/admin/channels/qa-channel', async route => {
    patches++
    if (patches === 1) { await route.fulfill({ status: 409, body: '' }); return }
    hold.fire(); await hold.held
    await route.fulfill({ status: 503, body: '' })
  })
  await page.route('**/api/v1/channels', route => { reads++; return route.fulfill({ json: selectionServerTopology(8, 'Серверное имя') }) })
  await mountComparisonSelectionShell(page)
  await renameInputOf(page).fill('Новое имя')
  await renameSubmitOf(page).click()
  const apply = selectionApplyOf(page)
  await expect(apply).toBeEnabled()
  await apply.focus()
  await page.keyboard.press('Enter')
  await hold.started
  await selectSelectionChannel(page, 'Канал А')
  await blurActive(page)
  hold.release()
  await expect(page.locator('.admin-topology-error')).toContainText('503')
  await page.waitForTimeout(100)
  expect(await activeTagOf(page), 'a stale decision never restores its focus').toBe('BODY')
  expect(await comparisonSelectionOf(page).count()).toBe(0)
  expect(patches).toBe(2)
  expect(reads).toBe(1)
})