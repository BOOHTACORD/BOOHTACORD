import { expect, test, type Locator, type Page } from '@playwright/test'

const channelPermissions = { 'category.create': false, 'category.delete': false, 'channel.text.create': true, 'channel.text.delete': false, 'channel.voice.create': false, 'channel.voice.delete': false }

async function openCreateForm(page: Page, width: number, height: number, scale: number): Promise<Locator> {
  await page.setViewportSize({ width, height })
  await page.goto('/')
  await page.evaluate(async ({ scale, permissions, categories }) => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: Actions } = await import('/src/channel/member_topology/ChannelTopologyActions.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    createApp({ render: () => h(Actions, { accountId: 'qa-fixture', voicePresence: null, topology: { revision: 1, categories }, permissions }) }).use(createPinia()).mount('#mount')
    document.documentElement.style.fontSize = `${16 * scale}px`
  }, { scale, permissions: channelPermissions, categories: [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: [] }] })
  await page.getByRole('button', { name: 'Создать раздел или канал', exact: true }).click()
  return page.getByRole('dialog', { name: 'Создать канал', exact: true })
}

async function controlRect(control: Locator, height?: number) {
  return control.evaluate((element, limit) => {
    const r = element.getBoundingClientRect()
    return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, limit, hit: element.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) }
  }, height)
}

for (const [width, height, scale] of [[1363, 936, 1], [1363, 936, 1.5], [1363, 936, 2], [393, 852, 1], [393, 852, 1.5], [393, 852, 2], [320, 640, 1], [320, 640, 1.5], [320, 640, 2]]) {
  test(`create shell keeps chrome and controls usable at ${width}x${height} text ${scale}`, async ({ page }) => {
    const dialog = await openCreateForm(page, width, height, scale)
    const surface = await controlRect(dialog, height)
    expect(surface.bottom).toBeLessThanOrEqual(height)
    expect(await dialog.evaluate(element => element.scrollHeight)).toBeLessThanOrEqual(await dialog.evaluate(element => element.clientHeight))
    for (const control of [dialog.getByRole('heading', { name: 'Создать канал' }), dialog.getByRole('textbox', { name: 'Название канала' }), dialog.getByRole('button', { name: 'Отмена', exact: true }), dialog.getByRole('button', { name: 'Создать канал', exact: true })]) {
      const rect = await controlRect(control)
      expect(rect.top).toBeGreaterThanOrEqual(surface.top - 1)
      expect(rect.left).toBeGreaterThanOrEqual(surface.left - 1)
      expect(rect.right).toBeLessThanOrEqual(surface.right + 1)
      expect(rect.bottom).toBeLessThanOrEqual(surface.bottom + 1)
      if (rect.limit !== undefined) expect(rect.bottom).toBeLessThanOrEqual(rect.limit)
      expect(rect.hit).toBe(true)
    }
    const select = dialog.getByLabel('Раздел')
    await select.scrollIntoViewIfNeeded()
    const selectRect = await controlRect(select)
    const bodyRect = await controlRect(dialog.locator('.dialog-shell__body'))
    expect(selectRect.top).toBeGreaterThanOrEqual(bodyRect.top - 1)
    expect(selectRect.bottom).toBeLessThanOrEqual(bodyRect.bottom + 1)
  })
}

test('create shell body scrolls with mouse and keyboard at 393x400 text 2 while chrome stays pinned', async ({ page }) => {
  const dialog = await openCreateForm(page, 393, 400, 2)
  const body = dialog.locator('.dialog-shell__body')
  await expect(body).toHaveCSS('overflow-y', 'auto')
  expect(await body.evaluate(element => element.scrollHeight)).toBeGreaterThan(await body.evaluate(element => element.clientHeight))
  await body.hover()
  await page.mouse.wheel(0, 160)
  expect(await body.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
  await body.evaluate(element => { element.scrollTop = 0 })
  await dialog.getByRole('textbox', { name: 'Название канала' }).focus()
  await page.keyboard.press('Tab')
  expect(await body.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
  const chrome = await page.evaluate(() => {
    const surface = document.querySelector('.topology-dialog')!.getBoundingClientRect()
    const header = document.querySelector('.topology-dialog-header')!.getBoundingClientRect()
    const footer = document.querySelector('.topology-dialog-actions')!.getBoundingClientRect()
    const body = document.querySelector('.dialog-shell__body')!.getBoundingClientRect()
    return { headerInside: header.top >= surface.top - 1 && header.bottom <= surface.bottom + 1, footerInside: footer.top >= surface.top && footer.bottom <= surface.bottom + 1, noOverlap: footer.top >= body.bottom - 1 }
  })
  expect(chrome.headerInside).toBe(true)
  expect(chrome.footerInside).toBe(true)
  expect(chrome.noOverlap).toBe(true)
  for (const name of ['Отмена', 'Создать канал']) {
    const rect = await controlRect(dialog.getByRole('button', { name, exact: true }), 400)
    expect(rect.bottom).toBeLessThanOrEqual(400)
    expect(rect.hit).toBe(true)
  }
})

test('create shell falls back to whole-surface scrolling when the viewport cannot fit the chrome', async ({ page }) => {
  const dialog = await openCreateForm(page, 393, 300, 2)
  expect(await dialog.evaluate(element => getComputedStyle(element).overflowY)).toBe('auto')
  const submit = dialog.getByRole('button', { name: 'Создать канал', exact: true })
  await submit.scrollIntoViewIfNeeded()
  const rect = await controlRect(submit, 300)
  expect(rect.top).toBeGreaterThanOrEqual(0)
  expect(rect.bottom).toBeLessThanOrEqual(300)
  expect(rect.hit).toBe(true)
})

for (const [width, height, scale] of [[1363, 936, 2], [393, 852, 2], [320, 640, 2]]) {
  test(`confirmation shell keeps title and actions usable at ${width}x${height} text ${scale}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await page.evaluate(async scale => {
      const { createApp, h, ref, onMounted } = await import('/tests/browser_runtime/fixture_dependencies.ts')
      const { default: Confirmation } = await import('/src/channel/AdminConfirmation.vue')
      document.body.innerHTML = '<div id="mount"></div>'
      document.documentElement.style.fontSize = `${16 * scale}px`
      createApp({ setup() { const dialog = ref(); onMounted(() => dialog.value.ask('Архивировать «QaInactiveVoice»? Канал скроется из списка, история сообщений сохранится. Это действие нельзя отменить. Длинный текст проверяет прокрутку сообщения внутри тела диалога подтверждения.')); return () => h(Confirmation, { ref: dialog, id: 'qa-shell-confirm', title: 'Подтвердите действие', confirmLabel: 'Архивировать' }) } }).mount('#mount')
    }, scale)
    const dialog = page.getByRole('dialog', { name: 'Подтвердите действие', exact: true })
    await expect(dialog).toBeVisible()
    const surface = await controlRect(dialog, height)
    expect(surface.bottom).toBeLessThanOrEqual(height)
    for (const control of [dialog.getByRole('heading', { name: 'Подтвердите действие' }), dialog.getByRole('button', { name: 'Отмена', exact: true }), dialog.getByRole('button', { name: 'Архивировать', exact: true })]) {
      const rect = await controlRect(control)
      expect(rect.top).toBeGreaterThanOrEqual(surface.top - 1)
      expect(rect.left).toBeGreaterThanOrEqual(surface.left - 1)
      expect(rect.right).toBeLessThanOrEqual(surface.right + 1)
      expect(rect.bottom).toBeLessThanOrEqual(surface.bottom + 1)
      if (rect.limit !== undefined) expect(rect.bottom).toBeLessThanOrEqual(rect.limit)
      expect(rect.hit).toBe(true)
    }
    const message = await dialog.locator('p').evaluate(element => ({ scroll: element.scrollWidth, client: element.clientWidth }))
    expect(message.scroll).toBeLessThanOrEqual(message.client)
  })
}