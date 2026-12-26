import { expect, test, type Page } from '@playwright/test'

// #965 U18 B packet 7: the dock progress lines keep the initial join (admission/credential pending)
// apart from recovery (in-progress restore, cancellable, never a completed recovery), and the dock
// never names a room it has not actually reached.
const JOINING = 'Подключаемся к голосовому каналу'
const RECONNECTING = 'Восстанавливаем голосовое соединение'
const CANCEL = 'Отменить восстановление'
const ROOM_NAME = 'Общая голосовая комната'

const patch = (page: Page, value: Record<string, unknown>) => page.evaluate(value => (window as any).__voiceFixture.patch(value), value)

async function open(page: Page, width: number, scale = 100) {
  await page.setViewportSize({ width, height: 900 })
  await page.route('**/api/**', route => route.fulfill({ json: {} }))
  await page.goto(`/tests/voice_interface/fixture.html?scale=${scale}`)
}

test('the dock join line reads as pending admission without recovery or success wording', async ({ page }, info) => {
  await open(page, 1440)
  await patch(page, { active: false, state: 'JOINING' })
  const dock = page.getByTestId('voice-dock')
  await expect(dock.getByRole('status')).toHaveText(JOINING)
  await expect(dock.getByRole('button', { name: CANCEL })).toHaveCount(0)
  await expect(dock).not.toContainText(/Восстанавливаем|Голос подключён/)
  await page.screenshot({ path: info.outputPath('dock-joining-1440.png') })
})

test('the dock recovery line keeps keyboard-operable cancellation at 1440', async ({ page }) => {
  await open(page, 1440)
  await patch(page, { active: false, state: 'RECONNECTING' })
  const dock = page.getByTestId('voice-dock')
  await expect(dock.getByRole('status')).toHaveText(RECONNECTING)
  const cancel = dock.getByRole('button', { name: CANCEL, exact: true })
  await expect(cancel).toBeVisible()
  await cancel.focus()
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => (window as any).__voiceFixture.events)).toEqual(['leave'])
  await expect(cancel).toHaveCount(0)
})

test('the dock recovery line stays reachable and cancelable at 200% text', async ({ page }, info) => {
  await open(page, 1440, 200)
  await patch(page, { active: false, state: 'RECONNECTING' })
  await page.getByTestId('voice-nearby-toggle').click()
  const dock = page.getByTestId('voice-dock')
  await expect(dock.getByRole('status')).toHaveText(RECONNECTING)
  const cancel = dock.getByRole('button', { name: CANCEL, exact: true })
  await expect(cancel).toBeVisible()
  const box = await cancel.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(1440)
  expect(box!.y).toBeGreaterThanOrEqual(0)
  expect(box!.y + box!.height).toBeLessThanOrEqual(900)
  await page.screenshot({ path: info.outputPath('dock-reconnecting-200.png') })
})

test('the narrow dock keeps the recovery line and Space activates cancellation', async ({ page }) => {
  await open(page, 390)
  await patch(page, { active: false, state: 'RECONNECTING' })
  await page.getByTestId('voice-nearby-toggle').click()
  const dock = page.getByTestId('voice-dock')
  await expect(dock.getByRole('status')).toHaveText(RECONNECTING)
  const cancel = dock.getByRole('button', { name: CANCEL, exact: true })
  await expect(cancel).toBeVisible()
  await cancel.focus()
  await page.keyboard.press('Space')
  expect(await page.evaluate(() => (window as any).__voiceFixture.events)).toEqual(['leave'])
  await expect(cancel).toHaveCount(0)
})

test('the dock never names a room during progress while a previous session is still bound', async ({ page }) => {
  await open(page, 1440)
  await patch(page, { active: true, state: 'JOINING' })
  const dock = page.getByTestId('voice-dock')
  await expect(dock.getByRole('status')).toHaveText(JOINING)
  await expect(dock).not.toContainText(ROOM_NAME)
  await patch(page, { state: 'RECONNECTING' })
  await expect(dock.getByRole('status')).toHaveText(RECONNECTING)
  await expect(dock).not.toContainText(ROOM_NAME)
})