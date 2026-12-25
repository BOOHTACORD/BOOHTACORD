import { expect, test, type Page } from '@playwright/test'

// Synchronous-admission contract of the shared destructive confirmation (issue #952 packet-3e8): one
// ask is admitted before the first await; a same-task duplicate is refused without touching the
// original message or opener; a cancel() landing before the deferred nextTick open settles the caller
// and suppresses the stale dialog; every caller settles exactly once (no orphan); the UI cancel still
// restores the opener focus; and the owner form admits one submit per confirmation while a later
// legitimate confirmation still works. The real component runs in Chromium; admin mutations are
// fixture-intercepted with 503, so nothing reaches a production store.

async function mountConfirmation(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.evaluate(async () => {
    const { createApp, h, ref, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: Confirmation } = await import('/src/channel/AdminConfirmation.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    const confirmation = ref<{ ask: (message: string) => Promise<boolean>; cancel: () => boolean } | null>(null)
    createApp({ render: () => h('main', [
      h('button', { id: 'opener' }, 'Открыть'),
      h(Confirmation, { ref: confirmation, id: 'qa-confirmation', title: 'Подтверждение', confirmLabel: 'Подтвердить' }),
    ]) }).use(createPinia()).mount('#mount')
    const scope = window as unknown as {
      __qaConfirm: { ask: (message: string) => Promise<boolean>; cancel: () => boolean }
      __qaSettled: { caller: string; value: boolean }[]
    }
    scope.__qaConfirm = confirmation.value!
    scope.__qaSettled = []
  })
}

test('a same-task duplicate ask keeps the first message, refuses the duplicate and settles every caller', async ({ page }) => {
  await mountConfirmation(page)
  await page.locator('#opener').focus()
  await page.evaluate(() => {
    const scope = window as unknown as {
      __qaConfirm: { ask: (message: string) => Promise<boolean> }
      __qaSettled: { caller: string; value: boolean }[]
    }
    void scope.__qaConfirm.ask('Первый запрос').then(value => scope.__qaSettled.push({ caller: 'first', value }))
    void scope.__qaConfirm.ask('Второй запрос').then(value => scope.__qaSettled.push({ caller: 'second', value }))
  })
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('p'), 'the refused duplicate never overwrites the admitted message').toHaveText('Первый запрос')
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.locator('#opener'), 'the UI cancel still restores the opener focus').toBeFocused()
  const settled = await page.evaluate(() => (window as unknown as { __qaSettled: { caller: string; value: boolean }[] }).__qaSettled)
  expect(settled.sort((a, b) => a.caller.localeCompare(b.caller)), 'every caller settles exactly once, no orphan').toEqual([
    { caller: 'first', value: false }, { caller: 'second', value: false },
  ])
})

test('a cancel() before the deferred open settles the caller and suppresses the stale dialog', async ({ page }) => {
  await mountConfirmation(page)
  const result = await page.evaluate(() => {
    const scope = window as unknown as {
      __qaConfirm: { ask: (message: string) => Promise<boolean>; cancel: () => boolean }
      __qaSettled: { caller: string; value: boolean }[]
    }
    void scope.__qaConfirm.ask('Устаревший запрос').then(value => scope.__qaSettled.push({ caller: 'early', value }))
    return scope.__qaConfirm.cancel()
  })
  expect(result, 'the cancel settles the pending ask admitted in the same task').toBe(true)
  await page.waitForTimeout(100)
  await expect(page.getByRole('dialog'), 'the stale dialog never opens after the same-task cancel').toBeHidden()
  const settled = await page.evaluate(() => (window as unknown as { __qaSettled: { caller: string; value: boolean }[] }).__qaSettled)
  expect(settled).toEqual([{ caller: 'early', value: false }])
})

test('the owner form admits one same-task duplicate submit and a later confirmation still works', async ({ page }) => {
  const requests: string[] = []
  await page.route('**/api/v1/admin/**', route => {
    requests.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`)
    return route.fulfill({ status: 503, body: '' })
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.evaluate(async () => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminTextArchive } = await import('/src/channel/AdminTextArchive.vue')
    const categories = [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: [
      { id: 'qa-first', name: 'QA Первый', kind: 'TEXT', position: 0, description: 'Описание', admissionClosed: false },
    ] }]
    document.body.innerHTML = '<div id="mount"></div>'
    createApp({ render: () => h(AdminTextArchive, { accountId: 'qa-admin', categories, revision: 7, channelId: 'qa-first' }) })
      .use(createPinia()).mount('#mount')
  })
  const trigger = page.locator('.admin-topology-form button[type="submit"]')
  const dialog = page.getByRole('dialog', { name: 'Подтверждение архивации' })
  await page.evaluate(() => {
    const form = document.querySelector('.admin-topology-form')!
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
  await expect(dialog, 'the duplicate submit is refused before a second admission opens').toBeVisible()
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(dialog).toBeHidden()
  expect(requests, 'the cancelled duplicate never mutates').toHaveLength(0)
  await trigger.click()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Архивировать канал', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('503')
  expect(requests, 'the later legitimate confirmation admits exactly one DELETE').toHaveLength(1)
  expect(requests[0]).toContain('DELETE /api/v1/admin/channels/qa-first')
})