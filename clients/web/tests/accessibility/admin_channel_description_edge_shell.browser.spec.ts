import { expect, test } from '@playwright/test'
import { descriptionInputOf, descriptionStatusOf, descriptionSubmitOf, mountDescriptionShell, patchedDescription } from './admin_channel_description_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { tabTo } from './action_button_fixture'

// The channel description save on the real shell at 393x852 and 320x640 root text 200%: the held
// save keeps the idle box while both labels are reserved, the active primary keeps qualifying
// text/boundary/ring contrast in every live state, both reserved labels fit with no nested
// overflow, the whole focus ring survives the natural Tab walk and no horizontal document or
// scroller overflow appears at either width.

for (const [width, height] of [[393, 852], [320, 640]]) {
  test(`the description save keeps its held box, edges, labels and the whole ring at ${width} root 200%`, async ({ page }) => {
    let release!: () => void
    const held = new Promise<void>(resolve => { release = resolve })
    await page.route('**/api/v1/admin/channels/*/description', async route => { await held; await route.fulfill({ status: 200, contentType: 'application/json', body: patchedDescription('Канал для узкого экрана', 8) }) })
    await mountDescriptionShell(page, { width, height, scale: 2 })
    const submit = descriptionSubmitOf(page)
    await expect(submit).toBeVisible()
    const idle = await submit.boundingBox()
    await descriptionInputOf(page).fill('Канал для узкого экрана')
    await descriptionInputOf(page).press('Tab')
    await expect(submit).toBeFocused()
    await submit.press('Enter')
    await expect(submit).toHaveAttribute('aria-busy', 'true')
    const heldBox = await submit.boundingBox()
    expect(Math.abs(idle!.width - heldBox!.width), 'the held save keeps its width at root 200%').toBeLessThanOrEqual(1)
    expect(Math.abs(idle!.height - heldBox!.height), 'the held save keeps its height at root 200%').toBeLessThanOrEqual(1)
    release()
    await expect(descriptionStatusOf(page)).toHaveText('Описание сохранено.')
    // The admitted success returns the focus to the save button (the packet focus contract).
    await expect(submit).toBeFocused()
    const fit = await submit.evaluate(element => {
      const visible = [...element.querySelectorAll('.action-button__label')].filter(span => getComputedStyle(span).visibility === 'visible')
      return { button: element.scrollWidth - element.clientWidth, label: Math.max(0, ...visible.map(span => span.scrollWidth - span.clientWidth)) }
    })
    expect(fit.button, 'the save control has no nested horizontal overflow').toBeLessThanOrEqual(1)
    expect(fit.label, 'the visible label fits its reserved box').toBeLessThanOrEqual(1)
    const excess = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!
      return [root.scrollWidth - root.clientWidth, panel.scrollWidth - panel.clientWidth]
    })
    expect(excess[0], 'no horizontal document overflow').toBeLessThanOrEqual(1)
    expect(excess[1], 'no horizontal scroller overflow').toBeLessThanOrEqual(1)
    // Park the pointer at a neutral position first: the shared walk's immediate hover capture
    // otherwise raced the browser's first-move hover state and read the pre-hover paint at 393/200%.
    await page.mouse.move(0, 0)
    await assertEdgeContract(submit, page, `channel-description-${width}`)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await tabTo(page, submit, `channel-description-${width}`)
    await expect(submit).toBeFocused()
    await assertRingFullyVisible(submit, `channel-description-${width}`)
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('.admin-panel')!.scrollLeft), 'tabbing never scrolls the scroller sideways').toBe(0)
  })
}