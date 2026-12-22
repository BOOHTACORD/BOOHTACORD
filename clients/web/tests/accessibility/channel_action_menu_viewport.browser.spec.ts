import { expect, test } from '@playwright/test'
import { menu, mountChannelMenuFixture } from './channel_action_menu_fixture'

// Issue #948: the fixed menu stays inside the viewport at edges, repositions on
// resize, and on short viewports with enlarged text keeps bounded internal scroll
// so every item remains reachable. The caption keeps its natural height, so its
// text never overlaps a command at any scroll offset (Q948-R9).
test('menu clamps inside the viewport at the bottom edge and at 320px width', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 480 })
  await mountChannelMenuFixture(page, 14)
  const lastRow = page.locator('.channel-row').last()
  await lastRow.scrollIntoViewIfNeeded()
  await lastRow.click({ button: 'right' })
  await expect(menu(page)).toBeVisible()
  const box = await menu(page).boundingBox()
  expect(box).not.toBeNull()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.y).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(1280)
  expect(box!.y + box!.height).toBeLessThanOrEqual(480)
  await page.screenshot({ path: testInfo.outputPath('channel-menu-bottom-edge.png') })
  await page.keyboard.press('Escape')

  await page.setViewportSize({ width: 320, height: 640 })
  const firstButton = page.locator('.channel-row .channel-button').first()
  const buttonBox = await firstButton.boundingBox()
  expect(buttonBox).not.toBeNull()
  await firstButton.click({ button: 'right', position: { x: buttonBox!.width - 6, y: buttonBox!.height / 2 } })
  await expect(menu(page)).toBeVisible()
  const narrow = await menu(page).boundingBox()
  expect(narrow!.x).toBeGreaterThanOrEqual(0)
  expect(narrow!.x + narrow!.width).toBeLessThanOrEqual(320)
  await page.keyboard.press('Escape')
})

test('resize while open keeps the menu inside the smaller viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await mountChannelMenuFixture(page)
  const row = page.locator('.channel-row').first()
  await row.getByRole('button', { name: 'Действия с каналом Чат команды' }).click()
  await expect(menu(page)).toBeVisible()
  await page.setViewportSize({ width: 600, height: 500 })
  await expect.poll(async () => {
    const resized = await menu(page).boundingBox()
    return resized !== null && resized.x >= 0 && resized.y >= 0
      && resized.x + resized.width <= 600 && resized.y + resized.height <= 500
  }).toBe(true)
})

test('End reveals the focused last item inside the bounded menu without dismissing it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 240 })
  await mountChannelMenuFixture(page)
  await page.evaluate(() => { document.documentElement.style.fontSize = '32px' })
  await page.locator('.channel-row').first().locator('.channel-button').press('Shift+F10')
  await expect(menu(page)).toBeVisible()
  await page.keyboard.press('End')
  const last = menu(page).getByRole('menuitem', { name: 'Архивировать канал...' })
  await expect(last).toBeFocused()
  await expect.poll(() => last.evaluate(button => {
    const item = button.getBoundingClientRect()
    const container = button.closest('[role="menu"]')!.getBoundingClientRect()
    return item.top >= container.top && item.bottom <= container.bottom
  })).toBe(true)
  // Reveal scrolls the popup itself; scroll dismissal must not fire for it.
  await expect(menu(page)).toBeVisible()
})

test('enlarged text on a short viewport keeps the menu bounded and every item reachable', async ({ page }) => {
  // 2x text with a 240px viewport: the unbounded menu is taller than the viewport.
  await page.setViewportSize({ width: 1280, height: 240 })
  await mountChannelMenuFixture(page)
  await page.evaluate(() => { document.documentElement.style.fontSize = '32px' })
  const row = page.locator('.channel-row').filter({ hasText: 'Чат команды' })
  await row.getByRole('button', { name: 'Действия с каналом Чат команды' }).click()
  await expect(menu(page)).toBeVisible()
  await expect.poll(async () => (await menu(page).boundingBox())!.height).toBeLessThanOrEqual(240 - 16)
  const bounded = await menu(page).evaluate(element => {
    const style = getComputedStyle(element)
    return style.overflowY === 'auto' && element.scrollHeight > element.clientHeight
  })
  expect(bounded).toBe(true)
  await menu(page).getByRole('menuitem', { name: 'Архивировать канал...' }).click()
  await expect(page.getByRole('dialog', { name: 'Подтвердите действие' })).toBeVisible()
})

test('caption text never overlaps the first command while scrolling the bounded 2x-text menu', async ({ page }, testInfo) => {
  // Q948-R9: at 320x240 with 2x root text the menu scrolls; the caption must keep
  // its wrapped natural height so its text never overlaps a command, at any offset.
  await page.setViewportSize({ width: 320, height: 240 })
  await mountChannelMenuFixture(page)
  await page.evaluate(() => { document.documentElement.style.fontSize = '32px' })
  await page.locator('.channel-row').first().locator('.channel-button').press('Shift+F10')
  await expect(menu(page)).toBeVisible()
  const measure = () => menu(page).evaluate(element => {
    const caption = element.querySelector('.channel-context-caption')
    const first = element.querySelector('[role="menuitem"]')
    if (!caption || !first) throw new Error('caption or first menuitem missing')
    const range = document.createRange()
    range.selectNodeContents(caption)
    const text = range.getBoundingClientRect()
    const item = first.getBoundingClientRect()
    return {
      scrollTop: element.scrollTop,
      captionText: { top: text.top, bottom: text.bottom },
      firstItem: { top: item.top, bottom: item.bottom },
      overlaps: !(text.bottom <= item.top || item.bottom <= text.top
        || text.right <= item.left || item.right <= text.left),
    }
  })
  const home = await measure()
  await page.screenshot({ path: testInfo.outputPath('caption-home-320x240-2x-text.png') })
  await page.keyboard.press('End')
  const last = menu(page).getByRole('menuitem', { name: 'Архивировать канал...' })
  await expect(last).toBeFocused()
  const end = await measure()
  await page.screenshot({ path: testInfo.outputPath('caption-end-320x240-2x-text.png') })
  expect(home.overlaps, JSON.stringify(home)).toBe(false)
  expect(end.overlaps, JSON.stringify(end)).toBe(false)
})