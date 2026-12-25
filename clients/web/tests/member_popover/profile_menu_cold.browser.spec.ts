import { expect, test } from '@playwright/test'
import { dmEvents, holdDirectoryMember, itemNamed, menu, openRosterProfile, percentOutput, popover, popoverTrigger, rosterVolume, setupProfileMenuTest, switchActor, verificationNote, volumeEvents } from './profile_menu_support'

// Issue #963 U09 B, Web profile boundary follow-up: the cold-directory handshake leaf of the
// profile entry surface, split from profile_menu.browser.spec.ts by responsibility — the accepted
// entry-surface cases stay there and share the same profile_menu_support fixtures. The first
// opening after a cold directory load: the fresh profile popover carries its own profile request,
// so the directory owner is cold when the menu opens — the roster composition's lookup lands after
// the opening and the menu must wait in an honest pending state, then be fully ready, never dead
// controls and never a navigation or disablement caused by the timing.
test.describe('profile entry — the cold-directory handshake', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('a menu opened before the directory settles waits pending, then volume and DM are ready', async ({ page }) => {
    await setupProfileMenuTest(page)
    await holdDirectoryMember(page, 'qa-owner')
    await openRosterProfile(page, 'owner')
    await popoverTrigger(page).click()
    await expect(menu(page)).toBeVisible()
    await expect(verificationNote(page)).toContainText('Подтверждаем участника…')
    await expect(itemNamed(page, 'Написать сообщение')).toHaveCount(0)
    await expect(page.getByRole('group', { name: 'Звук только для меня' })).toBeVisible()
    // The directory owner's lookup settles after the opening: the menu becomes ready, not dead.
    await expect(itemNamed(page, 'Написать сообщение')).toBeVisible()
    await expect(verificationNote(page)).toHaveCount(0)
    await menu(page).getByRole('slider').focus()
    await page.keyboard.press('ArrowRight')
    await expect(percentOutput(page)).toHaveText('101%')
    expect((await rosterVolume(page)).find((entry) => entry.accountId === 'qa-owner')?.volume).toBe(101)
    expect((await volumeEvents(page)).map((event) => [event.action, event.volume, event.admitted])).toEqual([['set', 101, true]])
    await itemNamed(page, 'Написать сообщение').click()
    expect(await dmEvents(page)).toEqual([{ type: 'dm', userID: 'qa-owner' }])
    await expect(menu(page)).toHaveCount(0)
    await expect(popover(page)).toBeVisible()
    await expect(popoverTrigger(page)).toBeFocused()
  })

  test('the profile command dispatched after the settle leaves the open profile exactly intact', async ({ page }) => {
    await setupProfileMenuTest(page)
    await holdDirectoryMember(page, 'qa-owner')
    await openRosterProfile(page, 'owner')
    await popoverTrigger(page).click()
    await expect(itemNamed(page, 'Написать сообщение')).toBeVisible()
    await itemNamed(page, 'Открыть профиль').click()
    await expect(menu(page)).toHaveCount(0)
    await expect(popover(page)).toBeVisible()
    await expect(popoverTrigger(page)).toBeFocused()
    await expect(popover(page).getByRole('heading', { name: 'owner', exact: true })).toBeVisible()
    await expect(popover(page).getByRole('slider')).toBeVisible()
  })

  test('an actor switch after the settle still fences the cold-opened menu', async ({ page }) => {
    await setupProfileMenuTest(page)
    await holdDirectoryMember(page, 'qa-owner')
    await openRosterProfile(page, 'owner')
    await popoverTrigger(page).click()
    await expect(itemNamed(page, 'Написать сообщение')).toBeVisible()
    await switchActor(page, 'qa-other')
    await itemNamed(page, 'Открыть профиль').click()
    await expect(page.getByRole('alert')).toContainText('Учётная запись изменилась')
    await expect(menu(page)).toBeVisible()
    expect(await dmEvents(page)).toHaveLength(0)
    await expect(popover(page)).toBeVisible()
  })
})