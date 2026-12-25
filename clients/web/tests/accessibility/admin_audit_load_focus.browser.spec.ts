import { expect, test, type Page } from '@playwright/test'
import { auditBody, auditEvent, auditMoreOf, auditRefreshOf, mountAuditShell } from './audit_load_fixture'

// The audit read focus contract: each trigger captures its real focus before the first await; a
// failed read returns the focus to the same enabled trigger only when focus actually fell to the
// body and never steals an independent focus; the successful page read keeps the still-mounted
// earlier-page control focused while its cursor remains and hands the disappearing exhausted
// trigger to the always-mounted enabled header refresh.

const firstPage = [auditEvent({ id: 'a1' }), auditEvent({ id: 'a2' })]
const secondPage = [auditEvent({ id: 'a2' }), auditEvent({ id: 'a3' })]
const failure = JSON.stringify({ error: { code: 'FIXTURE_503', message: 'Fixture HTTP 503' } })
const unavailable = 'Сервис временно не отвечает. Попробуйте позже.'

async function heldRoute(page: Page, pageBody: string): Promise<() => void> {
  let calls = 0
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/audit?*', async route => {
    calls++
    if (calls === 1) await route.fulfill({ status: 200, contentType: 'application/json', body: auditBody(firstPage, 'cursor-a') })
    else { await held; await route.fulfill({ status: 503, contentType: 'application/json', body: pageBody }) }
  })
  return release
}

test('a failed refresh returns the focus to its trigger only when focus actually fell to the body', async ({ page }) => {
  const release = await heldRoute(page, failure)
  await mountAuditShell(page)
  const refresh = auditRefreshOf(page)
  await refresh.focus()
  await refresh.evaluate(element => element.click())
  await refresh.evaluate(element => element.blur())
  release()
  await expect(page.locator('.admin-audit').getByRole('alert')).toHaveText(unavailable)
  await expect(refresh).toBeFocused()
})

test('a failed refresh never steals an independent focus', async ({ page }) => {
  const release = await heldRoute(page, failure)
  await mountAuditShell(page)
  const refresh = auditRefreshOf(page)
  const scope = page.getByLabel('Область')
  await refresh.focus()
  await refresh.evaluate(element => element.click())
  await scope.focus()
  release()
  await expect(page.locator('.admin-audit').getByRole('alert')).toHaveText(unavailable)
  await expect(scope).toBeFocused()
})

test('the exhausted earlier-page control hands its focus to the enabled header refresh', async ({ page }) => {
  let calls = 0
  await page.route('**/api/v1/admin/audit?*', async route => {
    calls++
    if (calls === 1) await route.fulfill({ status: 200, contentType: 'application/json', body: auditBody(firstPage, 'cursor-a') })
    else await route.fulfill({ status: 200, contentType: 'application/json', body: auditBody(secondPage) })
  })
  await mountAuditShell(page)
  const refresh = auditRefreshOf(page)
  const more = auditMoreOf(page)
  await more.focus()
  await more.click()
  await expect(more).toHaveCount(0)
  await expect(page.getByText('Показано: 3 из 3 загруженных', { exact: true })).toBeVisible()
  await expect(refresh).toBeFocused()
})

test('a failed page read returns the focus to the still-mounted earlier-page control', async ({ page }) => {
  const release = await heldRoute(page, failure)
  await mountAuditShell(page)
  const more = auditMoreOf(page)
  await more.focus()
  await more.evaluate(element => element.click())
  await more.evaluate(element => element.blur())
  release()
  await expect(page.locator('.admin-audit').getByRole('alert')).toHaveText(unavailable)
  await expect(more).toBeVisible()
  await expect(more).toBeFocused()
})