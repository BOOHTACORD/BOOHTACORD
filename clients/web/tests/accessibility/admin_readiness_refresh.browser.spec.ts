import { expect, test } from '@playwright/test'
import { mountReadinessShell, readinessAlert, readinessBody, readinessProbe, readinessRefreshOf, readinessReply, readinessStatus, visibleReadinessLabel } from './admin_readiness_refresh_fixture'

// The actual administrator readiness read on the real admin shell. The only read trigger is the
// section refresh: it renders through the shared secondary ActionButton with the reserved
// «Проверяем…» pair and the dynamic «Обновление недоступно» denial label, and it is truthfully
// busy and natively disabled for the real automatic, explicit and monitor reads while a terminal
// denial stays busy-free. The owner's synchronous admission gate rejects same-task duplicates, a
// first answer older than 15 seconds stays marked stale (the one-second tick only ages the copy,
// the stale re-read lives in the mount/activation monitor) until an explicit retry, an invalid
// 503 keeps the earlier dependencies marked stale with the alert, the valid degraded 503 is
// successful useful evidence distinct from that stale failure, the rendered disabled gate hands
// the focus back to the enabled control only, and the denial blocks the synthetic click, the
// monitor and the focus.

test('the automatic initial read is truthfully busy and a stale first answer stays marked stale', async ({ page }) => {
  // Use one time origin for the response and the UI, even if the host stalls between assertions.
  const now = Date.now()
  await page.clock.install({ time: now - 1_000 })
  await page.clock.pauseAt(now)
  let reads = 0
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/readiness', async route => {
    reads++
    if (reads === 1) { await held; await route.fulfill(readinessReply(readinessBody(false, 20_000, now))); return }
    await route.fulfill(readinessReply(readinessBody(false, 0, now + 1_000)))
  })
  await mountReadinessShell(page)
  const refresh = readinessRefreshOf(page)
  await expect(refresh).toHaveClass(/action-button--secondary/)
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await expect(refresh).toBeDisabled()
  await expect(visibleReadinessLabel(refresh)).toHaveText('Проверяем…')
  await expect(readinessStatus(page)).toHaveText('Проверяем готовность сервисов')
  release()
  await expect(readinessStatus(page)).toHaveText('Нет свежего подтверждения готовности')
  await expect(readinessProbe(page, 0)).toHaveText('Устарело')
  expect(reads, 'the held initial read issues exactly one GET').toBe(1)
  const age = page.locator('.admin-readiness > p').filter({ hasText: 'Возраст проверки' })
  await expect(age).toContainText('Возраст проверки: 20 с')
  await page.clock.fastForward(1_000)
  await expect(age).toContainText('Возраст проверки: 21 с')
  await expect(readinessStatus(page)).toHaveText('Нет свежего подтверждения готовности')
  expect(reads, 'the stale first answer is announced, not silently re-read by the tick').toBe(1)
  await refresh.click()
  await expect(readinessStatus(page)).toHaveText('Сервисы готовы')
  await expect(refresh).not.toHaveAttribute('aria-busy')
  await expect(refresh).toBeEnabled()
  await expect(visibleReadinessLabel(refresh)).toHaveText('Обновить проверку')
  expect(reads, 'the explicit retry issues exactly the second GET').toBe(2)
})

test('the explicit refresh admits one held GET, keeps the stale evidence through the invalid 503, restores the focus and distinguishes the valid degraded 503', async ({ page }) => {
  let reads = 0
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/readiness', async route => {
    reads++
    if (reads === 1) { await route.fulfill(readinessReply(readinessBody())); return }
    if (reads === 2) { await held; await route.fulfill(readinessReply('{}', 503)); return }
    if (reads === 3) { await route.fulfill(readinessReply(readinessBody(true), 503)); return }
    await route.fulfill(readinessReply('{}', 403))
  })
  await mountReadinessShell(page)
  await expect(readinessStatus(page)).toHaveText('Сервисы готовы')
  const refresh = readinessRefreshOf(page)
  await expect(refresh).toHaveClass(/action-button--secondary/)
  const idleBox = await refresh.boundingBox()
  await refresh.focus()
  // Two actual clicks in one task before the rendered busy prop can flush, then one dispatch once
  // the rendered busy gate is live: the explicit read is admitted exactly once through both.
  await refresh.evaluate(element => { element.click(); element.click() })
  await refresh.dispatchEvent('click')
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await expect(refresh).toBeDisabled()
  await expect(visibleReadinessLabel(refresh)).toHaveText('Проверяем…')
  await expect(readinessStatus(page)).toHaveText('Обновляем проверку; показан предыдущий результат')
  expect(reads, 'the same-task duplicates admit exactly one explicit GET').toBe(2)
  const busyBox = await refresh.boundingBox()
  expect(Math.abs(busyBox!.width - idleBox!.width), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  expect(Math.abs(busyBox!.height - idleBox!.height), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  release()
  await expect(readinessAlert(page)).toHaveText('Сервис временно не отвечает. Попробуйте позже.')
  await expect(readinessStatus(page)).toHaveText('Нет свежего подтверждения готовности')
  await expect(page.locator('.readiness-dependencies dd')).toHaveCount(3)
  await expect(readinessProbe(page, 0)).toHaveText('Устарело')
  await expect(refresh).not.toHaveAttribute('aria-busy')
  await expect(refresh).toBeFocused()
  await refresh.click()
  await expect(readinessStatus(page)).toHaveText('Есть проблемы готовности')
  await expect(readinessProbe(page, 1)).toContainText('Не готово')
  await expect(readinessAlert(page)).toHaveCount(0)
  expect(reads, 'the failed read and the degraded retry issue exactly three GETs').toBe(3)
})

test('the terminal denial keeps the disabled label truthful and blocks both a synthetic click and the monitor', async ({ page }) => {
  await page.clock.install()
  let reads = 0
  await page.route('**/api/v1/admin/readiness', async route => {
    reads++
    if (reads === 1) { await route.fulfill(readinessReply(readinessBody())); return }
    await route.fulfill(readinessReply('{}', 403))
  })
  await mountReadinessShell(page)
  const refresh = readinessRefreshOf(page)
  await expect(readinessStatus(page)).toHaveText('Сервисы готовы')
  await refresh.click()
  await expect(readinessAlert(page)).toHaveText('Нет доступа к этому разделу.')
  await expect(refresh).toBeDisabled()
  await expect(refresh).not.toHaveAttribute('aria-busy')
  await expect(visibleReadinessLabel(refresh)).toHaveText('Обновление недоступно')
  expect(await refresh.evaluate(element => document.activeElement === element), 'the terminal denial never receives focus').toBe(false)
  await refresh.evaluate(element => { element.click(); element.click() })
  await refresh.dispatchEvent('click')
  await page.clock.fastForward(16_000)
  expect(reads, 'the denial blocks both the synthetic click and the stale monitor').toBe(2)
})