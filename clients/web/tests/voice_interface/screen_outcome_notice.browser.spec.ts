import { expect, test, type Page } from '@playwright/test'

// #965 U18 B packet 5 (packet-4 follow-up): the settled screen publisher outcomes render in the
// connected room as neutral status lines — a cancelled picker and an ended source each keep their
// own calm canonical text (pinned exactly in src/voice/screen_outcome_notices.spec.ts), never the
// error line, and nothing renders while the channel is silent. The literals here mirror the
// canonical mapping so a wording drift fails this battery too.
const CANCELLED = 'Выбор источника отменён. Откройте демонстрацию снова, когда будете готовы.'
const STOPPED = 'Источник демонстрации завершён. Выберите его снова, чтобы продолжить показ.'

const patch = (page: Page, value: Record<string, unknown>) => page.evaluate(value => (window as any).__voiceFixture.patch(value), value)
async function openRoom(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route('**/api/**', route => route.request().url().includes('/avatar')
    ? route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#278b82"/></svg>' })
    : route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
  await page.goto('/tests/voice_interface/fixture.html')
  await expect(page.locator('.voice-room-controls').first()).toBeVisible()
}

test('the cancelled outcome settles as a calm status line, never as an error', async ({ page }) => {
  await openRoom(page)
  await patch(page, { screenNotice: CANCELLED })

  const notice = page.locator('.screen-outcome-notice')
  await expect(notice).toHaveText(CANCELLED)
  await expect(notice).toHaveAttribute('role', 'status')
  await expect(notice).not.toHaveClass(/state-error/)
  await expect(page.locator('.state-error')).toHaveCount(0)
})

test('the ended source settles with its own distinct line', async ({ page }) => {
  await openRoom(page)
  await patch(page, { screenNotice: STOPPED })

  const notice = page.locator('.screen-outcome-notice')
  await expect(notice).toHaveText(STOPPED)
  await expect(notice).not.toContainText('отменён')
  await expect(notice).toHaveAttribute('role', 'status')
  await expect(page.locator('.state-error')).toHaveCount(0)
})

test('no outcome line renders while the room is silent', async ({ page }) => {
  await openRoom(page)
  await expect(page.locator('.screen-outcome-notice')).toHaveCount(0)
})