import { expect, test } from '@playwright/test'
import { ACTIVE_LABEL, IDLE_LABEL, micStats, micStatus, micTrigger, openCheckHarness } from './audio_microphone_check_fixture'

// The same real owner under a direct mount, because the static settings fixture can neither swap
// the selected input nor unmount while a capture request is held: an input change or an unmount
// invalidates the admitted generation, so the late grant is released instead of becoming a live
// probe, the control returns to its idle label and status, and no stale focus handoff ever reaches
// a disconnected or unmounted trigger. A track that ends while the check is active reports the
// real failure status and releases the probe and its context exactly once.

test('an input change while the request is held invalidates the generation and releases the late capture', async ({ page }) => {
  await openCheckHarness(page)
  const trigger = micTrigger(page)
  await trigger.focus()
  await trigger.click()
  await expect(trigger).toHaveAttribute('aria-busy', 'true')
  // The rendered gate drops the focus asynchronously, so the loss is made deterministic here: a
  // stale handoff from the invalidated generation would pull the focus back onto this trigger.
  await trigger.evaluate(element => element.blur())
  await page.evaluate(() => (window as any).__qaHarness.selectInput('other'))
  await expect(trigger).toBeEnabled()
  await expect(trigger).toHaveAccessibleName(IDLE_LABEL, { exact: true })
  await page.evaluate(() => (window as any).__qaMic.grant())
  await page.waitForTimeout(50)
  const stats = await micStats(page)
  expect([stats.requests, stats.stops, stats.closes], 'the invalidated capture is released, never adopted').toEqual([1, 1, 1])
  await expect(micStatus(page)).toHaveCount(0)
  expect(await page.evaluate(() => document.activeElement?.tagName), 'the invalidated generation never hands focus back').toBe('BODY')
})

test('an unmounted owner never receives a stale focus handoff and still releases its capture', async ({ page }) => {
  await openCheckHarness(page)
  const trigger = micTrigger(page)
  await trigger.focus()
  await trigger.click()
  await expect(trigger).toHaveAttribute('aria-busy', 'true')
  await page.evaluate(() => (window as any).__qaHarness.unmount())
  await page.evaluate(() => (window as any).__qaMic.grant())
  await page.waitForTimeout(50)
  const stats = await micStats(page)
  expect([stats.requests, stats.stops, stats.closes], 'the unmounted owner still releases its admitted capture').toEqual([1, 1, 1])
  expect(await page.evaluate(() => document.activeElement?.tagName), 'no stale handoff refocuses a removed trigger').toBe('BODY')
})

test('a track that ends while the check is active reports the failure and releases the probe once', async ({ page }) => {
  await openCheckHarness(page)
  const trigger = micTrigger(page)
  await trigger.click()
  await page.evaluate(() => (window as any).__qaMic.grant())
  await expect(trigger).toHaveAccessibleName(ACTIVE_LABEL, { exact: true })
  await page.evaluate(() => (window as any).__qaMic.end())
  await expect(trigger).toHaveAccessibleName(IDLE_LABEL, { exact: true })
  await expect(micStatus(page)).toContainText('Не удалось проверить микрофон')
  const stats = await micStats(page)
  expect([stats.requests, stats.stops, stats.closes], 'the ended probe is released exactly once').toEqual([1, 1, 1])
})