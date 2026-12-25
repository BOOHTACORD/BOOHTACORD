import { expect, test, type Page } from '@playwright/test'

// #965 U18 B packet 11: the prejoin and the dock render the capacity/transfer conflict facts —
// an existing connection in another window or on another device, a busy window of this browser,
// a full room and a pending transfer — each as its own honest line, never a raw contract code
// and never a success claim before the owner confirms the session. The literals mirror the
// canonical mapping (src/voice/connection_state/join_error.ts, pinned exactly in
// join_capacity_transfer_vocabulary.spec.ts) so a wording drift fails this battery too; the
// ERROR/transfer rendering channels are inherited, so this battery is a surface-contract guard.
const CAPACITY = 'В голосовом канале уже 20 участников.'
const OTHER_DEVICE = 'Голос уже подключён в другом окне или на другом устройстве.'
const BROWSER_BUSY = 'Другое окно этого браузера использует голос. Дождитесь его завершения или закройте это окно, затем повторите попытку.'
const TRANSFER_PROGRESS = 'Переносим голосовое подключение…'

const patch = (page: Page, value: Record<string, unknown>) => page.evaluate(value => (window as any).__voiceFixture.patch(value), value)

async function open(page: Page, width: number, scale = 100) {
  await page.setViewportSize({ width, height: 900 })
  await page.route('**/api/**', route => route.fulfill({ json: {} }))
  await page.goto(`/tests/voice_interface/fixture.html?scale=${scale}`)
}

const prejoinAlert = (page: Page) => page.locator('.voice-prejoin').getByRole('alert')
const dockStatus = (page: Page) => page.getByTestId('voice-dock').getByRole('status')

test('the existing-connection conflict renders as the server fact beside the dock status', async ({ page }, info) => {
  await open(page, 1440)
  await patch(page, { state: 'ERROR', active: false, error: OTHER_DEVICE })
  await expect(prejoinAlert(page)).toHaveText(OTHER_DEVICE)
  await expect(prejoinAlert(page)).not.toContainText(/отклонён|20 участников/)
  await expect(dockStatus(page)).toHaveText('Не удалось подключиться')
  await page.screenshot({ path: info.outputPath('capacity-transfer-device-1440.png') })
})

test('the busy-window line stays distinct from another device and keeps its conditioned retry', async ({ page }, info) => {
  await open(page, 1440)
  await patch(page, { state: 'ERROR', active: false, error: BROWSER_BUSY })
  await expect(prejoinAlert(page)).toHaveText(BROWSER_BUSY)
  await expect(prejoinAlert(page)).not.toContainText(/устройств/)
  await expect(prejoinAlert(page)).toContainText(/дождитесь|закройте/)
  await page.screenshot({ path: info.outputPath('capacity-transfer-busy-1440.png') })
})

test('the capacity line never borrows the device or transfer wording', async ({ page }) => {
  await open(page, 1440)
  await patch(page, { state: 'ERROR', active: false, error: CAPACITY })
  await expect(prejoinAlert(page)).toHaveText(CAPACITY)
  await expect(prejoinAlert(page)).not.toContainText(/другом|устройств|перенос/)
})

test('a pending transfer announces progress, never a confirmation dialog or a success claim', async ({ page }, info) => {
  await open(page, 1440)
  await patch(page, { state: 'JOINING', active: false, transferRequired: true })
  await expect(page.locator('.voice-prejoin').getByRole('status').filter({ hasText: TRANSFER_PROGRESS })).toBeVisible()
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('capacity-transfer-pending-1440.png') })
})

test('the manual join stays keyboard-reachable beside the conflict line', async ({ page }) => {
  await open(page, 1440)
  await patch(page, { state: 'ERROR', active: false, error: OTHER_DEVICE })
  const join = page.getByRole('button', { name: 'Войти', exact: true })
  await join.focus()
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => (window as any).__voiceFixture.events)).toContain('join')
})

test('the busy-window line and the actions stay inside the viewport at 200% text', async ({ page }, info) => {
  await open(page, 1440, 200)
  await patch(page, { state: 'ERROR', active: false, error: BROWSER_BUSY })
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
  await page.screenshot({ path: info.outputPath('capacity-transfer-busy-1440-200.png') })
})

test('the narrow room keeps the conflict line and the actions reachable', async ({ page }, info) => {
  await open(page, 390)
  await patch(page, { state: 'ERROR', active: false, error: OTHER_DEVICE })
  await expect(prejoinAlert(page)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('capacity-transfer-device-390.png') })
})