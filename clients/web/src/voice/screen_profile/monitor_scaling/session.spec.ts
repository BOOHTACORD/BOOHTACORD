import { afterEach, describe, expect, it, vi } from 'vitest'
import { isNativeTexture, scaleMonitor, stopScaling, scaledOutput } from './session'

const frame = { codedWidth: 3840, codedHeight: 2160, displayWidth: 1920, displayHeight: 1080, format: 'BGRA' }
function rig() {
  const raw = Object.assign(new EventTarget(), {
    readyState: 'live', applyConstraints: vi.fn().mockResolvedValue(undefined),
    getConstraints: () => ({ frameRate: { max: 90 } }),
    getSettings: () => ({ displaySurface: 'monitor', width: 1920, height: 1080 }),
  }) as unknown as MediaStreamTrack
  const send = { track: raw, replaceTrack: vi.fn(async t => { send.track = t }) }
  return { raw, send: send as unknown as RTCRtpSender }
}
afterEach(() => vi.unstubAllGlobals())

describe('Windows full monitor texture scaling', () => {
  it('only accepts a genuine 2160p texture behind a 1080p track', () => {
    expect(isNativeTexture(frame as VideoFrame)).toBe(true)
    for (const change of [{ codedWidth: 1920 }, { displayHeight: 720 }, { format: 'I420' }]) {
      expect(isNativeTexture({ ...frame, ...change } as VideoFrame)).toBe(false)
    }
  })
  it('keeps the original source when insertable streams are missing', async () => {
    const { raw, send } = rig()
    await scaleMonitor(raw, send, () => true)
    expect(raw.applyConstraints).not.toHaveBeenCalled()
    expect(send.replaceTrack).not.toHaveBeenCalled()
  })
  it('never sends duplicate timestamps and restores the original binding on stop', async () => {
    const { raw, send } = rig()
    const seen: number[] = []
    let controller!: ReadableStreamDefaultController
    vi.stubGlobal('MediaStreamTrackProcessor', class {
      readable = new ReadableStream({ start(c) { controller = c } })
    })
    vi.stubGlobal('MediaStreamTrackGenerator', class {
      writable = new WritableStream({ write(f) { seen.push(f.timestamp) } })
      stop = vi.fn()
    })
    vi.stubGlobal('VideoFrame', class {
      constructor(_: unknown, public options: { timestamp: number }) {}
      get timestamp() { return this.options.timestamp }
      close() {}
    })
    vi.stubGlobal('OffscreenCanvas', class {
      getContext() { return { drawImage: vi.fn() } }
    })
    // LiveKit can still expose native settings while the selected constraints settle.
    raw.getSettings = () => ({ displaySurface: 'monitor', width: 3840, height: 2160 })
    const start = scaleMonitor(raw, send, () => true)
    controller.enqueue({ ...frame, displayWidth: 3840, displayHeight: 2160, timestamp: -1, close: vi.fn() })
    for (const timestamp of [0, 1, 1, 2]) controller.enqueue({ ...frame, timestamp, close: vi.fn() })
    await start
    await vi.waitFor(() => expect(seen).toEqual([1, 2]))
    expect(scaledOutput(raw)).toBe(send.track)
    expect(send.track).not.toBe(raw)
    await stopScaling(raw)
    expect(send.track).toBe(raw)
    expect(scaledOutput(raw)).toBeUndefined()
    expect(raw.applyConstraints).toHaveBeenLastCalledWith(raw.getConstraints())
  })
  it('releases the I420 probe without changing the existing sender', async () => {
    const { raw, send } = rig()
    const close = vi.fn(), cancel = vi.fn()
    vi.stubGlobal('MediaStreamTrackProcessor', class {
      readable = new ReadableStream({ start(c) { c.enqueue({ ...frame, format: 'I420', close }) }, cancel })
    })
    for (const name of ['MediaStreamTrackGenerator', 'VideoFrame', 'OffscreenCanvas']) vi.stubGlobal(name, class {})
    await scaleMonitor(raw, send, () => true)
    expect(close).toHaveBeenCalledOnce()
    expect(cancel).toHaveBeenCalledOnce()
    expect(raw.applyConstraints).not.toHaveBeenCalled()
    expect(send.replaceTrack).not.toHaveBeenCalled()
    expect(scaledOutput(raw)).toBeUndefined()
  })
  it('waits for a pending replacement before restoring capture on stop', async () => {
    const { raw, send } = rig()
    vi.stubGlobal('MediaStreamTrackProcessor', class {
      readable = new ReadableStream({ start(c) { c.enqueue({ ...frame, close: vi.fn() }) } })
    })
    vi.stubGlobal('MediaStreamTrackGenerator', class {
      writable = new WritableStream()
      stop = vi.fn()
    })
    vi.stubGlobal('VideoFrame', class {})
    vi.stubGlobal('OffscreenCanvas', class { getContext() { return {} } })
    let finish!: () => void
    vi.mocked(send.replaceTrack).mockImplementationOnce(track => new Promise<void>(resolve => {
      finish = () => { Object.assign(send, { track }); resolve() }
    }))
    const start = scaleMonitor(raw, send, () => true)
    await vi.waitFor(() => expect(send.replaceTrack).toHaveBeenCalledOnce())
    const stop = stopScaling(raw)
    finish()
    await Promise.all([start, stop])
    expect(send.track).toBe(raw)
    expect(raw.applyConstraints).toHaveBeenLastCalledWith(raw.getConstraints())
  })
})
