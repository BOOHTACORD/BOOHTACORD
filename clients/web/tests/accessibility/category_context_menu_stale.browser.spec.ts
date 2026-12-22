import { expect, test } from '@playwright/test'
import { counts, focusedMenuLabel, mountNavigation } from './category_menu_fixture'

test('category menu closes when the topology revision or target changes', async ({ page }) => {
  await mountNavigation(page)
  const category = page.locator('.channel-category').filter({ hasText: 'General' })
  const menu = page.locator('.category-context-menu')
  await category.click({ button: 'right' })
  await expect(menu).toBeVisible()
  await page.evaluate(() => {
    const qaWindow = window as Window & { __qaState: { topology: { revision: number; categories: unknown[] } } }
    qaWindow.__qaState.topology = { revision: 2, categories: [{ id: 'qa-general', name: 'General', position: 0, channels: [] }] }
  })
  await expect(menu).toHaveCount(0)
  await category.click({ button: 'right' })
  await expect(menu).toBeVisible()
  await page.evaluate(() => {
    const qaWindow = window as Window & { __qaState: { topology: { revision: number; categories: unknown[] } } }
    qaWindow.__qaState.topology = { revision: 3, categories: [] }
  })
  await expect(menu).toHaveCount(0)
})

test('category menu revoking a permission drops the stale command and keeps roving focus', async ({ page }) => {
  await mountNavigation(page)
  const category = page.locator('.channel-category').filter({ hasText: 'General' })
  const menu = page.locator('.category-context-menu')
  await category.click({ button: 'right' })
  await expect(menu).toBeVisible()
  await page.keyboard.press('ArrowDown')
  expect(await focusedMenuLabel(page)).toBe('Создать раздел...')
  await page.evaluate(() => {
    const qaWindow = window as Window & { __qaState: { permissions: Record<string, boolean> } }
    qaWindow.__qaState.permissions['category.create'] = false
  })
  await expect(menu.getByRole('menuitem', { name: 'Создать раздел...' })).toHaveCount(0)
  await expect(menu.getByRole('menuitem', { name: 'Переименовать раздел...' })).toHaveCount(0)
  expect(await focusedMenuLabel(page)).toBe('Создать канал...')
  await page.keyboard.press('ArrowDown')
  expect(await focusedMenuLabel(page)).toBe('Удалить раздел...')
  await expect(menu.locator('button[role="menuitem"]:not([disabled])[tabindex="0"]')).toHaveCount(1)
})

test('category menu account change dismisses the stale open intent without dispatching', async ({ page }) => {
  await mountNavigation(page)
  const category = page.locator('.channel-category').filter({ hasText: 'General' })
  const menu = page.locator('.category-context-menu')
  await category.click({ button: 'right' })
  await expect(menu).toBeVisible()
  await page.evaluate(() => {
    const qaWindow = window as Window & { __qaState: { accountId: string } }
    qaWindow.__qaState.accountId = 'qa-context-menu-2'
  })
  await expect(menu).toHaveCount(0)
  expect(await counts(page)).toEqual({ createGlobal: 0, createInCategory: 0, deleteCategory: 0, changed: 0 })
})

test('category menu in-place revision change invalidates the open intent', async ({ page }) => {
  await mountNavigation(page)
  const category = page.locator('.channel-category').filter({ hasText: 'General' })
  const menu = page.locator('.category-context-menu')
  await category.click({ button: 'right' })
  await expect(menu).toBeVisible()
  await page.evaluate(() => {
    const qaWindow = window as Window & { __qaState: { topology: { revision: number } } }
    qaWindow.__qaState.topology.revision = 2
  })
  await expect(menu).toHaveCount(0)
})

test('category menu active delete that becomes disabled keeps one enabled roving stop focused', async ({ page }) => {
  await mountNavigation(page)
  const category = page.locator('.channel-category').filter({ hasText: 'General' })
  const menu = page.locator('.category-context-menu')
  await category.click({ button: 'right' })
  await expect(menu).toBeVisible()
  const deletion = menu.getByRole('menuitem', { name: 'Удалить раздел...' })
  await page.keyboard.press('End')
  await expect(deletion).toBeFocused()
  await page.evaluate(() => {
    const qaWindow = window as Window & { __qaState: { topology: { categories: Array<{ channels: unknown[] }> } } }
    qaWindow.__qaState.topology.categories[0]!.channels.push({ id: 'qa-new', name: 'general', kind: 'TEXT', position: 0, admissionClosed: false })
  })
  await expect(deletion).toBeDisabled()
  const active = menu.locator('[role="menuitem"]:not([disabled])[tabindex="0"]')
  await expect(active).toHaveCount(1)
  await expect(active).toBeFocused()
  await expect(deletion).toHaveAttribute('tabindex', '-1')
})

test('category menu pending rename completion never closes another category menu', async ({ page }) => {
  await mountNavigation(page, { categories: [{ id: 'qa-alpha', name: 'Alpha' }, { id: 'qa-beta', name: 'Beta' }] })
  const alpha = page.locator('.channel-category').filter({ hasText: 'Alpha' })
  const menu = page.locator('.category-context-menu')
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  let received = false
  await page.route('**/api/v1/admin/categories/qa-alpha', async route => {
    received = true
    await gate
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'qa-alpha', name: 'Новое имя', revision: 2 }) })
  })
  page.once('dialog', dialog => dialog.accept('Новое имя'))
  await alpha.click({ button: 'right' })
  await expect(menu).toBeVisible()
  await menu.getByRole('menuitem', { name: 'Переименовать раздел...' }).click()
  await expect.poll(() => received).toBe(true)
  await page.getByRole('button', { name: 'Свернуть раздел Beta', exact: true }).click({ button: 'right' })
  await expect(menu).toContainText('Beta')
  release()
  await expect.poll(async () => (await counts(page)).changed).toBe(1)
  await expect(menu).toContainText('Beta')
})