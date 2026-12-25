import { fileURLToPath } from 'node:url'
import { type Page, expect, test } from '@playwright/test'
// The very pure tap plan the native 390 touch leaf imports (import-free tools/qa leaf).
import { hitProofRecord, outsideTapPoint, rowCenterCovered } from '../../../../tools/qa/critical_client_acceptance/participant_menu_touch_geometry.mjs'
import { menu, rowButton, rowTrigger, setupRosterMenuTest } from './roster_menu_support'

// Issue #963 U09 B packet 17: the 393 real-stack touch leaf opens the participant menu from the
// member row's trigger and closes it with one genuine outside tap, after which the admin row's
// profile button keeps its own real profile action as a normal tap. The roster order varies between
// runs, so the open menu can cover that row's center — the 393 lifecycle observed exactly that
// failure (locator.tap timeout on the row directly below the member row) — and the browser's touch
// hit test does not agree with elementFromPoint near the menu's edge (a touch 5px from the menu
// targeted the menu while elementFromPoint said the row beneath). This spec reproduces the geometry
// on the real mounted roster at the real 390 touch context for both orderings and pins the leaf's
// strategy: the dismissal tap stays in the widest clear viewport band (proven by a real
// elementFromPoint read), and the row's own action then runs as a normal tap. The fixture shell has
// no drawer scrim, so the tap lands on the stage chrome; in the real 390 app the same tap lands on
// the modal drawer's scrim, which also closes the drawer — the leaf returns the roster through the
// standard header control before the row action.
const SHOTS = '../../../../.out/issue-963-packet-17/'

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

async function dismissAndOpenProfile(page: Page, target: string): Promise<{ centerCovered: boolean }> {
  const row = rowButton(page, target)
  const menuBox = (await menu(page).boundingBox())!
  const rowBox = (await row.boundingBox())!
  const viewport = page.viewportSize()!
  const tap = outsideTapPoint(menuBox, viewport)
  expect(tap, 'the open menu leaves no clear band for an honest outside tap').not.toBeNull()
  const hitOutsideMenu = await page.evaluate((point) => {
    const hit = document.elementFromPoint(point.x, point.y)
    const surface = document.querySelector('[data-testid="participant-menu"]')
    return hit !== null && (surface === null || !surface.contains(hit))
  }, tap!)
  const centerCovered = rowCenterCovered(rowBox, menuBox)
  console.log('participant-menu-touch-hit-proof ' + JSON.stringify(hitProofRecord({ centerCovered, hitOutsideMenu })))
  expect(hitOutsideMenu).toBe(true)
  await page.touchscreen.tap(tap!.x, tap!.y)
  await expect(menu(page)).toHaveCount(0)
  await row.tap()
  await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
  return { centerCovered }
}

test('the covered ordering reproduces the 393 failure geometry and the honest dismissal still works', async ({ page }) => {
  await setupRosterMenuTest(page)
  // The member row above the admin row: the menu opens downward onto it — the reproduced failure.
  await page.evaluate(() => (window as unknown as { __qaReorderParticipants?: (ids: string[]) => void }).__qaReorderParticipants?.(['qa-member', 'qa-owner']))
  await rowTrigger(page, 'member').tap()
  await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником member')
  const { centerCovered } = await dismissAndOpenProfile(page, 'owner')
  // The red-geometry pin: the row center sits under the open menu, so a default center tap could
  // only ever fail its hit test — the dismissal above is the leaf's honest outside-tap strategy.
  expect(centerCovered).toBe(true)
  await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'roster-touch-covered-ordering.png', import.meta.url)) })
  await page.keyboard.press('Escape')
})

test('the open ordering keeps the row action working with the menu clear of the row', async ({ page }) => {
  await setupRosterMenuTest(page)
  // The default order (admin row above the member row): the menu opens below the last row.
  await rowTrigger(page, 'member').tap()
  await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником member')
  await dismissAndOpenProfile(page, 'owner')
  await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'roster-touch-open-ordering.png', import.meta.url)) })
  await page.keyboard.press('Escape')
})