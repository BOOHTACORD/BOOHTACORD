import { expect, test } from '@playwright/test'
import { dmEvents, itemNamed, menu, openRosterMenu, percentOutput, roster, rowButton, setRole, setupRosterMenuTest, volumeEvents, warmMember } from './roster_menu_support'

test.describe('voice roster participant menu — commands, identity and volume', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('the menu shows only the applicable commands and keeps the screen command honest', async ({ page }) => {
    await setupRosterMenuTest(page)
    await openRosterMenu(page, 'member')
    await expect(itemNamed(page, 'Открыть профиль')).toBeVisible()
    await expect(itemNamed(page, 'Отключить от голоса...')).toBeVisible()
    await expect(itemNamed(page, 'Смотреть экран')).toHaveCount(0)
    await expect(percentOutput(page)).toHaveText('100%')
    await page.keyboard.press('Escape')
    await setRole(page, 'MEMBER')
    await openRosterMenu(page, 'member')
    await expect(itemNamed(page, 'Отключить от голоса...')).toHaveCount(0)
    await expect(itemNamed(page, 'Открыть профиль')).toBeVisible()
    await expect(percentOutput(page)).toHaveText('100%')
  })

  test('a propagated role change withdraws the kick from the open menu but keeps the other commands', async ({ page }) => {
    const context = await setupRosterMenuTest(page)
    await warmMember(page, 'qa-member')
    await openRosterMenu(page, 'member')
    await expect(itemNamed(page, 'Отключить от голоса...')).toBeVisible()
    await setRole(page, 'MEMBER')
    await expect(itemNamed(page, 'Отключить от голоса...')).toHaveCount(0)
    await expect(menu(page)).toBeVisible()
    await itemNamed(page, 'Открыть профиль').click()
    await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
    expect(context.kickPosts()).toBe(0)
    expect(context.confirmations()).toHaveLength(0)
  })

  test('the DM command needs the verified profile identity and navigates only after it', async ({ page }) => {
    await setupRosterMenuTest(page)
    await warmMember(page, 'qa-member')
    await openRosterMenu(page, 'member')
    await expect(itemNamed(page, 'Написать сообщение')).toBeVisible()
    await itemNamed(page, 'Написать сообщение').click()
    expect(await dmEvents(page)).toEqual([{ type: 'dm', userID: 'qa-member' }])
  })

  test('an unverified identity hides the DM and a late verification refuses the stale command', async ({ page }) => {
    await setupRosterMenuTest(page, { profile: 'missing' })
    await openRosterMenu(page, 'member')
    await expect(itemNamed(page, 'Написать сообщение')).toHaveCount(0)
    await itemNamed(page, 'Открыть профиль').click()
    await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
  })

  test('a profile verification landing after the opening refuses the DM until the menu is reopened', async ({ page }) => {
    await setupRosterMenuTest(page)
    let release!: () => void
    const held = new Promise<void>((resolve) => { release = resolve })
    await page.route('**/members/qa-member', async (route) => {
      await held
      await route.fulfill({ json: { user_id: 'qa-member', login: 'member', display_name: 'member', role: 'MEMBER', presence: 'online' } })
    })
    await openRosterMenu(page, 'member')
    await expect(itemNamed(page, 'Написать сообщение')).toHaveCount(0)
    release()
    await expect(itemNamed(page, 'Написать сообщение')).toBeVisible()
    await itemNamed(page, 'Написать сообщение').click()
    await expect(page.getByRole('alert')).toContainText('не подтверждён')
    expect(await dmEvents(page)).toHaveLength(0)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await openRosterMenu(page, 'member')
    await itemNamed(page, 'Написать сообщение').click()
    expect(await dmEvents(page)).toEqual([{ type: 'dm', userID: 'qa-member' }])
  })

  test('the local volume moves through one value from both the menu and the profile surfaces', async ({ page }) => {
    await setupRosterMenuTest(page)
    await warmMember(page, 'qa-member')
    await openRosterMenu(page, 'member')
    await menu(page).getByRole('slider').focus()
    await page.keyboard.press('ArrowRight')
    await expect(percentOutput(page)).toHaveText('101%')
    await expect(menu(page)).toBeVisible()
    expect((await volumeEvents(page)).map((event) => [event.action, event.volume, event.admitted])).toEqual([['set', 101, true]])
    expect((await roster(page)).find((entry) => entry.accountId === 'qa-member')?.volume).toBe(101)
    await page.keyboard.press('Escape')
    await rowButton(page, 'member').click()
    const popoverSlider = page.getByTestId('member-popover').getByRole('slider')
    await expect(popoverSlider).toHaveValue('101')
    await popoverSlider.focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByTestId('member-popover').locator('output')).toHaveText('102%')
    await page.keyboard.press('Escape')
    await openRosterMenu(page, 'member')
    await expect(percentOutput(page)).toHaveText('102%')
  })
})