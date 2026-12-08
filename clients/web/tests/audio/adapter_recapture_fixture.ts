import { LocalAudioTrack, type AudioProcessorOptions } from 'livekit-client'
import { LiveKitMicrophoneAdapter } from '../../src/voice/noise_suppression/microphone_adapter/controller'
import { RnnoiseTrackProcessor } from '../../src/voice/noise_suppression/rnnoise_track_processor'
import { preflightWebEngine } from '../../src/voice/noise_suppression/auto_preflight/client'
import { DeepFilterTrackProcessor } from '../../src/voice/noise_suppression/deepfilter/track_processor'
import { type MicrophoneProcessor } from '../../src/voice/noise_suppression/microphone_adapter/contracts'
import { normalizeAudioProcessing, type NoiseSuppressionFallbackReason } from '../../src/voice/noise_suppression/types'

export async function runAdapterRecapture() {
  const context = new AudioContext({ sampleRate: 48000 })
  await context.resume()
  const events: string[] = []
  const captures: MediaStreamTrack[] = []
  const adapter = new LiveKitMicrophoneAdapter({
    preflightAuto: preflightWebEngine,
    async createTrack(options) {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: options })
      const track = stream.getAudioTracks()[0]
      captures.push(track)
      events.push(`capture:${String(track.getSettings().noiseSuppression)}`)
      return new LocalAudioTrack(track, options, true, context)
    },
    async publishTrack(track) { events.push(`publish:${String(track.mediaStreamTrack.enabled)}`) },
    async unpublishTrack() { events.push('unpublish') },
    createProcessor(callbacks, options) { return options?.noiseSuppressionMode === 'deepfilter'
      ? new DeepFilterTrackProcessor({ onFailure: callbacks.onFailure }) : new RnnoiseTrackProcessor(callbacks) },
  })
  const browser = { noiseSuppressionMode: 'browser', autoGainControl: false, echoCancellation: false } as const
  const rnnoise = { ...browser, noiseSuppressionMode: 'rnnoise' } as const
  try {
    await adapter.setEnabled(true, browser)
    await adapter.setProcessing(rnnoise)
    const active = adapter.runtimeState
    await adapter.setEnabled(false, rnnoise)
    return { events, active, muted: adapter.readOutputTrack()?.enabled === false,
      oldStopped: captures[0].readyState === 'ended' }
  } finally {
    await adapter.dispose()
    await context.close()
  }
}

/** Deterministic stand-in for the forced case: no assets, worklet or hardware benchmark. */
class DeterministicTestProcessor implements MicrophoneProcessor {
  readonly name = 'test-deterministic'
  sourceTrack?: MediaStreamTrack
  processedTrack?: MediaStreamTrack
  muteCalls = 0
  destroyCalls = 0
  private disposed = false
  async init(opts: AudioProcessorOptions): Promise<void> {
    this.sourceTrack = opts.track
    this.processedTrack = opts.audioContext.createMediaStreamDestination().stream.getAudioTracks()[0]
    this.processedTrack.enabled = false
  }
  async restart(opts: AudioProcessorOptions): Promise<void> { await this.destroy(); await this.init(opts) }
  async destroy(): Promise<void> {
    if (this.disposed) return
    this.disposed = true
    this.destroyCalls++
    this.processedTrack?.stop()
    this.processedTrack = undefined
  }
  mute(): void { this.muteCalls++; if (this.processedTrack) this.processedTrack.enabled = false }
  async unmute(): Promise<void> { if (this.processedTrack) this.processedTrack.enabled = true }
}

export interface AutoCaptureOptions { forceProcessorRecovery?: boolean }

export async function runAutoCapture(autoOptions: AutoCaptureOptions = {}) {
  const forced = autoOptions.forceProcessorRecovery === true
  const context = new AudioContext({ sampleRate: 48000 })
  await context.resume()
  let publishedMuted = false
  let publications = 0
  let unmutedPublications = 0
  let lastPublished: string | undefined
  let overlap = false
  let replacementsEnded = true
  let triggerPublications = 0
  const preflightProbes: ('rnnoise' | 'deepfilter')[] = []
  const processorCreations: { processor: DeterministicTestProcessor; onFailure: (reason: NoiseSuppressionFallbackReason) => void }[] = []
  const publicationLog: string[] = []
  const live = new Set<string>()
  const captures: { id: string; track: MediaStreamTrack }[] = []
  const identities = new WeakMap<object, string>()
  let sequence = 0
  const adapter = new LiveKitMicrophoneAdapter({
    preflightAuto: forced
      ? async (engine: 'rnnoise' | 'deepfilter') => { preflightProbes.push(engine); return engine === 'rnnoise' }
      : preflightWebEngine,
    async createTrack(options) {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: options })
      const track = stream.getAudioTracks()[0]
      const id = `capture-${++sequence}`
      captures.push({ id, track })
      const local = new LocalAudioTrack(track, options, true, context)
      identities.set(local, id)
      return local
    },
    async publishTrack(track) {
      const id = identities.get(track) ?? `unknown-${++sequence}`
      const previous = lastPublished
      const previousEnded = previous === undefined ? undefined
        : captures.find((entry) => entry.id === previous)?.track.readyState === 'ended'
      if (live.size > 0) overlap = true
      if (previous !== undefined && previous !== id && previousEnded === false) replacementsEnded = false
      publications++
      const muted = !track.mediaStreamTrack.enabled
      if (!muted) unmutedPublications++
      publishedMuted = muted
      live.add(id)
      lastPublished = id
      publicationLog.push(`publish:${id}:live=${live.size}:previous=${previous ?? 'none'}:previousEnded=${String(previousEnded)}:muted=${String(muted)}`)
    },
    async unpublishTrack(track) {
      const id = identities.get(track) ?? `unknown-${++sequence}`
      live.delete(id)
      publicationLog.push(`unpublish:${id}`)
    },
    createProcessor(callbacks, options) {
      if (forced) {
        const processor = new DeterministicTestProcessor()
        processorCreations.push({ processor, onFailure: callbacks.onFailure })
        return processor
      }
      return options?.noiseSuppressionMode === 'deepfilter'
        ? new DeepFilterTrackProcessor({ onFailure: callbacks.onFailure }) : new RnnoiseTrackProcessor(callbacks)
    },
  })
  const auto = { noiseSuppressionMode: 'auto', autoGainControl: false, echoCancellation: false } as const
  // Production callers normalize before setEnabled (media_publishing.setMicrophone); a raw literal
  // with different key order would trip the adapter's JSON.stringify comparison and force a
  // redundant changeProfile, adding an unrelated publication to the forced scenario.
  const enabledAuto = forced ? normalizeAudioProcessing(auto) : auto
  let disposed = false
  try {
    await adapter.setEnabled(true, enabledAuto)
    const active = adapter.runtimeState
    if (forced && publications > 0) {
      const creation = processorCreations[processorCreations.length - 1]
      if (creation) { triggerPublications = publications; creation.onFailure('overload') }
    }
    await adapter.setEnabled(false, enabledAuto)
    const muted = adapter.readOutputTrack()?.enabled === false
    const liveBeforeDispose = live.size
    await adapter.dispose()
    disposed = true
    const activeProcessor = processorCreations[processorCreations.length - 1]?.processor
    return { active, muted, publishedMuted, publications, unmutedPublications, publicationLog, overlap, replacementsEnded,
      liveBeforeDispose, liveAfterDispose: live.size, allCapturesEnded: captures.every(({ track }) => track.readyState === 'ended'), rejected: false,
      recovery: { triggered: triggerPublications > 0, triggerPublications, processorCount: processorCreations.length,
        activeProcessorMutedByAdapter: (activeProcessor?.muteCalls ?? 0) >= 1, activeProcessorDestroyedByAdapter: (activeProcessor?.destroyCalls ?? 0) >= 1,
        preflightProbes } }
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('Браузер не подтвердил')) throw error
    return { active: adapter.runtimeState, publications, publicationLog, rejected: true,
      capturesStopped: captures.every(({ track }) => track.readyState === 'ended') }
  } finally {
    if (!disposed) await adapter.dispose()
    await context.close()
  }
}
