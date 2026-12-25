import { expect, test } from '@playwright/test'
import { tabTo } from './action_button_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { mountReadinessShell, readinessBody, readinessRefreshOf, readinessReply, readinessStatus, visibleReadinessLabel } from './admin_readiness_refresh_fixture'

// The migrated readiness read control at desktop root 100 percent and 393x852/320x640 root 200
// percent: the shared secondary control keeps the surface geometry, its normal/hover/pressed
// paints stay discernible through the shared state tokens, text/boundary/ring contrast qualifies
// in every live state, the complete 5px focus ring stays inside the viewport and every clipping
// ancestor, the visible label stays inside its control box and the readiness layout never
// overflows horizontally. The held read and the terminal denial keep the reserved box and wrap
// the long denial label inside the 320px owner instead of pushing it past the viewport.

test('the readiness refresh keeps whole rings, discernible states and no horizontal overflow at root 200 percent and desktop', async ({ page }) => {
  await page.route('**/api/v1/admin/readiness', route => route.fulfill(readinessReply(readinessBody())))
  for (const [width, height, scale] of [[1440, 900, 1], [393, 852, 2], [320, 640, 2]] as const) {
    await mountReadinessShell(page, { width, height, scale })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const refresh = readinessRefreshOf(page)
    await expect(refresh).toHaveClass(/action-button--secondary/)
    const excess = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!
      const readiness = document.querySelector<HTMLElement>('.admin-readiness')!
      return [root.scrollWidth - root.clientWidth, panel.scrollWidth - panel.clientWidth, readiness.scrollWidth - readiness.clientWidth]
    })
    expect(excess[0], `${width}px no horizontal document overflow`).toBeLessThanOrEqual(1)
    expect(excess[1], `${width}px no horizontal scroller overflow`).toBeLessThanOrEqual(1)
    expect(excess[2], `${width}px no horizontal readiness overflow`).toBeLessThanOrEqual(1)
    const tag = `readiness-refresh-${width}x${height}-root-${scale * 100}`
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await tabTo(page, refresh, tag)
    await expect(refresh).toBeFocused()
    await assertRingFullyVisible(refresh, tag)
    await page.mouse.move(0, 0)
    await assertEdgeContract(refresh, page, tag)
    const fit = await refresh.evaluate(element => {
      const box = element.getBoundingClientRect()
      const range = document.createRange(); range.selectNodeContents(element)
      return box.height >= parseFloat(getComputedStyle(element).minHeight) && [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1)
    })
    expect(fit, `${tag} the control keeps its full size and the visible label stays inside its box`).toBe(true)
    await expect(visibleReadinessLabel(refresh)).toHaveText('Обновить проверку')
    if (width === 1440) expect(await visibleReadinessLabel(refresh).evaluate(element => element.getClientRects().length), `${tag}: the visible label stays on one line at desktop`).toBe(1)
    const edges = await refresh.evaluate(element => { const rect = element.getBoundingClientRect(); return { left: rect.left, right: rect.right } })
    expect(edges.left, `${width}px the control left edge stays inside the viewport`).toBeGreaterThanOrEqual(0)
    expect(edges.right, `${width}px the control right edge stays inside the viewport`).toBeLessThanOrEqual(width)
  }
})

test('the held read and the terminal denial keep the reserved box and wrap the denial label inside the 320px root 200 percent owner', async ({ page }) => {
  let reads = 0
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/readiness', async route => {
    reads++
    if (reads === 1) { await route.fulfill(readinessReply(readinessBody())); return }
    await held
    await route.fulfill(readinessReply('{}', 403))
  })
  await mountReadinessShell(page, { width: 320, height: 640, scale: 2 })
  await expect(readinessStatus(page)).toHaveText('Сервисы готовы')
  const refresh = readinessRefreshOf(page)
  await expect(refresh).toHaveClass(/action-button--secondary/)
  const idleBox = await refresh.boundingBox()
  await refresh.click()
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await expect(refresh).toBeDisabled()
  await expect(visibleReadinessLabel(refresh)).toHaveText('Проверяем…')
  const heldBox = await refresh.boundingBox()
  expect(Math.abs(heldBox!.width - idleBox!.width), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  expect(Math.abs(heldBox!.height - idleBox!.height), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  release()
  await expect(visibleReadinessLabel(refresh)).toHaveText('Обновление недоступно')
  await expect(refresh).toBeDisabled()
  await expect(refresh).not.toHaveAttribute('aria-busy')
  const fit = await refresh.evaluate(element => {
    const label = element.querySelector('.action-button__label:not(.action-button__label--hidden)')!
    const range = document.createRange(); range.selectNodeContents(label)
    const box = element.getBoundingClientRect(), panel = element.closest('.admin-panel')!
    return {
      label: [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1),
      withinViewport: box.left >= 0 && box.right <= innerWidth,
      panelWidth: panel.clientWidth, panelScroll: panel.scrollWidth,
    }
  })
  expect(fit.label, 'the wrapped denial label stays inside its control box').toBe(true)
  expect(fit.withinViewport, 'the denial control stays inside the viewport').toBe(true)
  expect(fit.panelScroll, 'the denial adds no horizontal overflow').toBeLessThanOrEqual(fit.panelWidth + 1)
  expect(reads, 'the denial issues exactly the second GET').toBe(2)
})