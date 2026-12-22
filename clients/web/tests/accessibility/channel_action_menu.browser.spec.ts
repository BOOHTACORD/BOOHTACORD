import { expect, test, type Page } from '@playwright/test'
import { menu, mountChannelMenuFixture, selects } from './channel_action_menu_fixture'

// Issue #948: one channel command menu for right-click, ellipsis and Shift+F10/ContextMenu.
// Opening it never selects another channel and never sends a mutation request.
const textItems = ['Открыть канал', 'Добавить в избранное', 'Архивировать канал...']
const voiceItems = ['Открыть канал', 'Добавить в избранное', 'Закрыть голосовой канал...']

const rowFor = (page: Page, name: string) => page.locator('.channel-row').filter({ hasText: name })
const favoriteFor = (page: Page, name: string) => page.locator('.channel-favorite-row').filter({ hasText: name })

test('TEXT row opens the same permitted items from right-click, ellipsis, Shift+F10 and the ContextMenu key', async ({ page }, testInfo) => {
  const mutations = await mountChannelMenuFixture(page)
  const row = rowFor(page, 'Чат команды')
  await row.click({ button: 'right' })
  await expect(menu(page)).toContainText('Канал «Чат команды»')
  await expect(menu(page).getByRole('menuitem')).toHaveText(textItems)
  await expect(row.locator('.channel-button')).toHaveAttribute('aria-current', 'page')
  await page.screenshot({ path: testInfo.outputPath('channel-menu-text.png') })
  await page.keyboard.press('Escape')
  await row.getByRole('button', { name: 'Действия с каналом Чат команды' }).click()
  await expect(menu(page).getByRole('menuitem')).toHaveText(textItems)
  await page.keyboard.press('Escape')
  await row.locator('.channel-button').press('Shift+F10')
  await expect(menu(page).getByRole('menuitem')).toHaveText(textItems)
  await page.keyboard.press('Escape')
  await row.locator('.channel-button').evaluate(button => button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true })))
  await expect(menu(page).getByRole('menuitem')).toHaveText(textItems)
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)
  expect(await selects(page)).toEqual([])
  expect(mutations()).toBe(0)
})

test('VOICE row opens the menu with the voice destructive label and leaves the selection untouched', async ({ page }) => {
  const mutations = await mountChannelMenuFixture(page)
  const voiceRow = rowFor(page, 'Голосовая комната')
  const textRow = rowFor(page, 'Чат команды')
  await voiceRow.click({ button: 'right' })
  await expect(menu(page).getByRole('menuitem')).toHaveText(voiceItems)
  await expect(textRow.locator('.channel-button')).toHaveAttribute('aria-current', 'page')
  await expect(voiceRow.locator('.channel-button')).not.toHaveAttribute('aria-current', 'page')
  await page.keyboard.press('Escape')
  await voiceRow.getByRole('button', { name: 'Действия с каналом Голосовая комната' }).click()
  await expect(menu(page).getByRole('menuitem')).toHaveText(voiceItems)
  await page.keyboard.press('Escape')
  await voiceRow.locator('.channel-button').press('Shift+F10')
  await expect(menu(page).getByRole('menuitem')).toHaveText(voiceItems)
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)
  expect(await selects(page)).toEqual([])
  expect(mutations()).toBe(0)
})

test('favorite shortcuts for TEXT and VOICE expose the same three triggers with the remove-favorite label', async ({ page }, testInfo) => {
  const mutations = await mountChannelMenuFixture(page)
  for (const name of ['Чат команды', 'Голосовая комната']) {
    await rowFor(page, name).locator('.channel-favorite-toggle').click()
  }
  const textFav = favoriteFor(page, 'Чат команды')
  const voiceFav = favoriteFor(page, 'Голосовая комната')
  await expect(textFav).toBeVisible()
  await expect(voiceFav).toBeVisible()
  const removedText = ['Открыть канал', 'Убрать из избранного', 'Архивировать канал...']
  const removedVoice = ['Открыть канал', 'Убрать из избранного', 'Закрыть голосовой канал...']
  await textFav.click({ button: 'right' })
  await expect(menu(page).getByRole('menuitem')).toHaveText(removedText)
  await page.screenshot({ path: testInfo.outputPath('channel-menu-favorite-shortcut.png') })
  await page.keyboard.press('Escape')
  await textFav.getByRole('button', { name: 'Действия с каналом Чат команды' }).click()
  await expect(menu(page).getByRole('menuitem')).toHaveText(removedText)
  await page.keyboard.press('Escape')
  await textFav.locator('.channel-button').press('Shift+F10')
  await expect(menu(page).getByRole('menuitem')).toHaveText(removedText)
  await page.keyboard.press('Escape')
  await voiceFav.click({ button: 'right' })
  await expect(menu(page).getByRole('menuitem')).toHaveText(removedVoice)
  await page.keyboard.press('Escape')
  await voiceFav.getByRole('button', { name: 'Действия с каналом Голосовая комната' }).click()
  await expect(menu(page).getByRole('menuitem')).toHaveText(removedVoice)
  await page.keyboard.press('Escape')
  await voiceFav.locator('.channel-button').press('Shift+F10')
  await expect(menu(page).getByRole('menuitem')).toHaveText(removedVoice)
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)
  expect(await selects(page)).toEqual([])
  expect(mutations()).toBe(0)
})