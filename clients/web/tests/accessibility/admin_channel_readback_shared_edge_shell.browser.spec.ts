import { expect, test } from '@playwright/test'
import { mountReadbackSharedShell, moveRetryOf, moveSubmitOf, moveTargetOf, orderComparisonRefreshOf, orderRetryOf, orderUpOf } from './admin_channel_readback_shared_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { tabTo } from './action_button_fixture'

// The readback family on the real shell at 393x852 and 320x640 root 200% with both 409s open:
// the migrated move/order retries and the Comparison refresh keep qualifying text/boundary/ring
// contrast in every live state, both reserved labels fit with no nested overflow, the whole focus
// ring survives the natural Tab walk in DOM order (the baseline showed the order retry's ring
// clipped flush against the panel top) and no horizontal document or scroller overflow appears.

const labelFit = (element: HTMLElement) => {
  const visible = [...element.querySelectorAll('.action-button__label')].filter(span => getComputedStyle(span).visibility === 'visible')
  return { button: element.scrollWidth - element.clientWidth, label: Math.max(0, ...visible.map(span => span.scrollWidth - span.clientWidth)) }
}

for (const [width, height] of [[393, 852], [320, 640]]) {
  test(`the readback family keeps edges, labels, rings and containment at ${width} root 200%`, async ({ page }) => {
    await page.route('**/api/v1/admin/channels/*/category', route => route.fulfill({ status: 409, body: '' }))
    await page.route('**/api/v1/admin/categories/*/channels/order', route => route.fulfill({ status: 409, body: '' }))
    await page.route('**/api/v1/channels', route => route.fulfill({ status: 503, body: '' }))
    await mountReadbackSharedShell(page, { width, height, scale: 2 })
    await moveTargetOf(page).selectOption('cat-b')
    await moveSubmitOf(page).click()
    await expect(moveRetryOf(page)).toBeVisible()
    await orderUpOf(page).click()
    await expect(orderRetryOf(page)).toBeVisible()
    await expect(orderComparisonRefreshOf(page)).toBeVisible()
    // The walk follows the DOM order: the move retry, then the Comparison refresh, then the order
    // retry (the direction buttons sit between the Comparison and the retry in the tab sequence).
    for (const [name, control] of [['move retry', moveRetryOf(page)], ['comparison refresh', orderComparisonRefreshOf(page)], ['order retry', orderRetryOf(page)]] as const) {
      const fit = await control.evaluate(labelFit)
      expect(fit.button, `the ${name} control has no nested horizontal overflow`).toBeLessThanOrEqual(1)
      expect(fit.label, `the ${name} visible label fits its reserved box`).toBeLessThanOrEqual(1)
      // Park the pointer at a neutral position first: the shared walk's immediate hover capture
      // otherwise raced the browser's first-move hover state at root 200% (3e3 finding).
      await page.mouse.move(0, 0)
      await assertEdgeContract(control, page, `readback-${name}-${width}`)
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await tabTo(page, control, `readback-${name}-${width}`)
      await expect(control).toBeFocused()
      await assertRingFullyVisible(control, `readback-${name}-${width}`)
    }
    const layout = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!
      const limit = panel.getBoundingClientRect().right
      const wide: string[] = []
      for (const node of panel.querySelectorAll('*')) {
        const rect = node.getBoundingClientRect()
        if (rect.right > limit + 1 && rect.width > 0) wide.push(`${node.tagName.toLowerCase()}@${Math.round(rect.right)}`)
      }
      return { document: root.scrollWidth - root.clientWidth, panel: panel.scrollWidth - panel.clientWidth, wide: wide.slice(0, 10), scrollLeft: panel.scrollLeft }
    })
    expect(layout.document, `no horizontal document overflow; wide: ${JSON.stringify(layout.wide)}`).toBeLessThanOrEqual(1)
    expect(layout.panel, `no horizontal scroller overflow; wide: ${JSON.stringify(layout.wide)}`).toBeLessThanOrEqual(1)
    expect(layout.scrollLeft, 'tabbing never scrolls the scroller sideways').toBe(0)
  })
}
