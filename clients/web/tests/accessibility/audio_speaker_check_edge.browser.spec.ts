import { expect, test } from '@playwright/test'
import { tabTo } from './action_button_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { BUSY_LABEL, dispatch, micTrigger, openSpeakerCheck, speakerTrigger, visibleLabel } from './audio_speaker_check_fixture'
import { audioDeviceGeometry } from './audio_device_native_reference'

// The migrated trigger's real geometry and paint on the actual audio surface at all three widths:
// no horizontal document overflow, a whole 5px focus ring on a natural Tab walk inside the real
// scrolling audio shell, the contrast floors the native control measured (text 12.058, boundary
// 3.952, ring 7.770) and the visible label inside its own box. Every media API stays replaced
// before page load, so no capture, permission or sound is involved at any width.

for (const [width, height, scale] of [[1440, 900, 1], [393, 852, 2], [320, 640, 2]] as const) {
  test(`the speaker trigger keeps whole rings, the baseline contrast and no overflow at ${width}px root ${scale * 100}`, async ({ page }) => {
    await openSpeakerCheck(page, { width, height, scale })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const trigger = speakerTrigger(page)
    const tag = `audio-speaker-check-${width}x${height}-root-${scale * 100}`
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

// The pending control must reserve the whole idle box: a held signal keeps the exact idle geometry
// at every width, and that reserved box is the same-browser native box at every width. A synthetic
// dispatch is used instead of a real click so the focus scroll cannot move the row.

for (const [width, height, scale] of [[1440, 900, 1], [393, 852, 2], [320, 640, 2]] as const) {
  test(`the held speaker signal reserves the whole idle box at ${width}px root ${scale * 100}`, async ({ page }) => {
    await openSpeakerCheck(page, { width, height, scale })
    const trigger = speakerTrigger(page)
    const reference = await audioDeviceGeometry(page)
    await dispatch(trigger)
    await expect(visibleLabel(trigger)).toHaveText(BUSY_LABEL)
    const held = await audioDeviceGeometry(page)
    expect.soft(held.migrated.speaker, `reserved box at ${width}px root ${scale * 100} equals the idle box`).toEqual(reference.migrated.speaker)
    expect.soft(held.migrated.speaker, `reserved box at ${width}px root ${scale * 100} keeps the same-browser native box`).toEqual(reference.native.speaker)
    await expect(micTrigger(page)).toBeEnabled()
  })
}