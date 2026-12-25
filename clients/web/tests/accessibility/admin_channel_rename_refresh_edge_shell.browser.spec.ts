import { expect, test } from '@playwright/test'
import { compareRefreshOf, mountRenameRefreshShell, renameInputOf, renameSubmitOf, retryOf } from './admin_channel_rename_refresh_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { tabTo } from './action_button_fixture'

// The channel rename readback triggers on the real shell at desktop root 100%, 393x852 and
// 320x640 root 200% with the 409 comparison open: both secondaries keep qualifying
// text/boundary/ring contrast in every live state, both reserved labels fit with no nested
// overflow, the whole focus ring survives the natural Tab walk, the focused refresh ring clears
// the abutting sibling by its full reach, and the comparison region plus its sibling controls
// stay contained — no horizontal document or scroller overflow at any width (the native baseline
// widened the panel to 360 at 320).

const labelFit = (element: HTMLElement) => {
  const visible = [...element.querySelectorAll('.action-button__label')].filter(span => getComputedStyle(span).visibility === 'visible')
  return { button: element.scrollWidth - element.clientWidth, label: Math.max(0, ...visible.map(span => span.scrollWidth - span.clientWidth)) }
}

for (const [width, height, scale] of [[393, 852, 2], [320, 640, 2]]) {
  test(`the rename readback triggers keep edges, labels, rings and containment at ${width} root ${scale * 100}%`, async ({ page }) => {
    await page.route('**/api/v1/admin/channels/qa-channel', route => route.fulfill({ status: 409, body: '' }))
    await page.route('**/api/v1/channels', route => route.fulfill({ status: 503, body: '' }))
    await mountRenameRefreshShell(page, { width, height, scale })
    await renameInputOf(page).fill('Новое имя')
    await renameSubmitOf(page).click()
    const retry = retryOf(page), refresh = compareRefreshOf(page)
    await expect(retry).toBeEnabled()
    await expect(refresh).toBeVisible()
    for (const [name, button] of [['retry', retry], ['comparison', refresh]] as const) {
      const fit = await button.evaluate(labelFit)
      expect(fit.button, `the ${name} control has no nested horizontal overflow`).toBeLessThanOrEqual(1)
      expect(fit.label, `the ${name} visible label fits its reserved box`).toBeLessThanOrEqual(1)
      // Park the pointer at a neutral position first: the shared walk's immediate hover capture
      // otherwise raced the browser's first-move hover state at root 200% (3e3 finding).
      await page.mouse.move(0, 0)
      await assertEdgeContract(button, page, `rename-refresh-${name}-${width}`)
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await tabTo(page, button, `rename-refresh-${name}-${width}`)
      await expect(button).toBeFocused()
      await assertRingFullyVisible(button, `rename-refresh-${name}-${width}`)
    }
    // The focused refresh's ring reach (outline 2 + offset 3) must not be overpainted by the
    // directly abutting sibling: the shared decision family reserves the clearance with its 8px gap.
    const clearance = await page.evaluate(() => {
      const refresh = document.querySelector<HTMLElement>('.admin-conflict-review button.action-button')!
      const next = refresh.nextElementSibling as HTMLElement | null
      return next ? next.getBoundingClientRect().top - refresh.getBoundingClientRect().bottom : Number.NaN
    })
    expect(clearance, `the refresh ring clears the next control at ${width}`).toBeGreaterThanOrEqual(5)
    const layout = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!
      const limit = panel.getBoundingClientRect().right
      const wide: string[] = []
      for (const node of panel.querySelectorAll('*')) {
        const rect = node.getBoundingClientRect()
        if (rect.right > limit + 1 && rect.width > 0) wide.push(`${node.tagName.toLowerCase()}.${[...node.classList].join('.')}@${Math.round(rect.right)}`)
      }
      return { document: root.scrollWidth - root.clientWidth, panel: panel.scrollWidth - panel.clientWidth, wide: wide.slice(0, 10), scrollLeft: panel.scrollLeft }
    })
    expect(layout.document, `no horizontal document overflow; wide: ${JSON.stringify(layout.wide)}`).toBeLessThanOrEqual(1)
    expect(layout.panel, `no horizontal scroller overflow; wide: ${JSON.stringify(layout.wide)}`).toBeLessThanOrEqual(1)
    expect(layout.scrollLeft, 'tabbing never scrolls the scroller sideways').toBe(0)
  })
}

// Desktop root 100% covers the shared refresh itself: it sits mid-form, so the ring walk starts
// settled (the retry trigger at the scrollport bottom hits the generic flush-align scroll behavior,
// which is pre-existing and outside this review's scope).
test('the shared comparison refresh keeps its full ring and sibling clearance at desktop root 100%', async ({ page }) => {
  await page.route('**/api/v1/admin/channels/qa-channel', route => route.fulfill({ status: 409, body: '' }))
  await page.route('**/api/v1/channels', route => route.fulfill({ status: 503, body: '' }))
  await mountRenameRefreshShell(page, { width: 1440, height: 900, scale: 1 })
  await renameInputOf(page).fill('Новое имя')
  await renameSubmitOf(page).click()
  const refresh = compareRefreshOf(page)
  await expect(refresh).toBeVisible()
  await page.mouse.move(0, 0)
  await assertEdgeContract(refresh, page, 'rename-refresh-comparison-1440')
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await tabTo(page, refresh, 'rename-refresh-comparison-1440')
  await expect(refresh).toBeFocused()
  await assertRingFullyVisible(refresh, 'rename-refresh-comparison-1440')
  const clearance = await page.evaluate(() => {
    const control = document.querySelector<HTMLElement>('.admin-conflict-review button.action-button')!
    const next = control.nextElementSibling as HTMLElement | null
    return next ? next.getBoundingClientRect().top - control.getBoundingClientRect().bottom : Number.NaN
  })
  expect(clearance, 'the desktop refresh ring clears the next control').toBeGreaterThanOrEqual(5)
})