import { type Page, expect, test } from '@playwright/test'
import { drawerScrim, membersPanel, openPanelView, selectDirectMessageView, setupTreeSurfaceTest, surfaceView } from './voice_tree_surface_probe'

// Overlay-admission guard leaf (issue #963 U09 B review): the departed-row race — the roster update
// and the click land in one task, before the re-render removes the row, so the row is still on
// screen while the live volume roster no longer carries the target. The entry must refuse before
// any side effect: the temporary presentation is never activated for an absent target, so no empty
// panel, scrim, inert session or mount can be stranded in a direct message or a settings view, and
// the view, its draft and its selection survive untouched.

/** Removes the participant from the live roster and clicks the tree entry in the SAME task, before
 * Vue flushes the re-render: the row is still rendered while the bridge's roster lookup must fail.
 * Resolves whether the entry button was really on screen when clicked — the race is real. */
const removeThenClick = (page: Page, accountId: string, ariaLabel: string): Promise<boolean> => page.evaluate(({ id, label }) => {
  const hooks = window as unknown as { __qaRemoveParticipant?: (accountId: string) => void }
  hooks.__qaRemoveParticipant?.(id)
  const button = document.querySelector<HTMLButtonElement>(`.sidebar button[aria-label="${label}"]`)
  button?.click()
  return button !== null
}, { id: accountId, label: ariaLabel })

test.describe('tree participant surface — absent-target guard', () => {
  test('DM wide: a menu entry on a row whose target left the roster strands no temporary surface', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await setupTreeSurfaceTest(page)
    await selectDirectMessageView(page)
    expect(await removeThenClick(page, 'qa-member', 'Действия участника member'), 'the row was still on screen when clicked').toBe(true)
    await expect(membersPanel(page)).toHaveCount(0)
    await expect(page.getByTestId('app-shell')).not.toHaveClass(/surface-stage/)
    await expect(drawerScrim(page)).toHaveCount(0)
    expect(await surfaceView(page)).toEqual({ dm: true, panel: 'none' })
  })

  test('settings panel wide: a profile entry on a row whose target left the roster keeps the view and the draft', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await setupTreeSurfaceTest(page)
    await openPanelView(page, 'profile')
    await page.getByTestId('profile-draft').fill('Несохранённое имя')
    expect(await removeThenClick(page, 'qa-member', 'Профиль: member'), 'the row was still on screen when clicked').toBe(true)
    await expect(membersPanel(page)).toHaveCount(0)
    await expect(page.getByTestId('app-shell')).not.toHaveClass(/surface-stage/)
    await expect(page.getByTestId('profile-panel-stand-in')).toBeVisible()
    await expect(page.getByTestId('profile-draft')).toHaveValue('Несохранённое имя')
    expect(await surfaceView(page)).toEqual({ dm: false, panel: 'profile' })
  })
})