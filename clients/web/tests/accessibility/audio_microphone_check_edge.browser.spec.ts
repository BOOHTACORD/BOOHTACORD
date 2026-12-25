import { expect, test } from '@playwright/test'
import { tabTo } from './action_button_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { boxOf, BUSY_LABEL, dispatch, micTrigger, openAudioCheck, visibleLabel } from './audio_microphone_check_fixture'

// The migrated trigger's real geometry and paint on the actual audio surface at all three widths:
// no horizontal document overflow, a whole 5px focus ring on a natural Tab walk inside the real
// scrolling audio shell, the contrast floors the native control measured (text 12.058, boundary
// 3.952, ring 7.770) and the visible label inside its own box. Every media API stays replaced
// before page load, so no capture, permission or sound is involved at any width.

for (const [width, height, scale] of [[1440, 900, 1], [393, 852, 2], [320, 640, 2]] as const) {
  test(`the microphone trigger keeps whole rings, the baseline contrast and no overflow at ${width}px root ${scale * 100}`, async ({ page }) => {
    await openAudioCheck(page, { width, height, scale })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const trigger = micTrigger(page)
    const tag = `audio-microphone-check-${width}x${height}-root-${scale * 100}`
    const excess = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect.soft(excess, `${width}px no horizontal document overflow`).toBeLessThanOrEqual(1)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await tabTo(page, trigger, tag)
    await expect(trigger).toBeFocused()
    await assertRingFullyVisible(trigger, tag)
    await page.mouse.move(0, 0)
    const metrics = await assertEdgeContract(trigger, page, tag)
    expect.soft(metrics.pressedText, `${tag} active text contrast keeps its baseline floor`).toBeGreaterThanOrEqual(12.058)
    expect.soft(metrics.normalBorderBoundary, `${tag} edge contrast keeps its baseline floor`).toBeGreaterThanOrEqual(3.952)
    expect.soft(metrics.focusRing, `${tag} ring contrast keeps its baseline floor`).toBeGreaterThanOrEqual(7.77)
    const fit = await trigger.evaluate(element => {
      const box = element.getBoundingClientRect(), range = document.createRange()
      range.selectNodeContents(element)
      return { sized: box.height >= parseFloat(getComputedStyle(element).minHeight), label: [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1) }
    })
    expect.soft(fit.sized, `${tag} the control keeps its full size`).toBe(true)
    expect.soft(fit.label, `${tag} the visible label stays inside its box`).toBe(true)
  })
}

// The pending control must reserve the whole idle box: a held check keeps the exact idle geometry
// at every width, and at both root scales that reserved box is still the Codex baseline exactly.

for (const [width, height, scale, baseline] of [[1440, 900, 1, null], [393, 852, 2, { width: 327, height: 82 }], [320, 640, 2, { width: 254, height: 82 }]] as const) {
  test(`the held microphone check reserves the whole idle box at ${width}px root ${scale * 100}`, async ({ page }) => {
    await openAudioCheck(page, { width, height, scale })
    const trigger = micTrigger(page)
    const idle = await boxOf(trigger)
    await dispatch(trigger)
    await expect(visibleLabel(trigger)).toHaveText(BUSY_LABEL)
    const held = await boxOf(trigger)
    expect.soft(held, `reserved box at ${width}px root ${scale * 100} equals the idle box`).toEqual(idle)
    if (baseline) expect.soft({ width: held.width, height: held.height }, `reserved box at ${width}px root ${scale * 100} keeps the Codex baseline`).toEqual(baseline)
  })
}