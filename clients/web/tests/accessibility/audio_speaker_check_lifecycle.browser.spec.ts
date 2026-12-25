import { expect, test, type Page } from '@playwright/test'
import { PLAYED, dispatch, failPlay, micTrigger, openSpeakerHarness, releasePlay, speakerStatus, speakerStats, speakerTrigger } from './audio_speaker_check_fixture'

// The same real owner under a direct mount, because the static settings fixture can neither swap
// the selected output nor unmount while a signal is held: an unmount invalidates the admitted
// run, so no stale focus handoff ever reaches a disconnected or unmounted trigger while the real
// playback still finishes and releases its nodes exactly once. A selection change during a held
// signal must not retarget the admitted run, and an unrelated microphone input change must not
// interrupt it either.

async function held(page: Page): Promise<void> {
  await expect.poll(async () => (await speakerStats(page)).plays, { timeout: 5000 }).toBe(1)
}

test('an unmounted owner never receives a stale focus handoff and still releases its signal', async ({ page }) => {
  await openSpeakerHarness(page)
  const trigger = speakerTrigger(page)
  await trigger.focus()
  await dispatch(trigger)
  await held(page)
  await page.evaluate(() => (window as any).__qaSpeakerHarness.unmount())
  await releasePlay(page)
  await expect.poll(async () => (await speakerStats(page)).closes, { timeout: 5000 }).toBe(1)
  expect(await page.evaluate(() => document.activeElement?.tagName), 'no stale handoff refocuses a removed trigger').toBe('BODY')
  const stats = await speakerStats(page)
  expect([stats.plays, stats.pauses, stats.toneStarts, stats.toneStops, stats.cleanup], 'the unmounted owner still completes and releases its admitted signal').toEqual([1, 1, 1, 1, 1])
})

test('a rejected signal releases its nodes once and an output change cannot retarget it', async ({ page }) => {
  await openSpeakerHarness(page)
  const trigger = speakerTrigger(page)
  await trigger.click()
  await held(page)
  await page.evaluate(() => (window as any).__qaSpeakerHarness.selectOutput('qa-speaker-b'))
  await failPlay(page, 'Воспроизведение заблокировано.')
  await expect(speakerStatus(page)).toHaveText('Воспроизведение заблокировано.')
  const stats = await speakerStats(page)
  expect([stats.plays, stats.pauses, stats.toneStarts, stats.toneStops, stats.cleanup, stats.closes], 'the rejected signal is cleaned up exactly once').toEqual([1, 1, 1, 1, 1, 1])
  expect(stats.sinkIds, 'the admitted output snapshot is the one the signal played').toEqual(['qa-speaker-a'])
})

test('an unrelated microphone input change while a signal is held never interrupts it', async ({ page }) => {
  await openSpeakerHarness(page)
  const trigger = speakerTrigger(page)
  await trigger.click()
  await held(page)
  await page.evaluate(() => (window as any).__qaSpeakerHarness.selectInput('other'))
  await expect(micTrigger(page)).toBeEnabled()
  await releasePlay(page)
  await expect(speakerStatus(page)).toHaveText(PLAYED)
  const stats = await speakerStats(page)
  expect([stats.plays, stats.contexts, stats.closes, stats.captures], 'the admitted signal finishes and nothing is captured').toEqual([1, 1, 1, 0])
})