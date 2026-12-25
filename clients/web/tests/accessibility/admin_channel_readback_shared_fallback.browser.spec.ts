import { expect, test } from '@playwright/test'
import { busyStateOf } from './admin_channel_readback_shared_fixture'

// Standalone fallback: AdminChannelOrder mounted directly without the shared admit callback — the
// child's local gate stays the admission authority. Each admitted explicit retry emits exactly one
// unchanged changed, the same-task duplicate is refused by the local pending ref (no extra emit),
// the never-risen readback keeps no fake busy, and the next admit is not deadlocked. The order PUT
// is never re-issued by any retry.

test('the order owner admits explicit readback standalone without the shared callback', async ({ page }) => {
  let puts = 0
  await page.route('**/api/v1/admin/categories/*/channels/order', async route => {
    puts++
    await route.fulfill({ status: puts === 1 ? 409 : 200, contentType: 'application/json', body: JSON.stringify({ revision: 9 }) })
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.evaluate(async () => {
    const { createApp, h, ref } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminChannelOrder } = await import('/src/channel/AdminChannelOrder.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    const categories = ref([{ id: 'cat-a', name: 'Общее', position: 0, channels: [
      { id: 'text-a', name: 'Канал А', kind: 'TEXT', position: 0, admissionClosed: false },
      { id: 'text-b', name: 'QA канал', kind: 'TEXT', position: 1, admissionClosed: false },
      { id: 'text-c', name: 'Канал В', kind: 'TEXT', position: 2, admissionClosed: false } ] }])
    const w = window as unknown as { __fallbackChanges?: number }
    createApp({ render: () => h(AdminChannelOrder, { categories: categories.value, revision: 7,
      onChanged: () => { w.__fallbackChanges = (w.__fallbackChanges ?? 0) + 1 } }) }).mount('#mount')
  })
  const changes = () => page.evaluate(() => (window as unknown as { __fallbackChanges?: number }).__fallbackChanges ?? 0)
  const retry = page.locator('.admin-channel-order > button[type="button"]')
  // The direct mount selects the first channel, so only the downward direction is admissible.
  await page.getByRole('button', { name: 'Переместить канал «Канал А» ниже', exact: true }).click()
  await expect(retry).toBeVisible()
  expect(await changes(), 'the 409 emits the unchanged changed').toBe(1)
  // One admitted explicit retry emits exactly one changed; the same-task duplicate is refused.
  await page.evaluate(() => {
    const control = document.querySelector('.admin-channel-order')!.querySelector<HTMLButtonElement>(':scope > button[type="button"]')!
    control.click()
    control.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  expect(await changes(), 'the admitted retry emits one changed and the duplicate is refused').toBe(2)
  // The never-risen readback keeps no fake busy: the control returns to its idle box.
  await expect(retry).toBeEnabled()
  expect(await busyStateOf(retry), 'the standalone retry keeps no fake busy').toEqual({ disabled: false, busy: null })
  // The next task's admit is not deadlocked.
  await retry.click()
  expect(await changes(), 'the next admit is not deadlocked').toBe(3)
  expect(puts, 'the retries never re-issue the order PUT').toBe(1)
})
