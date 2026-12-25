import { expect, test } from '@playwright/test'
import { itemNamed, menu, openRosterMenu } from './roster_menu_support'
import { replaceSessionReusingSource, setAccountID, setCards, setupRosterWatchTest, switchRoom, watchEvents } from './roster_watch_support'

// World-drift refusals of the roster watch command (issue #963 U09 B packet 4), split from
// roster_watch.browser.spec.ts for the 120-line bound: a menu held open while the source set, the
// row's session (even under a reused source id), the room or the actor moved refuses the dispatch
// and reaches no owner. Every case and assertion is unchanged.
const REMOTE_CARD = { accountId: 'qa-member', hasAudio: true, id: 'qa-member:screen', participantId: 'qa-session-member', participantName: 'member' }

test.describe('voice roster menu — watch screen world drift while the menu is open', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('refuses a replaced source set while the menu is open', async ({ page }) => {
    await setupRosterWatchTest(page)
    await openRosterMenu(page, 'member')
    await setCards(page, [{ ...REMOTE_CARD, id: 'qa-member:screen-2' }])
    await itemNamed(page, 'Смотреть экран').click()
    await expect(page.getByRole('alert')).toContainText('Источник экрана изменился')
    expect(await watchEvents(page)).toHaveLength(0)
  })

  test('refuses a switched session even when the publication reused the source id', async ({ page }) => {
    await setupRosterWatchTest(page)
    await openRosterMenu(page, 'member')
    await replaceSessionReusingSource(page, 'qa-member', 'qa-session-member-2')
    await itemNamed(page, 'Смотреть экран').click()
    await expect(menu(page)).toHaveCount(0)
    expect(await watchEvents(page)).toHaveLength(0)
  })

  test('refuses a switched room while the menu is open', async ({ page }) => {
    await setupRosterWatchTest(page)
    await openRosterMenu(page, 'member')
    await switchRoom(page, 'qa-voice-2', 'Канал №2')
    await itemNamed(page, 'Смотреть экран').click()
    await expect(menu(page)).toHaveCount(0)
    expect(await watchEvents(page)).toHaveLength(0)
  })

  test('refuses an actor switch while the menu is open', async ({ page }) => {
    await setupRosterWatchTest(page)
    await openRosterMenu(page, 'member')
    await setAccountID(page, 'qa-other-self')
    await itemNamed(page, 'Смотреть экран').click()
    await expect(page.getByRole('alert')).toContainText('Учётная запись изменилась')
    expect(await watchEvents(page)).toHaveLength(0)
  })
})