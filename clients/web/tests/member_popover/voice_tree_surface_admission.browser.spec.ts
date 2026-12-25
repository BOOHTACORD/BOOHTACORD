import { expect, test } from '@playwright/test'
import { type Page } from '@playwright/test'
import { menu, roster } from './roster_menu_support'
import { drawerScrim, holdReveal, releaseReveal, setSurfaceActor, setupTreeSurfaceTest, surfaceTreeTrigger, switchSurfaceRoomKeepRoster, toggleNavDrawer, voiceLeavingKeepRoster } from './voice_tree_surface_probe'

// Admission regressions (issue #963 U09 B follow-up) on the real bridge and the real drawer chain:
// the world the entry was admitted under — the actor account, the active room endpoint and the
// connection phase — is re-validated at hand-off separately from the session stamp. The room and
// phase cases keep the very same roster rows in place, so only the world re-admission can refuse
// them; the drawer-cycle case proves an aborted hand-off resurrects nothing; the nav case proves a
// delivered nav-origin entry still restores the prior drawer session and the trigger focus.
const membersPanel = (page: Page) => page.getByTestId('members-panel')
async function refusedWithNoStrandedSession(page: Page): Promise<void> {
  await expect(menu(page)).toHaveCount(0)
  await expect(membersPanel(page)).not.toHaveClass(/is-open/)
  await expect(drawerScrim(page)).toHaveCount(0)
}
test.describe('hand-off world admission — rows intact, real chain', () => {
  test('a room move that keeps the roster rows refuses instead of opening the stale room', async ({ page }) => {
    await setupTreeSurfaceTest(page)
    await holdReveal(page)
    await surfaceTreeTrigger(page, 'member').click()
    await expect(membersPanel(page)).toHaveClass(/is-open/)
    await switchSurfaceRoomKeepRoster(page, 'qa-voice-2', 'Канал №2')
    await releaseReveal(page)
    await refusedWithNoStrandedSession(page)
    expect(await roster(page)).toHaveLength(2)
  })
  test('a leaving session that keeps the roster rows refuses on the phase alone', async ({ page }) => {
    await setupTreeSurfaceTest(page)
    await holdReveal(page)
    await surfaceTreeTrigger(page, 'member').click()
    await expect(membersPanel(page)).toHaveClass(/is-open/)
    await voiceLeavingKeepRoster(page)
    await releaseReveal(page)
    await refusedWithNoStrandedSession(page)
    expect(await roster(page)).toHaveLength(2)
  })
  test('an actor that becomes unknown at hand-off refuses instead of admitting under no actor', async ({ page }) => {
    await setupTreeSurfaceTest(page)
    await holdReveal(page)
    await surfaceTreeTrigger(page, 'member').click()
    await expect(membersPanel(page)).toHaveClass(/is-open/)
    await setSurfaceActor(page, undefined)
    await releaseReveal(page)
    await refusedWithNoStrandedSession(page)
  })
  test('a drawer session closed during the reveal aborts the hand-off and resurrects nothing', async ({ page }) => {
    await setupTreeSurfaceTest(page)
    await holdReveal(page)
    await surfaceTreeTrigger(page, 'member').click()
    await expect(membersPanel(page)).toHaveClass(/is-open/)
    await drawerScrim(page).click()
    await releaseReveal(page)
    await refusedWithNoStrandedSession(page)
  })
  test('a delivered nav-origin entry still restores the nav session and the trigger focus', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await setupTreeSurfaceTest(page)
    await toggleNavDrawer(page)
    await expect(page.getByTestId('nav-sidebar')).toHaveClass(/is-open/)
    await holdReveal(page)
    await surfaceTreeTrigger(page, 'member').click()
    await expect(membersPanel(page)).toHaveClass(/is-open/)
    await releaseReveal(page)
    await expect(menu(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(surfaceTreeTrigger(page, 'member')).toBeFocused()
    await expect(page.getByTestId('nav-sidebar')).toHaveClass(/is-open/)
    await expect(membersPanel(page)).not.toHaveClass(/is-open/)
  })
})