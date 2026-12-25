import { expect, test, type Page } from '@playwright/test'
import { ACTIVE_LABEL, BUSY_LABEL, DENIED, IDLE_LABEL, dispatch, micStats, micStatus, micTrigger, openAudioCheck, speakerTrigger, visibleLabel } from './audio_microphone_check_fixture'
import { audioDeviceGeometry } from './audio_device_native_reference'

// The actual microphone check trigger under the real settings-hierarchy audio surface with every
// media API replaced before page load: the migrated control keeps the shared secondary contract
// and the exact idle and active labels, is truthfully aria-busy and natively disabled while the
// capture request is held behind one reserved box, admits exactly one capture across same-task
// duplicates and later dispatches, reports the real denial status, gives the focused trigger its
// focus back only when the rendered gate dropped it to the body, never steals an independent
// focus, and keeps the sibling output control available throughout.

const denied = (page: Page) => page.evaluate(() => (window as any).__qaMic.deny())
const granted = (page: Page) => page.evaluate(() => (window as any).__qaMic.grant())

test('the microphone trigger renders through the shared secondary ActionButton with its exact labels', async ({ page }) => {
  await openAudioCheck(page)
  const trigger = micTrigger(page)
  await expect(trigger).toHaveClass(/action-button--secondary/)
  await expect(trigger).toHaveAttribute('type', 'button')
  await expect(trigger.locator('.action-button__icon svg')).toHaveCount(1)
  await expect(trigger).toHaveAccessibleName(IDLE_LABEL, { exact: true })
  await expect(visibleLabel(trigger)).toHaveText(IDLE_LABEL)
  await expect(trigger).not.toHaveAttribute('aria-busy')
  await expect(trigger).toBeEnabled()
})

test('a held capture request is truthfully busy and disabled behind one reserved box', async ({ page }) => {
  await openAudioCheck(page)
  const trigger = micTrigger(page)
  const speaker = speakerTrigger(page)
  const reference = await audioDeviceGeometry(page)
  await trigger.focus()
  await trigger.click()
  const held = await audioDeviceGeometry(page)
  expect(Math.abs(held.migrated.microphone.width - reference.migrated.microphone.width), 'the pending swap keeps the reserved idle width').toBeLessThanOrEqual(1)
  expect(Math.abs(held.migrated.microphone.height - reference.migrated.microphone.height), 'the pending swap keeps the reserved idle height').toBeLessThanOrEqual(1)
  expect.soft(reference.migrated.microphone, 'the trigger keeps the same-browser native box at idle').toEqual(reference.native.microphone)
  expect.soft(reference.migrated.speaker, 'the sibling keeps the same-browser native box in the same row').toEqual(reference.native.speaker)
  expect.soft(held.migrated.microphone.y, 'the held trigger keeps the native row arrangement').toBe(reference.migrated.microphone.y)
  expect.soft(held.migrated.speaker, 'the held capture never moves the sibling speaker').toEqual(reference.migrated.speaker)
  await expect(trigger).toHaveAttribute('aria-busy', 'true')
  await expect(trigger).toBeDisabled()
  await expect(trigger).toHaveAccessibleName(BUSY_LABEL, { exact: true })
  await expect(visibleLabel(trigger)).toHaveText(BUSY_LABEL)
  await expect(speaker).toBeEnabled()
})

test('same-task duplicates and a later dispatch admit exactly one capture and a denial returns focus', async ({ page }) => {
  await openAudioCheck(page)
  const trigger = micTrigger(page)
  await trigger.focus()
  await trigger.evaluate(element => { element.click(); element.click(); element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) })
  expect((await micStats(page)).requests, 'three same-task intents admit one capture').toBe(1)
  await dispatch(trigger)
  expect((await micStats(page)).requests, 'a dispatch while the request is held admits no second capture').toBe(1)
  await denied(page)
  await expect(micStatus(page)).toHaveText(DENIED)
  await expect(trigger).toBeEnabled()
  await expect(trigger).toHaveAccessibleName(IDLE_LABEL, { exact: true })
  await expect(trigger).toBeFocused()
})

test('an explicit retry after a denial starts a new capture that becomes the active stop action', async ({ page }) => {
  await openAudioCheck(page)
  const trigger = micTrigger(page)
  await trigger.click()
  await denied(page)
  await expect(micStatus(page)).toHaveText(DENIED)
  await trigger.click()
  expect((await micStats(page)).requests, 'the explicit retry is a second admitted capture').toBe(2)
  await granted(page)
  await expect(trigger).toHaveAccessibleName(ACTIVE_LABEL, { exact: true })
  await expect(visibleLabel(trigger)).toHaveText(ACTIVE_LABEL)
  await expect(trigger).toBeEnabled()
  await expect(micStatus(page)).toContainText('индикатор показывает уровень микрофона')
  await trigger.click()
  await expect(visibleLabel(trigger)).toHaveText(IDLE_LABEL)
  const stats = await micStats(page)
  expect([stats.requests, stats.stops, stats.closes, stats.contexts, stats.audios], 'the stop releases one track, one context and no speaker path').toEqual([2, 1, 1, 1, 0])
  await expect(micStatus(page)).toHaveCount(0)
})

test('an independent focus is never stolen while the admitted check settles', async ({ page }) => {
  await openAudioCheck(page)
  const trigger = micTrigger(page)
  const speaker = speakerTrigger(page)
  await trigger.focus()
  await trigger.click()
  await speaker.focus()
  await granted(page)
  await expect(visibleLabel(trigger)).toHaveText(ACTIVE_LABEL)
  await expect(speaker).toBeFocused()
})