import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { drawerOpen } from './voice_card_menu_support'
import { menu } from './roster_menu_support'
import { openViewerParticipants, setupViewerParticipantMenuTest, stripMenuTrigger, stripTriggerDom, stripTriggerInert, viewerStrip } from './viewer_participant_menu_support'

const SHOTS = '../../../../.out/issue-963-packet-8-drawer/'

// The drawer session at the narrow 390 touch viewport on the real production chain (issue #963 U09
// B, Web packet 8 drawer follow-up): the always-visible trigger taps open the real drawer session
// and Escape restores it, while an initially open drawer leaves the strip inert and the real scrim
// tap closes the session — the same production admission as the wide stage.
test.describe('viewer drawer session — narrow 390 touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('the visible trigger taps open the real drawer session and Escape restores it', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    const trigger = stripMenuTrigger(page, 'member')
    await expect(trigger).toBeVisible()
    await expect(trigger).toHaveCSS('opacity', '1')
    await trigger.tap()
    expect(await drawerOpen(page)).toBe(true)
    await expect(page.locator('.drawer-scrim')).toBeVisible()
    await expect(menu(page)).toBeVisible()
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'drawer-touch-390-open.png', import.meta.url)) })
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    expect(await drawerOpen(page)).toBe(false)
    await expect(trigger).toBeFocused()
    await expect(viewerStrip(page)).toBeVisible()
  })

  test('the drawer session a tap opens leaves the strip inert and the scrim tap closes it', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    await stripMenuTrigger(page, 'member').tap()
    expect(await drawerOpen(page)).toBe(true)
    await expect(menu(page)).toBeVisible()
    // The drawer session's inert main owns the surface at this width too: the strip is present but
    // its triggers are unreachable — no hidden trigger leaks into the open drawer.
    expect(await stripTriggerInert(page, 'member')).toBe(true)
    await stripTriggerDom(page, 'member').evaluate((element) => element.focus())
    await expect(stripTriggerDom(page, 'member')).not.toBeFocused()
    await page.locator('.drawer-scrim').tap({ position: { x: 30, y: 400 } })
    await expect(menu(page)).toHaveCount(0)
    expect(await drawerOpen(page)).toBe(false)
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'drawer-touch-390-closed.png', import.meta.url)) })
  })
})