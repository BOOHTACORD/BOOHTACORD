import { expect, test } from '@playwright/test'
import { tabTo } from './action_button_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { assertDesktopTwoColumn, assertNoHorizontalOverflow, BUSY_LABEL, IDLE_LABEL, mountAudioPlaybackReset, playback, RESET_ERROR, resetOf, visibleResetLabel } from './audio_playback_reset_fixture'

// The actual playback volume reset under the real volume owner: same-task duplicates, a later
// synthetic dispatch and the held account lookup admit exactly one lookup and one save; the
// control is truthfully busy and disabled with the reserved «Сбрасываем громкость…» label; a
// rejected lookup saves nothing, returns focus that fell to the body to the trigger that
// actually held it, and an explicit retry resets the stored 175/80 levels to 100/100; an
// independent focus is never stolen and an unmounted owner never gets a stale handoff.

test('same-task duplicates, a later synthetic dispatch and the held lookup admit exactly one reset with the reserved busy label', async ({ page }) => {
  await mountAudioPlaybackReset(page)
  const reset = resetOf(page)
  await expect(page.getByRole('button', { name: IDLE_LABEL, exact: true })).toHaveCount(1)
  const idle = await reset.boundingBox()
  await playback(page, 'arm')
  await reset.focus()
  await reset.evaluate(element => { (element as HTMLButtonElement).click(); (element as HTMLButtonElement).click(); element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) })
  await page.waitForFunction(() => (window as any).__qaPlayback.stats().calls >= 1)
  expect((await playback(page, 'stats')).calls, 'one admitted lookup across three same-task intents').toBe(1)
  await expect(reset).toHaveAttribute('aria-busy', 'true')
  await expect(reset).toBeDisabled()
  await expect(visibleResetLabel(reset)).toHaveText(BUSY_LABEL)
  const box = await reset.boundingBox()
  expect(Math.abs(box!.width - idle!.width), 'the reserved box keeps its idle width while held').toBeLessThanOrEqual(1)
  expect(Math.abs(box!.height - idle!.height), 'the reserved box keeps its idle height while held').toBeLessThanOrEqual(1)
  await reset.evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  await page.waitForTimeout(100)
  expect((await playback(page, 'stats')).calls, 'the held reset admits no later synthetic dispatch').toBe(1)
  await playback(page, 'releaseLookup')
  await page.waitForFunction(() => (window as any).__qaPlayback.stats().saves >= 1)
  expect((await playback(page, 'stats')).saves, 'the admitted reset saves exactly once').toBe(1)
  expect(await playback(page, 'levels')).toEqual({ participant: 100, screen: 100 })
  await expect(reset).toBeEnabled()
  await expect(reset).not.toHaveAttribute('aria-busy')
  expect((await playback(page, 'stats')).hardwareRequests).toBe(0)
})

test('a rejected lookup saves nothing, returns body-lost focus to the focused trigger and an explicit retry resets the stored levels', async ({ page }) => {
  await mountAudioPlaybackReset(page)
  const reset = resetOf(page)
  await playback(page, 'arm')
  await reset.focus()
  await reset.click()
  await expect(reset).toBeDisabled()
  // The pending state lets the focus fall to the body; the settled failure must return it to the trigger that actually held it.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await playback(page, 'rejectLookup')
  await expect(page.getByText(RESET_ERROR, { exact: true })).toBeVisible()
  await expect(reset).toBeEnabled()
  await expect(reset).toBeFocused()
  const failed = await playback(page, 'stats')
  expect(failed.saves, 'a rejected lookup saves nothing').toBe(0)
  expect(await playback(page, 'levels')).toEqual({ participant: 175, screen: 80 })
  // The failed attempt is itself one admitted call, so the retry's delta is measured from the post-error state.
  await playback(page, 'arm')
  await reset.click()
  await playback(page, 'releaseLookup')
  await page.waitForFunction(prior => (window as any).__qaPlayback.stats().saves > prior, failed.saves)
  expect((await playback(page, 'stats')).calls).toBe(2)
  expect(await playback(page, 'levels')).toEqual({ participant: 100, screen: 100 })
})

test('an independent focus is never stolen and an unmounted owner never receives a stale handoff', async ({ page }) => {
  await mountAudioPlaybackReset(page)
  const reset = resetOf(page)
  const mic = page.getByRole('combobox', { name: 'Микрофон', exact: true })
  await playback(page, 'arm')
  await reset.focus()
  await reset.click()
  await expect(reset).toBeDisabled()
  await mic.focus()
  await playback(page, 'rejectLookup')
  await expect(page.getByText(RESET_ERROR, { exact: true })).toBeVisible()
  await expect(reset).toBeEnabled()
  await expect(mic).toBeFocused()
  const trigger = await reset.elementHandle()
  await playback(page, 'arm')
  await reset.click()
  await expect(reset).toBeDisabled()
  await playback(page, 'unmount')
  await playback(page, 'rejectLookup')
  await page.waitForTimeout(100)
  expect(await trigger!.evaluate(element => element.isConnected), 'the abandoned trigger is detached').toBe(false)
  expect((await playback(page, 'stats')).saves).toBe(0)
})

test('the playback reset keeps whole rings, discernible paints and no overflow at desktop and root 200 percent', async ({ page }) => {
  for (const [width, height, scale] of [[320, 640, 2], [393, 852, 2], [1440, 900, 1]] as const) { // 320 first: the native overflow fails with its real numbers.
    await mountAudioPlaybackReset(page, { width, height, scale })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const reset = resetOf(page)
    await assertNoHorizontalOverflow(page, width)
    if (width === 1440) await assertDesktopTwoColumn(page, reset)
    await expect(reset).toHaveClass(/action-button--secondary/)
    const tag = `audio-playback-reset-${width}x${height}-root-${scale * 100}`
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await tabTo(page, reset, tag)
    await expect(reset).toBeFocused()
    await assertRingFullyVisible(reset, tag)
    await page.mouse.move(0, 0)
    await assertEdgeContract(reset, page, tag)
    const fit = await reset.evaluate(element => {
      const box = element.getBoundingClientRect(), range = document.createRange(); range.selectNodeContents(element)
      return { sized: box.height >= parseFloat(getComputedStyle(element).minHeight), label: [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1) }
    })
    expect(fit.sized, `${tag} the control keeps its full size`).toBe(true)
    expect(fit.label, `${tag} the visible label stays inside its box`).toBe(true)
    await expect(visibleResetLabel(reset)).toHaveText(IDLE_LABEL)
  }
})