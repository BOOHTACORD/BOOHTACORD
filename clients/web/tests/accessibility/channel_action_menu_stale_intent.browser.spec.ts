import { expect, test, type Page } from '@playwright/test'
import { menu, mountChannelMenuFixture, selects, type QaWindow } from './channel_action_menu_fixture'

// Issue #948: on account change, revision change, target removal or permission
// withdrawal the old menu must never execute a command for the new state, even
// when the same channel ID survives in the new state.
const rowFor = (page: Page, name: string) => page.locator('.channel-row').filter({ hasText: name })

test('a menu opened on an older revision is invalidated even when the same channel ID survives', async ({ page }) => {
  const mutations = await mountChannelMenuFixture(page)
  const row = rowFor(page, 'Чат команды')
  const trigger = row.getByRole('button', { name: 'Действия с каналом Чат команды' })
  await trigger.click()
  await expect(menu(page).getByRole('menuitem', { name: 'Архивировать канал...' })).toBeVisible()
  await page.evaluate(() => (window as QaWindow).__qaState!.bumpRevision())
  await expect(menu(page)).toHaveCount(0)
  await expect(trigger).toBeFocused()
  expect(await page.getByRole('dialog').count()).toBe(0)
  expect(mutations()).toBe(0)
})

test('an account switch invalidates the open menu for the same channel ID', async ({ page }) => {
  const mutations = await mountChannelMenuFixture(page)
  const row = rowFor(page, 'Голосовая комната')
  const trigger = row.getByRole('button', { name: 'Действия с каналом Голосовая комната' })
  await trigger.click()
  await expect(menu(page).getByRole('menuitem', { name: 'Закрыть голосовой канал...' })).toBeVisible()
  await page.evaluate(() => (window as QaWindow).__qaState!.setAccount('qa-channel-menu-2'))
  await expect(menu(page)).toHaveCount(0)
  expect(await page.getByRole('dialog').count()).toBe(0)
  expect(mutations()).toBe(0)
})

test('revoking delete permission while the menu is open removes the destructive item and blocks it', async ({ page }) => {
  const mutations = await mountChannelMenuFixture(page)
  const row = rowFor(page, 'Чат команды')
  await row.locator('.channel-button').press('Shift+F10')
  await expect(menu(page).getByRole('menuitem')).toHaveText(['Открыть канал', 'Добавить в избранное', 'Архивировать канал...'])
  await page.evaluate(() => (window as QaWindow).__qaState!.revokeTextDelete())
  await expect(menu(page).getByRole('menuitem')).toHaveText(['Открыть канал', 'Добавить в избранное'])
  expect(await page.getByRole('dialog').count()).toBe(0)
  // The harmless command still executes for the current state after the revocation.
  await menu(page).getByRole('menuitem', { name: 'Добавить в избранное' }).click()
  await expect(page.locator('.channel-favorite-row').filter({ hasText: 'Чат команды' })).toBeVisible()
  expect(await selects(page)).toEqual([])
  expect(mutations()).toBe(0)
})

test('withdrawing delete permission while the destructive item is focused keeps one safe active item', async ({ page }) => {
  const mutations = await mountChannelMenuFixture(page)
  const trigger = page.locator('.channel-row').first().locator('.channel-button')
  await trigger.press('Shift+F10')
  await page.keyboard.press('End')
  await expect(menu(page).getByRole('menuitem', { name: 'Архивировать канал...' })).toBeFocused()
  await page.evaluate(() => (window as QaWindow).__qaState!.revokeTextDelete())
  await expect(menu(page).getByRole('menuitem', { name: 'Архивировать канал...' })).toHaveCount(0)
  await expect(menu(page).locator('[role="menuitem"][tabindex="0"]')).toHaveCount(1)
  await expect.poll(async () => {
    if (await menu(page).count()) {
      return await menu(page).locator('[role="menuitem"][tabindex="0"]').evaluate(el => document.activeElement === el)
    }
    return await trigger.evaluate(el => document.activeElement === el)
  }).toBe(true)
  expect(mutations()).toBe(0)
})

test('a target removed while the menu is open dispatches nothing', async ({ page }) => {
  const mutations = await mountChannelMenuFixture(page)
  const voiceRow = rowFor(page, 'Голосовая комната')
  await voiceRow.locator('.channel-button').press('Shift+F10')
  await expect(menu(page).getByRole('menuitem', { name: 'Закрыть голосовой канал...' })).toBeVisible()
  const before = mutations()
  await page.evaluate(() => (window as QaWindow).__qaState!.removeVoice())
  await menu(page).getByRole('menuitem', { name: 'Закрыть голосовой канал...' }).click()
  await expect(menu(page)).toHaveCount(0)
  expect(await page.getByRole('dialog').count()).toBe(0)
  expect(mutations()).toBe(before)
})