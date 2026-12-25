import { expect, test } from '@playwright/test'
import { mountCategoryRefreshShell, renameInputOf, renameSubmitOf, retryOf } from './admin_category_refresh_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { tabTo } from './action_button_fixture'

// The category refresh retry on the real shell at 1440x900 root 100% and at 393x852 and 320x640 root
// text 200%: the secondary keeps qualifying text/boundary/ring contrast in every live state, both
// reserved labels fit with no nested overflow, the whole focus ring survives the natural Tab walk
// without covering the next block, and no horizontal document or scroller overflow appears.

for (const [width, height, scale] of [[1440, 900, 1], [393, 852, 2], [320, 640, 2]]) {
  test(`the category refresh retry keeps edges, labels and the whole ring at ${width}x${height} root ${scale * 100}%`, async ({ page }) => {
    await page.route('**/api/v1/admin/categories/qa-category', route => route.fulfill({ status: 409, body: '' }))
    await page.route('**/api/v1/channels', route => route.fulfill({ status: 503, body: '' }))
    await mountCategoryRefreshShell(page, { width, height, scale })
    await renameInputOf(page).fill('Черновик')
    await renameSubmitOf(page).click()
    const retry = retryOf(page)
    await expect(retry).toBeEnabled()
    const fit = await retry.evaluate(element => {
      const visible = [...element.querySelectorAll('.action-button__label')].filter(span => getComputedStyle(span).visibility === 'visible')
      return { button: element.scrollWidth - element.clientWidth, label: Math.max(0, ...visible.map(span => span.scrollWidth - span.clientWidth)) }
    })
    expect(fit.button, 'the retry control has no nested horizontal overflow').toBeLessThanOrEqual(1)
    expect(fit.label, 'the visible label fits its reserved box').toBeLessThanOrEqual(1)
    const inside = await retry.evaluate(element => {
      const label = element.querySelector('.action-button__label:not(.action-button__label--hidden)')!
      const range = document.createRange(); range.selectNodeContents(label)
      const box = element.getBoundingClientRect()
      return [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1)
    })
    expect(inside, 'the visible label paints inside the control box').toBe(true)
    const excess = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!
      return [root.scrollWidth - root.clientWidth, panel.scrollWidth - panel.clientWidth]
    })
    expect(excess[0], 'no horizontal document overflow').toBeLessThanOrEqual(1)
    expect(excess[1], 'no horizontal scroller overflow').toBeLessThanOrEqual(1)
    await assertEdgeContract(retry, page, `category-refresh-${width}`)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await tabTo(page, retry, `category-refresh-${width}`)
    await expect(retry).toBeFocused()
    await assertRingFullyVisible(retry, `category-refresh-${width}`)
    const clearance = await retry.evaluate(element => {
      const next = element.nextElementSibling!.getBoundingClientRect(), box = element.getBoundingClientRect()
      return { overlaps: next.left < box.right && next.right > box.left, gap: next.top - box.bottom }
    })
    if (clearance.overlaps) expect(clearance.gap, 'the next block clears the focus ring reach').toBeGreaterThanOrEqual(5)
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('.admin-panel')!.scrollLeft), 'tabbing never scrolls the scroller sideways').toBe(0)
  })
}