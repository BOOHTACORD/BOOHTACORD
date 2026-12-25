import { expect, test } from '@playwright/test'
import { deleteButtonOf, mountCategoryDeleteShell } from './admin_category_delete_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { tabTo } from './action_button_fixture'

// The category delete control on the real shell at 393x852 and 320x640 root text 200%: the active
// destructive keeps qualifying text/boundary/ring contrast in every live state, both reserved labels
// fit with no nested overflow, the whole focus ring survives the natural Tab walk without covering
// the next block and no horizontal document or scroller overflow appears at either width.

for (const [width, height] of [[393, 852], [320, 640]]) {
  test(`the category delete button keeps edges, labels and the whole ring at ${width} root 200%`, async ({ page }) => {
    await mountCategoryDeleteShell(page, { width, height, scale: 2 })
    const opener = deleteButtonOf(page)
    await expect(opener).toBeVisible()
    const fit = await opener.evaluate(element => {
      const visible = [...element.querySelectorAll('.action-button__label')].filter(span => getComputedStyle(span).visibility === 'visible')
      return { button: element.scrollWidth - element.clientWidth, label: Math.max(0, ...visible.map(span => span.scrollWidth - span.clientWidth)) }
    })
    expect(fit.button, 'the delete control has no nested horizontal overflow').toBeLessThanOrEqual(1)
    expect(fit.label, 'the visible label fits its reserved box').toBeLessThanOrEqual(1)
    const inside = await opener.evaluate(element => {
      const label = element.querySelector('.action-button__label:not(.action-button__label--hidden)')!
      const range = document.createRange(); range.selectNodeContents(label)
      const box = element.getBoundingClientRect()
      return [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1)
    })
    expect(inside, 'the visible label paints inside the control box').toBe(true)
    await assertEdgeContract(opener, page, `category-delete-${width}`)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await tabTo(page, opener, `category-delete-${width}`)
    await expect(opener).toBeFocused()
    await assertRingFullyVisible(opener, `category-delete-${width}`)
    const clearance = await opener.evaluate(element => {
      const next = element.nextElementSibling!.getBoundingClientRect(), box = element.getBoundingClientRect()
      return { overlaps: next.left < box.right && next.right > box.left, gap: next.top - box.bottom }
    })
    if (clearance.overlaps) expect(clearance.gap, 'the next block clears the focus ring reach').toBeGreaterThanOrEqual(5)
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('.admin-panel')!.scrollLeft), 'tabbing never scrolls the scroller sideways').toBe(0)
  })
}

// The viewport-only ring check misses the fixed workspace header band: at 320 root 200% the natural
// focus walk parks the trigger under that band (baseline top y57), and the 2+3px ring reach must stay
// clear of the real scroller top and the header.
test('the focused delete ring clears the fixed header band when the focus walk parks it under the band', async ({ page }) => {
  await mountCategoryDeleteShell(page, { width: 320, height: 640, scale: 2 })
  const opener = deleteButtonOf(page)
  await opener.focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(opener).toBeFocused()
  const clearance = await opener.evaluate(element => {
    const style = getComputedStyle(element)
    const reach = Math.max(0, parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset))
    const box = element.getBoundingClientRect(), panel = element.closest('.admin-panel')!.getBoundingClientRect()
    const header = document.querySelector<HTMLElement>('.settings-workspace-header')!.getBoundingClientRect()
    return { ringTop: box.top - reach, scrollerTop: panel.top, headerBottom: header.bottom }
  })
  expect(clearance.ringTop, 'the focused ring clears the real scroller top').toBeGreaterThanOrEqual(clearance.scrollerTop)
  expect(clearance.ringTop, 'the focused ring clears the fixed header band').toBeGreaterThanOrEqual(clearance.headerBottom)
})