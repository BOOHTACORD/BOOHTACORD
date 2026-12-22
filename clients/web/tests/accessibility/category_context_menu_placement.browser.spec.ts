import { expect, test } from '@playwright/test'
import { focusedMenuLabel, mountNavigation, textChannel } from './category_menu_fixture'

test('category menu height follows measured content instead of a fixed box', async ({ page }) => {
  await mountNavigation(page, { permissions: { 'category.create': false, 'category.delete': false, 'channel.voice.create': false } })
  const category = page.locator('.channel-category').filter({ hasText: 'General' })
  const menu = page.locator('.category-context-menu')
  await category.click({ button: 'right' })
  await expect(menu).toBeVisible()
  await expect(menu.getByRole('menuitem')).toHaveCount(1)
  const box = (await menu.boundingBox())!
  expect(box.height).toBeGreaterThan(0)
  expect(box.height).toBeLessThan(259)
})

test('category menu flips above the anchor when it cannot fit below', async ({ page }, testInfo) => {
  await mountNavigation(page, {
    width: 1008,
    height: 720,
    categories: ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'General'].map(name => ({ id: `qa-${name}`, name })),
  })
  const category = page.locator('.channel-category').filter({ hasText: 'General' })
  const menu = page.locator('.category-context-menu')
  const categoryBox = (await category.boundingBox())!
  await category.click({ button: 'right' })
  await expect(menu).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('menu-flip-1008x720.png') })
  const menuBox = (await menu.boundingBox())!
  const anchorY = categoryBox.y + categoryBox.height / 2
  expect(menuBox.y).toBeGreaterThanOrEqual(8)
  expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(anchorY + 4)
  expect(menuBox.x).toBeGreaterThanOrEqual(0)
  expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(1008)
  expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(720)
})

test('category menu at 200% text with a long title and error stays contained and scrollable', async ({ page }, testInfo) => {
  await page.route('**/api/v1/admin/categories/**', route => route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }))
  await mountNavigation(page, {
    width: 1008,
    height: 420,
    textScale: 2,
    categories: [{ id: 'qa-general', name: 'Общий раздел с очень длинным названием для проверки прокрутки контекстного меню', channels: [textChannel('qa-ch')] }],
  })
  const category = page.locator('.channel-category').filter({ hasText: 'Общий раздел' })
  const menu = page.locator('.category-context-menu')
  await category.locator('h2').click({ button: 'right' })
  await expect(menu).toBeVisible()
  page.once('dialog', dialog => dialog.accept('Новое имя'))
  await page.keyboard.press('End')
  expect(await focusedMenuLabel(page)).toBe('Переименовать раздел...')
  await page.keyboard.press('Enter')
  const error = menu.getByRole('alert')
  await expect(error).toBeVisible()
  await expect(error).toContainText('Не удалось изменить разделы')
  await page.keyboard.press('End')
  await page.screenshot({ path: testInfo.outputPath('menu-2x-error-1008x420.png') })
  expect(await menu.evaluate(element => getComputedStyle(element).overflowY)).toBe('auto')
  expect(await menu.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true)
  const menuBox = (await menu.boundingBox())!
  expect(menuBox.x).toBeGreaterThanOrEqual(0)
  expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(1008)
  expect(menuBox.y).toBeGreaterThanOrEqual(0)
  expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(420)
  const focusedBox = (await page.evaluate(() => {
    const element = document.activeElement
    return element instanceof HTMLElement ? element.getBoundingClientRect().toJSON() : null
  }))!
  expect(focusedBox.top).toBeGreaterThanOrEqual(menuBox.y - 1)
  expect(focusedBox.bottom).toBeLessThanOrEqual(menuBox.y + menuBox.height + 1)
})

test('category menu recomputes placement on viewport resize', async ({ page }) => {
  await mountNavigation(page, {
    width: 1440,
    height: 900,
    textScale: 2,
    categories: [{ id: 'qa-general', name: 'Общий раздел с очень длинным названием для проверки прокрутки контекстного меню', channels: [textChannel('qa-ch')] }],
  })
  const category = page.locator('.channel-category').filter({ hasText: 'Общий раздел' })
  const menu = page.locator('.category-context-menu')
  await category.locator('h2').click({ button: 'right' })
  await expect(menu).toBeVisible()
  await page.setViewportSize({ width: 1008, height: 300 })
  await expect.poll(async () => {
    const box = (await menu.boundingBox())!
    return box.y + box.height
  }).toBeLessThanOrEqual(292)
  const box = (await menu.boundingBox())!
  expect(box.y).toBeGreaterThanOrEqual(8)
  expect(box.y).toBeLessThan(100)
})