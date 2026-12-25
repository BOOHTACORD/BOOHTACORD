import { expect, test } from '@playwright/test'
import { auditBody, auditEvent, auditMoreOf, auditRefreshOf, mountAuditShell, visibleAuditLabel } from './audit_load_fixture'

// The actual audit read family on the real admin shell: the header refresh and the earlier-page
// control are the only two read triggers. The initiating read owns the only truthful busy
// announcement (reserved label pair plus aria-busy) while the sibling stays natively disabled
// without busy; the owner's synchronous admission gate rejects same-task duplicates and
// post-busy dispatches. A 503 keeps the loaded events until an explicit retry, the page read
// carries the exact cursor held at click time, repeated pages dedup by event id and the
// replacing refresh resets the ledger.

const firstPage = [auditEvent({ id: 'a1' }), auditEvent({ id: 'a2' })]
const secondPage = [auditEvent({ id: 'a2' }), auditEvent({ id: 'a3' })]
const failure = JSON.stringify({ error: { code: 'FIXTURE_503', message: 'Fixture HTTP 503' } })

test('the header refresh admits one no-cursor GET through same-task duplicates and retries a 503 explicitly', async ({ page }) => {
  const searches: (string | null)[] = []
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/audit?*', async route => {
    const call = searches.push(new URL(route.request().url()).searchParams.get('before'))
    if (call === 1) await route.fulfill({ status: 200, contentType: 'application/json', body: auditBody(firstPage, 'cursor-a') })
    else if (call === 2) { await held; await route.fulfill({ status: 503, contentType: 'application/json', body: failure }) }
    else await route.fulfill({ status: 200, contentType: 'application/json', body: auditBody([auditEvent({ id: 'b1' })]) })
  })
  await mountAuditShell(page)
  const refresh = auditRefreshOf(page)
  const more = auditMoreOf(page)
  await expect(refresh).toHaveClass(/action-button--secondary/)
  await expect(page.getByText('Показано: 2 из 2 загруженных', { exact: true })).toBeVisible()
  const idleBox = await refresh.boundingBox()
  await refresh.focus()
  await refresh.evaluate(element => { element.click(); element.click() })
  await refresh.dispatchEvent('click')
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await expect(visibleAuditLabel(refresh)).toHaveText('Обновляем…')
  expect(searches.length, 'the same-task duplicates admit exactly one no-cursor GET').toBe(2)
  expect(searches[1]).toBeNull()
  await expect(more).toBeDisabled()
  await expect(more).not.toHaveAttribute('aria-busy')
  await expect(visibleAuditLabel(more)).toHaveText('Показать более ранние')
  const busyBox = await refresh.boundingBox()
  expect(Math.abs(busyBox!.width - idleBox!.width), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  expect(Math.abs(busyBox!.height - idleBox!.height), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  release()
  await expect(page.locator('.admin-audit').getByRole('alert')).toHaveText('Сервис временно не отвечает. Попробуйте позже.')
  await expect(refresh).not.toHaveAttribute('aria-busy')
  await expect(visibleAuditLabel(refresh)).toHaveText('Обновить')
  await expect(refresh).toBeEnabled()
  await expect(refresh).toBeFocused()
  await expect(page.getByText('Показано: 2 из 2 загруженных', { exact: true })).toBeVisible()
  expect(searches.length, 'the failed read issues no extra GET').toBe(2)
  await refresh.click()
  await expect(page.getByText('Показано: 1 из 1 загруженных', { exact: true })).toBeVisible()
  expect(searches.length, 'the explicit retry issues exactly the third GET').toBe(3)
  expect(searches[2]).toBeNull()
  await expect(page.locator('.admin-audit').getByRole('alert')).toHaveCount(0)
})

test('the earlier-page control carries the exact held cursor, dedups the retry and the exhausted cursor leaves the replacing refresh', async ({ page }) => {
  const searches: (string | null)[] = []
  let release!: () => void
  let held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/audit?*', async route => {
    const call = searches.push(new URL(route.request().url()).searchParams.get('before'))
    if (call === 1) await route.fulfill({ status: 200, contentType: 'application/json', body: auditBody(firstPage, 'cursor-a') })
    else if (call === 2 || call === 3) { await held; await route.fulfill({ status: 200, contentType: 'application/json', body: auditBody(secondPage, call === 2 ? 'cursor-b' : undefined) }) }
    else await route.fulfill({ status: 200, contentType: 'application/json', body: auditBody([auditEvent({ id: 'b1' })]) })
  })
  await mountAuditShell(page)
  const refresh = auditRefreshOf(page)
  const more = auditMoreOf(page)
  await expect(more).toHaveClass(/action-button--secondary/)
  const idleBox = await more.boundingBox()
  await more.focus()
  await more.evaluate(element => { element.click(); element.click() })
  await more.dispatchEvent('click')
  await expect(more).toHaveAttribute('aria-busy', 'true')
  await expect(visibleAuditLabel(more)).toHaveText('Загружаем…')
  await expect(refresh).toBeDisabled()
  await expect(refresh).not.toHaveAttribute('aria-busy')
  await expect(visibleAuditLabel(refresh)).toHaveText('Обновить')
  const busyBox = await more.boundingBox()
  expect(Math.abs(busyBox!.width - idleBox!.width), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  expect(Math.abs(busyBox!.height - idleBox!.height), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  release()
  await expect(page.getByText('Показано: 3 из 3 загруженных', { exact: true })).toBeVisible()
  expect(searches[1], 'the held page GET carries the exact cursor held at click time').toBe('cursor-a')
  held = new Promise<void>(resolve => { release = resolve })
  await more.click()
  await expect(more).toHaveAttribute('aria-busy', 'true')
  release()
  await expect(more).toHaveCount(0)
  await expect(page.getByText('Показано: 3 из 3 загруженных', { exact: true })).toBeVisible()
  expect(searches[2], 'the retry carries the refreshed exact cursor').toBe('cursor-b')
  await expect(refresh).toBeEnabled()
  await refresh.click()
  await expect(page.getByText('Показано: 1 из 1 загруженных', { exact: true })).toBeVisible()
  expect(searches.length, 'the whole family issues exactly four GETs').toBe(4)
  expect(searches).toEqual([null, 'cursor-a', 'cursor-b', null])
})