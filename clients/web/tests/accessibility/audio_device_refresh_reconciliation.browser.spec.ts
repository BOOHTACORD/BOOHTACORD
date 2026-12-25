import { expect, test, type Page } from '@playwright/test'
import { deviceStats, mountAudioDeviceRefresh, refreshOf, SCAN_ERROR } from './audio_device_refresh_fixture'

// The actual audio device refresh reconciliation under the real workspace owner: an independent
// keyboard focus is never stolen after a failure, a genuine devicechange during a held explicit
// scan is not a user duplicate — it coalesces into exactly one follow-up so the newest catalogue
// wins — and unmounting mid-pipeline leaves the owner without its devicechange listener, without
// a stale follow-up and without any page error. An owner-held pipeline begun from idle is honestly
// busy on the control, a rejected synthetic duplicate never strands a local flag, and remounting
// mid-pipeline settles the new surface without a second pipeline.

const qa = (page: Page, call: string) => page.evaluate(name => (window as any).__qaDevice[name](), call)

test('an independent keyboard focus is never stolen after a scan failure', async ({ page }) => {
  await mountAudioDeviceRefresh(page)
  const refresh = refreshOf(page)
  await qa(page, 'arm')
  await refresh.focus()
  await page.keyboard.press('Enter')
  await qa(page, 'releaseInput')
  await page.waitForFunction(() => (window as any).__qaDevice.stats().scans === 2)
  await expect(refresh).toBeDisabled()
  const target = page.getByRole('button', { name: 'По голосу', exact: true })
  await target.focus()
  await qa(page, 'rejectScan')
  await expect(page.getByText(SCAN_ERROR, { exact: true })).toBeVisible()
  await expect(target).toBeFocused()
  expect((await deviceStats(page)).hardwareRequests).toBe(0)
})

test('a genuine devicechange during a held scan coalesces into one follow-up returning the newest catalogue', async ({ page }) => {
  await mountAudioDeviceRefresh(page)
  const refresh = refreshOf(page)
  const initial = await deviceStats(page)
  await qa(page, 'arm')
  await refresh.click()
  await qa(page, 'releaseInput')
  await page.waitForFunction(() => (window as any).__qaDevice.stats().scans === 2)
  await page.evaluate(() => { (window as any).__qaDevice.nextCatalogue(); navigator.mediaDevices.dispatchEvent(new Event('devicechange')) })
  await page.waitForTimeout(100)
  expect((await deviceStats(page)).scans, 'the coalesced follow-up waits for the held scan').toBe(2)
  await qa(page, 'releaseScan')
  await expect(page.getByRole('option', { name: 'QA audioinput 2', exact: true })).toHaveCount(1)
  await expect(refresh).toBeEnabled()
  await page.waitForFunction(() => (window as any).__qaDevice.stats().reconciles >= 3)
  const final = await deviceStats(page)
  expect(final.scans - initial.scans, 'the explicit click plus one coalesced follow-up').toBe(2)
  expect(final.hardwareRequests).toBe(0)
  expect(final.permissions.every(permission => permission === false)).toBe(true)
})

test('a devicechange-driven refresh from idle is honestly busy and a rejected synthetic duplicate leaves no stranded flag', async ({ page }) => {
  await mountAudioDeviceRefresh(page)
  const refresh = refreshOf(page)
  const initial = await deviceStats(page)
  await qa(page, 'arm')
  await page.evaluate(() => navigator.mediaDevices.dispatchEvent(new Event('devicechange')))
  await expect(refresh).toBeDisabled()
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await refresh.dispatchEvent('click')
  await qa(page, 'releaseInput')
  await page.waitForFunction(() => (window as any).__qaDevice.stats().scans === 2)
  await qa(page, 'releaseScan')
  await page.waitForFunction(() => (window as any).__qaDevice.stats().reconciles === 2)
  await expect(refresh).toBeEnabled()
  const final = await deviceStats(page)
  expect(final.loads - initial.loads, 'the devicechange pass admits one pipeline; the rejected click adds none').toBe(1)
  expect(final.scans - initial.scans).toBe(1)
  expect(final.hardwareRequests).toBe(0)
})

test('remounting during an owner-held devicechange neither re-admits a pipeline nor strands the new surface', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await mountAudioDeviceRefresh(page)
  await qa(page, 'arm')
  await page.evaluate(() => navigator.mediaDevices.dispatchEvent(new Event('devicechange')))
  await page.evaluate(() => (window as any).__qaDevice.remount())
  const refresh = refreshOf(page)
  await expect(refresh).toBeDisabled()
  await qa(page, 'releaseInput')
  await page.waitForFunction(() => (window as any).__qaDevice.stats().scans === 2)
  await qa(page, 'releaseScan')
  await page.waitForFunction(() => (window as any).__qaDevice.stats().reconciles === 2)
  await expect(refresh).toBeEnabled()
  const final = await deviceStats(page)
  expect(final.loads, 'the remounted surface admits nothing while the owner pipeline is held').toBe(2)
  expect(errors, 'the remount leaves no page error').toEqual([])
})

test('unmounting during a held refresh neither crashes the owner nor leaves the devicechange listener', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await mountAudioDeviceRefresh(page)
  await qa(page, 'arm')
  await refreshOf(page).click()
  await qa(page, 'releaseInput')
  await page.waitForFunction(() => (window as any).__qaDevice.stats().scans === 2)
  await page.evaluate(() => (window as any).__qaDevice.unmount())
  await page.evaluate(() => navigator.mediaDevices.dispatchEvent(new Event('devicechange')))
  expect((await deviceStats(page)).loads, 'the removed listener admits no refresh').toBe(2)
  await qa(page, 'releaseScan')
  await page.waitForFunction(() => (window as any).__qaDevice.stats().reconciles === 2)
  expect((await deviceStats(page)).loads).toBe(2)
  expect(errors, 'the unmounted surface leaves no page error').toEqual([])
})