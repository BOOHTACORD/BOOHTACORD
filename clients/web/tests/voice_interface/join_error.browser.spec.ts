import { expect, test, type Page } from '@playwright/test'

// #965 U18 B packet 10: the prejoin and the dock render the owner's mapped join error — a
// definite denial names its reason and allowed step, the origin rejection promises no retry,
// the ran-out deadline stays an uncertain wait, and the ERROR surface keeps the inherited
// explicit-retry policy (the join actions stay enabled and keyboard-reachable). The literals
// mirror the canonical mapping (src/voice/connection_state/join_error.ts, pinned exactly in
// join_error_vocabulary.spec.ts) so a wording drift fails this battery too.
const CHANNEL_UNAVAILABLE = 'Вход в этот голосовой канал недоступен. Выберите другой голосовой канал.'
const SECURITY = 'Сервер отклонил подключение по настройкам безопасности. Откройте приложение по его основному адресу или обратитесь к администратору.'
const DEADLINE = 'Превышено время ожидания голосового подключения. Проверьте состояние подключения перед повторным входом.'

const patch = (page: Page, value: Record<string, unknown>) => page.evaluate(value => (window as any).__voiceFixture.patch(value), value)

async function open(page: Page, width: number, scale = 100) {
  await page.setViewportSize({ width, height: 900 })
  await page.route('**/api/**', route => route.fulfill({ json: {} }))
  await page.goto(`/tests/voice_interface/fixture.html?scale=${scale}`)
}

const prejoinAlert = (page: Page) => page.locator('.voice-prejoin').getByRole('alert')
const dockStatus = (page: Page) => page.getByTestId('voice-dock').getByRole('status')

test('a definite denial renders its reason and keeps the explicit retry actions', async ({ page }, info) => {
  await open(page, 1440)
  await patch(page, { state: 'ERROR', active: false, error: CHANNEL_UNAVAILABLE })
  await expect(prejoinAlert(page)).toHaveText(CHANNEL_UNAVAILABLE)
  await expect(dockStatus(page)).toHaveText('Не удалось подключиться')
  const join = page.getByRole('button', { name: 'Войти', exact: true })
  await expect(join).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Без микрофона', exact: true })).toBeEnabled()
  await page.screenshot({ path: info.outputPath('join-error-denied-1440.png') })
  await join.focus()
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => (window as any).__voiceFixture.events)).toContain('join')
})

test('the origin rejection renders without a retry promise', async ({ page }) => {
  await open(page, 1440)
  await patch(page, { state: 'ERROR', active: false, error: SECURITY,
    joinOutcome: { kind: 'denied', channelId: 'voice-fixture' } })
  await expect(prejoinAlert(page)).toHaveText(SECURITY)
  await expect(prejoinAlert(page)).not.toContainText(/повтор|попробуй/)
  const join = page.getByRole('button', { name: 'Войти', exact: true })
  await expect(join).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Без микрофона', exact: true })).toBeDisabled()
  await patch(page, { joinOutcome: { kind: 'denied', channelId: 'another-room' } })
  await expect(join).toBeEnabled()
  await expect(dockStatus(page)).toHaveText('Не удалось подключиться')
})

test('the ran-out deadline renders as an uncertain wait, not a failure claim', async ({ page }, info) => {
  await open(page, 1440)
  await patch(page, { state: 'ERROR', active: false, error: DEADLINE,
    joinOutcome: { kind: 'timeout', channelId: 'voice-fixture' } })
  await expect(dockStatus(page)).toHaveText('Статус подключения неизвестен')
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeEnabled()
  await expect(prejoinAlert(page)).toHaveText(DEADLINE)
  await expect(prejoinAlert(page)).not.toContainText(/не удалось|отклонён/)
  expect(DEADLINE).not.toBe(CHANNEL_UNAVAILABLE)
  await page.screenshot({ path: info.outputPath('join-error-deadline-1440.png') })
})

test('the denial line and the retry actions stay inside the viewport at 200% text', async ({ page }, info) => {
  await open(page, 1440, 200)
  await patch(page, { state: 'ERROR', active: false, error: CHANNEL_UNAVAILABLE })
  const alert = prejoinAlert(page)
  await expect(alert).toBeVisible()
  await alert.scrollIntoViewIfNeeded()
  const box = await alert.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(1440)
  const join = page.getByRole('button', { name: 'Войти', exact: true })
  await join.scrollIntoViewIfNeeded()
  const joinBox = await join.boundingBox()
  expect(joinBox!.x).toBeGreaterThanOrEqual(0)
  expect(joinBox!.x + joinBox!.width).toBeLessThanOrEqual(1440)
  await page.screenshot({ path: info.outputPath('join-error-denied-1440-200.png') })
})

test('the narrow room keeps the denial line and the actions reachable', async ({ page }, info) => {
  await open(page, 390)
  await patch(page, { state: 'ERROR', active: false, error: CHANNEL_UNAVAILABLE })
  await expect(prejoinAlert(page)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeVisible()
  await expect(prejoinAlert(page)).toHaveText(CHANNEL_UNAVAILABLE)
  await expect(page.getByTestId('voice-nearby-toggle')).toHaveCount(0)
  await expect(page.getByTestId('voice-dock').getByRole('status', { includeHidden: true })).toHaveText('Не удалось подключиться')
  await page.screenshot({ path: info.outputPath('join-error-denied-390.png') })
})
