import { type Locator, type Page, expect, test } from '@playwright/test'
import { mountAdminTopology, selectTextChannel } from './action_button_fixture'

// The busy label swap must never resize the shared control: the idle and busy labels are
// reserved in one grid stack, so the real admin destructive submits keep one bounding box in
// both dimensions across the swap at desktop and 393x852/200% geometry, while pending keeps
// a single accessible name, aria-busy + native disabled and the component gate against
// duplicate mutations. Widths are compared on the actual controls, not on label rectangles.

interface HeldMutations { requests: () => number; release: () => void }

async function holdMutations(page: Page): Promise<HeldMutations> {
  let requests = 0
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/**', async route => {
    if (route.request().method() === 'GET') { await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); return }
    requests++
    await held
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Сервис временно недоступен.' } }) })
  })
  return { requests: () => requests, release }
}

interface BusyCase { dialog: string; confirm: string; idle: string; busy: string; form: Locator; tag: string }

async function assertBusyStability(page: Page, submit: Locator, held: HeldMutations, options: BusyCase): Promise<void> {
  await submit.scrollIntoViewIfNeeded()
  const idleBox = await submit.boundingBox()
  await submit.click()
  const dialog = page.getByRole('dialog', { name: options.dialog })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: options.confirm, exact: true }).click()
  const pending = page.getByRole('button', { name: options.busy, exact: true })
  await expect(pending).toHaveAttribute('aria-busy', 'true')
  await expect(pending).toBeDisabled()
  // One accessible name only: the hidden idle label never joins the busy name.
  await expect(pending).toHaveCount(1)
  await pending.scrollIntoViewIfNeeded()
  const busyBox = await pending.boundingBox()
  expect(Math.abs(busyBox!.width - idleBox!.width), `${options.tag} busy width stays stable`).toBeLessThanOrEqual(1)
  expect(Math.abs(busyBox!.height - idleBox!.height), `${options.tag} busy height stays stable`).toBeLessThanOrEqual(1)
  await pending.dispatchEvent('click')
  await options.form.evaluate(form => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(held.requests(), `${options.tag} duplicate command is ignored while busy`).toBe(1)
  held.release()
  const idle = page.getByRole('button', { name: options.idle, exact: true })
  await expect(idle).toBeEnabled()
  await expect(idle).toHaveCount(1)
}

test('the archive destructive submit keeps one bounding box across the busy swap at desktop', async ({ page }) => {
  const held = await holdMutations(page)
  await mountAdminTopology(page)
  await selectTextChannel(page)
  await assertBusyStability(page, page.locator('.admin-topology-danger .admin-topology-form > button[type=submit]'), held,
    { dialog: 'Подтверждение архивации', confirm: 'Архивировать канал', idle: 'Архивировать канал', busy: 'Архивируем…', form: page.locator('.admin-topology-danger form'), tag: 'archive-desktop' })
})

test('the archive destructive submit keeps one bounding box across the busy swap at 393x852 root text 200%', async ({ page }) => {
  const held = await holdMutations(page)
  await mountAdminTopology(page, { width: 393, height: 852, scale: 2 })
  await selectTextChannel(page)
  await assertBusyStability(page, page.locator('.admin-topology-danger .admin-topology-form > button[type=submit]'), held,
    { dialog: 'Подтверждение архивации', confirm: 'Архивировать канал', idle: 'Архивировать канал', busy: 'Архивируем…', form: page.locator('.admin-topology-danger form'), tag: 'archive-393-200' })
})

test('the voice-close destructive submit keeps one bounding box across the busy swap', async ({ page }) => {
  const held = await holdMutations(page)
  await mountAdminTopology(page)
  await page.getByRole('button', { name: 'Выбрать голосовой канал Команда', exact: true }).click()
  await assertBusyStability(page, page.locator('.admin-topology-danger .admin-topology-form > button[type=submit]'), held,
    { dialog: 'Подтверждение закрытия', confirm: 'Закрыть вход', idle: 'Закрыть вход', busy: 'Закрываем вход…', form: page.locator('.admin-topology-danger form'), tag: 'voice-close' })
})