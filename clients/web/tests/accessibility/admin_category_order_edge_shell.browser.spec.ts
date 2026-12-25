import { expect, test } from '@playwright/test'
import { mountCategoryOrderShell, orderDownOf, orderUpOf } from './admin_category_order_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { tabTo } from './action_button_fixture'

// The category order controls on the real shell at 393x852 and 320x640 root text 200%: both active
// secondaries keep qualifying text/boundary/ring contrast in every live state, both reserved labels
// fit with no nested overflow (the group wraps within itself at 2x), the whole focus ring survives
// the natural Tab walk without covering the following sibling and no horizontal document or scroller
// overflow appears at either width.

for (const [width, height] of [[393, 852], [320, 640]]) {
  test(`the category order buttons keep edges, labels and the whole ring at ${width} root 200%`, async ({ page }) => {
    await mountCategoryOrderShell(page, { width, height, scale: 2 })
    for (const [name, button] of [['up', orderUpOf(page)], ['down', orderDownOf(page)]] as const) {
      await expect(button).toBeVisible()
      const fit = await button.evaluate(element => {
        const visible = [...element.querySelectorAll('.action-button__label')].filter(span => getComputedStyle(span).visibility === 'visible')
        return { button: element.scrollWidth - element.clientWidth, label: Math.max(0, ...visible.map(span => span.scrollWidth - span.clientWidth)) }
      })
      expect(fit.button, `the ${name} control has no nested horizontal overflow`).toBeLessThanOrEqual(1)
      expect(fit.label, `the ${name} visible label fits its reserved box`).toBeLessThanOrEqual(1)
      const inside = await button.evaluate(element => {
        const label = element.querySelector('.action-button__label:not(.action-button__label--hidden)')!
        const range = document.createRange(); range.selectNodeContents(label)
        const box = element.getBoundingClientRect()
        return [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1)
      })
      expect(inside, `the ${name} visible label paints inside the control box`).toBe(true)
      await assertEdgeContract(button, page, `category-order-${name}-${width}`)
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await tabTo(page, button, `category-order-${name}-${width}`)
      await expect(button).toBeFocused()
      await assertRingFullyVisible(button, `category-order-${name}-${width}`)
      const clearance = await button.evaluate(element => {
        const next = element.closest('.admin-category-order')!.nextElementSibling!.getBoundingClientRect(), box = element.getBoundingClientRect()
        return { overlaps: next.left < box.right && next.right > box.left, gap: next.top - box.bottom }
      })
      if (clearance.overlaps) expect(clearance.gap, 'the next block clears the focus ring reach').toBeGreaterThanOrEqual(5)
    }
    const excess = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!
      return [root.scrollWidth - root.clientWidth, panel.scrollWidth - panel.clientWidth]
    })
    expect(excess[0], 'no horizontal document overflow').toBeLessThanOrEqual(1)
    expect(excess[1], 'no horizontal scroller overflow').toBeLessThanOrEqual(1)
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('.admin-panel')!.scrollLeft), 'tabbing never scrolls the scroller sideways').toBe(0)
  })
}

// The viewport-only ring check misses the fixed workspace header band: the real scroller clips at
// its own top edge under the header. Scrolling the scroller to its end parks the trigger under that
// band, and the keyboard focus walk must keep the whole ring clear of the scroller top.
test('the focused order ring clears the fixed header band when the scroller is scrolled around it', async ({ page }) => {
  await mountCategoryOrderShell(page, { width: 393, height: 852, scale: 2 })
  const up = orderUpOf(page)
  await page.evaluate(() => { const panel = document.querySelector<HTMLElement>('.admin-panel')!; panel.scrollTop = panel.scrollHeight })
  await up.focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(up).toBeFocused()
  const clearance = await up.evaluate(element => {
    const style = getComputedStyle(element)
    const reach = Math.max(0, parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset))
    const box = element.getBoundingClientRect(), panel = element.closest('.admin-panel')!.getBoundingClientRect()
    const header = document.querySelector<HTMLElement>('.settings-workspace-header')!.getBoundingClientRect()
    return { ringTop: box.top - reach, scrollerTop: panel.top, headerBottom: header.bottom }
  })
  expect(clearance.ringTop, 'the focused ring clears the real scroller top').toBeGreaterThanOrEqual(clearance.scrollerTop)
  expect(clearance.ringTop, 'the focused ring clears the fixed header band').toBeGreaterThanOrEqual(clearance.headerBottom)
})