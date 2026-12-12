import { expect } from '../../client_lifecycle/request.mjs'

export async function holdFirstViewerFrame(page) {
  const player = page.locator('video.screen-player')
  await player.evaluate(element => {
    const native = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'srcObject')
    if (!native?.get || !native?.set || Object.hasOwn(element, 'srcObject')) throw new Error('unsupported-video')
    const started = performance.now()
    const sample = { withheld: 0, stream: null, element, native, started }
    window.__qaFirstFrame = sample
    Object.defineProperty(element, 'srcObject', {
      configurable: true,
      get() { return native.get.call(this) },
      set(value) {
        if (value instanceof MediaStream && value.getVideoTracks().some(track => track.readyState === 'live')) {
          sample.withheld++
          sample.stream = value
          return
        }
        native.set.call(this, value)
      },
    })
  })
  return {
    async release(seenTimeout) {
      await expect.poll(seenTimeout, { timeout: 45000 }).toBe(true)
      const result = await page.evaluate(() => {
        const { withheld, stream, element, native, started } = window.__qaFirstFrame
        if (!stream?.getVideoTracks().some(track => track.readyState === 'live')) throw new Error('missing-video-track')
        const framesAtRelease = element.getVideoPlaybackQuality().totalVideoFrames
        const releasedAfterMs = Math.round(performance.now() - started)
        delete element.srcObject
        native.set.call(element, stream)
        return { withheld, framesAtRelease, releasedAfterMs }
      })
      expect(result.withheld).toBeGreaterThan(0)
      expect(result.framesAtRelease).toBe(0)
      expect(result.releasedAfterMs).toBeGreaterThanOrEqual(4800)
      return result
    },
    async restore() {
      await page.evaluate(() => {
        const sample = window.__qaFirstFrame
        if (!sample) return
        delete sample.element.srcObject
        delete window.__qaFirstFrame
      })
    },
  }
}
