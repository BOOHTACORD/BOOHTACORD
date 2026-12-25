import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { itemNamed, menu, openRosterMenu, rowButton, rowTrigger, setupRosterMenuTest, warmMember } from './roster_menu_support'

const SHOTS = '../../../../.out/issue-963-packet-3-voice-roster/'

test.describe('voice roster participant menu — opening entries and focus', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('the left click still opens the real profile and the trigger reveals on hover and focus', async ({ page }) => {
    await setupRosterMenuTest(page)
    const trigger = rowTrigger(page, 'owner')
    await expect(trigger).toHaveCSS('opacity', '0')
    await rowButton(page, 'owner').hover()
    await expect(trigger).toHaveCSS('opacity', '1')
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'roster-hover-trigger.png', import.meta.url)) })
    await page.mouse.move(8, 8)
    await rowButton(page, 'owner').focus()
    await expect(trigger).toHaveCSS('opacity', '1')
    await rowButton(page, 'owner').click()
    await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'owner', exact: true })).toBeVisible()
    await expect(page.getByTestId('member-popover')).toHaveCount(1)
  })

  test('right click opens the menu for the same row without opening the profile', async ({ page }) => {
    await setupRosterMenuTest(page)
    await openRosterMenu(page, 'member', 'contextmenu')
    await expect(menu(page)).toBeVisible()
    await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником member')
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'roster-menu-open.png', import.meta.url)) })
  })

  test('the trailing trigger opens the menu without activating the row and returns focus on Escape', async ({ page }) => {
    await setupRosterMenuTest(page)
    await openRosterMenu(page, 'member')
    await expect(menu(page)).toBeVisible()
    await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником member')
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(rowTrigger(page, 'member')).toBeFocused()
  })

  test('Shift+F10 opens the menu for the focused row and Escape returns focus to it', async ({ page }) => {
    await setupRosterMenuTest(page)
    await openRosterMenu(page, 'owner', 'keyboard')
    await expect(menu(page)).toBeVisible()
    await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником owner')
    await expect(itemNamed(page, 'Открыть профиль')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(rowButton(page, 'owner')).toBeFocused()
  })

  test('the ContextMenu key opens the menu for the focused row and Escape returns focus to it', async ({ page }) => {
    await setupRosterMenuTest(page)
    await rowButton(page, 'member').focus()
    await page.keyboard.press('ContextMenu')
    await expect(menu(page)).toBeVisible()
    await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником member')
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(rowButton(page, 'member')).toBeFocused()
  })

  test('the self row never offers the participant menu', async ({ page }) => {
    await setupRosterMenuTest(page)
    await expect(page.getByTestId('member-menu-trigger')).toHaveCount(2)
    await page.locator('.member-self').click({ button: 'right' })
    await expect(menu(page)).toHaveCount(0)
  })

  test('the boundary Tab hands focus out of the menu without trapping or leaving stale controls', async ({ page }) => {
    await setupRosterMenuTest(page)
    await warmMember(page, 'qa-member')
    await openRosterMenu(page, 'owner', 'keyboard')
    await expect(itemNamed(page, 'Открыть профиль')).toBeFocused()
    await page.keyboard.press('End')
    await expect(itemNamed(page, 'Отключить от голоса...')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(menu(page)).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="participant-menu"]')))).toBe(false)
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
  })
})

test.describe('voice roster participant menu — touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('the trigger stays visible for touch, tap opens the menu and an outside tap closes it', async ({ page }) => {
    await setupRosterMenuTest(page)
    const trigger = rowTrigger(page, 'member')
    await expect(trigger).toBeVisible()
    await expect(trigger).toHaveCSS('opacity', '1')
    await trigger.tap()
    await expect(menu(page)).toBeVisible()
    await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником member')
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'roster-touch-390.png', import.meta.url)) })
    await page.getByTestId('outside-control').tap()
    await expect(menu(page)).toHaveCount(0)
  })
})