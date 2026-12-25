import { expect, test } from '@playwright/test'
import { adminTab, mountTelemetryShell, telemetryBody, telemetryEndpoint, telemetryMode, telemetryRefreshOf, telemetryReply, visibleTelemetryLabel } from './installation_telemetry_refresh_fixture'

// The installation-telemetry read control next to the untouched setup/disable writes on the real
// admin shell. The aggregate section busy and the natively disabled consent controls still cover
// any in-flight update, but the read control itself announces only the real admitted GET: during a
// held unrelated setup PATCH it stays disabled and idle with no aria-busy, a same-task synthetic
// refresh issues no duplicate read, and the central opt-in still needs the explicit consent and
// sends exactly the confirmed body. The read admission never steals an independent focus and an
// abandoned generation — a real KeepAlive deactivation during the held read — neither applies its
// late answer nor hands the focus back.

test('a held unrelated setup PATCH keeps the refresh disabled and idle while the exact confirmed body is sent once', async ({ page }) => {
  let reads = 0, patches = 0, sent: unknown = null
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/telemetry', async route => {
    if (route.request().method() === 'PATCH') {
      patches++; sent = route.request().postDataJSON()
      await held
      await route.fulfill(telemetryReply(telemetryBody('central')))
      return
    }
    reads++
    await route.fulfill(telemetryReply(telemetryBody()))
  })
  await mountTelemetryShell(page)
  await expect(telemetryMode(page)).toHaveText('Только локально')
  const refresh = telemetryRefreshOf(page)
  await expect(refresh).toHaveClass(/action-button--secondary/)
  const connect = page.getByRole('button', { name: 'Подключить центр' })
  await telemetryEndpoint(page).fill('https://central.example.test')
  await expect(connect).toBeDisabled()
  expect(patches, 'the explicit confirmation precondition blocks the opt-in').toBe(0)
  await page.getByRole('checkbox').check()
  await connect.click()
  await expect(refresh).toBeDisabled()
  await expect(refresh).not.toHaveAttribute('aria-busy')
  await expect(visibleTelemetryLabel(refresh)).toHaveText('Обновить состояние')
  // A same-task synthetic refresh over the held write is rejected by the owner gate, and the
  // rendered native disabled gate blocks a real click as well.
  await refresh.evaluate(element => { element.click(); element.click() })
  await refresh.dispatchEvent('click')
  expect(reads, 'the held write issues no duplicate GET').toBe(1)
  release()
  await expect(telemetryMode(page)).toHaveText('Метрики и очищенные traces')
  expect(patches, 'the opt-in issues exactly one PATCH').toBe(1)
  expect(sent).toEqual({ mode: 'central', endpoint: 'https://central.example.test', confirmed: true })
  expect(Object.keys(sent as object).sort(), 'the PATCH body carries exactly the confirmed fields').toEqual(['confirmed', 'endpoint', 'mode'])
  expect(reads, 'the write issues no extra GET').toBe(1)
  await expect(refresh).toBeEnabled()
  await expect(visibleTelemetryLabel(refresh)).toHaveText('Обновить состояние')
})

test('an abandoned generation from a real deactivation neither applies its late answer nor re-focuses', async ({ page }) => {
  let reads = 0
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/telemetry', async route => {
    reads++
    if (reads === 2) { await held; try { await route.fulfill(telemetryReply(telemetryBody('central'))) } catch { /* the owner aborted it */ } return }
    await route.fulfill(telemetryReply(telemetryBody()))
  })
  await mountTelemetryShell(page)
  await expect(telemetryMode(page)).toHaveText('Только локально')
  const refresh = telemetryRefreshOf(page)
  await refresh.focus()
  await refresh.evaluate(element => element.click())
  await expect(refresh).toBeDisabled()
  await expect(visibleTelemetryLabel(refresh)).toHaveText('Проверяем…')
  // The rendered disabled gate drops the focus to the body, so the abandoned handoff is observable.
  await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true)
  // Programmatic tab activation switches the real KeepAlive section without moving the focus.
  await adminTab(page, 'Медиа').evaluate(element => element.click())
  await adminTab(page, 'Гильдия').evaluate(element => element.click())
  await expect(telemetryMode(page)).toHaveText('Только локально')
  expect(reads, 'the reactivation re-reads exactly once').toBe(3)
  release()
  await page.waitForTimeout(120)
  await expect(telemetryMode(page)).toHaveText('Только локально')
  expect(reads, 'the abandoned generation issues no extra GET').toBe(3)
  expect(await page.evaluate(() => document.activeElement === document.body), 'the abandoned generation never re-focuses').toBe(true)
  await expect(refresh).toBeEnabled()
  await expect(refresh).not.toHaveAttribute('aria-busy')
  await expect(visibleTelemetryLabel(refresh)).toHaveText('Обновить состояние')
})