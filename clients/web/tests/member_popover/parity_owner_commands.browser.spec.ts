import { expect, test, type Page } from '@playwright/test'
import { commandSet, openSurfaceMenu, openSurfaceProfile, reloadParity, setMenuSlider, setupParityTest, SURFACES } from './parity_support'
import { itemNamed, menu, roster, rosterKickTarget, volumeEvents } from './roster_menu_support'
import { drawerOpen } from './voice_card_menu_support'

// A dispatch close keeps the drawer open (the surface session the kick feedback continues), and the
// open drawer's scrim owns the nav/main regions, so reaching another surface's trigger closes the
// drawer first — the real production path, never a bypass.
async function closeMembersDrawer(page: Page): Promise<void> {
  if (await drawerOpen(page)) await page.locator('.drawer-scrim').click()
}

// Issue #963 U09 B (Web packet 9) owner-command parity: the one existing owner serves every
// surface — volume from a single entry stays one percent and is visible immediately on the other
// surfaces through the roster row's guarded stamp, with exactly one admitted write and no duplicate;
// a held kick fences every other surface from a duplicate write; and the kick confirmation names the
// captured target while a cancel leaves the participant kickable through their own named confirmation.
const PROFILE = 'Открыть профиль'
const DM = 'Написать сообщение'
const WATCH = 'Смотреть экран'
const KICK = 'Отключить от голоса...'
const ADMIN_WITH_SOURCE = { items: [PROFILE, DM, WATCH, KICK], volume: true }

test.describe('participant surface parity — one owner serves every surface', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('volume from one entry stays one percent and is visible everywhere through the one owner', async ({ page }) => {
    await setupParityTest(page)
    for (const surface of SURFACES) {
      await reloadParity(page)
      await openSurfaceMenu(page, surface, 'member')
      await setMenuSlider(page, '135')
      expect(await volumeEvents(page)).toEqual([{ action: 'set', accountId: 'qa-member', volume: 135, admitted: true }])
      expect((await roster(page)).find((row) => row.accountId === 'qa-member')?.volume).toBe(135)
      if (surface !== 'viewer') {
        const cardVolume = await page.locator('.participant', { hasText: 'member' }).locator('.participant-volume input[type="range"]').evaluate((element) => (element as HTMLInputElement).value)
        expect(cardVolume, `the card slider on the ${surface} pass`).toBe('135')
      }
      await page.keyboard.press('Escape')
      await openSurfaceProfile(page, 'list', 'member')
      await expect(page.getByTestId('member-popover').locator('output')).toHaveText('135%')
    }
  })

  test('a held kick fences every other surface from a duplicate write', async ({ page }) => {
    const ctx = await setupParityTest(page)
    ctx.holdNextKick()
    await openSurfaceMenu(page, 'list', 'member')
    await itemNamed(page, KICK).click()
    await expect(page.getByTestId('roster-kick-feedback')).toBeVisible()
    await closeMembersDrawer(page)
    for (const surface of ['tree', 'card', 'viewer'] as const) {
      await openSurfaceMenu(page, surface, 'member')
      expect(await commandSet(page), `the ${surface} surface offers a duplicate kick`).toEqual({ items: [PROFILE, DM, WATCH], volume: true })
      await page.keyboard.press('Escape')
    }
    ctx.releaseKick()
    await expect.poll(ctx.kickPosts).toBe(1)
  })

  test('the kick confirmation names the captured target and the cancel keeps it kickable', async ({ page }) => {
    const ctx = await setupParityTest(page)
    ctx.acceptConfirmation(false)
    await openSurfaceMenu(page, 'card', 'member')
    await itemNamed(page, KICK).click()
    expect(ctx.confirmations()).toEqual(['Отключить участника member от голосового канала?'])
    expect(ctx.kickPosts()).toBe(0)
    await expect(page.getByTestId('roster-kick-feedback')).toHaveCount(0)
    await closeMembersDrawer(page)
    await openSurfaceMenu(page, 'card', 'member')
    expect(await commandSet(page)).toEqual(ADMIN_WITH_SOURCE)
    ctx.acceptConfirmation(true)
    await itemNamed(page, KICK).click()
    await expect.poll(ctx.kickPosts).toBe(1)
    await expect(page.getByTestId('roster-kick-feedback')).toBeVisible()
    await expect(rosterKickTarget(page)).toContainText('member')
  })
})