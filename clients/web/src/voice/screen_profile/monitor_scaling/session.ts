import { preferScaledResolution } from './preference'
import { monitorPipe, type MonitorPipe } from './stream'

const sessions = new WeakMap<object, MonitorPipe>()
export const scaledOutput = (track: object) => sessions.get(track)?.output
export const stopScaling = async (track: object) => sessions.get(track)?.close()

// WGC can expose the native GPU surface while advertising the requested
// display dimensions. A normal, already downscaled I420 track needs no copy.
export function isNativeTexture(frame: VideoFrame) {
  return frame.format === 'BGRA' && frame.codedWidth === 3840 && frame.codedHeight === 2160 &&
    frame.displayWidth === 1920 && frame.displayHeight === 1080
}

export const textureCeiling = 180
export async function scaleMonitor(raw: MediaStreamTrack, sender: RTCRtpSender, current: () => boolean) {
  if (sender.track !== raw || !current() || sessions.has(raw)) return
  const settings = raw.getSettings()
  if (settings.displaySurface !== 'monitor') return
  const pipe = monitorPipe(raw)
  if (!pipe) return
  const previous = raw.getConstraints()
  let raised = false, closing: Promise<void> | undefined
  let restore: (() => Promise<void>) | undefined
  let pending: Promise<void> | undefined
  const valid = () => !closing && current() && raw.readyState === 'live'
  const close = () => closing ??= (async () => {
    raw.removeEventListener('ended', ended)
    try {
      // Stop can race with a pending constraint or sender track change.
      await pending?.catch(() => {})
      await restore?.()
      if (sender.track === pipe.output && raw.readyState === 'live') await sender.replaceTrack(raw)
    } finally {
      pipe.dispose()
      if (raised && raw.readyState === 'live') await raw.applyConstraints(previous).catch(() => {})
      sessions.delete(raw)
    }
  })()
  sessions.set(raw, { get output() { return pipe.output }, close })
  const ended = () => { void close().catch(() => {}) }
  raw.addEventListener('ended', ended, { once: true })
  try {
    if (!await pipe.accept(isNativeTexture) || !valid() || sender.track !== raw) return await close()
    pending = raw.applyConstraints({ ...previous, frameRate: { min: 60, ideal: textureCeiling, max: textureCeiling } })
    await pending
    raised = true
    if (!valid() || sender.track !== raw) return await close()
    const output = pipe.start(isNativeTexture, ended)
    pending = preferScaledResolution(sender, raw, output).then(undo => { restore = undo })
    await pending
    if (!valid() || sender.track !== raw) return await close()
    pending = sender.replaceTrack(output)
    await pending
    if (!valid() || sender.track !== output) await close()
  } catch {
    await close()
  }
}
