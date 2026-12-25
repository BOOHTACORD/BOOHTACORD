import { expect, test } from '@playwright/test'
import { commandSet, openSurfaceMenu, reloadParity, setMenuSlider, setupParityTest, SURFACES } from './parity_support'
import { changeSession, itemNamed, menu, removeParticipant, setRole, volumeEvents } from './roster_menu_support'
import { setAccountID } from './roster_watch_support'

// Issue #963 U09 B (Web packet 9) world-drift parity: the same drift must converge the same refusal
// or resolved set on every surface — one resolver, one authority, one boundary. A replaced session
// refuses the session-bound volume command at the drift fence before any owner runs; the self target
// never opens the menu; a live role change converges the open menu's set; and a target that left the
// room keeps the account-level identity commands while every session-bound command is refused — the
// account-level and session-level actions stay distinct on every surface.
const PROFILE = 'Открыть профиль'
const DM = 'Написать сообщение'
const WATCH = 'Смотреть экран'

test.describe('participant surface parity — world drift converges on every surface', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('a replaced session refuses the session-bound command on every surface before any owner runs', async ({ page }) => {
    await setupParityTest(page)
    for (const surface of SURFACES) {
      await reloadParity(page)
      await openSurfaceMenu(page, surface, 'member')
      await changeSession(page, 'qa-member', 'qa-session-member-2')
      await setMenuSlider(page, '135')
      await expect(page.getByRole('alert')).toContainText('Подключение участника изменилось')
      expect(await volumeEvents(page)).toHaveLength(0)
      await page.keyboard.press('Escape')
    }
  })

  test('the self target never opens the menu on any surface', async ({ page }) => {
    await setupParityTest(page)
    for (const surface of SURFACES) {
      await reloadParity(page)
      await setAccountID(page, 'qa-member')
      await openSurfaceMenu(page, surface, 'member')
      await expect(menu(page)).toHaveCount(0)
      expect(await volumeEvents(page)).toHaveLength(0)
    }
  })

  test('a live role change converges the open menu resolved set on every surface', async ({ page }) => {
    await setupParityTest(page)
    for (const surface of SURFACES) {
      await reloadParity(page)
      await openSurfaceMenu(page, surface, 'member')
      await expect(itemNamed(page, 'Отключить от голоса...')).toHaveCount(1)
      await setRole(page, 'MEMBER')
      expect(await commandSet(page)).toEqual({ items: [PROFILE, DM, WATCH], volume: true })
      await page.keyboard.press('Escape')
    }
  })

  test('a left target keeps the account-level commands and loses the session-bound ones', async ({ page }) => {
    await setupParityTest(page)
    for (const surface of SURFACES) {
      await reloadParity(page)
      await openSurfaceMenu(page, surface, 'member')
      await removeParticipant(page, 'qa-member')
      expect(await commandSet(page)).toEqual({ items: [PROFILE, DM], volume: false })
      await itemNamed(page, PROFILE).click()
      await expect(page.getByTestId('member-popover')).toBeVisible()
      await page.keyboard.press('Escape')
    }
  })
})