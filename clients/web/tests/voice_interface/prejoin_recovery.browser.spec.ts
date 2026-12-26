import { expect, test, type Page } from '@playwright/test'

// #965 U18 B packet 8: while a voice restore is in progress the room's prejoin card states the
// same recovery fact as the dock — including the re-admission join under JOINING — never a fresh
// invitation, names no room (the target identity is unavailable on this surface), and keeps the
// join action keyboard-reachable as the intentional switch. A restored connection leaves no stale
// recovery line behind.
const RECOVERING = 'Восстанавливаем голосовое соединение'
const PREJOIN_RECOVERING = `${RECOVERING}…`
const FRESH_JOINING = 'Входим в голос…'

const patch = (page: Page, value: Record<string, unknown>) => page.evaluate(value => (window as any).__voiceFixture.patch(value), value)

async function open(page: Page, width: number, scale = 100) {
  await page.setViewportSize({ width, height: 900 })
  await page.route('**/api/**', route => route.fulfill({ json: {} }))
  await page.goto(`/tests/voice_interface/fixture.html?scale=${scale}`)
}

const prejoinTitle = (page: Page) => page.locator('#voice-prejoin-title')
const prejoinCard = (page: Page) => page.locator('.voice-prejoin-card')
const dockStatus = (page: Page) => page.getByTestId('voice-dock').getByRole('status')

test('the prejoin states the recovery beside the dock recovery line while the loop waits', async ({ page }, info) => {
  await open(page, 1440)
  await patch(page, { active: false, state: 'RECONNECTING', recovering: true })
  await expect(prejoinTitle(page)).toHaveText(PREJOIN_RECOVERING)
  await expect(dockStatus(page)).toHaveText(RECOVERING)
  await expect(prejoinCard(page)).not.toContainText(/Войти в голос|Входим в голос/)
  await expect(prejoinCard(page)).not.toContainText('Восстановлено')
  await page.screenshot({ path: info.outputPath('prejoin-reconnecting-1440.png') })
})

test('the recovery re-admission under JOINING reads as recovery on both surfaces', async ({ page }) => {
  await open(page, 1440)
  await patch(page, { active: false, state: 'JOINING', recovering: true })
  await expect(prejoinTitle(page)).toHaveText(PREJOIN_RECOVERING)
  await expect(dockStatus(page)).toHaveText(RECOVERING)
  await expect(prejoinCard(page)).not.toContainText(FRESH_JOINING)
})

test('a fresh join keeps its own invitation while no recovery runs', async ({ page }) => {
  await open(page, 1440)
  await patch(page, { active: false, state: 'JOINING', recovering: false })
  await expect(prejoinTitle(page)).toHaveText(FRESH_JOINING)
  await patch(page, { state: 'IDLE' })
  await expect(prejoinTitle(page)).toHaveText('Войти в голос')
})

test('the join action stays keyboard-reachable as the intentional switch during recovery', async ({ page }) => {
  await open(page, 1440)
  await patch(page, { active: false, state: 'RECONNECTING', recovering: true })
  const join = prejoinCard(page).getByRole('button', { name: 'Войти', exact: true })
  await expect(join).toBeVisible()
  await join.focus()
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => (window as any).__voiceFixture.events)).toContain('join')
  await expect(prejoinTitle(page)).toHaveText(FRESH_JOINING)
})

test('the narrow prejoin keeps the recovery line beside the narrow dock', async ({ page }, info) => {
  await open(page, 390)
  await patch(page, { active: false, state: 'RECONNECTING', recovering: true })
  await expect(prejoinTitle(page)).toHaveText(PREJOIN_RECOVERING)
  await page.getByTestId('voice-nearby-toggle').click()
  await expect(dockStatus(page)).toHaveText(RECOVERING)
  await page.screenshot({ path: info.outputPath('prejoin-reconnecting-390.png') })
})

test('the recovery card stays reachable at 200% text', async ({ page }, info) => {
  await open(page, 1440, 200)
  await patch(page, { active: false, state: 'RECONNECTING', recovering: true })
  const join = prejoinCard(page).getByRole('button', { name: 'Войти', exact: true })
  await expect(join).toBeVisible()
  await join.scrollIntoViewIfNeeded()
  const box = await join.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(1440)
  expect(box!.y).toBeGreaterThanOrEqual(0)
  expect(box!.y + box!.height).toBeLessThanOrEqual(900)
  await page.screenshot({ path: info.outputPath('prejoin-reconnecting-200.png') })
})

test('a restored connection leaves no stale recovery line behind', async ({ page }) => {
  await open(page, 1440)
  await patch(page, { active: false, state: 'RECONNECTING', recovering: true })
  await expect(prejoinTitle(page)).toHaveText(PREJOIN_RECOVERING)
  await patch(page, { active: true, state: 'CONNECTED', recovering: false })
  await expect(prejoinTitle(page)).toHaveCount(0)
  await expect(dockStatus(page)).toHaveText('Голос подключён')
  await expect(page.locator('body')).not.toContainText('Восстанавливаем')
})