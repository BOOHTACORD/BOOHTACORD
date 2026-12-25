import { expect, test } from '@playwright/test'
import { mountCategoryShell, renameSubmitOf } from './admin_category_create_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { tabTo } from './action_button_fixture'

// The category rename control on the real shell at 393x852 and 320x640 root text 200%: the active
// primary keeps qualifying text/boundary/ring contrast in every live state, both reserved labels
// fit with no nested overflow, the whole focus ring survives the natural Tab walk without covering
// the next block and no horizontal document or scroller overflow appears at either width.

for (const [width, height] of [[393, 852], [320, 640]]) {
  test(`the category rename button keeps edges, labels and the whole ring at ${width} root 200%`, async ({ page }) => {
    await page.route('**/api/v1/admin/categories**', route => route.fulfill({ status: 503, contentType: 'application/json', body: '' }))
    await mountCategoryShell(page, { width, height, scale: 2 })
    const submit = renameSubmitOf(page)
    await expect(submit).toBeVisible()
    const fit = await submit.evaluate(element => {
      const visible = [...element.querySelectorAll('.action-button__label')].filter(span => getComputedStyle(span).visibility === 'visible')
      return { button: element.scrollWidth - element.clientWidth, label: Math.max(0, ...visible.map(span => span.scrollWidth - span.clientWidth)) }
    })
    expect(fit.button, 'the rename control has no nested horizontal overflow').toBeLessThanOrEqual(1)
    expect(fit.label, 'the visible label fits its reserved box').toBeLessThanOrEqual(1)
    const inside = await submit.evaluate(element => {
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
    await assertEdgeContract(submit, page, `category-rename-${width}`)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await tabTo(page, submit, `category-rename-${width}`)
    await expect(submit).toBeFocused()
    await assertRingFullyVisible(submit, `category-rename-${width}`)
    const clearance = await submit.evaluate(element => {
      const next = element.closest('form')!.nextElementSibling!.getBoundingClientRect(), box = element.getBoundingClientRect()
      return { overlaps: next.left < box.right && next.right > box.left, gap: next.top - box.bottom }
    })
    if (clearance.overlaps) expect(clearance.gap, 'the next block clears the focus ring reach').toBeGreaterThanOrEqual(5)
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('.admin-panel')!.scrollLeft), 'tabbing never scrolls the scroller sideways').toBe(0)
  })
}

// The viewport-only ring check misses the fixed workspace header band: the real scroller clips at
// its own top edge under the header. Scrolling the scroller to its end parks the trigger under that
// band, and the keyboard focus walk must keep the whole ring clear of the scroller top.
test('the focused rename ring clears the fixed header band when the scroller is scrolled around it', async ({ page }) => {
  await page.route('**/api/v1/admin/categories**', route => route.fulfill({ status: 503, contentType: 'application/json', body: '' }))
  await mountCategoryShell(page, { width: 393, height: 852, scale: 2 })
  const submit = renameSubmitOf(page)
  await page.evaluate(() => { const panel = document.querySelector<HTMLElement>('.admin-panel')!; panel.scrollTop = panel.scrollHeight })
  await submit.focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(submit).toBeFocused()
  const clearance = await submit.evaluate(element => {
    const style = getComputedStyle(element)
    const reach = Math.max(0, parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset))
    const box = element.getBoundingClientRect(), panel = element.closest('.admin-panel')!.getBoundingClientRect()
    const header = document.querySelector<HTMLElement>('.settings-workspace-header')!.getBoundingClientRect()
    return { ringTop: box.top - reach, scrollerTop: panel.top, headerBottom: header.bottom }
  })
  expect(clearance.ringTop, 'the focused ring clears the real scroller top').toBeGreaterThanOrEqual(clearance.scrollerTop)
  expect(clearance.ringTop, 'the focused ring clears the fixed header band').toBeGreaterThanOrEqual(clearance.headerBottom)
})