import { expect, test } from '@playwright/test'
import { createSubmitOf, createdCategoryBody, mountCategoryShell } from './admin_category_create_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { tabTo } from './action_button_fixture'

// The category create control on the real shell at 393x852 and 320x640 root text 200%: the active
// primary keeps qualifying text/boundary/ring contrast in every live state, both reserved labels
// fit with no nested overflow, the whole focus ring survives the natural Tab walk and no
// horizontal document or scroller overflow appears at either width.

for (const [width, height] of [[393, 852], [320, 640]]) {
  test(`the category create button keeps edges, labels and the whole ring at ${width} root 200%`, async ({ page }) => {
    await page.route('**/api/v1/admin/categories**', route => route.fulfill({ status: 200, contentType: 'application/json', body: createdCategoryBody }))
    await mountCategoryShell(page, { width, height, scale: 2 })
    const submit = createSubmitOf(page)
    await expect(submit).toBeVisible()
    const fit = await submit.evaluate(element => {
      const visible = [...element.querySelectorAll('.action-button__label')].filter(span => getComputedStyle(span).visibility === 'visible')
      return { button: element.scrollWidth - element.clientWidth, label: Math.max(0, ...visible.map(span => span.scrollWidth - span.clientWidth)) }
    })
    expect(fit.button, 'the create control has no nested horizontal overflow').toBeLessThanOrEqual(1)
    expect(fit.label, 'the visible label fits its reserved box').toBeLessThanOrEqual(1)
    const excess = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!
      return [root.scrollWidth - root.clientWidth, panel.scrollWidth - panel.clientWidth]
    })
    expect(excess[0], 'no horizontal document overflow').toBeLessThanOrEqual(1)
    expect(excess[1], 'no horizontal scroller overflow').toBeLessThanOrEqual(1)
    await assertEdgeContract(submit, page, `category-create-${width}`)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await tabTo(page, submit, `category-create-${width}`)
    await expect(submit).toBeFocused()
    await assertRingFullyVisible(submit, `category-create-${width}`)
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('.admin-panel')!.scrollLeft), 'tabbing never scrolls the scroller sideways').toBe(0)
  })
}