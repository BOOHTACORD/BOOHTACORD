import { expect, test } from '@playwright/test'
import { decodedP05Fps, encodedP05Fps } from './baseline/metrics'
import { summarizePresentation } from './baseline/frame_submission'
import { extendedMeasurementPlan } from './baseline/settings'
import { isSafeLiveKitUrl } from './baseline/target'

test('isolated SFU reports measured stream counters', async ({ browser }, testInfo) => {
  test.setTimeout(400000)
  const soak = process.env.SCREEN_BASELINE_LONG_SOAK === '1'
  const requestedFps = soak ? 60 : 30
  const url = process.env.SCREEN_BASELINE_LIVEKIT_URL
  const publisherToken = process.env.SCREEN_BASELINE_PUBLISHER_TOKEN
  const viewerToken = process.env.SCREEN_BASELINE_VIEWER_TOKEN
  test.skip(process.env.SCREEN_BASELINE_TARGET !== 'isolated-test' || !url || !publisherToken || !viewerToken,
    'Requires a dedicated isolated SFU and short-lived tokens')
  if (!isSafeLiveKitUrl(url!)) throw new Error('Remote plaintext SFU is not permitted')
  const publisherContext = await browser.newContext()
  const viewerContext = await browser.newContext()
  const publisher = await publisherContext.newPage()
  const viewer = await viewerContext.newPage()
  try {
    await Promise.all([publisher.goto('/tests/screen_profile/baseline.html'), viewer.goto('/tests/screen_profile/baseline.html')])
    await Promise.all([
      publisher.evaluate(auth => (window as any).screenBaseline.configure(auth), { url, token: publisherToken, role: 'publisher' }),
      viewer.evaluate(auth => (window as any).screenBaseline.configure(auth), { url, token: viewerToken, role: 'viewer', numberedSynthetic: true }),
    ])
    await Promise.all([publisher.evaluate(() => (window as any).screenBaseline.connect()), viewer.evaluate(() => (window as any).screenBaseline.connect())])
    await publisher.evaluate(fps => (window as any).screenBaseline.startSynthetic(fps), requestedFps)
    await viewer.evaluate(() => (window as any).screenBaseline.waitForFirstFrame(60000))
    await viewer.waitForTimeout(soak ? extendedMeasurementPlan.warmupMs : 3000)
    const durationMs = soak ? extendedMeasurementPlan.sampleMs : 10000
    const collect = (page: typeof publisher) => page.evaluate(duration =>
      (window as any).screenBaseline.collectSamples(duration, 1000), durationMs)
    const [sent, received] = await Promise.all([collect(publisher), collect(viewer)])
    const encoded = encodedP05Fps(sent), decoded = decodedP05Fps(received)
    const validRates = (samples: any[], side: 'inbound' | 'outbound', field: 'framesDecoded' | 'framesEncoded') =>
      samples.slice(1).flatMap((sample, index) => sample[side].layers.flatMap((layer: any) => {
        const previous = samples[index][side].layers.find((item: any) => item.streamRevision === layer.streamRevision && layer.streamRevision != null)
        return previous && typeof layer[field] === 'number' && typeof previous[field] === 'number' && layer[field] >= previous[field]
          ? [(layer[field] - previous[field]) * 1000 / (sample.monotonicMs - samples[index].monotonicMs)] : []
      })).sort((a: number, b: number) => a - b)
    const encodedRates = validRates(sent, 'outbound', 'framesEncoded')
    const decodedRates = validRates(received, 'inbound', 'framesDecoded')
    expect(encodedRates.length).toBeGreaterThan(0)
    expect(decodedRates.length).toBeGreaterThan(0)
    expect(encoded).toBeCloseTo(encodedRates[Math.ceil(encodedRates.length * 0.05) - 1], 6)
    expect(decoded).toBeCloseTo(decodedRates[Math.ceil(decodedRates.length * 0.05) - 1], 6)
    const presentation = summarizePresentation(received)
    expect(presentation.frameCallbacks).toBeGreaterThan(0)
    expect(presentation.compositorSubmissionWindows).toBeGreaterThan(0)
    expect(received.at(-1).monotonicMs - received[0].monotonicMs).toBeGreaterThanOrEqual(durationMs)
    const report = { requestedFps, durationSeconds: (received.at(-1).monotonicMs - received[0].monotonicMs) / 1000,
      captureSettings: sent.at(-1).captureSettings, encodedP05Fps: encoded, decodedP05Fps: decoded, presentation,
      ...(soak ? {} : { encodedRates, decodedRates }) }
    console.log(`Isolated SFU measurements: ${JSON.stringify(report)}`)
    await testInfo.attach('local-counter-rates.json', { body: JSON.stringify(report), contentType: 'application/json' })
  } finally {
    await Promise.all([publisher.evaluate(() => (window as any).screenBaseline.stop()).catch(() => undefined), viewer.evaluate(() => (window as any).screenBaseline.stop()).catch(() => undefined)])
    await Promise.all([publisherContext.close(), viewerContext.close()])
  }
})
