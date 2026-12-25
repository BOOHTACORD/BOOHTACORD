import { expect, test } from '@playwright/test'
import { commandSet, openMembersDrawer, openSurfaceMenu, reloadParity, setupParityTest, SURFACES, surfaceName } from './parity_support'
import { menu, setRole } from './roster_menu_support'
import { setCards } from './roster_watch_support'

// Issue #963 U09 B (Web packet 9) parity matrix: the same participant across all four accepted
// surfaces — the voice tree, the members list, the participant card and the viewer strip — must
// converge to one exactly identical resolved command set through the one production resolver and
// the one shared surface boundary. Every iteration reloads the fixture, so each surface is measured
// on the same fresh world state; the world knobs (role, source set) are the only difference. The
// account-level identity commands and the session-bound commands stay distinct in every world.
const PROFILE = 'Открыть профиль'
const DM = 'Написать сообщение'
const WATCH = 'Смотреть экран'
const KICK = 'Отключить от голоса...'
// The owner's card set without the target's source: the viewer owner stays mounted (the other
// account's screen keeps it ready), so only the watchable source is absent — never the owner.
const OTHER_CARD = { accountId: 'qa-other', hasAudio: false, id: 'qa-other:screen', participantId: 'qa-session-other', participantName: 'other' }

function expectedSet(role: 'MEMBER' | 'ADMINISTRATOR', source: boolean): { items: string[]; volume: boolean } {
  return { items: [PROFILE, DM, ...(source ? [WATCH] : []), ...(role === 'ADMINISTRATOR' ? [KICK] : [])], volume: true }
}

test.describe('participant surface parity — the resolved command set converges across all four surfaces', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  for (const world of [
    { role: 'ADMINISTRATOR', source: true },
    { role: 'ADMINISTRATOR', source: false },
    { role: 'MEMBER', source: true },
    { role: 'MEMBER', source: false },
  ] as const) {
    test(`one ${world.role === 'ADMINISTRATOR' ? 'admin' : 'member'} command set with ${world.source ? 'a' : 'no'} watchable source on every surface`, async ({ page }) => {
      await setupParityTest(page)
      const want = expectedSet(world.role, world.source)
      for (const surface of SURFACES) {
        await reloadParity(page)
        if (world.role === 'MEMBER') await setRole(page, 'MEMBER')
        if (!world.source) await setCards(page, [OTHER_CARD])
        const screenId = world.source ? 'qa-member:screen' : 'qa-other:screen'
        await openSurfaceMenu(page, surface, 'member', 'trigger', screenId)
        await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником member')
        expect(await commandSet(page), `the ${surface} surface diverges`).toEqual(want)
      }
    })
  }

  test('the already-open profile offers the same resolved set through its visible menu entry', async ({ page }) => {
    await setupParityTest(page)
    await openMembersDrawer(page)
    await surfaceName(page, 'list', 'member').click()
    await expect(page.getByTestId('member-popover')).toBeVisible()
    await page.getByTestId('member-popover-menu-trigger').click()
    expect(await commandSet(page)).toEqual(expectedSet('ADMINISTRATOR', true))
  })
})