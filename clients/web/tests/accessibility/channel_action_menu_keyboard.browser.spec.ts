import { expect, test } from '@playwright/test'
import { menu, mountChannelMenuFixture, selects } from './channel_action_menu_fixture'

// Issue #948 with #955 U01/U09: the menu keeps one active item (roving tabindex),
// arrows/Home/End move it, Enter/Space run exactly one command, and Tab/Shift+Tab
// close the menu and continue the normal tab order from the trigger.
test('the open menu keeps one roving-tabindex active item and arrows move focus and tabindex together', async ({ page }) => {
  const mutations = await mountChannelMenuFixture(page)
  const row = page.locator('.channel-row').filter({ hasText: 'Чат команды' })
  await row.locator('.channel-button').press('Shift+F10')
  await expect(menu(page)).toBeVisible()
  await expect(menu(page).locator('[role="menuitem"][tabindex="0"]')).toHaveCount(1)
  await expect(menu(page).getByRole('menuitem', { name: 'Открыть канал' })).toHaveAttribute('tabindex', '0')
  await page.keyboard.press('ArrowDown')
  await expect(menu(page).getByRole('menuitem', { name: 'Добавить в избранное' })).toBeFocused()
  await expect(menu(page).getByRole('menuitem', { name: 'Добавить в избранное' })).toHaveAttribute('tabindex', '0')
  await expect(menu(page).locator('[role="menuitem"][tabindex="0"]')).toHaveCount(1)
  await page.keyboard.press('End')
  await expect(menu(page).getByRole('menuitem', { name: 'Архивировать канал...' })).toHaveAttribute('tabindex', '0')
  await page.keyboard.press('ArrowUp')
  await expect(menu(page).getByRole('menuitem', { name: 'Добавить в избранное' })).toHaveAttribute('tabindex', '0')
  await page.keyboard.press('Home')
  await expect(menu(page).getByRole('menuitem', { name: 'Открыть канал' })).toHaveAttribute('tabindex', '0')
  await page.keyboard.press('Escape')
  await expect(row.locator('.channel-button')).toBeFocused()
  expect(mutations()).toBe(0)
})

test('Enter and Space each run exactly one command and close the menu', async ({ page }) => {
  const mutations = await mountChannelMenuFixture(page)
  const voiceRow = page.locator('.channel-row').filter({ hasText: 'Голосовая комната' })
  await voiceRow.locator('.channel-button').press('Shift+F10')
  await menu(page).getByRole('menuitem', { name: 'Открыть канал' }).focus()
  await page.keyboard.press('Enter')
  await expect(menu(page)).toHaveCount(0)
  expect(await selects(page)).toEqual(['channel-1'])
  await voiceRow.locator('.channel-button').press('Shift+F10')
  await menu(page).getByRole('menuitem', { name: 'Добавить в избранное' }).focus()
  await page.keyboard.press('Space')
  await expect(menu(page)).toHaveCount(0)
  await expect(page.locator('.channel-favorite-row').filter({ hasText: 'Голосовая комната' })).toBeVisible()
  expect(await selects(page)).toEqual(['channel-1'])
  expect(mutations()).toBe(0)
})

test('Tab and Shift+Tab close the menu and continue the tab order from the trigger', async ({ page }) => {
  const mutations = await mountChannelMenuFixture(page)
  const textRow = page.locator('.channel-row').filter({ hasText: 'Чат команды' })
  const voiceRow = page.locator('.channel-row').filter({ hasText: 'Голосовая комната' })
  const trigger = textRow.getByRole('button', { name: 'Действия с каналом Чат команды' })
  await trigger.click()
  await expect(menu(page)).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(menu(page)).toHaveCount(0)
  await expect(voiceRow.locator('.channel-button')).toBeFocused()
  await trigger.click()
  await expect(menu(page)).toBeVisible()
  await page.keyboard.press('Shift+Tab')
  await expect(menu(page)).toHaveCount(0)
  await expect(textRow.locator('.channel-favorite-toggle')).toBeFocused()
  expect(mutations()).toBe(0)
})

test('Tab from the final row trigger skips popup items and negative-tabindex controls', async ({ page }) => {
  await mountChannelMenuFixture(page)
  await page.evaluate(() => {
    for (const [id, tabIndex] of [['qa-outside-skip', -1], ['qa-outside-next', 0]] as const) {
      const button = document.createElement('button')
      button.id = id
      button.textContent = id
      button.tabIndex = tabIndex
      document.body.append(button)
    }
  })
  const trigger = page.locator('.channel-row').last().locator('.channel-actions-button')
  await trigger.click()
  await expect(menu(page)).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(menu(page)).toHaveCount(0)
  await expect(page.locator('#qa-outside-next')).toBeFocused()
})

test('an immediate keyboard open after a focus scroll survives the queued scroll event; a real scroll dismisses', async ({ page }) => {
  await mountChannelMenuFixture(page, 14)
  const trigger = page.locator('.channel-row').first().locator('.channel-button')
  // Focus scrolls the bounded mount; the focus keydown runs in the same task, so the
  // queued scroll event can only be delivered after the menu opened.
  await page.evaluate(() => {
    const mount = document.getElementById('mount')!
    mount.scrollTop = mount.scrollHeight
    const button = document.querySelector<HTMLElement>('.channel-row .channel-button')!
    button.focus()
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true }))
  })
  await expect(menu(page)).toBeVisible()
  await page.evaluate(() => { const mount = document.getElementById('mount')!; mount.scrollTop += 40 })
  await expect(menu(page)).toHaveCount(0)
  await expect(trigger).toBeFocused()
})