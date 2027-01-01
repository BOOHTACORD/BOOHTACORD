import type { ProfileTrack } from '../types'
import { scaleMonitor } from './session'

const pending = new WeakMap<object, ReturnType<typeof setTimeout>>()

export function cancelPending(track: object) {
  clearTimeout(pending.get(track))
  pending.delete(track)
}

// A subscriber joining during initial negotiation can temporarily pause the
// encoding. Do not resume a paused sender or modify its limits.
export async function whenActive(track: ProfileTrack, current: () => boolean, capped: () => boolean) {
  const raw = track.mediaStreamTrack as MediaStreamTrack
  const sender = track.sender as RTCRtpSender | undefined
  if (!sender || raw.getSettings().displaySurface !== 'monitor' || !('replaceTrack' in sender)) return
  cancelPending(raw)
  const ready = () => current() && sender.track === raw && capped()
  if (ready()) return scaleMonitor(raw, sender, current)
  const end = performance.now() + 15000
  const retry = () => {
    pending.delete(raw)
    if (!current() || performance.now() > end) return
    if (ready()) void scaleMonitor(raw, sender, current).catch(() => {})
    else pending.set(raw, setTimeout(retry, 200))
  }
  pending.set(raw, setTimeout(retry, 200))
}
