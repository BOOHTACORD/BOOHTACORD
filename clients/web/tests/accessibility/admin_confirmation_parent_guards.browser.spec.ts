// Real-parent stale-target and account-switch confirmation cases moved verbatim from admin_confirmation.browser.spec.ts; names, assertions and viewport/device settings unchanged.
import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 })

test('a stale channel confirmation never submits a mutation for a refreshed target', async ({ page }) => {
  let mutationRequests = 0
  await page.route('**/api/v1/**', async route => {
    if (route.request().method() !== 'GET') mutationRequests++
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  })
  await page.goto('/')
  await page.evaluate(async () => {
    const { createApp, h, ref } = await import('/node_modules/.vite/deps/vue.js')
    const { createPinia } = await import('/node_modules/.vite/deps/pinia.js')
    const { default: ChannelTopologyActions } = await import('/src/channel/member_topology/ChannelTopologyActions.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    const topology = ref({
      revision: 7,
      categories: [{ id: 'category-1', name: 'Общее', position: 0, channels: [{
        id: 'channel-1', name: 'Чат команды', kind: 'TEXT', position: 0, admissionClosed: false,
      }] }],
    })
    Object.assign(window, { __topologyState: { removeTarget: () => { topology.value = { revision: 8, categories: [{ id: 'category-1', name: 'Общее', position: 0, channels: [] }] } } } })
    const app = createApp({ render: () => h(ChannelTopologyActions, {
      accountId: 'account-1', topology: topology.value, voicePresence: null,
      permissions: {
        'channel.text.create': false, 'channel.text.delete': true,
        'channel.voice.create': false, 'channel.voice.delete': false,
        'category.create': false, 'category.delete': false,
      },
      onChanged: () => {},
    }) })
    app.use(createPinia())
    app.mount('#mount')
  })

  await page.getByRole('button', { name: 'Действия с каналом Чат команды' }).click()
  await page.getByRole('menu').getByRole('menuitem', { name: 'Архивировать канал...' }).click()
  const dialog = page.getByRole('dialog', { name: 'Подтвердите действие' })
  await expect(dialog).toContainText('Архивировать «Чат команды»?')
  await page.evaluate(() => (window as Window & { __topologyState: { removeTarget: () => void } }).__topologyState.removeTarget())

  await expect(dialog).toBeHidden()
  await expect(page.getByRole('alert')).toContainText('Структура изменилась')
  expect(mutationRequests).toBe(0)
})

test('an account change closes a pending destructive confirmation without mutation', async ({ page }) => {
  let mutationRequests = 0
  await page.route('**/api/v1/**', async route => {
    if (route.request().method() !== 'GET') mutationRequests++
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  })
  await page.goto('/')
  await page.evaluate(async () => {
    const { createApp, h, ref } = await import('/node_modules/.vite/deps/vue.js')
    const { createPinia } = await import('/node_modules/.vite/deps/pinia.js')
    const { default: ChannelTopologyActions } = await import('/src/channel/member_topology/ChannelTopologyActions.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    const accountId = ref('account-1')
    const topology = { revision: 7, categories: [{ id: 'category-1', name: 'Общее', position: 0, channels: [{
      id: 'channel-1', name: 'Чат команды', kind: 'TEXT', position: 0, admissionClosed: false,
    }] }] }
    let nextAccount = 2
    Object.assign(window, { __accountState: { change: () => { accountId.value = `account-${nextAccount++}` } } })
    const app = createApp({ render: () => h(ChannelTopologyActions, {
      accountId: accountId.value, topology, voicePresence: null,
      permissions: {
        'channel.text.create': false, 'channel.text.delete': true,
        'channel.voice.create': false, 'channel.voice.delete': false,
        'category.create': true, 'category.delete': false,
      },
    }) })
    app.use(createPinia())
    app.mount('#mount')
  })

  await page.getByRole('button', { name: 'Действия с каналом Чат команды' }).click()
  await page.getByRole('menu').getByRole('menuitem', { name: 'Архивировать канал...' }).click()
  const dialog = page.getByRole('dialog', { name: 'Подтвердите действие' })
  await expect(dialog).toBeVisible()
  await page.evaluate(() => (window as Window & { __accountState: { change: () => void } }).__accountState.change())

  await expect(dialog).toBeHidden()
  await expect(page.getByRole('alert')).toContainText('Учетная запись изменилась')

  await page.getByRole('button', { name: 'Создать раздел или канал' }).click()
  const createDialog = page.getByRole('dialog', { name: 'Создать раздел' })
  await expect(createDialog).toBeVisible()
  await page.evaluate(() => (window as Window & { __accountState: { change: () => void } }).__accountState.change())
  await expect(createDialog).toBeHidden()
  await expect(page.getByRole('alert')).toContainText('Учетная запись изменилась')
  expect(mutationRequests).toBe(0)
})
