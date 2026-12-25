import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

declare global {
  interface Window {
    __connectionStatusFixture: {
      patch: (patch: Record<string, unknown>) => void
      events: string[]
    }
  }
}

const CONNECTING = 'Голос подключается…'
const RECOVERING = 'Голос восстанавливается'

function voiceRow(page: Page) {
  return page.getByTestId('connection-status').locator('.connection-status__item').nth(1).locator('.connection-status__label')
}

// #965 U18 B packet 9: the sidebar banner never presents an initial join as recovery. The owner's
// authoritative recovering view (the signal the dock and prejoin consume) separates the recovery
// re-admission under JOINING from a genuine fresh join; the recovery wait keeps the restore line,
// a confirmed connection leaves no stale progress claim, and the rows stay inside the narrow
// sidebar at 200% text. Visibility, tone, chat/roster labels and retry actions are unchanged.
test('a genuine initial join reads as connecting, never recovery', async ({ page }) => {
  await page.goto('/tests/connection_status/fixture.html')
  await page.evaluate(() => window.__connectionStatusFixture.patch({ voice: 'JOINING', voiceRecovering: false }))
  await expect(voiceRow(page)).toHaveText(CONNECTING)
  await expect(voiceRow(page)).not.toContainText(RECOVERING)
})

test('the recovery re-admission under JOINING reads as recovery, never a fresh join', async ({ page }) => {
  await page.goto('/tests/connection_status/fixture.html')
  await page.evaluate(() => window.__connectionStatusFixture.patch({ voice: 'JOINING', voiceRecovering: true }))
  await expect(voiceRow(page)).toHaveText(RECOVERING)
  await expect(voiceRow(page)).not.toContainText(CONNECTING)
})

test('the recovery wait keeps the restore line on the raw state', async ({ page }) => {
  await page.goto('/tests/connection_status/fixture.html')
  await page.evaluate(() => window.__connectionStatusFixture.patch({ voice: 'RECONNECTING' }))
  await expect(voiceRow(page)).toHaveText(RECOVERING)
  await expect(voiceRow(page)).not.toContainText(CONNECTING)
})

test('a confirmed connection replaces the progress line without a stale claim', async ({ page }) => {
  await page.goto('/tests/connection_status/fixture.html')
  await page.evaluate(() => window.__connectionStatusFixture.patch({ voice: 'JOINING', voiceRecovering: false }))
  await expect(voiceRow(page)).toHaveText(CONNECTING)
  await page.evaluate(() => window.__connectionStatusFixture.patch({ voice: 'CONNECTED' }))
  await expect(voiceRow(page)).toHaveText('Голос подключён')
  await expect(page.getByTestId('connection-status')).not.toContainText(CONNECTING)
})

test('the progress rows stay inside the narrow sidebar', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/tests/connection_status/fixture.html')
  await page.evaluate(() => window.__connectionStatusFixture.patch({ voice: 'JOINING', voiceRecovering: false }))
  const panel = page.getByTestId('connection-status')
  await expect(panel).toBeVisible()
  await expect(voiceRow(page)).toBeVisible()
  await expect(voiceRow(page)).toHaveText(CONNECTING)
  const geometry = await panel.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return { panelRight: rect.right, viewportWidth: innerWidth, scrollWidth: document.documentElement.scrollWidth }
  })
  expect(geometry.panelRight).toBeLessThanOrEqual(geometry.viewportWidth)
  expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.viewportWidth)
})

test('the progress rows survive 200 percent text without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/tests/connection_status/fixture.html')
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  await page.evaluate(() => window.__connectionStatusFixture.patch({ voice: 'JOINING', voiceRecovering: true }))
  const panel = page.getByTestId('connection-status')
  await expect(voiceRow(page)).toHaveText(RECOVERING)
  const bounds = await panel.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return { panelRight: rect.right, viewportWidth: innerWidth, scrollWidth: document.documentElement.scrollWidth }
  })
  expect(bounds.panelRight).toBeLessThanOrEqual(bounds.viewportWidth)
  expect(bounds.scrollWidth).toBeLessThanOrEqual(bounds.viewportWidth)
})