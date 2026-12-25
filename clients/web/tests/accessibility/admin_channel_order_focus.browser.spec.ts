import { expect, test } from '@playwright/test'
import { channelOrderChangesOf, mountOrderShell, orderStatusOf, orderUpOf } from './admin_channel_order_fixture'

// The admitted focus handoff on the real channel-order triggers: the direction button that actually
// held focus at admission is recorded, and because the pending-disabled buttons drop focus to the
// body (the reproduced Enter-from-button baseline), the release hands it back after the flush only
// when it still fell to the body and the button is connected and enabled again — an independently
// focused target (the tree channel button focused while the PUT was held) is never stolen from on
// either path, and the successful admitted move skips the handoff while the refresh gate keeps the
// trigger disabled.

test('the admitted request returns the focus only when it fell to the body and never steals an independent target', async ({ page }) => {
  let puts = 0
  let releaseFirst!: () => void, releaseSecond!: () => void
  const first = new Promise<void>(resolve => { releaseFirst = resolve })
  const second = new Promise<void>(resolve => { releaseSecond = resolve })
  await page.route('**/api/v1/admin/categories/qa-category/channels/order', async route => {
    puts++
    await (puts === 1 ? first : second)
    if (puts === 1) { await route.fulfill({ status: 503, body: '' }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 8 }) })
  })
  await mountOrderShell(page)
  const up = orderUpOf(page), treeButton = page.locator('.admin-topology-tree__channel').first()
  await up.focus()
  await up.press('Enter')
  await expect(up).toHaveAttribute('aria-busy', 'true')
  await treeButton.focus()
  releaseFirst()
  await expect(up).toBeEnabled()
  await expect(treeButton).toBeFocused()
  await expect(up).not.toBeFocused()
  await up.focus()
  await up.press('Enter')
  await expect(up).toHaveAttribute('aria-busy', 'true')
  await treeButton.focus()
  releaseSecond()
  await expect(orderStatusOf(page)).toHaveText('Порядок каналов сохранён. Обновляем список.')
  await expect(treeButton).toBeFocused()
  expect(puts, 'exactly the two admitted requests').toBe(2)
  expect(await channelOrderChangesOf(page), 'only the success emits the unchanged changed').toBe(1)
})

test('the successful admitted move skips the focus handoff while the refresh gate keeps the trigger disabled', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/categories/qa-category/channels/order', async route => {
    await held
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 8 }) })
  })
  await mountOrderShell(page)
  const up = orderUpOf(page)
  await up.focus()
  await up.press('Enter')
  await expect(up).toHaveAttribute('aria-busy', 'true')
  release()
  await expect(orderStatusOf(page)).toHaveText('Порядок каналов сохранён. Обновляем список.')
  await expect(up).toBeDisabled()
  expect(await page.evaluate(() => document.activeElement === document.body), 'the disabled trigger is never refocused').toBe(true)
})