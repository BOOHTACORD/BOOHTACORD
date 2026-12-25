import { expect, test } from '@playwright/test'
import { focusInsideMenu, itemNamed, menu, menuEvents, openMenu, percentOutput, setupMenuTest, type MenuTestContext } from './participant_menu_support'

let context: MenuTestContext

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  context = await setupMenuTest(page)
})

test('arrows, Home and End move through the action menu items with wrap', async ({ page }) => {
  await openMenu(page)
  await expect(itemNamed(page, 'Открыть профиль')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(itemNamed(page, 'Написать сообщение')).toBeFocused()
  await page.keyboard.press('End')
  await expect(itemNamed(page, 'Отключить от голоса...')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(itemNamed(page, 'Открыть профиль')).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(itemNamed(page, 'Отключить от голоса...')).toBeFocused()
  await page.keyboard.press('Home')
  await expect(itemNamed(page, 'Открыть профиль')).toBeFocused()
})

test('Enter and Space natively activate the focused menu item', async ({ page }) => {
  await openMenu(page)
  await page.keyboard.press('Enter')
  await expect(menu(page)).toHaveCount(0)
  expect((await menuEvents(page)).map((event) => event.type)).toEqual(['open-profile'])
  await openMenu(page)
  await page.keyboard.press('Space')
  await expect(menu(page)).toHaveCount(0)
  expect((await menuEvents(page)).map((event) => event.type)).toEqual(['open-profile', 'open-profile'])
})

test('arrows over the slider only change its value and keep the surface open', async ({ page }) => {
  await openMenu(page)
  await page.getByRole('slider').focus()
  await page.keyboard.press('ArrowRight')
  await expect(percentOutput(page)).toHaveText('101%')
  await page.keyboard.press('ArrowLeft')
  await expect(percentOutput(page)).toHaveText('100%')
  await expect(menu(page)).toBeVisible()
  await expect(page.getByRole('slider')).toBeFocused()
  expect((await menuEvents(page)).map((event) => event.type)).toEqual(['set-volume', 'set-volume'])
})

test('Tab walks every group through mute and reset without closing the surface', async ({ page }) => {
  await openMenu(page)
  await page.keyboard.press('Tab')
  await expect(itemNamed(page, 'Написать сообщение')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(itemNamed(page, 'Смотреть экран')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('slider')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Приглушить для меня' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Сбросить 100%' })).toBeFocused()
  await expect(menu(page)).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(itemNamed(page, 'Отключить от голоса...')).toBeFocused()
  await expect(menu(page)).toBeVisible()
})

test('Shift+Tab walks back through the groups without closing the surface', async ({ page }) => {
  await openMenu(page)
  for (let step = 0; step < 6; step += 1) await page.keyboard.press('Tab')
  await expect(itemNamed(page, 'Отключить от голоса...')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(page.getByRole('button', { name: 'Сбросить 100%' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(page.getByRole('button', { name: 'Приглушить для меня' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(page.getByRole('slider')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(itemNamed(page, 'Смотреть экран')).toBeFocused()
  await expect(menu(page)).toBeVisible()
})

test('a boundary Tab closes the surface and hands focus to the normal outer target', async ({ page }) => {
  await openMenu(page)
  for (let step = 0; step < 7; step += 1) await page.keyboard.press('Tab')
  // The surface teleports beside the app root (packet-5 overlay correction: it must paint above the
  // drawer chrome, not inside the drawer's stacking context), so no page control follows it in tab
  // order anymore and the forward boundary hands focus to its own opener instead of the corner
  // control — still a normal outer target, and focus still never stays inside the closed surface.
  await expect(page.getByTestId('member-menu-trigger')).toBeFocused()
  await expect(menu(page)).toHaveCount(0)
  expect(await focusInsideMenu(page)).toBe(false)
  await openMenu(page)
  await page.keyboard.press('Shift+Tab')
  await expect(menu(page)).toHaveCount(0)
  expect(await focusInsideMenu(page)).toBe(false)
})

test('Escape closes the surface and returns focus to the initiator', async ({ page }) => {
  await openMenu(page, 'trigger')
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)
  await expect(page.getByTestId('member-menu-trigger')).toBeFocused()
  await openMenu(page, 'contextmenu')
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)
  await expect(page.getByTestId('member-row')).toBeFocused()
})

test('an outside click closes the surface without trapping focus', async ({ page }) => {
  await openMenu(page)
  await page.getByTestId('outside-control').click()
  await expect(menu(page)).toHaveCount(0)
  await expect(page.getByTestId('outside-control')).toBeFocused()
})