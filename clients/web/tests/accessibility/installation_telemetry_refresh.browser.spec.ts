import { expect, test } from '@playwright/test'
import { mountTelemetryShell, telemetryAlert, telemetryBody, telemetryEndpoint, telemetryMode, telemetryRefreshOf, telemetryReply, visibleTelemetryLabel } from './installation_telemetry_refresh_fixture'

// The actual installation-telemetry read on the real admin shell. The only read trigger is the
// section refresh: it renders through the shared secondary ActionButton with the reserved
// «Проверяем…» pair and is truthfully busy and natively disabled for the real automatic and
// explicit reads. The owner's synchronous admission gate rejects same-task duplicates, the rendered
// disabled gate drops the focus to the body while the read is held, an invalid answer keeps the
// earlier local state with the filled endpoint draft and the checked consent until an explicit
// retry, and only a successful read clears the consent — exactly one GET per admitted attempt and
// no automatic replay.

test('the automatic initial read is truthfully busy and disabled until the first answer lands', async ({ page }) => {
  let reads = 0
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/telemetry', async route => {
    reads++
    if (reads === 1) { await held; await route.fulfill(telemetryReply(telemetryBody())); return }
    await route.fulfill(telemetryReply(telemetryBody()))
  })
  await mountTelemetryShell(page)
  const refresh = telemetryRefreshOf(page)
  await expect(refresh).toHaveClass(/action-button--secondary/)
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await expect(refresh).toBeDisabled()
  await expect(visibleTelemetryLabel(refresh)).toHaveText('Проверяем…')
  release()
  await expect(telemetryMode(page)).toHaveText('Только локально')
  await expect(refresh).not.toHaveAttribute('aria-busy')
  await expect(refresh).toBeEnabled()
  await expect(visibleTelemetryLabel(refresh)).toHaveText('Обновить состояние')
  expect(reads, 'the initial read issues exactly one GET').toBe(1)
})

test('the explicit refresh admits one held GET, keeps the filled draft through the invalid answer, restores the focus and clears the consent only on success', async ({ page }) => {
  let reads = 0
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/telemetry', async route => {
    reads++
    if (reads === 1) { await route.fulfill(telemetryReply(telemetryBody())); return }
    if (reads === 2) { await held; await route.fulfill(telemetryReply('{}', 503)); return }
    await route.fulfill(telemetryReply(telemetryBody('local_only', 'exporting')))
  })
  await mountTelemetryShell(page)
  await expect(telemetryMode(page)).toHaveText('Только локально')
  const refresh = telemetryRefreshOf(page)
  await expect(refresh).toHaveClass(/action-button--secondary/)
  const idleBox = await refresh.boundingBox()
  await telemetryEndpoint(page).fill('https://central.example.test')
  await page.getByRole('checkbox').check()
  await refresh.focus()
  // Two actual clicks in one task before the rendered busy prop can flush, then one dispatch once
  // the rendered busy gate is live: the explicit read is admitted exactly once through both.
  await refresh.evaluate(element => { element.click(); element.click() })
  await refresh.dispatchEvent('click')
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await expect(refresh).toBeDisabled()
  await expect(visibleTelemetryLabel(refresh)).toHaveText('Проверяем…')
  expect(reads, 'the same-task duplicates admit exactly one explicit GET').toBe(2)
  const busyBox = await refresh.boundingBox()
  expect(Math.abs(busyBox!.width - idleBox!.width), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  expect(Math.abs(busyBox!.height - idleBox!.height), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  release()
  await expect(telemetryAlert(page)).toContainText('Не удалось изменить телеметрию')
  await expect(telemetryMode(page)).toHaveText('Только локально')
  await expect(telemetryEndpoint(page)).toHaveValue('https://central.example.test')
  await expect(page.getByRole('checkbox')).toBeChecked()
  await expect(refresh).not.toHaveAttribute('aria-busy')
  await expect(refresh).toBeEnabled()
  await expect(refresh).toBeFocused()
  await refresh.click()
  await expect(telemetryAlert(page)).toHaveCount(0)
  await expect(page.getByRole('checkbox')).not.toBeChecked()
  expect(reads, 'the failed read and the explicit retry issue exactly three GETs').toBe(3)
})