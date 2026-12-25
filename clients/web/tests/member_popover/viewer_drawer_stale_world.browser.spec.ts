import { expect, test } from '@playwright/test'
import { drawerOpen } from './voice_card_menu_support'
import { itemNamed, menu, setRole } from './roster_menu_support'
import { leaveRoom, openStripMenu, openViewerParticipants, setupViewerParticipantMenuTest } from './viewer_participant_menu_support'

// The world-admission guards on the viewer entry (issue #963 U09 B, Web packet 8 drawer follow-up):
// the real boundary refuses a strip entry once the connection leaves the room, and the menu's live
// authority drops the moderation command the moment the role is demoted — no stale room or role ever
// acts through the viewer's surface.
test.describe('viewer drawer session — no stale room or role', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('the boundary refuses a strip entry once the connection leaves the room', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    await leaveRoom(page)
    await openStripMenu(page, 'member')
    // The bridge's room admission refuses the hand-off: the drawer session it opened rolls back and
    // no menu ever opens against a room the connection no longer serves.
    await expect(menu(page)).toHaveCount(0)
    expect(await drawerOpen(page)).toBe(false)
    // No dead focus: the drawer owner's honest close-focus leaves a usable control, never the body.
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY')
  })

  test('a role demotion removes the moderation command from the open menu live', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    await openStripMenu(page, 'member')
    await expect(itemNamed(page, 'Отключить от голоса...')).toBeVisible()
    await setRole(page, 'MEMBER')
    // The menu's authority recomputes from the live role: the destructive command leaves the open
    // surface without a stale snapshot — no stale role acts on the menu.
    await expect(itemNamed(page, 'Отключить от голоса...')).toHaveCount(0)
    await expect(menu(page)).toBeVisible()
  })
})