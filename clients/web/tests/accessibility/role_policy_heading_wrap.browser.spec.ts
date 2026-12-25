import { type Locator, type Page, expect, test } from '@playwright/test'
import { tabTo } from './action_button_fixture'
import { assertRingFullyVisible } from './edge_contract_fixture'
import { mountRoleShell, rolePageBody } from './role_policy_shell_fixture'

// Packet 6b leaf (corrected): the role-policy heading refresh control. The production shell scopes
// flex-wrap to .workspace-main-panel--admin .role-permissions .admin-section-heading, so the heading
// text block takes its own line and the shared ActionButton keeps its natural width: the single-word
// «Обновить» label renders in one line box at ordinary supported sizes. At short root-200 viewports
// the sticky action bar floats over the scrollport bottom into the heading band, so the spec also
// pins that a keyboard-focused heading control stays uncovered and remains the hit target at its
// center and near each edge, with its whole ring clear of the bar. The standalone component mount's
// mid-word label split is diagnostic evidence only (packet 6b receipt); a regression must not
// require that bad behavior, so no permanent test asserts it. The overflow-shell spec keeps owning
// the root-200% bar-control ring/overflow contract.

const HEADING_CONTROL = '.role-permissions .admin-section-heading .action-button'

async function headingFacts(control: Locator) {
  return control.evaluate(element => {
    const heading = element.closest('.admin-section-heading')!
    const label = element.querySelector('.action-button__label:not(.action-button__label--hidden)')!
    const round = (value: number) => Math.round(value * 10) / 10
    const box = element.getBoundingClientRect(); const headingBox = heading.getBoundingClientRect()
    const range = document.createRange(); range.selectNodeContents(label)
    const rects = [...range.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0)
      .map(rect => ({ left: round(rect.left), top: round(rect.top), right: round(rect.right), bottom: round(rect.bottom), width: round(rect.width), height: round(rect.height) }))
    return {
      labelText: label.textContent ?? '',
      lines: rects.length,
      rects,
      button: { left: round(box.left), top: round(box.top), width: round(box.width), height: round(box.height) },
      heading: { left: round(headingBox.left), top: round(headingBox.top), width: round(headingBox.width), height: round(headingBox.height) },
      fits: rects.every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1),
      headingOverflowX: heading.scrollWidth - heading.clientWidth,
    }
  })
}

async function captureHeadingArea(page: Page, control: Locator, path: string, viewport: { width: number; height: number }): Promise<void> {
  await control.scrollIntoViewIfNeeded()
  const area = await control.evaluate(element => {
    const heading = element.closest('.admin-section-heading')!.getBoundingClientRect()
    return { left: heading.left, top: heading.top, width: heading.width, height: heading.height }
  })
  const x = Math.max(0, Math.round(area.left) - 8); const y = Math.max(0, Math.round(area.top) - 8)
  await page.screenshot({ path, clip: { x, y, width: Math.min(Math.round(area.width) + 16, viewport.width - x), height: Math.min(Math.round(area.height) + 16, viewport.height - y) } })
}

// Geometry of the focused control against the floating sticky bar: the real button box, the full
// ring reach, the bar and scroller boxes, plus elementFromPoint probes at the center and near each
// edge. A sticky sibling painted above the control intercepts the probes even though the ring stays
// inside the viewport, which is exactly what assertRingFullyVisible cannot see.
async function focusHitFacts(control: Locator) {
  return control.evaluate(element => {
    const round = (value: number) => Math.round(value * 10) / 10
    const box = (rect: DOMRect) => ({ left: round(rect.left), top: round(rect.top), right: round(rect.right), bottom: round(rect.bottom) })
    const rect = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    const reach = Math.max(0, parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset))
    const bar = document.querySelector('.role-policy-actions')
    const panel = document.querySelector('.admin-panel')
    const describe = (node: Element | null) => node === null ? 'none'
      : node.tagName.toLowerCase() + (typeof node.className === 'string' && node.className.trim() ? '.' + node.className.trim().split(/\s+/).join('.') : '')
    const probe = (x: number, y: number) => {
      const hit = document.elementFromPoint(x, y)
      return { at: [round(x), round(y)], hit: describe(hit), onControl: hit !== null && (hit === element || element.contains(hit)) }
    }
    const centerX = rect.left + rect.width / 2; const centerY = rect.top + rect.height / 2
    const ring = { left: round(rect.left - reach), top: round(rect.top - reach), right: round(rect.right + reach), bottom: round(rect.bottom + reach) }
    const barBox = bar ? box(bar.getBoundingClientRect()) : null
    return {
      button: box(rect),
      ring,
      stickyBar: barBox,
      panel: panel ? box(panel.getBoundingClientRect()) : null,
      ringClearOfBar: barBox === null || ring.right < barBox.left || ring.left > barBox.right || ring.bottom < barBox.top || ring.top > barBox.bottom,
      probes: {
        center: probe(centerX, centerY),
        left: probe(rect.left + 2, centerY),
        right: probe(rect.right - 2, centerY),
        top: probe(centerX, rect.top + 2),
        bottom: probe(centerX, rect.bottom - 2),
      },
    }
  })
}

for (const [width, height, scale] of [[390, 844, 1], [320, 640, 2], [393, 852, 2]] as const) {
  const root = scale * 100
  const tag = `role-heading-${width}x${height}`
  test(`role heading refresh keeps its single-word label unbroken and unoccluded in the product shell at ${width}x${height} root ${root}%`, async ({ page }, testInfo) => {
    await page.route('**/api/v1/admin/roles**', route => route.fulfill({ status: 200, contentType: 'application/json', body: rolePageBody(false) }))
    await mountRoleShell(page, { width, height, scale })
    const control = page.locator(HEADING_CONTROL)
    const facts = await headingFacts(control)
    console.log(`[role-heading product ${width}x${height} root ${root}%] ${JSON.stringify(facts)}`)
    expect(facts.labelText).toBe('Обновить')
    expect(facts.lines, 'the single-word label keeps one line box instead of splitting mid-word').toBe(1)
    expect(facts.fits, 'the label stays inside its control box').toBe(true)
    expect(facts.headingOverflowX, 'the heading carries no horizontal excess').toBeLessThanOrEqual(1)
    const panel = page.locator('.admin-panel')
    expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth), 'the admin scroller carries no horizontal excess').toBeLessThanOrEqual(1)
    await tabTo(page, control, tag)
    await assertRingFullyVisible(control, tag)
    const hits = await focusHitFacts(control)
    console.log(`[role-heading focus ${width}x${height} root ${root}%] ${JSON.stringify(hits)}`)
    await captureHeadingArea(page, control, testInfo.outputPath(`role-heading-product-${width}x${height}-root${root}.png`), { width, height })
    expect(hits.ringClearOfBar, 'the whole focus ring stays clear of the floating sticky bar').toBe(true)
    for (const [name, probe] of Object.entries(hits.probes)) {
      expect(probe.onControl, `${name} hit-test lands on the focused control instead of the sticky bar (hit: ${probe.hit})`).toBe(true)
    }
    expect(await panel.evaluate(el => el.scrollLeft), 'focusing the heading never scrolls the admin scroller sideways').toBe(0)
  })
}