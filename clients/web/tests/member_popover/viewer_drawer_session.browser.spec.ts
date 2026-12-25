import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { drawerOpen } from './voice_card_menu_support'
import { itemNamed, menu } from './roster_menu_support'
import { originUsable } from './voice_tree_drawer_probe'
import { openStripMenu, openViewerParticipants, setupViewerParticipantMenuTest, stripMenuTrigger, stripName, viewerStrip } from './viewer_participant_menu_support'

const SHOTS = '../../../../.out/issue-963-packet-8-drawer/'

// The drawer session a strip entry opens, on the real production chain (issue #963 U09 B, Web
// packet 8 drawer follow-up): the real useWorkspaceDrawers drawer session (scrim, inert focus
// ownership, hand-off record), the real createParticipantSurfaceBoundary admission and the root's
// shell layout. Each closing surface restores the session it switched and returns focus to the very
// initiating strip button — once — while the viewer's own participants panel stays open.
test.describe('viewer drawer session — real chain at 1440, closed drawer', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('the strip trigger opens the real drawer session with its scrim and the shared menu', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    expect(await drawerOpen(page)).toBe(false)
    await openStripMenu(page, 'member')
    // The real bridge reveals the drawer through useWorkspaceDrawers — the scrim, the modal
    // ownership and the hand-off record all come from the production chain, not the fixture.
    expect(await drawerOpen(page)).toBe(true)
    await expect(page.locator('.drawer-scrim')).toBeVisible()
    await expect(page.getByTestId('members-panel')).toHaveAttribute('aria-modal', 'true')
    await expect(menu(page)).toBeVisible()
    await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником member')
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'drawer-session-open.png', import.meta.url)) })
  })

  test('Escape restores the closed drawer, keeps the viewer panel and returns focus exactly once', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    await openStripMenu(page, 'member')
    await expect(itemNamed(page, 'Открыть профиль')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    // The closing surface restores the drawer session it switched: the drawer is closed again, the
    // viewer's own participants panel — the strip's host — stays open, and focus returns to the
    // very initiating trigger, once, with no delayed steal.
    expect(await drawerOpen(page)).toBe(false)
    await expect(viewerStrip(page)).toBeVisible()
    await expect(stripMenuTrigger(page, 'member')).toBeFocused()
    expect(await originUsable(page, stripMenuTrigger(page, 'member'))).toBe(true)
    await page.waitForTimeout(350)
    await expect(stripMenuTrigger(page, 'member')).toBeFocused()
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'drawer-session-restored.png', import.meta.url)) })
  })

  test('the profile Escape keeps the viewer panel open and returns focus to the name button', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    await stripName(page, 'member').click()
    await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
    expect(await drawerOpen(page)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    expect(await drawerOpen(page)).toBe(false)
    await expect(viewerStrip(page)).toBeVisible()
    await expect(stripName(page, 'member')).toBeFocused()
  })

  test('the avatar entry never takes focus back — the name button is the focus target', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    await viewerStrip(page).locator('.voice-viewer-participant', { hasText: 'member' }).locator('.voice-viewer-participant-avatar').click()
    await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
    expect(await drawerOpen(page)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    expect(await drawerOpen(page)).toBe(false)
    // The avatar is a decorative aria-hidden pointer shortcut, so the closing surface returns focus
    // to the strip's accessible trigger — the name button — never to the avatar.
    await expect(stripName(page, 'member')).toBeFocused()
  })
})