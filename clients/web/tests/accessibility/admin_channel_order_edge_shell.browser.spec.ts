import { expect, test } from '@playwright/test'
import { mountOrderShell, orderDownOf, orderStatusOf, orderUpOf } from './admin_channel_order_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { tabTo } from './action_button_fixture'

// The channel order controls on the real shell at 393x852 and 320x640 root text 200%: both active
// secondaries keep qualifying text/boundary/ring contrast in every live state, both reserved labels
// fit with no nested overflow (the group wraps within itself at 2x), the held move keeps the idle
// box while both labels are reserved, the whole focus ring survives the natural Tab walk and no
// horizontal document or scroller overflow appears at either width.

const labelFit = (element: HTMLElement) => {
  const visible = [...element.querySelectorAll('.action-button__label')].filter(span => getComputedStyle(span).visibility === 'visible')
  return { button: element.scrollWidth - element.clientWidth, label: Math.max(0, ...visible.map(span => span.scrollWidth - span.clientWidth)) }
}

for (const [width, height] of [[393, 852], [320, 640]]) {
  test(`the channel order buttons keep edges, held box, labels and the whole ring at ${width} root 200%`, async ({ page }) => {
    let release!: () => void
    const held = new Promise<void>(resolve => { release = resolve })
    await page.route('**/api/v1/admin/categories/qa-category/channels/order', async route => {
      await held
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 8 }) })
    })
    await mountOrderShell(page, { width, height, scale: 2 })
    for (const [name, button] of [['up', orderUpOf(page)], ['down', orderDownOf(page)]] as const) {
      await expect(button).toBeVisible()
      const fit = await button.evaluate(labelFit)
      expect(fit.button, `the ${name} control has no nested horizontal overflow`).toBeLessThanOrEqual(1)
      expect(fit.label, `the ${name} visible label fits its reserved box`).toBeLessThanOrEqual(1)
      // Park the pointer at a neutral position first: the shared walk's immediate hover capture
      // otherwise raced the browser's first-move hover state at root 200% (3e3 finding).
      await page.mouse.move(0, 0)
      await assertEdgeContract(button, page, `channel-order-${name}-${width}`)
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await tabTo(page, button, `channel-order-${name}-${width}`)
      await expect(button).toBeFocused()
      await assertRingFullyVisible(button, `channel-order-${name}-${width}`)
    }
    const excess = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!
      return [root.scrollWidth - root.clientWidth, panel.scrollWidth - panel.clientWidth]
    })
    expect(excess[0], 'no horizontal document overflow').toBeLessThanOrEqual(1)
    expect(excess[1], 'no horizontal scroller overflow').toBeLessThanOrEqual(1)
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('.admin-panel')!.scrollLeft), 'tabbing never scrolls the scroller sideways').toBe(0)
    await page.mouse.move(0, 0)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    const up = orderUpOf(page)
    await up.focus()
    const idle = await up.boundingBox()
    await up.press('Enter')
    await expect(up).toHaveAttribute('aria-busy', 'true')
    const heldBox = await up.boundingBox()
    expect(Math.abs(idle!.width - heldBox!.width), 'the held move keeps its width at root 200%').toBeLessThanOrEqual(1)
    expect(Math.abs(idle!.height - heldBox!.height), 'the held move keeps its height at root 200%').toBeLessThanOrEqual(1)
    const heldFit = await up.evaluate(labelFit)
    expect(heldFit.button, 'the held control has no nested horizontal overflow').toBeLessThanOrEqual(1)
    expect(heldFit.label, 'the reserved busy label fits its box').toBeLessThanOrEqual(1)
    release()
    await expect(orderStatusOf(page)).toHaveText('Порядок каналов сохранён. Обновляем список.')
  })
}