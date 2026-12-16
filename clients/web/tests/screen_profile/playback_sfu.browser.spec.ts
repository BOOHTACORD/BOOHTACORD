import { expect, test } from '@playwright/test'
import { isSafeLiveKitUrl } from './baseline/target'

test('viewer quality uses measured playback FPS for a real local stream', async ({ browser }) => {
  test.setTimeout(90000)
  const url = process.env.SCREEN_BASELINE_LIVEKIT_URL
  const publisherToken = process.env.SCREEN_BASELINE_PUBLISHER_TOKEN
  const viewerToken = process.env.SCREEN_BASELINE_VIEWER_TOKEN
  test.skip(process.env.SCREEN_BASELINE_TARGET !== 'isolated-test' || !url || !publisherToken || !viewerToken,
    'Requires a dedicated isolated SFU and short-lived tokens')
  if (!isSafeLiveKitUrl(url!)) throw new Error('Remote plaintext SFU is not permitted')
  const publisherContext = await browser.newContext(), viewerContext = await browser.newContext()
  const publisher = await publisherContext.newPage(), viewer = await viewerContext.newPage()
  try {
    await Promise.all([publisher.goto('/tests/screen_profile/baseline.html'), viewer.goto('/tests/screen_profile/baseline.html')])
    await Promise.all([
      publisher.evaluate(auth => (window as any).screenBaseline.configure(auth), { url, token: publisherToken, role: 'publisher' }),
      viewer.evaluate(auth => (window as any).screenBaseline.configure(auth), { url, token: viewerToken, role: 'viewer' }),
    ])
    await Promise.all([publisher.evaluate(() => (window as any).screenBaseline.connect()), viewer.evaluate(() => (window as any).screenBaseline.connect())])
    await publisher.evaluate(() => (window as any).screenBaseline.startSynthetic(30))
    await viewer.evaluate(() => (window as any).screenBaseline.waitForFirstFrame(60000))
    const result = await viewer.evaluate(async () => {
      const { observeScreenPlaybackFps } = await import(/* @vite-ignore */ '/src/voice/screen_playback_fps.ts')
      const { formatScreenVideoQuality } = await import(/* @vite-ignore */ '/src/voice/screen_video_quality.ts')
      const video = document.querySelector<HTMLVideoElement>('#remote')!
      return await new Promise<{ samples: number[]; formatted: string }>((resolve, reject) => {
        const samples: number[] = []
        const timeout = setTimeout(() => { stop(); reject(new Error('No playback measurements')) }, 12000)
        const stop = observeScreenPlaybackFps(video, fps => {
          if (fps === null) return
          samples.push(fps)
          if (samples.length < 3) return
          clearTimeout(timeout); stop()
          resolve({ samples, formatted: formatScreenVideoQuality(video, fps) })
        })
      })
    })
    expect(result.samples).toHaveLength(3)
    expect(result.samples.every(value => Number.isFinite(value) && value > 0)).toBe(true)
    expect(result.formatted).toContain(`${result.samples.at(-1)} FPS у зрителя`)
    console.log(`Measured viewer FPS: ${JSON.stringify(result.samples)}; label: ${result.formatted}`)
  } finally {
    await Promise.all([publisher.evaluate(() => (window as any).screenBaseline.stop()).catch(() => undefined), viewer.evaluate(() => (window as any).screenBaseline.stop()).catch(() => undefined)])
    await Promise.all([publisherContext.close(), viewerContext.close()])
  }
})
