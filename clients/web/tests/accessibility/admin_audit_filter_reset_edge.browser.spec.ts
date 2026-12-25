import { expect, test } from '@playwright/test'
import { auditBody, auditEvent, mountAuditShell, visibleAuditLabel } from './audit_load_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { tabTo } from './action_button_fixture'

// The migrated audit filter reset at 393x852/320x640 root 200 percent and desktop root 100
// percent: the shared secondary control keeps the surface geometry (grid placement, 40px/44px
// min-height, radius and padding), its normal/hover/pressed paints stay discernible through the
// shared state tokens, text/boundary/ring contrast qualifies in every live state, the complete
// 5px focus ring stays inside the viewport and every clipping ancestor, the visible label stays
// inside its control box and the audit layout never overflows horizontally at any width.

const events = [
  auditEvent({ id: 'a1', event_type: 'CHANNEL_RENAMED', created_at: '2026-10-04T10:00:00Z', actor_user_id: 'u-1', actor_display_name: 'Егор' }),
  auditEvent({ id: 'a2', event_type: 'VOICE_LEASE_KICKED', created_at: '2026-10-03T18:00:00Z', actor_user_id: 'u-2', actor_display_name: 'Мария' }),
  auditEvent({ id: 'a3', event_type: 'CHANNEL_CREATED', created_at: '2026-10-02T12:00:00Z' }),
]

test('the filter reset keeps whole rings, discernible states and qualifying contrast at root 200 percent and desktop', async ({ page }) => {
  await page.route('**/api/v1/admin/audit?*', route => route.fulfill({ status: 200, contentType: 'application/json', body: auditBody(events) }))
  for (const [width, height, scale] of [[393, 852, 2], [320, 640, 2], [1440, 900, 1]] as const) {
    await mountAuditShell(page, { width, height, scale })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.getByLabel('Область').selectOption('voice')
    const reset = page.getByRole('button', { name: 'Сбросить фильтры', exact: true })
    await expect(reset).toHaveCount(1)
    await expect(reset).toHaveClass(/action-button--secondary/)
    const excess = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!
      const audit = document.querySelector<HTMLElement>('.admin-audit')!, filters = document.querySelector<HTMLElement>('.admin-audit-filters')!
      return [root.scrollWidth - root.clientWidth, panel.scrollWidth - panel.clientWidth, audit.scrollWidth - audit.clientWidth, filters.scrollWidth - filters.clientWidth]
    })
    expect(excess[0], `${width}px no horizontal document overflow`).toBeLessThanOrEqual(1)
    expect(excess[1], `${width}px no horizontal scroller overflow`).toBeLessThanOrEqual(1)
    expect(excess[2], `${width}px no horizontal audit overflow`).toBeLessThanOrEqual(1)
    expect(excess[3], `${width}px no horizontal filter overflow`).toBeLessThanOrEqual(1)
    const tag = `audit-filter-reset-${width}x${height}-root-${scale * 100}`
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await tabTo(page, reset, tag)
    await expect(reset).toBeFocused()
    await assertRingFullyVisible(reset, tag)
    await page.mouse.move(0, 0)
    await assertEdgeContract(reset, page, tag)
    const fit = await reset.evaluate(element => {
      const box = element.getBoundingClientRect()
      const range = document.createRange(); range.selectNodeContents(element)
      return box.height >= parseFloat(getComputedStyle(element).minHeight) && [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1)
    })
    expect(fit, `${tag} the control keeps its full size and the visible label stays inside its box`).toBe(true)
    await expect(visibleAuditLabel(reset)).toHaveText('Сбросить фильтры')
    const edges = await reset.evaluate(element => { const rect = element.getBoundingClientRect(); return { left: rect.left, right: rect.right } })
    expect(edges.left, `${width}px the control left edge stays inside the viewport`).toBeGreaterThanOrEqual(0)
    expect(edges.right, `${width}px the control right edge stays inside the viewport`).toBeLessThanOrEqual(width)
  }
})