import { expect, test, type Page } from '@playwright/test'
import { captureBodies, openCreateDialog } from './text_field_fixture'

const success = { status: 201, contentType: 'application/json', body: JSON.stringify({ client_request_id: '11111111-1111-4111-8111-111111111111', topology_revision: 2, result: { resource_type: 'CATEGORY', resource_id: 'category-2', state: 'ACTIVE' } }) }

interface DraftQa {
  __qaRefreshes: number
  __qaChanged: number
  __qaPermissions?: { refresh: () => Promise<void> }
}

// The production form owns requestId, draft, permission refresh and the changed
// signal; this mount keeps those owners observable without replacing them.
async function mountObserved(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1363, height: 936 })
  await page.goto('/')
  await page.evaluate(async () => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: Actions } = await import('/src/channel/member_topology/ChannelTopologyActions.vue')
    const qa = window as unknown as DraftQa
    qa.__qaRefreshes = 0
    qa.__qaChanged = 0
    document.body.innerHTML = '<div id="mount"></div>'
    const app = createApp({
      render: () => h(Actions, {
        accountId: 'qa-fixture', voicePresence: null,
        topology: { revision: 1, categories: [] },
        permissions: { 'category.create': true, 'category.delete': false, 'channel.text.create': true, 'channel.text.delete': false, 'channel.voice.create': true, 'channel.voice.delete': false },
        onChanged: () => { qa.__qaChanged++ },
      }),
    })
    app.use(createPinia())
    app.mount('#mount')
    const store = (app as unknown as { _instance: { subTree: { component: { setupState: { permissionStore: { refresh: () => Promise<void> } } } } } })._instance.subTree.component.setupState.permissionStore
    qa.__qaPermissions = store
    const original = store.refresh.bind(store)
    store.refresh = () => { qa.__qaRefreshes++; return original() }
  })
}

const counters = (page: Page) =>
  page.evaluate(() => {
    const qa = window as unknown as DraftQa
    return { refreshes: qa.__qaRefreshes, changed: qa.__qaChanged }
  })

test('403 refreshes permissions, keeps the draft and returns focus to the field', async ({ page }) => {
  await page.route('**/api/v1/categories', route => route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: { code: 'FORBIDDEN', message: 'Недостаточно прав' } }) }))
  await mountObserved(page)
  const dialog = await openCreateDialog(page, 'section')
  const input = dialog.getByLabel('Название раздела')
  await input.fill('QA 403 draft')
  await input.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('Нет доступа к этому действию.')
  await expect(input).toHaveValue('QA 403 draft')
  await expect(input).toBeFocused()
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  expect((await counters(page)).refreshes).toBe(1)
})

test('409 signals a topology refresh and keeps the draft for retry', async ({ page }) => {
  await page.route('**/api/v1/categories', route => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: { code: 'CONFLICT', message: 'Список изменился' } }) }))
  await mountObserved(page)
  const dialog = await openCreateDialog(page, 'section')
  const input = dialog.getByLabel('Название раздела')
  await input.fill('QA 409 draft')
  await input.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('Данные изменились. Обновите их перед повтором.')
  await expect(input).toHaveValue('QA 409 draft')
  await expect(input).toBeFocused()
  expect((await counters(page)).changed).toBe(1)
})

test('503 keeps the draft and the corrected retry carries a fresh request intent', async ({ page }) => {
  let attempt = 0
  await page.route('**/api/v1/categories', route => {
    attempt++
    return route.fulfill(attempt === 1
      ? { status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'QA unavailable' } }) }
      : success)
  })
  const captured = captureBodies(page)
  await mountObserved(page)
  const dialog = await openCreateDialog(page, 'section')
  const input = dialog.getByLabel('Название раздела')
  await input.fill('QA 503 draft')
  await input.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('Сервис временно не отвечает. Попробуйте позже.')
  await expect(input).toHaveValue('QA 503 draft')
  await expect(input).toBeFocused()
  await input.fill('QA 503 draft retried')
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await input.press('Enter')
  const bodies = await captured.wait(2)
  expect(JSON.parse(bodies[0]!).name).toBe('QA 503 draft')
  const retry = JSON.parse(bodies[1]!)
  expect(retry.name).toBe('QA 503 draft retried')
  expect(retry.client_request_id).not.toBe(JSON.parse(bodies[0]!).client_request_id)
  await expect(dialog).toBeHidden()
  expect((await counters(page)).changed).toBe(1)
})