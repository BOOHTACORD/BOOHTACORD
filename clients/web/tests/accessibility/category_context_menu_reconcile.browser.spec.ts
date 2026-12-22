import { expect, test } from '@playwright/test'
import { counts, mountNavigation } from './category_menu_fixture'

test('category menu same-id target replacement with a channel disables delete and never dispatches the stale snapshot', async ({ page }) => {
  await mountNavigation(page)
  const category = page.locator('.channel-category').filter({ hasText: 'General' })
  const menu = page.locator('.category-context-menu')
  await category.click({ button: 'right' })
  await expect(menu).toBeVisible()
  const deletion = menu.getByRole('menuitem', { name: 'Удалить раздел...' })
  await expect(deletion).toBeEnabled()
  await page.evaluate(() => {
    const qaWindow = window as Window & { __qaState: { topology: { revision: number; categories: Array<{ id: string; name: string; position: number; channels: unknown[] }> } } }
    qaWindow.__qaState.topology = { revision: 1, categories: [{ id: 'qa-general', name: 'General', position: 0, channels: [{ id: 'qa-new', name: 'general', kind: 'TEXT', position: 0, admissionClosed: false }] }] }
  })
  await expect(deletion).toBeDisabled({ timeout: 1500 })
  await expect(menu).toContainText('Сначала уберите каналы из раздела.')
  expect(await counts(page)).toEqual({ createGlobal: 0, createInCategory: 0, deleteCategory: 0, changed: 0 })
})

test('category menu total permission withdrawal returns focus to the live opener instead of the document body', async ({ page }) => {
  await mountNavigation(page)
  const menu = page.locator('.category-context-menu')
  const disclosure = page.getByRole('button', { name: 'Свернуть раздел General', exact: true })
  await disclosure.focus()
  await page.keyboard.press('Shift+F10')
  await expect(menu).toBeVisible()
  await page.evaluate(() => {
    const qaWindow = window as Window & { __qaState: { permissions: Record<string, boolean> } }
    for (const key of Object.keys(qaWindow.__qaState.permissions)) qaWindow.__qaState.permissions[key] = false
  })
  await expect(menu.getByRole('menuitem')).toHaveCount(0)
  await expect(disclosure).toBeFocused({ timeout: 1500 })
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BUTTON')
})

test('category menu keyboard-opened empty menu closes on Tab and resumes the normal tab order', async ({ page }) => {
  await mountNavigation(page, {
    categories: [{ id: 'qa-alpha', name: 'Alpha' }, { id: 'qa-beta', name: 'Beta' }],
    permissions: { 'category.create': false, 'category.delete': false, 'channel.text.create': false, 'channel.voice.create': false },
  })
  const disclosure = page.getByRole('button', { name: 'Свернуть раздел Alpha', exact: true })
  await disclosure.focus()
  await page.keyboard.press('Shift+F10')
  const menu = page.locator('.category-context-menu')
  await expect(menu).toBeVisible()
  await expect(menu.getByRole('menuitem')).toHaveCount(0)
  await expect(disclosure).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(menu).toHaveCount(0, { timeout: 1500 })
  expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBe('Beta')
  expect(await counts(page)).toEqual({ createGlobal: 0, createInCategory: 0, deleteCategory: 0, changed: 0 })
})