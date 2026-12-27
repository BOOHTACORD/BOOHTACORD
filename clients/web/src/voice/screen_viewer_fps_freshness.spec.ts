import { afterEach, expect, it, vi } from 'vitest'
import { observeScreenPlaybackFps } from './screen_playback_fps'
import { SelectedScreenTelemetry } from './screen_receiver_telemetry'
import { presentSenderTelemetry } from './screen_receiver_telemetry_presentation'

afterEach(() => vi.useRealTimers())

function videoFrames() {
  let callback: VideoFrameRequestCallback
  const video = {
    requestVideoFrameCallback(next: VideoFrameRequestCallback) { callback = next; return 1 },
    cancelVideoFrameCallback: vi.fn(),
  } as unknown as HTMLVideoElement
  const emitFrame = (presentedFrames: number) => callback(0, { presentedFrames } as VideoFrameCallbackMetadata)
  return { video, emitFrame }
}

it('waits for a full window when a counter resets just before a tick', () => {
  vi.useFakeTimers()
  const frames = videoFrames(), samples: Array<number | null> = []
  const stop = observeScreenPlaybackFps(frames.video, fps => samples.push(fps))
  frames.emitFrame(500)
  vi.advanceTimersByTime(1999)
  frames.emitFrame(1)
  vi.advanceTimersByTime(1)
  expect(samples.filter(fps => fps !== null)).toEqual([])
  frames.emitFrame(120)
  vi.advanceTimersByTime(1999)
  expect(samples.at(-1)).toBe(60)
  stop()
})

it('isolates visible FPS from a background pause and missed callbacks on resume', () => {
  vi.useFakeTimers()
  const frames = videoFrames(), samples: Array<number | null> = []
  const page = Object.assign(new EventTarget(), { hidden: false })
  Object.defineProperty(frames.video, 'ownerDocument', { value: page })
  const stop = observeScreenPlaybackFps(frames.video, fps => samples.push(fps))
  frames.emitFrame(1)
  frames.emitFrame(120)
  vi.advanceTimersByTime(2000)
  expect(samples.at(-1)).toBe(60)
  page.hidden = true
  page.dispatchEvent(new Event('visibilitychange'))
  vi.advanceTimersByTime(4000)
  expect(samples.at(-1)).toBeNull()
  page.hidden = false
  page.dispatchEvent(new Event('visibilitychange'))
  frames.emitFrame(800)
  frames.emitFrame(919)
  vi.advanceTimersByTime(2000)
  expect(samples.at(-1)).toBe(60)
  stop()
  const count = samples.length
  page.hidden = true
  page.dispatchEvent(new Event('visibilitychange'))
  vi.advanceTimersByTime(2000)
  expect(samples).toHaveLength(count)
})

it('expires measured Windows FPS on total sample age, including time before delivery', () => {
  const ownerLeaseId = '11111111-1111-4111-8111-111111111111'
  const fps = { value: 60, availability: 'measured', provenance: 'sender_measured' }
  const missing = { availability: 'not_exposed', provenance: 'unavailable' }
  const envelope = {
    schema_version: 1, media_session_id: 'session-a', publication_generation: 4,
    capability_version: 1, sequence: 2,
    capture: { width: missing, height: missing, fps },
    encode: { fps, bitrate_bps: missing },
    transport: { packet_loss_percent: missing, rtt_ms: missing, quality_limitation_reason: missing },
  }
  const state = new SelectedScreenTelemetry()
  state.setSelection({ streamId: 'remote:screen', ownerLeaseId, mediaSessionId: 'session-a', publicationGeneration: 4 })
  const delayed = { ...envelope, platform: 'windows', client_kind: 'flutter', sender_sample_age_ms: 14000 }
  expect(state.accept({ owner_lease_id: ownerLeaseId, server_received_at: '2026-12-27T00:00:00Z', envelope: delayed }, 500)).toBe(true)
  const sample = state.current(1500)
  expect(sample).toBeDefined()
  expect(presentSenderTelemetry(sample, 1500).fresh).toBe(true)
  expect(presentSenderTelemetry(sample, 1501).fresh).toBe(false)
  expect(state.current(1501)).toBeUndefined()
})
