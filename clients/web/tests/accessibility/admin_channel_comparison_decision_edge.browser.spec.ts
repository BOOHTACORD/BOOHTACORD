import { expect, test } from '@playwright/test'
import { mountRenameRefreshShell, renameInputOf, renameSubmitOf, serverTopology } from './admin_channel_rename_refresh_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { tabTo } from './action_button_fixture'

// The comparison decision family at 393x852/320x640 root 200% and desktop root 100%: the shared
// primary apply and secondary discard keep qualifying text/boundary/ring contrast in every live
// state, the 8px space token keeps every sibling gap at or above the full 5px ring reach (the
// flush native pair let the apply box overpaint the discard ring at both mobile widths), both
// visible labels fit their control boxes and the whole ring of each decision survives the natural
// Tab walk with no horizontal document or scroller overflow.

for (const [width, height, scale] of [[393, 852, 2], [320, 640, 2], [1440, 900, 1]] as const) {
  test(`the comparison decisions keep sibling gaps, whole rings and qualifying contrast at ${width} root ${scale * 100}%`, async ({ page }) => {
    await page.route('**/api/v1/admin/channels/qa-channel', route => route.fulfill({ status: 409, body: '' }))
    await page.route('**/api/v1/channels', route => route.fulfill({ json: serverTopology('Серверное имя') }))
    await mountRenameRefreshShell(page, { width, height, scale })
    await renameInputOf(page).fill('Новое имя')
    await renameSubmitOf(page).click()
    const comparison = page.getByRole('region', { name: 'Сравнение конфликтующих изменений' })
    const apply = comparison.locator('button').filter({ hasText: /Проверено — применить моё изменение|Применяем/ })
    const discard = comparison.getByRole('button', { name: 'Принять серверные данные' })
    await expect(apply).toBeVisible()
    await expect(apply).toHaveClass(/action-button--primary/)
    await expect(discard).toHaveClass(/action-button--secondary/)
    const gaps = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll<HTMLElement>('.admin-conflict-review button')]
      const rects = buttons.map(button => button.getBoundingClientRect())
      return { count: buttons.length, pairs: rects.slice(1).map((rect, index) => rect.top >= rects[index].bottom ? rect.top - rects[index].bottom : rect.left - rects[index].right) }
    })
    expect(gaps.count, 'the comparison renders three shared controls').toBe(3)
    for (const [index, gap] of gaps.pairs.entries()) expect(gap, `sibling gap ${index} clears the 5px ring reach`).toBeGreaterThanOrEqual(5)
    for (const [name, button] of [['apply', apply], ['discard', discard]] as const) {
      await page.mouse.move(0, 0)
      await assertEdgeContract(button, page, `comparison-${name}-${width}`)
      const fit = await button.evaluate(element => {
        const box = element.getBoundingClientRect()
        const label = element.querySelector('.action-button__label:not(.action-button__label--hidden)') ?? element
        const range = document.createRange(); range.selectNodeContents(label)
        return [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1)
      })
      expect(fit, `the ${name} label fits its control box`).toBe(true)
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await tabTo(page, button, `comparison-${name}-${width}`)
      await expect(button).toBeFocused()
      await assertRingFullyVisible(button, `comparison-${name}-${width}`)
    }
    const layout = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!
      return { document: root.scrollWidth - root.clientWidth, panel: panel.scrollWidth - panel.clientWidth }
    })
    expect(layout.document, 'no horizontal document overflow').toBeLessThanOrEqual(1)
    expect(layout.panel, 'no horizontal scroller overflow').toBeLessThanOrEqual(1)
  })
}