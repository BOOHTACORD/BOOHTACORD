import { writeFileSync } from 'node:fs'
import { chromium, expect, test, type Page, type TestInfo } from '@playwright/test'
import { keyboardTo, mountCreateForm, openCreateDialog } from './text_field_fixture'
import { withBrowserZoom } from '../control_consistency/browser_zoom'

interface RingGeometry {
  outlineStyle: string
  ring: { top: number; left: number; right: number; bottom: number }
  scroller: { top: number; left: number; right: number; bottom: number }
  surface: { top: number; left: number; right: number; bottom: number }
}

async function ringGeometry(page: Page): Promise<RingGeometry> {
  return page.evaluate(() => {
    const input = document.querySelector('.topology-dialog-fields input')!
    const style = getComputedStyle(input)
    const rect = input.getBoundingClientRect()
    const spread = parseFloat(style.outlineWidth || '0') + parseFloat(style.outlineOffset || '0')
    const body = document.querySelector('.topology-dialog .dialog-shell__body')!.getBoundingClientRect()
    const surface = document.querySelector('.topology-dialog')!.getBoundingClientRect()
    return {
      outlineStyle: style.outlineStyle,
      ring: { top: rect.top - spread, left: rect.left - spread, right: rect.right + spread, bottom: rect.bottom + spread },
      scroller: { top: body.top, left: body.left, right: body.right, bottom: body.bottom },
      surface: { top: surface.top, left: surface.left, right: surface.right, bottom: surface.bottom },
    }
  })
}

// The 5px ring spread must stay inside the body scroller and the dialog surface at
// every registered text scale; the dialog/fields padding owns that margin.
for (const [width, height, scale] of [[1363, 936, 1], [1363, 936, 2], [393, 852, 1], [393, 852, 2], [320, 640, 1], [320, 640, 2]]) {
  test(`focus ring is not clipped at ${width}x${height} text ${scale}`, async ({ page }, testInfo) => {
    await mountCreateForm(page, { width, height, scale })
    const dialog = await openCreateDialog(page, 'section')
    const input = dialog.getByLabel('Название раздела')
    await input.scrollIntoViewIfNeeded()
    const focused = await keyboardTo(page, input, 'name')
    const geometry = await ringGeometry(page)
    writeFileSync(testInfo.outputPath('ring-geometry.json'), JSON.stringify({ focused, geometry }, null, 2))
    await page.screenshot({ path: testInfo.outputPath(`name-input-focus-${width}x${height}-text-${scale}.png`) })
    expect(focused.outlineStyle).not.toBe('none')
    expect(geometry.outlineStyle).not.toBe('none')
    expect(geometry.ring.left).toBeGreaterThanOrEqual(geometry.scroller.left - 1)
    expect(geometry.ring.right).toBeLessThanOrEqual(geometry.scroller.right + 1)
    expect(geometry.ring.top).toBeGreaterThanOrEqual(geometry.scroller.top - 1)
    expect(geometry.ring.bottom).toBeLessThanOrEqual(geometry.scroller.bottom + 1)
    expect(geometry.ring.left).toBeGreaterThanOrEqual(geometry.surface.left - 1)
    expect(geometry.ring.right).toBeLessThanOrEqual(geometry.surface.right + 1)
  })
}

async function zoomCapture(page: Page, testInfo: TestInfo): Promise<void> {
  await page.goto('http://127.0.0.1:5175/')
  await page.evaluate(async () => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: Actions } = await import('/src/channel/member_topology/ChannelTopologyActions.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    createApp({ render: () => h(Actions, { accountId: 'qa-fixture', voicePresence: null, topology: { revision: 1, categories: [] }, permissions: { 'category.create': true } }) }).use(createPinia()).mount('#mount')
  })
  await page.getByRole('button', { name: 'Создать раздел или канал', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Создать раздел', exact: true })
  const input = dialog.getByLabel('Название раздела')
  await expect(input).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  const geometry = await ringGeometry(page)
  writeFileSync(testInfo.outputPath('ring-geometry-browser-zoom.json'), JSON.stringify(geometry, null, 2))
  await page.screenshot({ path: testInfo.outputPath('name-input-focus-browser-zoom-200.png') })
  expect(geometry.outlineStyle).not.toBe('none')
  expect(geometry.ring.left).toBeGreaterThanOrEqual(geometry.scroller.left - 1)
  expect(geometry.ring.right).toBeLessThanOrEqual(geometry.scroller.right + 1)
  expect(geometry.ring.bottom).toBeLessThanOrEqual(geometry.surface.bottom + 1)
}

// Actual Chromium page zoom keeps the root font at 16px, so this is separate
// evidence from the root-text fixture above.
test('actual 200% browser zoom keeps the focus ring visible and unclipped', async ({}, testInfo) => {
  await withBrowserZoom(chromium, 1364, 2, page => zoomCapture(page, testInfo))
})