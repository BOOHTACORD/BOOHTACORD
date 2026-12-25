import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { itemNamed, menu, openMenu, setupMenuTest, type MenuTestContext } from './participant_menu_support'

let context: MenuTestContext

async function expectInsideViewport(page: import('@playwright/test').Page, width: number, height: number): Promise<void> {
  const box = await menu(page).boundingBox()
  expect(box).not.toBeNull()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.y).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(width)
  expect(box!.y + box!.height).toBeLessThanOrEqual(height)
}

test('the menu clamps inside a narrow and short viewport at both edges', async ({ page }) => {
  await page.setViewportSize({ width: 300, height: 300 })
  context = await setupMenuTest(page)
  await page.getByTestId('member-row').click({ button: 'right' })
  await expect(menu(page)).toBeVisible()
  await expectInsideViewport(page, 300, 300)
})

test('the menu clamps in a narrow tall viewport', async ({ page }) => {
  await page.setViewportSize({ width: 500, height: 900 })
  context = await setupMenuTest(page)
  await page.getByTestId('member-row').click({ button: 'right' })
  await expect(menu(page)).toBeVisible()
  await expectInsideViewport(page, 500, 900)
})

test('the complete surface stays reachable at 1008 and 1440 with 200 percent root text', async ({ page }) => {
  for (const [width, height] of [[1008, 745], [1440, 900]] as const) {
    await page.setViewportSize({ width, height })
    context = await setupMenuTest(page, '?scale=200')
    await openMenu(page, 'trigger')
    await expect(menu(page)).toBeVisible()
    await expectInsideViewport(page, width, height)
    await expect(itemNamed(page, 'Отключить от голоса...')).toBeVisible()
    await page.screenshot({ path: fileURLToPath(new URL(`../../../../.out/issue-963-packet-2-menu/menu-${width}-root200.png`, import.meta.url)) })
  }
})

test('the complete surface stays reachable at 1008 and 1440 with 100 percent root text', async ({ page }) => {
  for (const [width, height] of [[1008, 745], [1440, 900]] as const) {
    await page.setViewportSize({ width, height })
    context = await setupMenuTest(page)
    await openMenu(page, 'trigger')
    await expect(menu(page)).toBeVisible()
    await expectInsideViewport(page, width, height)
    await page.screenshot({ path: fileURLToPath(new URL(`../../../../.out/issue-963-packet-2-menu/menu-reach-${width}-root100.png`, import.meta.url)) })
  }
})

test('the surface scrolls at 200 percent and arrow navigation reveals the kick command', async ({ page }) => {
  await page.setViewportSize({ width: 1008, height: 500 })
  context = await setupMenuTest(page, '?scale=200')
  await openMenu(page, 'trigger')
  const scrollable = await menu(page).evaluate((element) => element.scrollHeight > element.clientHeight)
  expect(scrollable).toBe(true)
  await page.keyboard.press('End')
  await expect(itemNamed(page, 'Отключить от голоса...')).toBeFocused()
  const revealed = await page.evaluate(() => {
    const surface = document.querySelector('[data-testid="participant-menu"]')!
    const kick = surface.querySelector('[data-menu-action="kick-voice"]')!
    const surfaceBox = surface.getBoundingClientRect()
    const kickBox = kick.getBoundingClientRect()
    return kickBox.top >= surfaceBox.top && kickBox.bottom <= surfaceBox.bottom
  })
  expect(revealed).toBe(true)
  await itemNamed(page, 'Отключить от голоса...').click()
  expect(context.confirmations()).toHaveLength(1)
})

test.describe('touch entry', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  test('the always-visible trigger opens the menu and an outside tap closes it', async ({ page }) => {
    context = await setupMenuTest(page)
    await page.getByTestId('member-menu-trigger').tap()
    await expect(menu(page)).toBeVisible()
    await page.screenshot({ path: fileURLToPath(new URL('../../../../.out/issue-963-packet-2-menu/menu-touch-390.png', import.meta.url)) })
    await page.getByTestId('outside-control').tap()
    await expect(menu(page)).toHaveCount(0)
  })
})