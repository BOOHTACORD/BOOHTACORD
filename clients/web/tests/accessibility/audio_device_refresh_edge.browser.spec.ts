import { expect, test } from '@playwright/test'
import { tabTo } from './action_button_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { BUSY_LABEL, mountAudioDeviceRefresh, REFRESH_LABEL, refreshOf, visibleRefreshLabel } from './audio_device_refresh_fixture'

// The migrated refresh at desktop root 100 percent and 393x852/320x640 root 200 percent: the
// shared secondary control keeps whole rings inside the viewport and every clipping ancestor,
// discernible normal/hover/pressed paints, qualifying text/boundary/ring contrast, the visible
// label inside its box, no horizontal overflow, and the reserved idle/pending box survives the
// busy swap inside the 320px owner instead of shifting the control.

test('the audio device refresh keeps whole rings, discernible states and no overflow at root 200 percent and desktop', async ({ page }) => {
  for (const [width, height, scale] of [[1440, 900, 1], [393, 852, 2], [320, 640, 2]] as const) {
    await mountAudioDeviceRefresh(page, { width, height, scale })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const refresh = refreshOf(page)
    await expect(refresh).toHaveClass(/action-button--secondary/)
    const excess = await page.evaluate(() => {
      const root = document.documentElement, settings = document.querySelector<HTMLElement>('.audio-settings')!, section = document.querySelector<HTMLElement>('.audio-device-section')!
      return [root.scrollWidth - root.clientWidth, settings.scrollWidth - settings.clientWidth, section.scrollWidth - section.clientWidth]
    })
    expect(excess[0], `${width}px no horizontal document overflow`).toBeLessThanOrEqual(1)
    expect(excess[1], `${width}px no horizontal audio-settings overflow`).toBeLessThanOrEqual(1)
    expect(excess[2], `${width}px no horizontal device-section overflow`).toBeLessThanOrEqual(1)
    const tag = `audio-device-refresh-${width}x${height}-root-${scale * 100}`
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await tabTo(page, refresh, tag)
    await expect(refresh).toBeFocused()
    await assertRingFullyVisible(refresh, tag)
    await page.mouse.move(0, 0)
    await assertEdgeContract(refresh, page, tag)
    const fit = await refresh.evaluate(element => {
      const box = element.getBoundingClientRect(), range = document.createRange(); range.selectNodeContents(element)
      return { sized: box.height >= parseFloat(getComputedStyle(element).minHeight), label: [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1) }
    })
    expect(fit.sized, `${tag} the control keeps its full size`).toBe(true)
    expect(fit.label, `${tag} the visible label stays inside its box`).toBe(true)
    await expect(visibleRefreshLabel(refresh)).toHaveText(REFRESH_LABEL)
    if (width === 1440) expect(await visibleRefreshLabel(refresh).evaluate(element => element.getClientRects().length), `${tag}: the visible label stays on one line at desktop`).toBe(1)
    const edges = await refresh.evaluate(element => { const rect = element.getBoundingClientRect(); return { left: rect.left, right: rect.right } })
    expect(edges.left, `${width}px the control left edge stays inside the viewport`).toBeGreaterThanOrEqual(0)
    expect(edges.right, `${width}px the control right edge stays inside the viewport`).toBeLessThanOrEqual(width)
  }
})

test('the held refresh keeps the reserved box and the busy label inside the 320px root 200 percent owner', async ({ page }) => {
  await mountAudioDeviceRefresh(page, { width: 320, height: 640, scale: 2 })
  const refresh = refreshOf(page)
  const idle = await refresh.boundingBox()
  await page.evaluate(() => (window as any).__qaDevice.arm())
  await refresh.click()
  await page.waitForFunction(() => (window as any).__qaDevice.stats().loads >= 2)
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await expect(refresh).toBeDisabled()
  await expect(visibleRefreshLabel(refresh)).toHaveText(BUSY_LABEL)
  const held = await refresh.boundingBox()
  expect(Math.abs(held!.width - idle!.width), 'the busy swap keeps the control box width').toBeLessThanOrEqual(1)
  expect(Math.abs(held!.height - idle!.height), 'the busy swap keeps the control box height').toBeLessThanOrEqual(1)
  const fit = await refresh.evaluate(element => {
    const label = element.querySelector('.action-button__label:not(.action-button__label--hidden)')!
    const range = document.createRange(); range.selectNodeContents(label)
    const box = element.getBoundingClientRect(), section = element.closest<HTMLElement>('.audio-device-section')!
    return { label: [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1), sectionScroll: section.scrollWidth, sectionWidth: section.clientWidth, within: box.left >= 0 && box.right <= innerWidth }
  })
  expect(fit.label, 'the busy label stays inside its control box').toBe(true)
  expect(fit.within, 'the busy control stays inside the viewport').toBe(true)
  expect(fit.sectionScroll, 'the busy control adds no horizontal overflow').toBeLessThanOrEqual(fit.sectionWidth + 1)
})