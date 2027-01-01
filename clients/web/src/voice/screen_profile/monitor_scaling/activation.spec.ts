import { afterEach, expect, it, vi } from 'vitest'
import { whenActive, cancelPending } from './activation'
import { scaleMonitor } from './session'

vi.mock('./session', () => ({ scaleMonitor: vi.fn(async () => {}) }))
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks() })

it('waits for the same capped layer after a transient pause without activating it', async () => {
  vi.useFakeTimers()
  const raw = { getSettings: () => ({ displaySurface: 'monitor' }) } as MediaStreamTrack
  const sender = { track: raw, replaceTrack: vi.fn() } as unknown as RTCRtpSender
  const track = { mediaStreamTrack: raw, sender }
  let active = false
  await whenActive(track, () => true, () => active)
  await vi.advanceTimersByTimeAsync(500)
  expect(scaleMonitor).not.toHaveBeenCalled()
  active = true
  await vi.advanceTimersByTimeAsync(500)
  expect(scaleMonitor).toHaveBeenCalledOnce()
  expect(sender.replaceTrack).not.toHaveBeenCalled()
  active = false
  await whenActive(track, () => true, () => active)
  cancelPending(raw)
  active = true
  await vi.advanceTimersByTimeAsync(500)
  expect(scaleMonitor).toHaveBeenCalledOnce()
})
