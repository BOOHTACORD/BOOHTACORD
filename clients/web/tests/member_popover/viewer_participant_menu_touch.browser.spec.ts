import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { menu } from './roster_menu_support'
import { drawerOpen } from './voice_card_menu_support'
import { openViewerParticipants, setupViewerParticipantMenuTest, stripMenuTrigger } from './viewer_participant_menu_support'

const SHOTS = '../../../../.out/issue-963-packet-8-viewer/'

test.describe('viewer participant strip menu — touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('the trigger stays visible for touch, tap opens the menu and an outside tap closes it', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    const trigger = stripMenuTrigger(page, 'member')
    await expect(trigger).toBeVisible()
    await expect(trigger).toHaveCSS('opacity', '1')
    await trigger.tap()
    expect(await drawerOpen(page)).toBe(true)
    await expect(menu(page)).toBeVisible()
    await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником member')
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'viewer-touch-390.png', import.meta.url)) })
    // The open drawer covers the stage at this width, so the outside tap is placed just clear of the
    // menu's own box — landing on the drawer chrome is still an honest outside-of-menu dismissal.
    const box = (await menu(page).boundingBox())!
    const tapX = box.x >= 40 ? box.x - 20 : box.x + box.width + 20
    await page.touchscreen.tap(tapX, box.y + Math.min(40, box.height / 2))
    await expect(menu(page)).toHaveCount(0)
  })
})