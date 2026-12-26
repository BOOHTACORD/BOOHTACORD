import { expect, test } from '@playwright/test'

for (const width of [390, 1440]) {
  test(`pending voice recovery can be cancelled at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 })
    await page.route('**/api/**', route => route.fulfill({ json: {} }))
    await page.goto('/tests/voice_interface/fixture.html')
    await page.evaluate(() => (window as any).__voiceFixture.patch({ active: false, state: 'RECONNECTING' }))
    if (width === 390) await page.getByTestId('voice-nearby-toggle').click()
    const button = page.getByTestId('voice-dock').getByRole('button', { name: 'Отменить восстановление', exact: true })
    await expect(button).toBeVisible()
    await page.screenshot({ path: info.outputPath(`pending-cancel-${width}.png`) })
    await button.click()
    expect(await page.evaluate(() => (window as any).__voiceFixture.events)).toEqual(['leave'])
    await expect(button).toHaveCount(0)
  })
}
