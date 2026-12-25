import { expect, test } from '@playwright/test'
import { auditBody, auditEvent, auditMoreOf, auditRefreshOf, mountAuditShell } from './audit_load_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { tabTo } from './action_button_fixture'

// The audit read family at 393x852/320x640 root 200% and desktop root 100%: the shared secondary
// header refresh and earlier-page control keep whole 5px rings with at least 5px clearance to
// every clipping boundary at desktop (the flush native pair clipped the refresh ring on the right
// and the pagination ring on the left), qualifying text/boundary/ring contrast in every live
// state, visible labels that wrap inside their control boxes without overlap and audit content
// that never overflows the real panel scroller horizontally at the narrow root-200 widths.

const events = [
  auditEvent({ id: 'a1', event_type: 'ACCOUNT_ADMIN_STATE_UPDATED', created_at: '2026-10-04T10:00:00Z' }),
  auditEvent({ id: 'a2', event_type: 'CHANNEL_RENAMED', created_at: '2026-10-04T09:30:00Z' }),
  auditEvent({ id: 'a3', event_type: 'VOICE_LEASE_KICKED', created_at: '2026-10-03T18:00:00Z', actor_user_id: 'u-1', actor_display_name: 'Егор' }),
  auditEvent({ id: 'a4', event_type: 'CHANNEL_CREATED', created_at: '2026-10-03T12:00:00Z' }),
]

for (const [width, height, scale] of [[393, 852, 2], [320, 640, 2], [1440, 900, 1]] as const) {
  test(`the audit read controls keep whole rings, fitting labels and qualifying contrast at ${width} root ${scale * 100}%`, async ({ page }) => {
    await page.route('**/api/v1/admin/audit?*', route => route.fulfill({ status: 200, contentType: 'application/json', body: auditBody(events, 'cursor-a') }))
    await mountAuditShell(page, { width, height, scale })
    // The two controls keep the foundation 120ms background transition inherited through the
    // .admin-section-heading > button and .admin-more selectors; reduced motion shortens it and
    // the fixture's settlePaint waits the control's transition completion, so the capture measures settled paint.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const refresh = auditRefreshOf(page)
    const more = auditMoreOf(page)
    for (const [name, control] of [['refresh', refresh], ['more', more]] as const) {
      // The pagination control sits below the fold at root 200 percent: bring it into the panel
      // scrollport first so the clearance and ring measurements see the reachable state.
      await control.scrollIntoViewIfNeeded()
      const gaps = await control.evaluate(element => {
        const rect = element.getBoundingClientRect()
        let result = { left: Infinity, right: Infinity, top: Infinity, bottom: Infinity }
        for (let node: HTMLElement | null = element.parentElement; node; node = node.parentElement) {
          const computed = getComputedStyle(node)
          if (computed.overflow === 'visible' && computed.overflowX === 'visible' && computed.overflowY === 'visible') continue
          const box = node.getBoundingClientRect()
          result = { left: Math.min(result.left, rect.left - box.left), right: Math.min(result.right, box.right - rect.right), top: Math.min(result.top, rect.top - box.top), bottom: Math.min(result.bottom, box.bottom - rect.bottom) }
        }
        return result
      })
      for (const side of ['left', 'right', 'top', 'bottom'] as const) expect(gaps[side], `${name} ${side} clearance to the clipping boundary`).toBeGreaterThanOrEqual(5)
      const inViewport = await control.evaluate(element => { const rect = element.getBoundingClientRect(); return rect.left >= 0 && rect.right <= innerWidth })
      expect(inViewport, `${name} stays inside the viewport`).toBe(true)
      const fit = await control.evaluate(element => {
        const box = element.getBoundingClientRect()
        const label = element.querySelector('.action-button__label:not(.action-button__label--hidden)') ?? element
        const range = document.createRange(); range.selectNodeContents(label)
        return [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1)
      })
      expect(fit, `the ${name} label stays inside its control box`).toBe(true)
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await tabTo(page, control, `audit-${name}-${width}`)
      await expect(control).toBeFocused()
      await assertRingFullyVisible(control, `audit-${name}-${width}`)
      await page.mouse.move(0, 0)
      await assertEdgeContract(control, page, `audit-${name}-${width}`)
    }
    await expect(refresh).toHaveClass(/action-button--secondary/)
    await expect(more).toHaveClass(/action-button--secondary/)
    const layout = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!, audit = document.querySelector<HTMLElement>('.admin-audit')!
      const spans = [...audit.querySelectorAll<HTMLElement>('.admin-audit-summary > span')]
      return { document: root.scrollWidth - root.clientWidth, panel: panel.scrollWidth - panel.clientWidth, audit: audit.scrollWidth - audit.clientWidth,
        textFit: spans.every(span => { const rect = span.getBoundingClientRect(); return rect.left >= -1 && rect.right <= innerWidth + 1 }) }
    })
    expect(layout.document, 'no horizontal document overflow').toBeLessThanOrEqual(1)
    expect(layout.panel, 'no horizontal scroller overflow').toBeLessThanOrEqual(1)
    expect(layout.audit, 'no horizontal audit overflow').toBeLessThanOrEqual(1)
    expect(layout.textFit, 'the event text stays inside the viewport').toBe(true)
  })
}