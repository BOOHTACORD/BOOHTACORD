import { expect, test } from '@playwright/test'
import { openSurfaceMenu, openSurfaceProfile, prepareSurface, reloadParity, setupParityTest, SURFACES, surfaceName, surfaceTrigger } from './parity_support'
import { itemNamed, menu } from './roster_menu_support'

// Issue #963 U09 B (Web packet 9) entry-and-focus parity: every surface's real entries — the right
// click, the Shift+F10 on the focused trigger and the trailing trigger press — open the one menu
// with the same stable focus contract: the first resolved command focused on opening, the last
// command at End and the first at Home, and Escape returning focus to the very element the entry
// used. The left click opens the profile everywhere and never the menu; the self and account-less
// rows carry no entry at all. No entry is proxied: each is an actual browser event on a real
// rendered element, and the focus target is read from the document, never copied from a fixture.
const FIRST = 'Открыть профиль'
const LAST = 'Отключить от голоса...'

test.describe('participant surface parity — every entry opens the one menu with stable focus', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  for (const surface of SURFACES) {
    test(`the ${surface} surface's contextmenu, Shift+F10 and trigger entries converge`, async ({ page }) => {
      await setupParityTest(page)
      for (const via of ['contextmenu', 'keyboard', 'trigger'] as const) {
        await reloadParity(page)
        await openSurfaceMenu(page, surface, 'member', via)
        await expect(menu(page)).toBeVisible()
        await expect(itemNamed(page, FIRST)).toBeFocused()
        await page.keyboard.press('End')
        await expect(itemNamed(page, LAST)).toBeFocused()
        await page.keyboard.press('Home')
        await expect(itemNamed(page, FIRST)).toBeFocused()
        await page.keyboard.press('Escape')
        await expect(menu(page)).toHaveCount(0)
        await expect(via === 'trigger' ? surfaceTrigger(page, surface, 'member') : surfaceName(page, surface, 'member')).toBeFocused()
      }
    })
  }

  test('the left click on every surface opens the profile, never the menu', async ({ page }) => {
    await setupParityTest(page)
    for (const surface of SURFACES) {
      await reloadParity(page)
      await openSurfaceProfile(page, surface, 'member')
      await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
      await expect(page.getByRole('heading', { name: 'member', exact: true })).toBeVisible()
      await expect(menu(page)).toHaveCount(0)
    }
  })

  test('the self and account-less rows carry no entry on any surface', async ({ page }) => {
    await setupParityTest(page)
    for (const surface of SURFACES) {
      await reloadParity(page)
      await prepareSurface(page, surface)
      await expect(surfaceTrigger(page, surface, 'member')).toHaveCount(1)
      await expect(surfaceTrigger(page, surface, 'other')).toHaveCount(1)
      await expect(surfaceTrigger(page, surface, 'гость')).toHaveCount(0)
      await expect(surfaceTrigger(page, surface, 'Вы')).toHaveCount(0)
      await expect(surfaceName(page, surface, 'гость')).toBeDisabled()
    }
  })
})