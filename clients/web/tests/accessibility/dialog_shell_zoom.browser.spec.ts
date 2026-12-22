import { chromium, expect, test } from '@playwright/test'
import { withBrowserZoom } from '../control_consistency/browser_zoom'

// Actual Chromium page zoom via the established withBrowserZoom helper: the root
// font stays 16px, so this is a separate kind of evidence from the root-text fixture.
test('create shell keeps title and actions usable at actual 200% browser zoom in a 1364px window', async () => {
  await withBrowserZoom(chromium, 1364, 2, async page => {
    await page.goto('http://127.0.0.1:5175/')
    await page.evaluate(async () => {
      const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
      const { default: Actions } = await import('/src/channel/member_topology/ChannelTopologyActions.vue')
      document.body.innerHTML = '<div id="mount"></div>'
      createApp({ render: () => h(Actions, { accountId: 'qa-fixture', voicePresence: null, topology: { revision: 1, categories: [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: [] }] }, permissions: { 'category.create': false, 'category.delete': false, 'channel.text.create': true, 'channel.text.delete': false, 'channel.voice.create': false, 'channel.voice.delete': false } }) }).use(createPinia()).mount('#mount')
    })
    await page.getByRole('button', { name: 'Создать раздел или канал', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Создать канал', exact: true })
    await expect(dialog).toBeVisible()
    const geometry = await page.evaluate(() => ({
      innerWidth,
      innerHeight,
      dpr: devicePixelRatio,
      rootFont: getComputedStyle(document.documentElement).fontSize,
      cssZoom: getComputedStyle(document.body).zoom,
      pinch: visualViewport!.scale,
      viewportWidth: visualViewport!.width,
      viewportHeight: visualViewport!.height,
      viewportOffsetTop: visualViewport!.offsetTop,
    }))
    expect(geometry.dpr).toBe(2)
    expect(geometry.rootFont).toBe('16px')
    expect(geometry.cssZoom).toBe('1')
    expect(geometry.pinch).toBe(1)
    expect(geometry.innerWidth).toBe(682)
    expect(geometry.viewportWidth).toBe(682)
    // Chromium truncates innerHeight and the layout viewport to whole pixels,
    // while the visual viewport keeps the true fractional bounds (200% zoom of
    // a 1364px window: innerHeight 456 vs visual viewport 456.5). Containment
    // is measured against the actual fractional visualViewport bottom; the
    // integer layout viewport is only cross-checked against exact CDP geometry
    // below, so the fractional bound cannot come from a fabricated viewport.
    const session = await page.context().newCDPSession(page)
    const { cssVisualViewport, cssLayoutViewport, layoutViewport } = await (async () => {
      try {
        return await session.send('Page.getLayoutMetrics')
      } finally {
        await session.detach()
      }
    })()
    expect(cssVisualViewport.clientHeight).toBe(geometry.viewportHeight)
    expect(cssVisualViewport.clientWidth).toBe(geometry.viewportWidth)
    expect(layoutViewport.clientHeight / geometry.dpr).toBe(geometry.viewportHeight)
    expect(cssLayoutViewport.clientHeight).toBe(geometry.innerHeight)
    const viewportBottom = geometry.viewportHeight + geometry.viewportOffsetTop
    const surface = await dialog.evaluate(element => { const r = element.getBoundingClientRect(); return { top: r.top, left: r.left, right: r.right, bottom: r.bottom } })
    expect(surface.bottom).toBeLessThanOrEqual(viewportBottom)
    for (const control of [dialog.getByRole('heading', { name: 'Создать канал' }), dialog.getByRole('button', { name: 'Отмена', exact: true }), dialog.getByRole('button', { name: 'Создать канал', exact: true })]) {
      const rect = await control.evaluate(element => { const r = element.getBoundingClientRect(); return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, hit: element.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) } })
      expect(rect.top).toBeGreaterThanOrEqual(surface.top - 1)
      expect(rect.left).toBeGreaterThanOrEqual(surface.left - 1)
      expect(rect.right).toBeLessThanOrEqual(surface.right + 1)
      expect(rect.bottom).toBeLessThanOrEqual(surface.bottom + 1)
      expect(rect.bottom).toBeLessThanOrEqual(viewportBottom)
      expect(rect.hit).toBe(true)
    }
  })
})