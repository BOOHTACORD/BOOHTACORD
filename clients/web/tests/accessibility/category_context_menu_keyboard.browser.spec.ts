import { expect, test } from '@playwright/test'
import { counts, focusedMenuLabel, mountNavigation } from './category_menu_fixture'

test('category menu moves roving focus with arrows, Home and End', async ({ page }, testInfo) => {
  await mountNavigation(page)
  const category = page.locator('.channel-category').filter({ hasText: 'General' })
  const menu = page.locator('.category-context-menu')
  await category.click({ button: 'right' })
  await expect(menu).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('menu-roving-open-1440x900.png') })
  await expect(menu.locator('button[role="menuitem"]:not([disabled])[tabindex="0"]')).toHaveCount(1)
  expect(await focusedMenuLabel(page)).toBe('Создать канал...')
  await page.keyboard.press('ArrowDown')
  expect(await focusedMenuLabel(page)).toBe('Создать раздел...')
  await page.keyboard.press('ArrowDown')
  expect(await focusedMenuLabel(page)).toBe('Переименовать раздел...')
  await page.keyboard.press('ArrowDown')
  expect(await focusedMenuLabel(page)).toBe('Удалить раздел...')
  await page.keyboard.press('ArrowDown')
  expect(await focusedMenuLabel(page)).toBe('Создать канал...')
  await page.keyboard.press('ArrowUp')
  expect(await focusedMenuLabel(page)).toBe('Удалить раздел...')
  await page.keyboard.press('Home')
  expect(await focusedMenuLabel(page)).toBe('Создать канал...')
  await page.keyboard.press('End')
  expect(await focusedMenuLabel(page)).toBe('Удалить раздел...')
  const stop = menu.locator('button[role="menuitem"][tabindex="0"]')
  await expect(stop).toHaveCount(1)
  await expect(stop).toHaveText('Удалить раздел...')
  await expect(stop).toBeFocused()
})

test('category menu opens from the keyboard at its opener', async ({ page }) => {
  await mountNavigation(page)
  const disclosure = page.getByRole('button', { name: 'Свернуть раздел General', exact: true })
  await disclosure.focus()
  await page.keyboard.press('Shift+F10')
  const menu = page.locator('.category-context-menu')
  await expect(menu).toBeVisible()
  await expect(menu).toHaveAccessibleName('Раздел «General»')
  const menuBox = (await menu.boundingBox())!
  const openerBox = (await disclosure.boundingBox())!
  expect(menuBox.y).toBeGreaterThanOrEqual(openerBox.y + openerBox.height - 2)
  expect(menuBox.x).toBeGreaterThanOrEqual(0)
  expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(1440)
  expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(900)
  expect(await focusedMenuLabel(page)).toBe('Создать канал...')
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(disclosure).toBeFocused()
})

test('category menu right click anchors at the pointer even when the opener is focused', async ({ page }) => {
  await mountNavigation(page)
  const disclosure = page.getByRole('button', { name: 'Свернуть раздел General', exact: true })
  await disclosure.focus()
  const rect = (await disclosure.boundingBox())!
  const x = rect.x + Math.min(96, rect.width - 5)
  const y = rect.y + rect.height / 2
  await page.mouse.click(x, y, { button: 'right' })
  const menu = page.locator('.category-context-menu')
  await expect(menu).toBeVisible()
  const box = (await menu.boundingBox())!
  expect(Math.abs(box.x - x)).toBeLessThanOrEqual(2)
})

test('category menu Escape falls back to a stable control when the opener was removed', async ({ page }) => {
  await mountNavigation(page)
  const category = page.locator('.channel-category').filter({ hasText: 'General' })
  const menu = page.locator('.category-context-menu')
  await category.click({ button: 'right' })
  await expect(menu).toBeVisible()
  await page.evaluate(() => document.querySelector('.channel-category-disclosure')?.remove())
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  const focused = await page.evaluate(() => {
    const element = document.activeElement
    return { tag: element?.tagName ?? '', inNavigation: Boolean(element?.closest('.channel-navigation')) }
  })
  expect(focused.tag).toBe('BUTTON')
  expect(focused.inNavigation).toBe(true)
})

test('category menu Tab exits without executing and resumes tab order from the opener', async ({ page }) => {
  await mountNavigation(page)
  const category = page.locator('.channel-category').filter({ hasText: 'General' })
  const menu = page.locator('.category-context-menu')
  await category.click({ button: 'right' })
  await expect(menu).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(menu).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Создать канал в разделе General', exact: true })).toBeFocused()
  expect(await counts(page)).toEqual({ createGlobal: 0, createInCategory: 0, deleteCategory: 0, changed: 0 })
  await category.click({ button: 'right' })
  await expect(menu).toBeVisible()
  await page.keyboard.press('Shift+Tab')
  await expect(menu).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Создать раздел или канал', exact: true })).toBeFocused()
})

test('category menu with an empty enabled set stays safe and dismissible', async ({ page }) => {
  await mountNavigation(page, {
    permissions: { 'category.create': false, 'category.delete': false, 'channel.text.create': false, 'channel.voice.create': false },
  })
  const category = page.locator('.channel-category').filter({ hasText: 'General' })
  const menu = page.locator('.category-context-menu')
  await category.click({ button: 'right' })
  await expect(menu).toBeVisible()
  await expect(menu.getByRole('menuitem')).toHaveCount(0)
  await expect(menu.locator('.category-context-caption')).toContainText('General')
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest('.category-context-menu')))).toBe(false)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('End')
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
})