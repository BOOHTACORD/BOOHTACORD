import { expect, test } from '@playwright/test'

const createPermissions = { 'category.create': true, 'category.delete': false, 'channel.text.create': false, 'channel.text.delete': false, 'channel.voice.create': false, 'channel.voice.delete': false }

test('create dialog closes on backdrop click and returns focus to its opener', async ({ page }) => {
  await page.setViewportSize({ width: 1363, height: 936 })
  await page.goto('/')
  await page.evaluate(async permissions => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: Actions } = await import('/src/channel/member_topology/ChannelTopologyActions.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    createApp({ render: () => h(Actions, { accountId: 'qa-fixture', voicePresence: null, topology: { revision: 1, categories: [] }, permissions }) }).use(createPinia()).mount('#mount')
  }, createPermissions)
  const trigger = page.getByRole('button', { name: 'Создать раздел или канал', exact: true })
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: 'Создать раздел', exact: true })
  await expect(dialog).toBeVisible()
  await page.mouse.click(20, 20)
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('confirmation cancels only on backdrop and keeps clicks on its surface', async ({ page }) => {
  await page.setViewportSize({ width: 1363, height: 936 })
  await page.goto('/')
  await page.evaluate(async () => {
    const { createApp, h, ref } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: Confirmation } = await import('/src/channel/AdminConfirmation.vue')
    document.body.innerHTML = '<main><button id="trigger">Архивировать канал</button><div id="mount"></div></main>'
    const confirmation = ref<{ ask: (message: string) => Promise<boolean> } | null>(null)
    const qa = window as unknown as { __results: string[]; __start: () => void }
    qa.__results = []
    qa.__start = () => { void confirmation.value?.ask('Архивировать «Чат команды»?').then(confirmed => { qa.__results.push(String(confirmed)) }) }
    createApp({ render: () => h(Confirmation, { ref: confirmation, id: 'qa-backdrop', title: 'Подтвердите действие', confirmLabel: 'Архивировать' }) }).mount('#mount')
    document.querySelector('#trigger')!.addEventListener('click', () => qa.__start())
  })
  const trigger = page.getByRole('button', { name: 'Архивировать канал', exact: true })
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: 'Подтвердите действие', exact: true })
  await expect(dialog).toBeVisible()
  await dialog.locator('p').click()
  await expect(dialog).toBeVisible()
  await page.mouse.click(20, 20)
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
  expect(await page.evaluate(() => (window as unknown as { __results: string[] }).__results)).toEqual(['false'])
})

test('confirmation settles exactly one action while a prompt is pending', async ({ page }) => {
  await page.setViewportSize({ width: 1363, height: 936 })
  await page.goto('/')
  await page.evaluate(async () => {
    const { createApp, h, ref } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: Confirmation } = await import('/src/channel/AdminConfirmation.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    const confirmation = ref<{ ask: (message: string) => Promise<boolean> } | null>(null)
    const qa = window as unknown as { __first: boolean | null; __start: () => void; __secondAsk: () => Promise<boolean> | undefined }
    qa.__first = null
    qa.__start = () => { void confirmation.value?.ask('Первое действие?').then(confirmed => { qa.__first = confirmed }) }
    qa.__secondAsk = () => confirmation.value?.ask('Второе действие?')
    createApp({ render: () => h(Confirmation, { ref: confirmation, id: 'qa-single', title: 'Подтвердите действие', confirmLabel: 'Архивировать' }) }).mount('#mount')
  })
  await page.evaluate(() => (window as unknown as { __start: () => void }).__start())
  const dialog = page.getByRole('dialog', { name: 'Подтвердите действие', exact: true })
  await expect(dialog).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __secondAsk: () => Promise<boolean> | undefined }).__secondAsk())).toBe(false)
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Архивировать', exact: true }).click()
  await expect(dialog).toBeHidden()
  expect(await page.evaluate(() => (window as unknown as { __first: boolean | null }).__first)).toBe(true)
})

test('create form keeps a safe programmatic focus while all controls are disabled', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 })
  let release!: () => void
  let started!: () => void
  const pending = new Promise<void>(resolve => { started = resolve })
  await page.route('**/api/v1/categories/qa-category/channels', async route => {
    started()
    await new Promise<void>(resolve => { release = resolve })
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'QA unavailable' } }) })
  })
  await page.goto('/')
  await page.evaluate(async () => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: Actions } = await import('/src/channel/member_topology/ChannelTopologyActions.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    createApp({ render: () => h(Actions, { accountId: 'qa-fixture', voicePresence: null, topology: { revision: 1, categories: [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: [] }] }, permissions: { 'category.create': false, 'category.delete': false, 'channel.text.create': true, 'channel.text.delete': false, 'channel.voice.create': false, 'channel.voice.delete': false } }) }).use(createPinia()).mount('#mount')
  })
  await page.getByRole('button', { name: 'Создать раздел или канал', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Создать канал', exact: true })
  await dialog.getByLabel('Название канала').fill('QA pending focus')
  await dialog.getByLabel('Название канала').press('Enter')
  await pending
  await expect(dialog.getByRole('button', { name: 'Создаём…' })).toBeDisabled()
  await expect.poll(() => dialog.evaluate(element => element === document.activeElement)).toBe(true)
  await page.keyboard.press('Tab')
  expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true)
  release()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(dialog.getByLabel('Название канала')).toBeFocused()
  await expect(dialog.getByLabel('Название канала')).toHaveValue('QA pending focus')
})