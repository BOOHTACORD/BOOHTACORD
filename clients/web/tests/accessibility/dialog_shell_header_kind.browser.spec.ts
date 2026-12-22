import { expect, test, type Locator, type Page } from '@playwright/test'
import { withBrowserZoom } from '../control_consistency/browser_zoom'

const allKindPermissions = { 'category.create': true, 'category.delete': true, 'channel.text.create': true, 'channel.text.delete': false, 'channel.voice.create': true, 'channel.voice.delete': false }

async function openChannelForm(page: Page, scale: number): Promise<Locator> {
  await page.goto('/')
  await page.evaluate(async ({ scale, permissions }) => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: Actions } = await import('/src/channel/member_topology/ChannelTopologyActions.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    createApp({ render: () => h(Actions, { accountId: 'qa-fixture', voicePresence: null, topology: { revision: 1, categories: [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: [] }] }, permissions }) }).use(createPinia()).mount('#mount')
    document.documentElement.style.fontSize = `${16 * scale}px`
  }, { scale, permissions: allKindPermissions })
  await page.getByRole('button', { name: 'Создать канал в разделе QA раздел', exact: true }).click()
  return page.getByRole('dialog', { name: 'Создать канал', exact: true })
}

// The heading ink rect and the close button must never intersect, and the close
// button must remain independently hittable (no overlay, no shrunk target).
async function headerCloseIsSeparate(dialog: Locator): Promise<void> {
  const heading = dialog.getByRole('heading', { name: 'Создать канал', exact: true })
  const close = dialog.getByRole('button', { name: 'Закрыть', exact: true })
  const headingText = await heading.evaluate(element => { const range = document.createRange(); range.selectNodeContents(element); return range.getBoundingClientRect().toJSON() })
  const actualClose = (await close.boundingBox())!
  const overlap = headingText.left < actualClose.x + actualClose.width && headingText.right > actualClose.x && headingText.top < actualClose.y + actualClose.height && headingText.bottom > actualClose.y
  expect(overlap, JSON.stringify({ headingText, actualClose })).toBe(false)
  const hit = await close.evaluate(element => { const r = element.getBoundingClientRect(); return element.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) })
  expect(hit).toBe(true)
}

test('header close never overlaps title at 393x400 root 200%', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 400 })
  const dialog = await openChannelForm(page, 2)
  await expect(dialog).toBeVisible()
  await headerCloseIsSeparate(dialog)
})

test('both channel kinds stay fully usable without horizontal scrolling at 320x640 root 200%', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const dialog = await openChannelForm(page, 2)
  const group = dialog.getByRole('group', { name: 'Тип канала' })
  await group.scrollIntoViewIfNeeded()
  const metrics = await group.evaluate(element => {
    const body = element.closest('.dialog-shell__body')!
    const edge = body.getBoundingClientRect()
    const buttons = Array.from(element.querySelectorAll('button')).map(button => {
      const rect = button.getBoundingClientRect()
      const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT)
      const textRects: DOMRect[] = []
      let node: Node | null
      while ((node = walker.nextNode())) { if (node.textContent?.trim()) { const range = document.createRange(); range.selectNode(node); textRects.push(...Array.from(range.getClientRects())) } }
      return { text: button.textContent?.trim(), within: rect.left >= edge.left - 1 && rect.right <= edge.right + 1, fits: textRects.every(r => r.left >= rect.left - 1 && r.right <= rect.right + 1 && r.top >= rect.top - 1 && r.bottom <= rect.bottom + 1) }
    })
    return { scrollWidth: body.scrollWidth, clientWidth: body.clientWidth, buttons }
  })
  expect(metrics.scrollWidth, JSON.stringify(metrics)).toBeLessThanOrEqual(metrics.clientWidth + 1)
  expect(metrics.buttons).toHaveLength(2)
  expect(metrics.buttons.every(button => button.within && button.fits), JSON.stringify(metrics)).toBe(true)
  await dialog.getByRole('button', { name: 'Голосовой', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Голосовой', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('create form keeps the full header width with close at the right edge at 1363x936 root 200%', async ({ page }) => {
  await page.setViewportSize({ width: 1363, height: 936 })
  const dialog = await openChannelForm(page, 2)
  const edges = await dialog.evaluate(element => {
    const surface = element.getBoundingClientRect()
    const header = element.querySelector('.topology-dialog-header')!.getBoundingClientRect()
    const close = element.querySelector('.topology-dialog-header button')!.getBoundingClientRect()
    return { headerLeft: header.left, headerRight: header.right, closeRight: close.right, expectedLeft: surface.left + 25, expectedRight: surface.right - 25 }
  })
  expect(Math.abs(edges.headerLeft - edges.expectedLeft)).toBeLessThanOrEqual(1)
  expect(Math.abs(edges.headerRight - edges.expectedRight)).toBeLessThanOrEqual(1)
  expect(Math.abs(edges.closeRight - edges.headerRight)).toBeLessThanOrEqual(1)
})

test('header close stays separate from title at actual browser zoom 200% physical640', async ({ playwright }) => {
  await withBrowserZoom(playwright.chromium, 640, 2, async page => {
    const dialog = await openChannelForm(page, 1)
    await expect(dialog).toBeVisible()
    await headerCloseIsSeparate(dialog)
  })
})