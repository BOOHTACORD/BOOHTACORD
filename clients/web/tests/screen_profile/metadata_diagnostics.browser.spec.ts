import { expect, test } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

test('renders sender configuration provenance separately from unknown measurements', async ({ page }) => {
  await page.goto('/tests/screen_profile/metadata_diagnostics.fixture.html')
  await page.getByLabel('Статистика', { exact: true }).click()
  const panel = page.getByRole('dialog', { name: 'Статистика трансляции' })
  await panel.getByText('Диагностика', { exact: true }).click()
  await expect(panel).toBeVisible()
  await expect(panel).toContainText('Конфигурация передана отправителем')
  await expect(panel).toContainText('SDK отправителя · лимиты, не измеренный FPS')
  const value = (label: string) => panel.getByText(label, { exact: true }).locator('..').locator('dd')
  await expect(value('Требуемый захват')).toHaveText('1920 × 1080 · 60 FPS')
  for (const label of ['Фактический захват', 'Кодируется', 'Отправлено']) {
    await expect(value(label)).toHaveText('Нет данных')
  }
  await expect(value('Фактический захват, Кодируется, Отправлено'))
    .toHaveText('Нет сопоставимых данных источника или счётчиков за интервал')
  await expect(panel).not.toContainText('Возраст измерения')
  await expect(panel).not.toContainText('capture-age')
  await expect(panel).not.toContainText('Возраст захвата неизвестен')
  await expect(panel.getByRole('heading', { name: 'Недоступно' })).toBeVisible()
  const receiver = panel.getByRole('region', { name: 'У вас', exact: true })
  for (const label of ['Получено кадров', 'Декодировано', 'Показано']) {
    await expect(receiver.getByText(label, { exact: true }).locator('..').locator('dd')).toHaveText('Нет данных')
  }
  await expect(panel.getByRole('region', { name: 'Недоступно' }))
    .toContainText('Статистика выбранного видео receiver ещё не получена.')
  await page.evaluate(() => (window as unknown as { qaDescriptorState: (kind: string) => void }).qaDescriptorState('updating'))
  await expect(panel).toContainText('Обновление конфигурации ожидается')
  await page.evaluate(() => (window as unknown as { qaDescriptorState: (kind: string) => void }).qaDescriptorState('idle'))
  await expect(panel).toContainText('Предыдущая конфигурация · трансляция завершена')
  await page.evaluate(() => (window as unknown as { qaDescriptorState: (kind: string) => void }).qaDescriptorState('missing'))
  await expect(panel).toContainText('Нет подтверждения от отправителя')
  await expect(panel).not.toContainText('SDK отправителя · лимиты, не измеренный FPS')
})

for (const width of [320, 393, 1440]) {
  test(`configuration panel remains scrollable and named at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/tests/screen_profile/metadata_diagnostics.fixture.html')
    await page.getByLabel('Статистика', { exact: true }).click()
    const panel = page.getByRole('dialog', { name: 'Статистика трансляции' })
    await panel.getByText('Диагностика', { exact: true }).click()
    await expect(panel).toBeVisible()
    await expect(panel).toContainText('SDK отправителя · лимиты, не измеренный FPS')
    const bounds = await panel.boundingBox()
    expect(bounds).not.toBeNull()
    expect(bounds!.y).toBeGreaterThanOrEqual(0)
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(900)
    expect(bounds?.x).toBeGreaterThanOrEqual(0)
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width)
    const out = resolve('../../.out/qa-batch5-20261013/reader328/web')
    mkdirSync(out, { recursive: true })
    await page.screenshot({ path: resolve(out, `remote-config-${width}.png`) })
    await panel.getByRole('button', { name: 'Копировать статистику' }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: resolve(out, `remote-config-${width}-lower.png`) })
    await page.getByRole('button', { name: 'Закрыть статистику', exact: true }).last().click()
    await expect(panel).not.toBeVisible()
  })
}

test('repositions the open diagnostics panel when receiver measurements arrive', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 700 })
  await page.goto('/tests/screen_profile/metadata_diagnostics.fixture.html')
  await page.addStyleTag({ content: '.stream-diagnostics { position: fixed; right: 16px; bottom: 16px; }' })
  await page.getByLabel('Статистика', { exact: true }).click()
  const panel = page.getByRole('dialog', { name: 'Статистика трансляции' })
  await expect(panel).toBeVisible()
  await page.evaluate(() => (window as unknown as { qaReceiverMetrics: () => void }).qaReceiverMetrics())
  await expect.poll(async () => {
    const bounds = await panel.boundingBox()
    return bounds ? bounds.y + bounds.height : Number.POSITIVE_INFINITY
  }).toBeLessThanOrEqual(700)
  const summary = panel.locator('.stream-diagnostics-technical > summary')
  await summary.scrollIntoViewIfNeeded()
  await summary.click()
  await expect(panel.locator('.stream-diagnostics-technical')).toHaveAttribute('open', '')
})
