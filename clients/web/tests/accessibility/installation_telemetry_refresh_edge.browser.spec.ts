import { expect, test } from '@playwright/test'
import { tabTo } from './action_button_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { mountTelemetryShell, telemetryBody, telemetryEndpoint, telemetryMode, telemetryRefreshOf, telemetryReply, visibleTelemetryLabel } from './installation_telemetry_refresh_fixture'

// The migrated telemetry read control at desktop root 100 percent and 393x852/320x640 root 200
// percent: the shared secondary control keeps the surface geometry and the reserved label box, its
// normal/hover/pressed paints stay discernible through the shared state tokens, text, boundary and
// ring contrast qualify in every live state, the complete focus ring stays inside the viewport and
// every clipping ancestor, the visible label stays inside its control box and neither the telemetry
// section nor the admin scroller overflows horizontally. The held read and the separately held write each
// keep that reserved box inside the narrowest owner while their own request is genuinely pending.

test('the telemetry refresh keeps whole rings, discernible states and no horizontal overflow at root 200 percent and desktop', async ({ page }) => {
  await page.route('**/api/v1/admin/telemetry', route => route.fulfill(telemetryReply(telemetryBody())))
  for (const [width, height, scale] of [[1440, 900, 1], [393, 852, 2], [320, 640, 2]] as const) {
    await mountTelemetryShell(page, { width, height, scale })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const refresh = telemetryRefreshOf(page)
    await expect(refresh).toHaveClass(/action-button--secondary/)
    const excess = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!, section = document.querySelector<HTMLElement>('.installation-telemetry')!
      return [root.scrollWidth - root.clientWidth, panel.scrollWidth - panel.clientWidth, section.scrollWidth - section.clientWidth]
    })
    expect(excess[0], `${width}px no horizontal document overflow`).toBeLessThanOrEqual(1)
    expect(excess[1], `${width}px no horizontal scroller overflow`).toBeLessThanOrEqual(1)
    expect(excess[2], `${width}px no horizontal telemetry overflow`).toBeLessThanOrEqual(1)
    const tag = `telemetry-refresh-${width}x${height}-root-${scale * 100}`
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await tabTo(page, refresh, tag, 64)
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
    await expect(visibleTelemetryLabel(refresh)).toHaveText('Обновить состояние')
    if (width === 1440) expect(await visibleTelemetryLabel(refresh).evaluate(element => element.getClientRects().length), `${tag}: the visible label stays on one line at desktop`).toBe(1)
    const edges = await refresh.evaluate(element => { const rect = element.getBoundingClientRect(); return { left: rect.left, right: rect.right } })
    expect(edges.left, `${width}px the control left edge stays inside the viewport`).toBeGreaterThanOrEqual(0)
    expect(edges.right, `${width}px the control right edge stays inside the viewport`).toBeLessThanOrEqual(width)
  }
})

test('the held read and the genuinely held unrelated write keep the reserved box inside the 320px root 200 percent owner', async ({ page }) => {
  let reads = 0, patches = 0, patchBody = ''
  // The read and the write need their own barriers: resolving one shared promise for the read would leave the
  // later PATCH awaiting an already settled barrier, so the narrow hold would assert a control that never waited.
  const barrier = (): { hold: Promise<void>; release: () => void } => {
    let release!: () => void
    return { hold: new Promise<void>(resolve => { release = resolve }), release }
  }
  const read = barrier(), write = barrier()
  await page.route('**/api/v1/admin/telemetry', async route => {
    if (route.request().method() === 'PATCH') {
      patches++; patchBody = route.request().postData() ?? ''
      await write.hold; await route.fulfill(telemetryReply(telemetryBody('central'))); return
    }
    reads++
    if (reads === 2) { await read.hold; await route.fulfill(telemetryReply(telemetryBody())); return }
    await route.fulfill(telemetryReply(telemetryBody()))
  })
  await mountTelemetryShell(page, { width: 320, height: 640, scale: 2 })
  await expect(telemetryMode(page)).toHaveText('Только локально')
  const refresh = telemetryRefreshOf(page)
  await expect(refresh).toHaveClass(/action-button--secondary/)
  const idleBox = await refresh.boundingBox()
  await refresh.click()
  await expect.poll(() => reads).toBe(2)
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await expect(refresh).toBeDisabled()
  await expect(visibleTelemetryLabel(refresh)).toHaveText('Проверяем…')
  const heldBox = await refresh.boundingBox()
  expect(Math.abs(heldBox!.width - idleBox!.width), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  expect(Math.abs(heldBox!.height - idleBox!.height), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  read.release()
  await expect(telemetryMode(page)).toHaveText('Только локально')
  await expect(refresh).toBeEnabled()
  await telemetryEndpoint(page).fill('https://central.example.test')
  await page.getByRole('checkbox').check()
  const writeBox = await refresh.boundingBox()
  await page.getByRole('button', { name: 'Подключить центр' }).click()
  await expect.poll(() => patches).toBe(1)
  await expect(refresh).toBeDisabled()
  await expect(refresh).not.toHaveAttribute('aria-busy')
  await expect(visibleTelemetryLabel(refresh)).toHaveText('Обновить состояние')
  const writeHoldBox = await refresh.boundingBox()
  expect(Math.abs(writeHoldBox!.width - writeBox!.width), 'the held write keeps the idle control box').toBeLessThanOrEqual(1)
  expect(Math.abs(writeHoldBox!.height - writeBox!.height), 'the held write keeps the idle control box').toBeLessThanOrEqual(1)
  await refresh.dispatchEvent('click')
  expect(reads, 'a synthetic refresh dispatch while the write is genuinely held adds no GET').toBe(2)
  expect(patches, 'a synthetic refresh dispatch while the write is genuinely held adds no PATCH').toBe(1)
  await expect(telemetryMode(page)).toHaveText('Только локально')
  write.release()
  await expect(telemetryMode(page)).toHaveText('Метрики и очищенные traces')
  expect(JSON.parse(patchBody), 'the opt-in sends the exact confirmed body').toEqual({ mode: 'central', endpoint: 'https://central.example.test', confirmed: true })
  expect(patches, 'the opt-in issues exactly one PATCH').toBe(1)
})