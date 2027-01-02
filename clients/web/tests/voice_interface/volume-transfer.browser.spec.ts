import { test, expect, type Page } from '@playwright/test'

async function open(page: Page) {
  await page.route('**/api/v1/auth/session', route => route.fulfill({ json: { account_id: 'fixture', role: 'MEMBER' } }))
  await page.goto('/tests/voice_interface/volume-transfer.html')
  await page.waitForFunction(() => Boolean((window as any).sessionFixture))
}
const events = (page: Page) => page.evaluate(() => (window as any).sessionFixture.events as string[])
const set = (page: Page, id: string, value: number) => page.evaluate(({ id, value }) =>
  (window as any).sessionFixture.voice.setParticipantVolume(id, value), { id, value })
const levels = (page: Page) => page.evaluate(() =>
  (window as any).sessionFixture.voice.voiceVolumeParticipants.map((row: { volume: number }) => row.volume))
const pagehide = (page: Page) => page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pagehide')) })
async function join(page: Page) {
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect.poll(() => page.evaluate(() => (window as any).sessionFixture.voice.state)).toBe('LISTENER')
}

for (const reverse of [false, true]) {
  for (const delay of [100, 300]) {
    test(`two tabs transfer independent volume after ${delay}ms, reversed=${reverse}`, async ({ page, context }) => {
      const other = await context.newPage()
      await Promise.all([open(page), open(other)])
      await join(page)
      await page.clock.install({ time: new Date('2027-01-01T10:00:00Z') })
      await page.clock.pauseAt(new Date('2027-01-01T10:00:02Z'))
      await set(page, reverse ? 'second' : 'first', reverse ? 80 : 25)
      await page.clock.runFor(delay)
      await other.getByRole('button', { name: 'Войти' }).click()
      await expect.poll(() => events(page)).toContain('revoke')
      await page.clock.resume()
      await expect.poll(() => levels(other)).toHaveLength(2)
      expect(await events(other)).toContain('transfer')
      expect(await levels(other)).toEqual(reverse ? [100, 80] : [25, 100])
      await set(other, reverse ? 'first' : 'second', reverse ? 25 : 80)
      await pagehide(other)
      await pagehide(page)
      await join(page)
      expect(await levels(page)).toEqual([25, 80])
      console.log('volume handoff', { A: await events(page), B: await events(other) })
    })
  }
}

test('an inactive tab reset is not undone by a late pagehide in the voice owner', async ({ page, context }) => {
  const other = await context.newPage()
  await Promise.all([open(page), open(other)])
  await join(page)
  await page.clock.install({ time: new Date('2027-01-01T10:00:00Z') })
  await page.clock.pauseAt(new Date('2027-01-01T10:00:02Z'))
  await set(page, 'first', 25)
  await other.evaluate(() => (window as any).sessionFixture.voice.resetAudioVolumes())
  await pagehide(page)
  await expect.poll(() => levels(page)).toEqual([100, 100])
  await page.clock.resume()
  await join(other)
  expect(await levels(other)).toEqual([100, 100])
})
