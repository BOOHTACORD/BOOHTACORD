import type { AudioMixer } from './audio_gain'
import { ScreenViewerReconnectGuard } from './screen_viewer_reconnect'
import { ScreenViewerSelection } from './screen_viewer_selection'
import { samePublicationGeneration } from './screen_viewer_subscription'
import type { ScreenViewerStream } from './screen_viewer_types'

export class ScreenViewerLifecycle extends ScreenViewerSelection {
  private readonly reconnect: ScreenViewerReconnectGuard
  private stopped = false

  constructor(private readonly source: () => ScreenViewerStream[], mixer: Pick<AudioMixer, 'attach'>, changed: () => void) {
    super(mixer, changed)
    this.reconnect = new ScreenViewerReconnectGuard({
      suspend: () => this.unbind(),
      releaseHeld: () => { this.release(true); this.changed() },
      restore: (stream) => this.setSelection(stream, this.video, this.audio),
    })
  }
  clear(): void { this.reconnect.cancel(); if (this.selected || this.hasEnded) this.release(false); this.changed() }
  stop(): void { if (this.stopped) return; this.clear(); this.media.stop(); this.video = null; this.audio = null; this.stopped = true; this.operation += 1 }
  reconcile(): void {
    if (this.stopped) return
    const previous = this.selected
    if (!previous) { this.changed(); return }
    if (this.reconnect.suspended) return
    const current = this.source().find((stream) => stream.id === previous.id)
    if (current && samePublicationGeneration(previous, current)) {
      this.reconnect.cancel()
      this.rebind(current, this.video, this.audio)
      return
    }
    if (!previous.isLocal && this.reconnect.intercept(previous)) return
    this.release(!previous.isLocal)
    this.changed()
  }
  reconnecting(): void { this.reconnect.noteReconnecting() }
  reconnected(): void { this.reconnect.noteReconnected(this.source()) }
  disconnected(): void { this.reconnect.noteDisconnected() }
  select(id: string | null, video: HTMLVideoElement | null, audio: HTMLAudioElement | null): void {
    if (this.stopped) throw new Error('Просмотр демонстрации уже остановлен.')
    const next = id === null ? null : this.source().find((stream) => stream.id === id)
    if (id !== null && !next) throw new Error('Недоступная демонстрация в текущем голосовом канале.')
    if (next && this.reconnect.suspended && next.id === this.selectedId) {
      this.rebindElements(video, audio)
      return
    }
    this.reconnect.cancel()
    if (next && this.selected && samePublicationGeneration(this.selected, next)) { this.rebind(next, video, audio); return }
    if (this.selected) this.release(false, true)
    if (!next) {
      if (this.hasEnded) this.release(false, true)
      this.video = video
      this.audio = audio
      this.media.bind(null, video, audio, this.muted, this.volume)
      this.changed()
      return
    }
    this.setSelection(next, video, audio)
  }
  rebindElements(video: HTMLVideoElement | null, audio: HTMLAudioElement | null): void {
    if (this.selected && this.reconnect.suspended) { this.video = video; this.audio = audio; return }
    if (this.selected) { this.rebind(this.selected, video, audio); return }
    const changed = this.media.bind(null, video, audio, this.muted, this.volume)
    this.video = video; this.audio = audio
    if (changed.videoChanged) this.operation += 1
    if (changed.changed) this.changed()
  }
  retry(automatic = false): boolean {
    const selected = this.selected
    if (!selected || selected.isLocal || this.stopped || this.reconnect.hasPending) return false
    const current = this.source().find((stream) => stream.id === selected.id)
    if (!current || !samePublicationGeneration(selected, current)) { this.reconcile(); return false }
    if (current.video.isMuted) return false
    this.selected = current
    const retried = this.retries.retry(current.video, this.media, this.video, automatic, () => { this.operation += 1 })
    if (retried) this.changed()
    return retried
  }
}
