import { afterEach, expect, it, vi } from 'vitest'
import { preferScaledResolution } from './preference'

function rig() {
  const raw = {} as MediaStreamTrack, output = { id: 'output' } as MediaStreamTrack
  let prefs = { degradationPreference: 'maintain-framerate', encodings: [
    { active: true, maxFramerate: 60, maxBitrate: 8000000, priority: 'medium' },
  ] }
  const sender = {
    track: raw, getParameters: () => structuredClone(prefs),
    setParameters: vi.fn(async next => { prefs = next }),
  }
  return { raw, output, sender, start: () => preferScaledResolution(sender as unknown as RTCRtpSender, raw, output) }
}
afterEach(() => vi.useRealTimers())

it('keeps 1080p through bandwidth ramp-up until the scaled track is released', async () => {
  vi.useFakeTimers()
  const { start, sender, output } = rig()
  const initial = sender.getParameters()
  const restore = await start()
  sender.track = output
  expect(sender.getParameters()).toEqual({ ...initial, degradationPreference: 'maintain-resolution' })
  await vi.advanceTimersByTimeAsync(60000)
  expect(sender.getParameters()).toEqual({ ...initial, degradationPreference: 'maintain-resolution' })
  await restore()
  expect(sender.getParameters()).toEqual(initial)
  await restore()
  expect(sender.setParameters).toHaveBeenCalledTimes(2)
})

it('restores on failed replacement but leaves a new sender track alone', async () => {
  vi.useFakeTimers()
  const { start, sender } = rig()
  const restore = await start()
  await restore()
  expect(sender.getParameters().degradationPreference).toBe('maintain-framerate')
  const stale = await start()
  sender.track = {} as MediaStreamTrack
  await stale()
  expect(sender.setParameters).toHaveBeenCalledTimes(3)
})

it('continues normally when an optional preference is rejected', async () => {
  const { start, sender } = rig()
  sender.setParameters.mockRejectedValueOnce(new Error('unsupported'))
  const restore = await start()
  await restore()
  expect(sender.setParameters).toHaveBeenCalledOnce()
  expect(sender.getParameters().degradationPreference).toBe('maintain-framerate')
})

it('reads fresh RTP settings on a restoration race with SDK negotiation', async () => {
  vi.useFakeTimers()
  const { start, sender, output } = rig()
  const restore = await start()
  sender.track = output
  sender.setParameters.mockRejectedValueOnce(new DOMException('transaction expired', 'InvalidModificationError'))
  await restore()
  expect(sender.getParameters().degradationPreference).toBe('maintain-framerate')
})

it('does not undo a change made by the SDK while scaling', async () => {
  const { start, sender, output } = rig()
  const restore = await start()
  sender.track = output
  await sender.setParameters({ ...sender.getParameters(), degradationPreference: 'balanced' })
  await restore()
  expect(sender.getParameters().degradationPreference).toBe('balanced')
})
