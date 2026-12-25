import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { itemNamed, menu } from './roster_menu_support'
import { openStripMenu, openViewerParticipants, renameParticipant, setupViewerParticipantMenuTest, stripName, stripNameAt } from './viewer_participant_menu_support'

const SHOTS = '../../../../.out/issue-963-packet-8-drawer/'
// A name long enough to clamp to the strip's two-line ellipsis at 200% root text on any column.
const LONG_NAME = 'очень-длинное-имя-участника-для-проверки-эллипсиса'

// The 200% root-text presentation of the viewer strip and its menu (issue #963 U09 B, Web packet 8
// drawer follow-up): the strip name stays visible with its full name kept accessible — directly and,
// when a long name truncates, through the clamp/ellipsis/tooltip contract — and the menu's last
// command stays reachable by keyboard with a real hit target inside the menu's own scrollport.
function overflows(element: import('@playwright/test').Locator): Promise<boolean> {
  return element.evaluate((node) => node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth)
}

test.describe('viewer drawer session — 200% root text', () => {
  test('the strip name stays visible and its ellipsis accessible at 1440', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await setupViewerParticipantMenuTest(page, '?scale=200')
    await openViewerParticipants(page)
    const name = stripName(page, 'member')
    await expect(name).toBeVisible()
    expect((await name.boundingBox())!.width).toBeGreaterThan(0)
    // The full name stays accessible through the profile label, the title and the data attribute.
    await expect(name).toHaveAttribute('aria-label', 'Профиль: member')
    await expect(name).toHaveAttribute('title', 'member')
    // A long name clamps with an ellipsis; the full name stays reachable through the tooltip the
    // strip's own overflow detector wires, so the 200% presentation never loses the identity.
    await renameParticipant(page, 'qa-member', LONG_NAME)
    const long = stripNameAt(page, 0)
    await expect(long).toBeVisible()
    await expect(long).toHaveAttribute('title', LONG_NAME)
    expect(await overflows(long)).toBe(true)
    await expect(long).toHaveAttribute('aria-describedby', 'viewer-name-tooltip-0')
    await expect(page.locator('#viewer-name-tooltip-0')).toHaveText(LONG_NAME)
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'text-200-name-1440.png', import.meta.url)) })
  })

  test('the strip name stays visible and its ellipsis accessible at 390', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await setupViewerParticipantMenuTest(page, '?scale=200')
    await openViewerParticipants(page)
    const name = stripName(page, 'member')
    await expect(name).toBeVisible()
    expect((await name.boundingBox())!.width).toBeGreaterThan(0)
    await expect(name).toHaveAttribute('aria-label', 'Профиль: member')
    await expect(name).toHaveAttribute('title', 'member')
    await renameParticipant(page, 'qa-member', LONG_NAME)
    const long = stripNameAt(page, 0)
    await expect(long).toBeVisible()
    await expect(long).toHaveAttribute('title', LONG_NAME)
    expect(await overflows(long)).toBe(true)
    await expect(long).toHaveAttribute('aria-describedby', 'viewer-name-tooltip-0')
    await expect(page.locator('#viewer-name-tooltip-0')).toHaveText(LONG_NAME)
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'text-200-name-390.png', import.meta.url)) })
  })

  test('the last command stays reachable by keyboard with a real hit target', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await setupViewerParticipantMenuTest(page, '?scale=200')
    await openViewerParticipants(page)
    await openStripMenu(page, 'member')
    const surface = menu(page)
    await expect(surface).toBeVisible()
    // The menu is its own scrollport; End reaches the last command and reveals it by scrolling.
    await expect(surface).toHaveCSS('overflow-y', 'auto')
    await page.keyboard.press('End')
    const last = itemNamed(page, 'Отключить от голоса...')
    await expect(last).toBeFocused()
    const menuBox = (await surface.boundingBox())!
    const lastBox = (await last.boundingBox())!
    expect(lastBox.height).toBeGreaterThanOrEqual(40)
    expect(lastBox.y).toBeGreaterThanOrEqual(menuBox.y)
    expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(menuBox.y + menuBox.height)
    if (await surface.evaluate((element) => element.scrollHeight > element.clientHeight)) {
      expect(await surface.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
    }
    const hit = await last.evaluate((element) => { const r = element.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return top === element || element.contains(top) })
    expect(hit).toBe(true)
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'text-200-last-command.png', import.meta.url)) })
  })
})