import type { AudioProcessorOptions } from 'livekit-client'
import { type MicrophoneProcessor } from '../../src/voice/noise_suppression/microphone_adapter/contracts'

/** Deterministic stand-in for the forced case: no assets, worklet or hardware benchmark. */
export class DeterministicTestProcessor implements MicrophoneProcessor {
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
