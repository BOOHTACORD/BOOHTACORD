import { expect, it, vi } from 'vitest'
import type { LocalAudioTrack } from 'livekit-client'
import type { NoiseSuppressionRuntimeState } from '../types'

const report = vi.hoisted(() => vi.fn())
vi.mock('../telemetry', () => ({ createRnnoiseTelemetry: () => report }))
import { LiveKitMicrophoneAdapter } from './controller'

it('reports RNNoise failure and confirmed browser fallback, and ignores stale callbacks', async () => {
  let browser = true
  let callbacks!: { onState: (state: NoiseSuppressionRuntimeState) => void; onFailure: (reason: 'asset-load') => void }
  const source = { enabled: true, stop: vi.fn(), getSettings: () => ({ noiseSuppression: browser }) }
  const processor = { processedTrack: undefined, mute: vi.fn(), destroy: vi.fn(), name: 'test' }
  const track = { mediaStreamTrack: source, mute: vi.fn(async () => {}), unmute: vi.fn(async () => {}), stop: vi.fn(),
    applyConstraints: vi.fn(async (value: MediaTrackConstraints) => { browser = value.noiseSuppression === true }),
    stopProcessor: vi.fn(async () => {}), setProcessor: vi.fn(async () => {
      callbacks.onState({ requestedMode: 'rnnoise', effectiveMode: 'unknown', status: 'error', fallbackReason: 'asset-load' })
      callbacks.onFailure('asset-load'); throw new Error('test failure')
    }) }
  const adapter = new LiveKitMicrophoneAdapter({ createTrack: vi.fn(async () => track as unknown as LocalAudioTrack),
    publishTrack: vi.fn(async () => {}), unpublishTrack: vi.fn(async () => {}),
    createProcessor: value => { callbacks = value; return processor as never } })
  await adapter.setEnabled(true, { noiseSuppressionMode: 'rnnoise', autoGainControl: false, echoCancellation: true })
  expect(report).toHaveBeenCalledWith(expect.objectContaining({ status: 'error', fallbackReason: 'asset-load' }))
  expect(report).toHaveBeenCalledWith(expect.objectContaining({ status: 'fallback', effectiveMode: 'browser', fallbackReason: 'asset-load' }))
  await adapter.dispose()
  report.mockClear()
  callbacks.onState({ requestedMode: 'rnnoise', effectiveMode: 'rnnoise', status: 'active' })
  expect(report).not.toHaveBeenCalled()
})

it('passes aggregate health counters from the active RNNoise processor to the reporter', async () => {
  report.mockClear()
  let browser = true
  let callbacks!: { onState: (state: NoiseSuppressionRuntimeState) => void }
  const source = { enabled: true, stop: vi.fn(), getSettings: () => ({ noiseSuppression: browser }) }
  const output = { enabled: false }
  const processor = { processedTrack: output, mute: vi.fn(), unmute: vi.fn(), destroy: vi.fn(), name: 'test' }
  const track = { mediaStreamTrack: source, mute: vi.fn(async () => {}), unmute: vi.fn(async () => {}), stop: vi.fn(),
    applyConstraints: vi.fn(async (value: MediaTrackConstraints) => { browser = value.noiseSuppression === true }),
    stopProcessor: vi.fn(async () => {}), setProcessor: vi.fn(async () => {
      callbacks.onState({ requestedMode: 'rnnoise', effectiveMode: 'rnnoise', status: 'active',
        processedFrames: 100, fifoOverruns: 1 } as NoiseSuppressionRuntimeState)
    }) }
  const adapter = new LiveKitMicrophoneAdapter({ createTrack: vi.fn(async () => track as unknown as LocalAudioTrack),
    publishTrack: vi.fn(async () => {}), unpublishTrack: vi.fn(async () => {}),
    createProcessor: value => { callbacks = value; return processor as never } })
  await adapter.setEnabled(true, { noiseSuppressionMode: 'rnnoise', autoGainControl: false, echoCancellation: true })
  expect(report).toHaveBeenCalledWith(expect.objectContaining({ status: 'active', processedFrames: 100, fifoOverruns: 1 }))
  await adapter.dispose()
})

it('reports a failed fallback without claiming that the browser engine is active', async () => {
  report.mockClear()
  let browser = true
  let callbacks!: { onState: (state: NoiseSuppressionRuntimeState) => void }
  const source = { enabled: true, stop: vi.fn(), getSettings: () => ({ noiseSuppression: browser }) }
  const processor = { processedTrack: undefined, mute: vi.fn(), destroy: vi.fn(), name: 'test' }
  const track = { mediaStreamTrack: source, mute: vi.fn(async () => {}), unmute: vi.fn(async () => {}), stop: vi.fn(),
    applyConstraints: vi.fn(async (value: MediaTrackConstraints) => {
      if (value.noiseSuppression === true) throw new Error('synthetic fallback failed')
      browser = false
    }), stopProcessor: vi.fn(async () => {}), setProcessor: vi.fn(async () => {
      callbacks.onState({ requestedMode: 'rnnoise', effectiveMode: 'unknown', status: 'error', fallbackReason: 'asset-load' })
      throw new Error('synthetic asset failed')
    }) }
  const adapter = new LiveKitMicrophoneAdapter({ createTrack: vi.fn(async () => track as unknown as LocalAudioTrack),
    publishTrack: vi.fn(async () => {}), unpublishTrack: vi.fn(async () => {}),
    createProcessor: value => { callbacks = value; return processor as never } })
  await expect(adapter.setEnabled(true, { noiseSuppressionMode: 'rnnoise', autoGainControl: false, echoCancellation: true })).rejects.toThrow()
  expect(report).toHaveBeenCalledWith(expect.objectContaining({ status: 'error', fallbackReason: 'asset-load' }), 'fallback_failed')
  expect(report).not.toHaveBeenCalledWith(expect.objectContaining({ status: 'fallback' }))
  await adapter.dispose()
})
