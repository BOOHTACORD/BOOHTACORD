import { expect, test } from '@playwright/test'
import { dmEvents, itemNamed, menu, openRosterProfile, percentOutput, popover, popoverTrigger, rosterVolume, setupProfileMenuTest, showGuildRoster, volumeEvents, warmMember } from './profile_menu_support'

// Issue #963 U09 B, Web packet 7: the open profile popover is the fourth entry surface of the
// accepted participant menu — its trailing trigger, contextmenu and keyboard anchors open the one
// shared menu for the very same confirmed person, the profile survives every menu interaction and
// a directory member outside the roster gets the social-only set with its real identity.
test.describe('profile entry — the open profile offers the accepted participant menu', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('the trailing trigger opens the shared menu for the same person and Escape returns to it', async ({ page }) => {
    await setupProfileMenuTest(page)
    await warmMember(page, 'qa-owner')
    await openRosterProfile(page, 'owner')
    await expect(popoverTrigger(page)).toBeVisible()
    await popoverTrigger(page).click()
    await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником owner')
    await expect(itemNamed(page, 'Открыть профиль')).toBeVisible()
    await expect(itemNamed(page, 'Написать сообщение')).toBeVisible()
    await expect(itemNamed(page, 'Отключить от голоса...')).toBeVisible()
    await expect(percentOutput(page)).toHaveText('100%')
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(popoverTrigger(page)).toBeFocused()
    await expect(popover(page)).toBeVisible()
  })

  test('menu volume keeps the open profile alive and moves one shared percent', async ({ page }) => {
    await setupProfileMenuTest(page)
    await warmMember(page, 'qa-owner')
    await openRosterProfile(page, 'owner')
    await popoverTrigger(page).click()
    await menu(page).getByRole('slider').focus()
    await page.keyboard.press('ArrowRight')
    await expect(percentOutput(page)).toHaveText('101%')
    await expect(popover(page)).toBeVisible()
    await expect(popover(page).getByRole('slider')).toHaveValue('101')
    expect((await rosterVolume(page)).find((entry) => entry.accountId === 'qa-owner')?.volume).toBe(101)
    expect((await volumeEvents(page)).map((event) => [event.action, event.volume, event.admitted])).toEqual([['set', 101, true]])
  })

  test('contextmenu and Shift+F10 on the profile open the same menu', async ({ page }) => {
    await setupProfileMenuTest(page)
    await openRosterProfile(page, 'owner')
    await popover(page).getByRole('heading', { name: 'owner', exact: true }).click({ button: 'right' })
    await expect(menu(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(popoverTrigger(page)).toBeFocused()
    await page.keyboard.press('Shift+F10')
    await expect(menu(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(popover(page)).toBeVisible()
  })

  test('the menu own profile entry leaves the open profile exactly intact', async ({ page }) => {
    await setupProfileMenuTest(page)
    await warmMember(page, 'qa-owner')
    await openRosterProfile(page, 'owner')
    await popoverTrigger(page).click()
    await itemNamed(page, 'Открыть профиль').click()
    await expect(menu(page)).toHaveCount(0)
    await expect(popoverTrigger(page)).toBeFocused()
    await expect(popover(page)).toBeVisible()
    await expect(popover(page).getByRole('heading', { name: 'owner', exact: true })).toBeVisible()
    await expect(popover(page).getByRole('slider')).toBeVisible()
  })

  test('a directory member outside the roster gets the social-only menu with its real identity', async ({ page }) => {
    await setupProfileMenuTest(page)
    await showGuildRoster(page)
    await openRosterProfile(page, 'directory')
    await popoverTrigger(page).click()
    await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником directory')
    await expect(itemNamed(page, 'Открыть профиль')).toBeVisible()
    await expect(itemNamed(page, 'Написать сообщение')).toBeVisible()
    await expect(page.getByRole('group', { name: 'Звук только для меня' })).toHaveCount(0)
    await expect(itemNamed(page, 'Отключить от голоса...')).toHaveCount(0)
    await expect(itemNamed(page, 'Смотреть экран')).toHaveCount(0)
    await itemNamed(page, 'Написать сообщение').click()
    expect(await dmEvents(page)).toEqual([{ type: 'dm', userID: 'qa-directory' }])
    await expect(popover(page)).toBeVisible()
  })

  test('the self profile carries no menu entry at all', async ({ page }) => {
    await setupProfileMenuTest(page)
    await showGuildRoster(page)
    await openRosterProfile(page, 'self')
    await expect(popoverTrigger(page)).toHaveCount(0)
    await popover(page).getByRole('heading', { name: 'self', exact: true }).click({ button: 'right' })
    await expect(menu(page)).toHaveCount(0)
  })

  test('the modal sheet keeps the profile open across the whole menu session', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await setupProfileMenuTest(page)
    await warmMember(page, 'qa-owner')
    await openRosterProfile(page, 'owner')
    await popoverTrigger(page).click()
    await expect(menu(page)).toBeVisible()
    await itemNamed(page, 'Написать сообщение').click()
    expect(await dmEvents(page)).toEqual([{ type: 'dm', userID: 'qa-owner' }])
    await expect(popover(page)).toBeVisible()
    await expect(page.getByTestId('members-panel')).toBeVisible()
  })
})