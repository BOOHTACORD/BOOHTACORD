import { expect, test } from '@playwright/test'
import { applyServerTopology, mountRenameShell, patchedChannel, renameInputOf, renameStatusOf, renameSubmitOf } from './admin_channel_rename_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { tabTo } from './action_button_fixture'

// The channel rename control on the real shell at 393x852 and 320x640 root text 200%: the held
// rename keeps the idle box while both labels are reserved, the whole control stays within the
// form content box (the native baseline overflowed the card on the right at 320), the active
// primary keeps qualifying text/boundary/ring contrast in every live state, both reserved labels
// fit with no nested overflow, the whole focus ring survives the natural Tab walk and no
// horizontal document or scroller overflow appears at either width.

const labelFit = (element: HTMLElement) => {
  const visible = [...element.querySelectorAll('.action-button__label')].filter(span => getComputedStyle(span).visibility === 'visible')
  return { button: element.scrollWidth - element.clientWidth, label: Math.max(0, ...visible.map(span => span.scrollWidth - span.clientWidth)) }
}

for (const [width, height] of [[393, 852], [320, 640]]) {
  test(`the channel rename button keeps its held box, edges, labels and the whole ring at ${width} root 200%`, async ({ page }) => {
    let release!: () => void
    const held = new Promise<void>(resolve => { release = resolve })
    await page.route('**/api/v1/admin/channels/*', async route => { await held; await route.fulfill({ status: 200, contentType: 'application/json', body: patchedChannel('Канал для узкого экрана', 8) }) })
    await mountRenameShell(page, { width, height, scale: 2 })
    const submit = renameSubmitOf(page)
    await expect(submit).toBeVisible()
    const idle = await submit.boundingBox()
    await renameInputOf(page).fill('Канал для узкого экрана')
    await renameInputOf(page).press('Enter')
    await expect(submit).toHaveAttribute('aria-busy', 'true')
    const heldBox = await submit.boundingBox()
    expect(Math.abs(idle!.width - heldBox!.width), 'the held rename keeps its width at root 200%').toBeLessThanOrEqual(1)
    expect(Math.abs(idle!.height - heldBox!.height), 'the held rename keeps its height at root 200%').toBeLessThanOrEqual(1)
    const heldFit = await submit.evaluate(labelFit)
    expect(heldFit.button, 'the held control has no nested horizontal overflow').toBeLessThanOrEqual(1)
    expect(heldFit.label, 'the reserved busy label fits its box').toBeLessThanOrEqual(1)
    release()
    await expect(renameStatusOf(page)).toHaveText('Канал переименован. Обновляем список.')
    await applyServerTopology(page, [{ id: 'text-1', name: 'Канал для узкого экрана', kind: 'TEXT', position: 0, admissionClosed: false }], 9)
    const fit = await submit.evaluate(labelFit)
    expect(fit.button, 'the rename control has no nested horizontal overflow').toBeLessThanOrEqual(1)
    expect(fit.label, 'the visible label fits its reserved box').toBeLessThanOrEqual(1)
    const bounds = await submit.evaluate(element => {
      const form = element.closest('form')!, style = getComputedStyle(form)
      const rect = element.getBoundingClientRect(), box = form.getBoundingClientRect()
      return { right: rect.right - (box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight)),
        left: (box.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft)) - rect.left }
    })
    expect(bounds.right, 'the control stays within the form content on the right').toBeLessThanOrEqual(1)
    expect(bounds.left, 'the control stays within the form content on the left').toBeGreaterThanOrEqual(-1)
    const excess = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!
      return [root.scrollWidth - root.clientWidth, panel.scrollWidth - panel.clientWidth]
    })
    expect(excess[0], 'no horizontal document overflow').toBeLessThanOrEqual(1)
    expect(excess[1], 'no horizontal scroller overflow').toBeLessThanOrEqual(1)
    await assertEdgeContract(submit, page, `channel-rename-${width}`)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await tabTo(page, submit, `channel-rename-${width}`)
    await expect(submit).toBeFocused()
    await assertRingFullyVisible(submit, `channel-rename-${width}`)
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('.admin-panel')!.scrollLeft), 'tabbing never scrolls the scroller sideways').toBe(0)
  })
}