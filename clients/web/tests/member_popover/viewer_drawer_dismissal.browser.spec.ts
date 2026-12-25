import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { drawerOpen } from './voice_card_menu_support'
import { menu } from './roster_menu_support'
import { activeElement, membersDrawerToggle, openStripMenu, openViewerParticipants, setupViewerParticipantMenuTest, stripMenuTrigger, stripTriggerDom, stripTriggerInert, viewerStrip } from './viewer_participant_menu_support'

const SHOTS = '../../../../.out/issue-963-packet-8-drawer/'

// The outside-close and inert behaviour of the drawer session a strip entry opens (issue #963 U09 B,
// Web packet 8 drawer follow-up): the real scrim and chrome dismiss the session, a pointerdown on
// the menu's own nested surface never dismisses the viewer panel, the inert main leaves no hidden
// trigger, and a finished session's discarded origin is never focused by a later drawer cycle.
test.describe('viewer drawer dismissal — real chrome, nested surfaces and inert main', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('a scrim tap dismisses the menu and the drawer session as real chrome', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    await openStripMenu(page, 'member')
    await expect(menu(page)).toBeVisible()
    // The scrim is real root chrome outside the viewer panel: its tap runs the document pointerdown
    // close (the viewer panel closes with the session), dismisses the menu and closes the drawers.
    await page.locator('.drawer-scrim').click({ position: { x: 100, y: 400 } })
    await expect(menu(page)).toHaveCount(0)
    expect(await drawerOpen(page)).toBe(false)
    await expect(viewerStrip(page)).toHaveCount(0)
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'drawer-scrim-tap.png', import.meta.url)) })
  })

  test('a pointerdown inside the open menu never dismisses the viewer panel', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    await openStripMenu(page, 'member')
    await expect(menu(page)).toBeVisible()
    // The menu teleports beside the app root, so its own surface interaction is never an outside
    // dismissal of the viewer's panel — the slider keeps focus inside the menu and the panel open.
    await menu(page).getByRole('slider').click()
    await expect(menu(page)).toHaveCount(1)
    await expect(viewerStrip(page)).toBeVisible()
  })

  test('the open drawer leaves no hidden trigger in the inert main region', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    // The drawer opens through the strip's own entry, so the viewer panel stays open (the entry sits
    // inside it): the strip is present, but the drawer session's inert main makes it unreachable.
    await openStripMenu(page, 'member')
    expect(await drawerOpen(page)).toBe(true)
    expect(await stripTriggerInert(page, 'member')).toBe(true)
    await expect(page.locator('#main-region')).toHaveAttribute('inert', '')
    // The inert trigger cannot take focus — a focus attempt leaves it unfocused, no dead control.
    await stripTriggerDom(page, 'member').evaluate((element) => element.focus())
    await expect(stripTriggerDom(page, 'member')).not.toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    expect(await drawerOpen(page)).toBe(false)
  })

  test('an unrelated drawer cycle ends on the drawer trigger, never a dead or stolen focus', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    await openStripMenu(page, 'member')
    await page.keyboard.press('Escape')
    await expect(stripMenuTrigger(page, 'member')).toBeFocused()
    // The surface session is over and its hand-off record discarded; an unrelated drawer cycle ends
    // on the drawer's own trigger — the drawer focus owner's close-focus — never dead or stolen.
    await membersDrawerToggle(page).click()
    await expect(page.getByTestId('members-panel')).toHaveClass(/is-open/)
    await page.locator('.drawer-scrim').click({ position: { x: 100, y: 400 } })
    expect(await drawerOpen(page)).toBe(false)
    await expect(membersDrawerToggle(page)).toBeFocused()
    expect(await activeElement(page)).toMatchObject({ tag: 'BUTTON' })
  })
})