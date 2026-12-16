import { expect, test } from '@playwright/test'
import { collectSamples } from './stats'

test('baseline collector keeps one continuous five-minute measurement', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.goto('/tests/screen_profile/fixture.html')
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
  await page.evaluate(async () => {
    const stats = await import('/tests/screen_profile/baseline/stats.ts')
    const samples = stats.collectSamples(async () => performance.now(), 300_000, 1_000)
    Object.assign(window, { baselineWindow: samples })
  })
  await page.clock.runFor(300_000)
  const samples = await page.evaluate(() => (window as Window & { baselineWindow?: Promise<number[]> }).baselineWindow)
  expect(samples).toHaveLength(301)
  expect(samples!.at(-1)! - samples![0]).toBe(300_000)
  expect(samples!.slice(1).every((value, index) => value - samples![index] === 1000)).toBe(true)
})

test('collector rejects out-of-range and non-finite timing before sampling', async () => {
  const sample = async () => { throw new Error('invalid window started sampling') }
  for (const [duration, interval] of [[300_001, 1000], [NaN, 1000], [1000, NaN], [1000, 249], [1000, 1001]]) {
    await expect(collectSamples(sample, duration, interval)).rejects.toThrow('invalid bounded sample window')
  }
})
