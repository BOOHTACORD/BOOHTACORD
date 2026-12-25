import { expect, test } from '@playwright/test'
import { BUSY_LABEL, IDLE_LABEL, PLAYED, burst, dispatch, failPlay, micTrigger, openSpeakerCheck, releasePlay, speakerStatus, speakerStats, speakerTrigger, visibleLabel } from './audio_speaker_check_fixture'
import { audioDeviceGeometry } from './audio_device_native_reference'

// The actual speaker check trigger under the real settings-hierarchy audio surface with every
// media API replaced before page load: the migrated control keeps the shared secondary contract
// and the exact ordinary label, is truthfully aria-busy and natively disabled while the signal is
// held behind one reserved box, admits exactly one signal across same-task duplicates and later
// dispatches, reports the real failure and success statuses, cleans every admitted signal up
// exactly once, gives the focused trigger its focus back only when the rendered gate dropped it to
// the body, never steals an independent focus and keeps the sibling microphone control available.

// Every geometry assertion below compares the migrated control against the original native row
// rebuilt and measured in the same browser at the same width, so the reserved box stays portable
// across the Chromium font metrics of Windows and Linux instead of pinned to one of them.

test('the speaker trigger renders through the shared secondary ActionButton with its exact label', async ({ page }) => {
  await openSpeakerCheck(page)
  const trigger = speakerTrigger(page)
  await expect(trigger).toHaveClass(/action-button--secondary/)
  await expect(trigger).toHaveAttribute('type', 'button')
  await expect(trigger.locator('.action-button__icon svg')).toHaveCount(1)
  await expect(trigger).toHaveAccessibleName(IDLE_LABEL, { exact: true })
  await expect(visibleLabel(trigger)).toHaveText(IDLE_LABEL)
  await expect(trigger).not.toHaveAttribute('aria-busy')
  await expect(trigger).toBeEnabled()
})

test('a held signal is truthfully busy and disabled behind the original reserved desktop box', async ({ page }) => {
  await openSpeakerCheck(page)
  const trigger = speakerTrigger(page)
  const reference = await audioDeviceGeometry(page)
  await trigger.focus()
  await trigger.click()
  const held = await audioDeviceGeometry(page)
  expect.soft(reference.migrated.speaker, 'the speaker keeps the same-browser native box at idle').toEqual(reference.native.speaker)
  expect.soft(held.migrated.speaker, 'the reserved swap keeps the whole native speaker box').toEqual(reference.native.speaker)
  expect.soft(held.migrated.speaker, 'the reserved swap keeps the idle box exactly').toEqual(reference.migrated.speaker)
  expect.soft(reference.migrated.microphone, 'the sibling microphone keeps the same-browser native box').toEqual(reference.native.microphone)
  expect.soft(held.migrated.microphone, 'the held signal never moves the sibling microphone').toEqual(reference.migrated.microphone)
  await expect(trigger).toHaveAttribute('aria-busy', 'true')
  await expect(trigger).toBeDisabled()
  await expect(trigger).toHaveAccessibleName(BUSY_LABEL, { exact: true })
  await expect(visibleLabel(trigger)).toHaveText(BUSY_LABEL)
  await expect(micTrigger(page)).toBeEnabled()
})

test('same-task duplicates and a later dispatch admit exactly one signal and a failure returns focus', async ({ page }) => {
  await openSpeakerCheck(page)
  const trigger = speakerTrigger(page)
  await trigger.focus()
  await burst(trigger)
  expect((await speakerStats(page)).plays, 'three same-task intents admit one signal').toBe(1)
  await dispatch(trigger)
  expect((await speakerStats(page)).plays, 'a dispatch while the signal is held admits no second signal').toBe(1)
  await failPlay(page, 'Воспроизведение заблокировано.')
  await expect(speakerStatus(page)).toHaveText('Воспроизведение заблокировано.')
  await expect(trigger).toBeEnabled()
  await expect(trigger).toHaveAccessibleName(IDLE_LABEL, { exact: true })
  await expect(trigger).toBeFocused()
})

test('an explicit retry after a failure plays a second signal that cleans up exactly once', async ({ page }) => {
  await openSpeakerCheck(page)
  const trigger = speakerTrigger(page)
  await trigger.click()
  await failPlay(page, 'Воспроизведение заблокировано.')
  await expect(speakerStatus(page)).toHaveText('Воспроизведение заблокировано.')
  await trigger.click()
  expect((await speakerStats(page)).plays, 'the explicit retry is a second admitted signal').toBe(2)
  await releasePlay(page)
  await expect(speakerStatus(page)).toHaveText(PLAYED)
  await expect(trigger).toBeFocused()
  const stats = await speakerStats(page)
  expect([stats.contexts, stats.closes, stats.plays, stats.pauses, stats.toneStarts, stats.toneStops, stats.cleanup, stats.captures], 'every admitted signal is cleaned up exactly once and nothing is captured').toEqual([2, 2, 2, 2, 2, 2, 2, 0])
})

test('an independent focus is never stolen while the admitted signal settles', async ({ page }) => {
  await openSpeakerCheck(page)
  const trigger = speakerTrigger(page)
  const microphone = micTrigger(page)
  await trigger.focus()
  await trigger.click()
  await microphone.focus()
  await releasePlay(page)
  await expect(speakerStatus(page)).toHaveText(PLAYED)
  await expect(microphone).toBeFocused()
})