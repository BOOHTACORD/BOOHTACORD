import { expect, test } from '@playwright/test'
import { menu, mountChannelMenuFixture, selects } from './channel_action_menu_fixture'

// Issue #948: menu commands execute against the exact initiating channel, and the
// existing AdminConfirmation owner keeps cancellation, stale targets and single mutation.

test('Открыть канал dispatches the exact initiating channel id and restores focus to the trigger', async ({ page }) => {
  const mutations = await mountChannelMenuFixture(page)
  const voiceRow = page.locator('.channel-row').filter({ hasText: 'Голосовая комната' })
  const trigger = voiceRow.getByRole('button', { name: 'Действия с каналом Голосовая комната' })
  await trigger.click()
  await menu(page).getByRole('menuitem', { name: 'Открыть канал' }).click()
  await expect(menu(page)).toHaveCount(0)
  expect(await selects(page)).toEqual(['channel-1'])
  await expect(trigger).toBeFocused()
  expect(mutations()).toBe(0)
})

test('favorite menu items add and remove the exact channel shortcut', async ({ page }) => {
  const mutations = await mountChannelMenuFixture(page)
  const voiceRow = page.locator('.channel-row').filter({ hasText: 'Голосовая комната' })
  await voiceRow.locator('.channel-button').press('Shift+F10')
  await menu(page).getByRole('menuitem', { name: 'Добавить в избранное' }).click()
  await expect(menu(page)).toHaveCount(0)
  const favoriteRow = page.locator('.channel-favorite-row').filter({ hasText: 'Голосовая комната' })
  await expect(favoriteRow).toBeVisible()
  await expect(favoriteRow.locator('.channel-button')).toHaveAttribute('data-channel-id', 'channel-1')
  await favoriteRow.getByRole('button', { name: 'Действия с каналом Голосовая комната' }).click()
  await menu(page).getByRole('menuitem', { name: 'Убрать из избранного' }).click()
  await expect(favoriteRow).toHaveCount(0)
  expect(await selects(page)).toEqual([])
  expect(mutations()).toBe(0)
})

test('cancel paths leave topology, selection and focus intact without mutations', async ({ page }) => {
  const mutations = await mountChannelMenuFixture(page)
  const textRow = page.locator('.channel-row').filter({ hasText: 'Чат команды' })
  const channelButton = textRow.locator('.channel-button')
  const actionsButton = textRow.getByRole('button', { name: 'Действия с каналом Чат команды' })

  await textRow.click({ button: 'right' })
  await expect(menu(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)
  await expect(channelButton).toBeFocused()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await actionsButton.click()
  await expect(menu(page)).toBeVisible()
  await menu(page).getByRole('menuitem', { name: 'Архивировать канал...' }).click()
  const dialog = page.getByRole('dialog', { name: 'Подтвердите действие' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Архивировать «Чат команды»?')
  await expect(dialog).toContainText('Канал скроется из списка, а история сообщений сохранится.')
  await expect(dialog.getByRole('button', { name: 'Отмена' })).toBeFocused()
  await dialog.getByRole('button', { name: 'Отмена' }).click()
  await expect(dialog).toBeHidden()
  await expect(actionsButton).toBeFocused()

  expect(await selects(page)).toEqual([])
  expect(mutations()).toBe(0)
})

test('confirmation dispatches exactly one mutation for the confirmed target', async ({ page }) => {
  const mutations = await mountChannelMenuFixture(page)
  const textRow = page.locator('.channel-row').filter({ hasText: 'Чат команды' })
  await textRow.getByRole('button', { name: 'Действия с каналом Чат команды' }).click()
  await expect(menu(page)).toBeVisible()
  await menu(page).getByRole('menuitem', { name: 'Архивировать канал...' }).click()
  const dialog = page.getByRole('dialog', { name: 'Подтвердите действие' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Архивировать', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('Изменение выполнено.')).toBeVisible()
  expect(mutations()).toBe(1)
  expect(await selects(page)).toEqual([])
})