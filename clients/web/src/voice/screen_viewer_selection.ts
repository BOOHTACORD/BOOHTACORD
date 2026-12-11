import { AudioMixer, normalizeAudioVolume } from './audio_gain'
import { ScreenViewerMediaBinding } from './screen_viewer_media_binding'
import { ScreenViewerRetry } from './screen_viewer_retry'
import { setScreenSubscribed } from './screen_viewer_subscription'
import type { ScreenViewerStream } from './screen_viewer_types'

/** Owns the selected publication, media elements and their attachment lifetime. */
export abstract class ScreenViewerSelection {
  protected readonly media: ScreenViewerMediaBinding
  protected selected: ScreenViewerStream | null = null
  protected video: HTMLVideoElement | null = null
  protected audio: HTMLAudioElement | null = null
  protected muted = false
  protected volume = 100
  protected hasEnded = false
  protected operation = 0
  protected readonly retries = new ScreenViewerRetry()

  protected constructor(mixer: Pick<AudioMixer, 'attach'>, protected readonly changed: () => void) {
    this.media = new ScreenViewerMediaBinding(mixer)
  }
  get selectedId(): string | null { return this.selected?.id ?? null }
  get selectedAccountId(): string | null { return this.selected?.accountId ?? null }
  get ended(): boolean { return this.hasEnded }
  get audioMuted(): boolean { return this.muted }
  get operationGeneration(): number { return this.operation }
  get subscriptionFailed(): boolean { return this.retries.failed }
  hasAttachedVideo(element: HTMLVideoElement | null): boolean { return this.media.hasAttachedVideo(this.selected?.video.track ?? null, element) }
  setAudioMuted(value: boolean): void { this.muted = value; this.applyAudioState(); this.changed() }
  setAudioVolume(value: number): void { this.volume = normalizeAudioVolume(value); this.applyAudioState() }
  private recordSubscription(sid: string, participant: string, failed: boolean): boolean {
    const updated = this.retries.record(this.selected, sid, participant, failed)
    if (updated) this.changed()
    return updated
  }
  markSubscriptionFailed(sid: string, participant: string): boolean {
    return this.recordSubscription(sid, participant, true)
  }
  markSubscriptionSucceeded(sid: string, participant: string): boolean {
    return this.recordSubscription(sid, participant, false)
  }
  protected rebind(next: ScreenViewerStream, video: HTMLVideoElement | null, audio: HTMLAudioElement | null): void {
    const previous = this.selected!
    const audioChanged = previous.audio !== next.audio
    if (audioChanged && !next.isLocal) previous.audio?.setSubscribed?.(false)
    this.selected = next
    const binding = this.media.bind(next, video, audio, this.muted, this.volume)
    this.video = video; this.audio = audio
    if (audioChanged && !next.isLocal) next.audio?.setSubscribed?.(true)
    if (binding.videoChanged) this.operation += 1
    if (binding.changed || audioChanged || previous !== next) this.changed()
  }
  protected unbind(): void {
    this.media.detachTracks()
    if (this.selected) setScreenSubscribed(this.selected, false)
  }
  protected release(ended: boolean, preserveOutput = false): void {
    if (this.selected) this.unbind()
    this.selected = null; this.hasEnded = ended; this.retries.reset(); this.operation += 1
    if (!preserveOutput) this.media.bind(null, this.video, this.audio, this.muted, this.volume)
  }
  private applyAudioState(): void { this.media.setAudioState(this.muted, this.volume) }
  protected setSelection(next: ScreenViewerStream, video: HTMLVideoElement | null, audio: HTMLAudioElement | null): void {
    this.selected = next
    this.video = video; this.audio = audio; this.hasEnded = false; this.retries.reset(); this.operation += 1
    this.media.bind(next, video, audio, this.muted, this.volume)
    setScreenSubscribed(next, true)
    this.changed()
  }
}
