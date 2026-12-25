import { expect, test } from '@playwright/test'
import { type Page, type Route } from '@playwright/test'
import { changeSession, dmEvents, itemNamed, menu, percentOutput, roster, setRole, volumeEvents, warmMember } from './roster_menu_support'
import { setAccountID, setCards, switchRoom, watchEvents } from './roster_watch_support'

// The one hand-off the existing screen owner records: the source id plus the real media element
// tags bound when the viewer selected the stream — the original preview, not a copy.
const WATCHED = { id: 'qa-member:screen', video: 'VIDEO', audio: 'AUDIO' }

async function setupTreeCommandsTest(page: Page): Promise<void> {
  await page.route('**/members/qa-*', async (route: Route) => { const name = route.request().url().split('/qa-')[1]; await route.fulfill({ json: { user_id: `qa-${name}`, login: name, display_name: name, role: 'MEMBER', presence: 'online' } }) })
  await page.goto('/tests/member_popover/voice_tree_drawer_fixture.html')
  await warmMember(page, 'qa-member')
}
const treeTrigger = (page: Page, name: string) => page.locator('.sidebar').getByRole('button', { name: `Действия участника ${name}`, exact: true })
/** Opens the tree menu through the real drawer chain, exactly the roster trigger reaches it. */
async function openTreeMenu(page: Page): Promise<void> {
  await treeTrigger(page, 'member').click()
  await expect(menu(page)).toBeVisible()
}
const moveVolume = async (page: Page): Promise<void> => { await menu(page).getByRole('slider').focus(); await page.keyboard.press('ArrowRight') }

test.describe('voice tree menu — commands reach the same owners, drift refused at dispatch', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('the tree volume command moves one value through the owner and the card reflects it', async ({ page }) => {
    await setupTreeCommandsTest(page)
    await openTreeMenu(page)
    await expect(percentOutput(page)).toHaveText('100%')
    await moveVolume(page)
    await expect(percentOutput(page)).toHaveText('101%')
    await expect(menu(page)).toBeVisible()
    expect((await volumeEvents(page)).map((event) => [event.action, event.volume, event.admitted])).toEqual([['set', 101, true]])
    expect((await roster(page)).find((entry) => entry.accountId === 'qa-member')?.volume).toBe(101)
  })

  test('the tree watch command reaches the screen owner with the original preview media refs', async ({ page }) => {
    await setupTreeCommandsTest(page)
    await openTreeMenu(page)
    await itemNamed(page, 'Смотреть экран').click()
    await expect(menu(page)).toHaveCount(0)
    expect(await watchEvents(page)).toEqual([WATCHED])
  })

  test('the tree profile and DM commands reach the identity and DM owners', async ({ page }) => {
    await setupTreeCommandsTest(page)
    await openTreeMenu(page)
    await itemNamed(page, 'Открыть профиль').click()
    await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'member', exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    await openTreeMenu(page)
    await itemNamed(page, 'Написать сообщение').click()
    expect(await dmEvents(page)).toEqual([{ type: 'dm', userID: 'qa-member' }])
  })

  test('refuses a changed actor at dispatch and reaches no owner', async ({ page }) => {
    await setupTreeCommandsTest(page)
    await openTreeMenu(page)
    await setAccountID(page, 'qa-other-self')
    await itemNamed(page, 'Смотреть экран').click()
    await expect(page.getByRole('alert')).toContainText('Учётная запись изменилась')
    expect(await watchEvents(page)).toHaveLength(0)
  })

  test('refuses a stale session for volume and watch at dispatch', async ({ page }) => {
    await setupTreeCommandsTest(page)
    await openTreeMenu(page)
    await changeSession(page, 'qa-member', 'qa-session-member-2')
    await moveVolume(page)
    await expect(page.getByRole('alert')).toContainText('Подключение участника изменилось')
    expect(await volumeEvents(page)).toHaveLength(0)
    expect((await roster(page)).find((entry) => entry.accountId === 'qa-member')?.volume).toBe(100)
    await itemNamed(page, 'Смотреть экран').click()
    await expect(menu(page)).toHaveCount(0)
    expect(await watchEvents(page)).toHaveLength(0)
  })

  test('refuses a switched room at dispatch and follows the room change afterwards', async ({ page }) => {
    await setupTreeCommandsTest(page)
    await openTreeMenu(page)
    await switchRoom(page, 'qa-voice-2', 'Канал №2')
    await itemNamed(page, 'Смотреть экран').click()
    await expect(menu(page)).toHaveCount(0)
    expect(await watchEvents(page)).toHaveLength(0)
    // The refused command leaves the members drawer session open, and the modal scrim covers the
    // tree by contract; Escape closes the drawer so the tree entry is reachable again.
    await page.keyboard.press('Escape')
    // The tree follows the real room change: the reopened menu carries the new room and the
    // volume command reaches the owner again through the very same admission rule.
    await openTreeMenu(page)
    await moveVolume(page)
    expect((await volumeEvents(page)).map((event) => [event.action, event.volume, event.admitted])).toEqual([['set', 101, true]])
  })

  test('unavailable commands stay absent for the tree entry exactly as for the roster', async ({ page }) => {
    await setupTreeCommandsTest(page)
    await setCards(page, [])
    await openTreeMenu(page)
    await expect(itemNamed(page, 'Смотреть экран')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await setRole(page, 'MEMBER')
    await openTreeMenu(page)
    await expect(itemNamed(page, 'Отключить от голоса...')).toHaveCount(0)
    await expect(itemNamed(page, 'Открыть профиль')).toBeVisible()
  })
})