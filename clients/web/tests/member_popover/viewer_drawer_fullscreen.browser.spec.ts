import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { drawerOpen } from './voice_card_menu_support'
import { menu } from './roster_menu_support'
import { openStripMenu, openViewerParticipants, setupViewerParticipantMenuTest, stageFullscreen, viewerStrip } from './viewer_participant_menu_support'

const SHOTS = '../../../../.out/issue-963-packet-8-drawer/'

// The fullscreen stage and the participant surface (issue #963 U09 B, Web packet 8 drawer
// follow-up): the accepted participant menu teleports beside the app root and the members drawer is
// root-level chrome, so the fullscreen stage excludes both. The viewer leaf therefore releases the
// stage through its own fullscreen control before any strip entry opens, so the surface is reachable
// and the existing fullscreen controls stay intact.
async function revealAndEnterFullscreen(page: import('@playwright/test').Page): Promise<void> {
  const stage = page.locator('.screen-stage')
  const box = (await stage.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.getByRole('button', { name: 'Включить полноэкранный режим', exact: true }).click()
  await expect.poll(() => stage.evaluate((element) => document.fullscreenElement === element)).toBe(true)
}

test.describe('viewer drawer session — real browser fullscreen stage', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('a strip entry released the fullscreen stage first, so the menu is reachable, not stranded', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    // The fullscreen control is stage chrome outside the viewer panel, so the panel is opened after
    // the stage goes fullscreen — the real order a watcher uses (watch fullscreen, open the roster).
    await revealAndEnterFullscreen(page)
    await openViewerParticipants(page)
    // The strip sits inside the fullscreen stage, so its trigger is reachable while fullscreen holds.
    await openStripMenu(page, 'member')
    // The entry releases the stage before it can open: the teleported menu and the root drawer would
    // be invisible inside the fullscreen stage, so the leaf exits it first — no stranded surface.
    await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBe(null)
    expect(await stageFullscreen(page)).toBe(false)
    expect(await drawerOpen(page)).toBe(true)
    await expect(menu(page)).toBeVisible()
    // The viewer's own panel state is not lost by the release: the strip is still there.
    await expect(viewerStrip(page)).toBeVisible()
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'fullscreen-entry-released.png', import.meta.url)) })
  })

  test('the existing fullscreen controls stay intact after the entry released the stage', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await revealAndEnterFullscreen(page)
    await openViewerParticipants(page)
    await openStripMenu(page, 'member')
    await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBe(null)
    // The menu closes and the drawer session restores; the stage can go fullscreen again and back.
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    expect(await drawerOpen(page)).toBe(false)
    await revealAndEnterFullscreen(page)
    await page.getByRole('button', { name: 'Выйти из полноэкранного режима', exact: true }).click()
    await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBe(null)
    await expect(page.getByRole('button', { name: 'Включить полноэкранный режим', exact: true })).toBeVisible()
  })
})