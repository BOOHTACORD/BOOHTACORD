import { expect, test } from '@playwright/test'
import { mediaAlert, mediaBody, mediaRefreshOf, mediaReply, mediaSample, mediaStatus, mountMediaShell, visibleMediaLabel } from './admin_media_refresh_fixture'

// The actual administrator media read on the real admin shell. The only read trigger is the
// header refresh: it renders through the shared secondary ActionButton with the reserved
// «Проверяем…» pair and the dynamic «Обновление недоступно» denial label, and it is truthfully
// busy and natively disabled for the real automatic, explicit and monitoring reads while a
// terminal denial stays busy-free. The owner's synchronous admission gate rejects same-task
// duplicates, the five-second monitor skips a held read, a 503 keeps the earlier reports with
// the staleness warning until an explicit retry, the rendered disabled gate hands the focus back
// to the enabled control only, and the denial blocks both a synthetic click and the poll.

test('the automatic initial read is truthfully busy and disabled until the first answer lands', async ({ page }) => {
  let reads = 0
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/screen-metrics', async route => {
    reads++
    if (reads === 1) { await held; await route.fulfill(mediaReply(mediaBody([mediaSample()]))); return }
    await route.fulfill(mediaReply(mediaBody([])))
  })
  await mountMediaShell(page)
  const refresh = mediaRefreshOf(page)
  await expect(refresh).toHaveClass(/action-button--secondary/)
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await expect(refresh).toBeDisabled()
  await expect(visibleMediaLabel(refresh)).toHaveText('Проверяем…')
  await expect(mediaStatus(page)).toContainText('Загружаем показатели')
  release()
  await expect(mediaStatus(page)).toContainText('Свежих отчётов: 1')
  await expect(refresh).not.toHaveAttribute('aria-busy')
  await expect(refresh).toBeEnabled()
  await expect(visibleMediaLabel(refresh)).toHaveText('Обновить')
  expect(reads, 'the initial read issues exactly one GET').toBe(1)
})

test('the explicit refresh admits one held GET, skips the monitor over the hold, keeps the earlier reports through 503 and restores focus', async ({ page }) => {
  let reads = 0
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/screen-metrics', async route => {
    reads++
    if (reads === 1) await route.fulfill(mediaReply(mediaBody([mediaSample()])))
    else if (reads === 2) { await held; await route.fulfill(mediaReply('{}', 503)) }
    else await route.fulfill(mediaReply(mediaBody([mediaSample({ presented_fps: 60 })])))
  })
  await mountMediaShell(page)
  const refresh = mediaRefreshOf(page)
  await expect(refresh).toHaveClass(/action-button--secondary/)
  await expect(mediaStatus(page)).toContainText('Свежих отчётов: 1')
  const idleBox = await refresh.boundingBox()
  await refresh.focus()
  // Two actual clicks in one task before the rendered busy prop can flush, then one dispatch once
  // the rendered busy gate is live: the explicit read is admitted exactly once through both.
  await refresh.evaluate(element => { element.click(); element.click() })
  await refresh.dispatchEvent('click')
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await expect(refresh).toBeDisabled()
  await expect(visibleMediaLabel(refresh)).toHaveText('Проверяем…')
  await expect(mediaStatus(page)).toContainText('предыдущий ответ сохранён')
  expect(reads, 'the same-task duplicates admit exactly one explicit GET').toBe(2)
  const busyBox = await refresh.boundingBox()
  expect(Math.abs(busyBox!.width - idleBox!.width), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  expect(Math.abs(busyBox!.height - idleBox!.height), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  await page.waitForTimeout(5200)
  expect(reads, 'the monitor tick skips the held read').toBe(2)
  release()
  await expect(mediaAlert(page)).toContainText('Сервис временно не отвечает')
  await expect(mediaAlert(page)).toContainText('Прежние измерения нельзя считать текущими')
  await expect(mediaStatus(page)).toContainText('Свежих отчётов: 1')
  await expect(refresh).not.toHaveAttribute('aria-busy')
  await expect(visibleMediaLabel(refresh)).toHaveText('Обновить')
  await expect(refresh).toBeEnabled()
  await expect(refresh).toBeFocused()
  expect(reads, 'the failed read issues no extra GET').toBe(2)
  await refresh.click()
  await expect(mediaStatus(page)).toContainText('Свежих отчётов: 1')
  await expect(mediaAlert(page)).toHaveCount(0)
  expect(reads, 'the explicit retry issues exactly the third GET').toBe(3)
})

test('the terminal denial keeps the disabled label truthful and blocks both a synthetic click and the monitor', async ({ page }) => {
  let reads = 0
  await page.route('**/api/v1/admin/screen-metrics', async route => {
    reads++
    if (reads === 1) { await route.fulfill(mediaReply(mediaBody([mediaSample()]))); return }
    await route.fulfill(mediaReply('{}', 403))
  })
  await mountMediaShell(page)
  const refresh = mediaRefreshOf(page)
  await expect(refresh).toHaveClass(/action-button--secondary/)
  await expect(mediaStatus(page)).toContainText('Свежих отчётов: 1')
  await refresh.click()
  await expect(mediaAlert(page)).toContainText('Нет доступа к этому разделу')
  await expect(mediaAlert(page)).toContainText('Прежние измерения нельзя считать текущими')
  await expect(refresh).toBeDisabled()
  await expect(refresh).not.toHaveAttribute('aria-busy')
  await expect(visibleMediaLabel(refresh)).toHaveText('Обновление недоступно')
  expect(await refresh.evaluate(element => document.activeElement === element), 'the terminal denial never receives focus').toBe(false)
  await refresh.evaluate(element => { element.click(); element.click() })
  await refresh.dispatchEvent('click')
  await page.waitForTimeout(5200)
  expect(reads, 'the denial blocks both the synthetic click and the monitor').toBe(2)
})