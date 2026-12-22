import { expect, test, type Page } from '@playwright/test'

// Cross-feature integration regression (#948 channel menu, #955 category menu, #957 adaptive dialog shell)
// on the real parent ChannelTopologyActions: menus stay separate and handoffs keep the live opener and dialog focus.
const PERMISSIONS = { 'category.create': true, 'category.delete': true, 'channel.text.create': true, 'channel.text.delete': true, 'channel.voice.create': false, 'channel.voice.delete': false }
const TOPOLOGY = { revision: 3, categories: [{ id: 'cat-alpha', name: 'Альфа', position: 0, channels: [{ id: 'ch-general', name: 'общий', kind: 'TEXT', position: 0, admissionClosed: false }] }, { id: 'cat-empty', name: 'Пустой', position: 1, channels: [] }] }

async function mountParent(page: Page): Promise<() => number> {
  let mutations = 0
  await page.route('**/api/v1/**', route => { if (route.request().method() !== 'GET') mutations += 1; void route.fulfill({ json: {} }) })
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto('/')
  await page.evaluate(async ({ permissions, topology }) => {
    const [{ createApp, h }, { createPinia }, { default: Actions }] = await Promise.all(['/node_modules/.vite/deps/vue.js', '/node_modules/.vite/deps/pinia.js', '/src/channel/member_topology/ChannelTopologyActions.vue'].map(path => import(path)))
    document.body.innerHTML = '<div id="mount"></div>'
    createApp({ render: () => h(Actions, { accountId: 'qa-integration', topology, permissions, voicePresence: null }) }).use(createPinia()).mount('#mount')
  }, { permissions: PERMISSIONS, topology: TOPOLOGY })
  return () => mutations
}

const categoryMenu = (page: Page) => page.locator('.category-context-menu')
const channelMenu = (page: Page) => page.locator('.channel-context-menu')
const disclosure = (page: Page, name: string) => page.getByRole('button', { name: `Свернуть раздел ${name}`, exact: true })

test('category disclosure Shift+F10 opens only the category menu', async ({ page }) => {
  await mountParent(page)
  await disclosure(page, 'Альфа').focus()
  await page.keyboard.press('Shift+F10')
  await expect(categoryMenu(page)).toBeVisible()
  await expect(categoryMenu(page).locator('.category-context-caption')).toContainText('Альфа')
  await expect(channelMenu(page)).toHaveCount(0)
})

test('channel row Shift+F10 opens only the channel menu', async ({ page }) => {
  await mountParent(page)
  await page.locator('.channel-row').filter({ hasText: 'общий' }).locator('.channel-button').press('Shift+F10')
  await expect(channelMenu(page)).toBeVisible()
  await expect(channelMenu(page).locator('.channel-context-caption')).toContainText('общий')
  await expect(categoryMenu(page)).toHaveCount(0)
})

test('pointer right-click and ellipsis open the menu of the correct target', async ({ page }) => {
  const mutations = await mountParent(page)
  await page.locator('.channel-row').filter({ hasText: 'общий' }).click({ button: 'right' })
  await expect(channelMenu(page)).toBeVisible()
  await expect(channelMenu(page).locator('.channel-context-caption')).toContainText('общий')
  await expect(categoryMenu(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(channelMenu(page)).toHaveCount(0)
  await disclosure(page, 'Пустой').click({ button: 'right' })
  await expect(categoryMenu(page)).toBeVisible()
  await expect(categoryMenu(page).locator('.category-context-caption')).toContainText('Пустой')
  await expect(channelMenu(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(categoryMenu(page)).toHaveCount(0)
  await page.locator('.channel-row').filter({ hasText: 'общий' }).getByRole('button', { name: 'Действия с каналом общий', exact: true }).click()
  await expect(channelMenu(page)).toBeVisible()
  expect(mutations()).toBe(0)
})

test('category menu create opens the real form focused and returns to the live opener', async ({ page }) => {
  const mutations = await mountParent(page)
  await disclosure(page, 'Альфа').focus()
  await page.keyboard.press('Shift+F10')
  await categoryMenu(page).getByRole('menuitem', { name: 'Создать канал...', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Создать канал', exact: true })
  await expect(dialog).toBeVisible()
  await expect(categoryMenu(page)).toHaveCount(0)
  await expect(dialog.getByLabel('Название канала')).toBeFocused()
  await expect(dialog.getByLabel('Раздел')).toHaveValue('cat-alpha')
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(disclosure(page, 'Альфа')).toBeFocused()
  await disclosure(page, 'Альфа').focus()
  await page.keyboard.press('Shift+F10')
  await categoryMenu(page).getByRole('menuitem', { name: 'Создать раздел...', exact: true }).click()
  const categoryDialog = page.getByRole('dialog', { name: 'Создать раздел', exact: true })
  await expect(categoryDialog).toBeVisible()
  await expect(categoryDialog.getByLabel('Название раздела')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(categoryDialog).toBeHidden()
  await expect(disclosure(page, 'Альфа')).toBeFocused()
  expect(mutations()).toBe(0)
})

test('category menu delete confirms natively with Cancel-first, zero mutations and opener focus; nonempty stays disabled', async ({ page }) => {
  const mutations = await mountParent(page)
  await disclosure(page, 'Альфа').focus()
  await page.keyboard.press('Shift+F10')
  await expect(categoryMenu(page).getByRole('menuitem', { name: 'Удалить раздел...', exact: true })).toBeDisabled()
  await expect(categoryMenu(page).locator('.category-context-hint')).toContainText('Сначала уберите каналы из раздела.')
  await page.keyboard.press('Escape')
  await expect(categoryMenu(page)).toHaveCount(0)
  await disclosure(page, 'Пустой').focus()
  await page.keyboard.press('Shift+F10')
  await categoryMenu(page).getByRole('menuitem', { name: 'Удалить раздел...', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Подтвердите действие', exact: true })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Отмена', exact: true })).toBeFocused()
  await expect(categoryMenu(page)).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(disclosure(page, 'Пустой')).toBeFocused()
  expect(mutations()).toBe(0)
})

test('channel menu archive keeps exact confirmation and cancel semantics on the adaptive shell', async ({ page }) => {
  const mutations = await mountParent(page)
  const button = page.locator('.channel-row').filter({ hasText: 'общий' }).locator('.channel-button')
  await button.press('Shift+F10')
  await channelMenu(page).getByRole('menuitem', { name: 'Архивировать канал...', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Подтвердите действие', exact: true })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Отмена', exact: true })).toBeFocused()
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(channelMenu(page)).toHaveCount(0)
  await expect(button).toBeFocused()
  expect(mutations()).toBe(0)
})
