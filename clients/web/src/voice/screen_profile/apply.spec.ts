import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyScreenProfile, tuneInitialCapture } from './apply'
import { inspectScreenProfile } from './inspect'
import { profileTrack } from './fixture'

describe('screen capture profile constraints', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('reserves input cadence for Windows Full HD motion without relaxing the RTP cap', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Windows NT 10.0 Chrome/159.0' })
    const f = profileTrack()
    f.setSettings({ width: 1920, height: 1080, displaySurface: 'monitor', frameRate: 60 })
    const encoding = { maxFramerate: 60, maxBitrate: 8_000_000 }
    f.setParameters({ encodings: [encoding] } as RTCRtpSendParameters)
    await tuneInitialCapture(f.track, 'P1080_60')
    expect(f.mediaStreamTrack.getSettings().frameRate).toBe(90)
    const inspect = () => inspectScreenProfile(f.track, 'P1080_60', new Map())
    expect(await inspect()).toMatchObject({ status: 'matched', captureFps: 90 })
    f.setParameters({ encodings: [{ ...encoding, maxFramerate: 90 }] } as RTCRtpSendParameters)
    expect(await inspect()).toMatchObject({ status: 'drift' })
    expect(f.sender.setParameters).not.toHaveBeenCalled()
    await applyScreenProfile(f.track, 'P1080_30')
    f.setParameters({ encodings: [encoding] } as RTCRtpSendParameters)
    f.setSettings({ frameRate: 90 })
    expect(await inspect()).toMatchObject({ status: 'drift', reason: 'capture' })
  })

  it('falls back to the original sustained 60 request on rejection', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Windows NT 10.0 Chrome/159.0' })
    const f = profileTrack()
    f.setSettings({ width: 1920, height: 1080, displaySurface: 'window', frameRate: 60 })
    f.setParameters({ encodings: [{ maxFramerate: 60, maxBitrate: 8_000_000 }] } as RTCRtpSendParameters)
    f.mediaStreamTrack.applyConstraints.mockRejectedValueOnce(new DOMException('limit', 'OverconstrainedError'))
    await tuneInitialCapture(f.track, 'P1080_60')
    expect(f.mediaStreamTrack.applyConstraints).toHaveBeenCalledTimes(2)
    expect(f.mediaStreamTrack.getSettings().frameRate).toBe(60)
  })

  it('requests a sustained cadence only after the Windows screen picker returns a 60 FPS surface', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159.0.0.0' })
    const f = profileTrack()
    f.setSettings({ width: 1920, height: 1080, displaySurface: 'window', frameRate: 60 })
    await tuneInitialCapture(f.track, 'P1080_60')
    expect(f.mediaStreamTrack.applyConstraints).toHaveBeenCalledWith({
      width: { max: 1920 }, height: { max: 1080 }, frameRate: { min: 60, ideal: 60, max: 60 },
    })
    await tuneInitialCapture(f.track, 'P1080_30')
    f.setSettings({ displaySurface: 'browser' })
    await tuneInitialCapture(f.track, 'P1080_60')
    expect(f.mediaStreamTrack.applyConstraints).toHaveBeenCalledTimes(1)
    expect(f.sender.setParameters).not.toHaveBeenCalled()
  })

  it('keeps the original stream and retries normal profile limits if the minimum is unsupported', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Windows NT 10.0 Chrome/159.0' })
    const f = profileTrack()
    f.setSettings({ displaySurface: 'monitor', width: 1920, height: 1080 })
    const failure = Object.assign(new Error('unsupported'), { name: 'OverconstrainedError' })
    f.mediaStreamTrack.applyConstraints.mockRejectedValueOnce(failure).mockRejectedValueOnce(failure)
    await tuneInitialCapture(f.track, 'P1080_60')
    expect(f.mediaStreamTrack.applyConstraints).toHaveBeenCalledTimes(1)
    await applyScreenProfile(f.track, 'P1080_60')
    expect(f.mediaStreamTrack.applyConstraints).toHaveBeenCalledTimes(3)
    expect(f.mediaStreamTrack.applyConstraints).toHaveBeenLastCalledWith({
      width: { max: 1920 }, height: { max: 1080 }, frameRate: { ideal: 60, max: 60 },
    })
  })

  it('caps capture to the selected dimensions and frame rate without reading sender state', async () => {
    const f = profileTrack(); await applyScreenProfile(f.track, 'P1080_60')
    expect(f.mediaStreamTrack.applyConstraints).toHaveBeenCalledWith({ width: { max: 1920 }, height: { max: 1080 }, frameRate: { ideal: 60, max: 60 } })
    expect(f.mediaStreamTrack.contentHint).toBe('motion')
    expect(f.sender.setParameters).not.toHaveBeenCalled()
  })
  it('keeps portrait dimensions proportional and never requests an upscale', async () => {
    const f = profileTrack(); f.setSettings({ width: 1440, height: 2560, frameRate: 60 })
    await applyScreenProfile(f.track, 'P1080_30')
    expect(f.mediaStreamTrack.contentHint).toBe('text')
    expect(f.mediaStreamTrack.applyConstraints).toHaveBeenCalledWith({ width: { max: 1080 }, height: { max: 1920 }, frameRate: { ideal: 30, max: 30 } })
  })
  it('aborts when capture identity changes while constraints are pending', async () => {
    const f = profileTrack(); let current = true
    f.mediaStreamTrack.applyConstraints.mockImplementation(async () => { current = false })
    await expect(applyScreenProfile(f.track, 'P1080_60', () => current)).rejects.toMatchObject({ name: 'AbortError' })
    expect(f.sender.setParameters).not.toHaveBeenCalled()
  })
  it('raises capture limits on upgrade and propagates browser constraint errors', async () => {
    const f = profileTrack(); await applyScreenProfile(f.track, 'P720_30'); await applyScreenProfile(f.track, 'P1440_60')
    expect(f.mediaStreamTrack.contentHint).toBe('motion')
    expect(f.mediaStreamTrack.applyConstraints).toHaveBeenLastCalledWith({ width: { max: 2560 }, height: { max: 1440 }, frameRate: { ideal: 60, max: 60 } })
    f.mediaStreamTrack.applyConstraints.mockRejectedValue(new Error('unavailable'))
    await expect(applyScreenProfile(f.track, 'P1080_60')).rejects.toThrow('unavailable')
  })
})
