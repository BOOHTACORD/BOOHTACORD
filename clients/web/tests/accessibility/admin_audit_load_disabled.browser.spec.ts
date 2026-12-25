import { expect, test } from '@playwright/test'
import { auditBody, auditEvent, auditMoreOf, auditRefreshOf, mountAuditShell, visibleAuditLabel } from './audit_load_fixture'

// Native disabled parity with the pre-migration baseline: while any actual audit read is in
// flight — the initial mount GET, the held refresh GET or the held page GET — both read controls
// carry the native disabled attribute, so keyboard traversal and the native disabled state never
// diverge from the baseline. The initiating control owns the only busy announcement and the
// sibling stays disabled without busy; the owner's synchronous admission remains the dispatch
// authority and no extra GET is introduced.

const firstPage = [auditEvent({ id: 'a1' }), auditEvent({ id: 'a2' })]
const secondPage = [auditEvent({ id: 'a2' }), auditEvent({ id: 'a3' })]

test('both read controls stay natively disabled while any actual read is in flight', async ({ page }) => {
  const searches: (string | null)[] = []
  let release!: () => void
  let held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/audit?*', async route => {
    const call = searches.push(new URL(route.request().url()).searchParams.get('before'))
    if (call === 1 || call === 2) { await held; await route.fulfill({ status: 200, contentType: 'application/json', body: auditBody(firstPage, 'cursor-a') }) }
    else if (call === 3) { await held; await route.fulfill({ status: 200, contentType: 'application/json', body: auditBody(secondPage, 'cursor-b') }) }
    else await route.fulfill({ status: 200, contentType: 'application/json', body: auditBody([auditEvent({ id: 'b1' })]) })
  })
  await mountAuditShell(page)
  const refresh = auditRefreshOf(page)
  const more = auditMoreOf(page)
  // The held initial mount GET: the refresh is busy and natively disabled; the pagination is
  // still absent because no cursor exists yet.
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await expect(refresh).toBeDisabled()
  await expect(more).toHaveCount(0)
  release()
  await expect(page.getByText('Показано: 2 из 2 загруженных', { exact: true })).toBeVisible()
  await expect(refresh).toBeEnabled()
  await expect(refresh).not.toHaveAttribute('aria-busy')
  await expect(more).toBeEnabled()
  await expect(more).not.toHaveAttribute('aria-busy')
  // The held refresh GET: the initiating control is busy and disabled, the sibling disabled idle.
  held = new Promise<void>(resolve => { release = resolve })
  await refresh.click()
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await expect(refresh).toBeDisabled()
  await expect(more).toBeDisabled()
  await expect(more).not.toHaveAttribute('aria-busy')
  await expect(visibleAuditLabel(more)).toHaveText('Показать более ранние')
  release()
  await expect(refresh).toBeEnabled()
  await expect(more).toBeEnabled()
  // The held page GET: the pagination is busy and disabled, the refresh disabled idle.
  held = new Promise<void>(resolve => { release = resolve })
  await more.click()
  await expect(more).toHaveAttribute('aria-busy', 'true')
  await expect(more).toBeDisabled()
  await expect(refresh).toBeDisabled()
  await expect(refresh).not.toHaveAttribute('aria-busy')
  await expect(visibleAuditLabel(refresh)).toHaveText('Обновить')
  release()
  await expect(page.getByText('Показано: 3 из 3 загруженных', { exact: true })).toBeVisible()
  await expect(more).toBeEnabled()
  await expect(refresh).toBeEnabled()
  expect(searches, 'the family issues exactly the initial, refresh and page GETs').toEqual([null, null, 'cursor-a'])
})