import { sameWatchers, screenCards } from './screen_viewer_cards'
import { AudioMixer } from './audio_gain'
import { createScreenReceiverReader } from './screen_receiver_reader'
import { validScreenThumbnail } from './screen_thumbnail'
import { ScreenViewerLifecycle } from './screen_viewer_lifecycle'
import { SelectedScreenTelemetry } from './screen_receiver_telemetry'
import type { ScreenViewerCard, ScreenViewerStream, ScreenViewerWatcher } from './screen_viewer_types'
export type { ScreenViewerCard, ScreenViewerPublication, ScreenViewerStream, ScreenViewerTrack, ScreenViewerWatcher } from './screen_viewer_types'

export class ScreenViewerController {
  private readonly listeners = new Set<() => void>()
  private readonly lifecycle: ScreenViewerLifecycle
  private readonly senderTelemetry = new SelectedScreenTelemetry()
  private readonly receiverReader = createScreenReceiverReader()
  private readonly thumbnailUrls = new Map<string, string>()
  private viewerList: ScreenViewerWatcher[] = []
  private ownerViewerList: ScreenViewerWatcher[] = []
  private watcherRefresh: () => Promise<void> = async () => undefined

  constructor(source: () => ScreenViewerStream[], mixer: Pick<AudioMixer, 'attach'> = new AudioMixer()) {
    this.source = source
    this.lifecycle = new ScreenViewerLifecycle(source, mixer, () => this.lifecycleChanged())
  }

  private readonly source: () => ScreenViewerStream[]

  get selectedId(): string | null { return this.lifecycle.selectedId }
  get selectedAccountId(): string | null { return this.lifecycle.selectedAccountId }
  get ended(): boolean { return this.lifecycle.ended }
  get audioMuted(): boolean { return this.lifecycle.audioMuted }
  get subscriptionFailed(): boolean { return this.lifecycle.subscriptionFailed }
  get operationGeneration(): number { return this.lifecycle.operationGeneration }
  watchers(): ScreenViewerWatcher[] { return this.viewerList.map(watcher => ({ ...watcher })) }
  ownerWatchers(): ScreenViewerWatcher[] { return this.ownerViewerList.map(watcher => ({ ...watcher })) }
  setWatcherRefresh(refresh: () => Promise<void>): void { this.watcherRefresh = refresh }
  refreshWatchers(): Promise<void> { return this.watcherRefresh() }
  hasAttachedVideo(element: HTMLVideoElement | null): boolean { return this.lifecycle.hasAttachedVideo(element) }
  cards(): ScreenViewerCard[] {
    return screenCards(this.source(), this.selectedId, this.senderTelemetry, this.thumbnailUrls, this.receiverReader)
  }
  onChange(listener: () => void): () => void { this.listeners.add(listener); return () => this.listeners.delete(listener) }

  setWatchers(watchers: ScreenViewerWatcher[]): void {
    if (sameWatchers(this.viewerList, watchers)) return
    this.viewerList = watchers
    this.notify()
  }
  setOwnerWatchers(watchers: ScreenViewerWatcher[]): void {
    if (sameWatchers(this.ownerViewerList, watchers)) return
    this.ownerViewerList = watchers
    this.notify()
  }
  setAudioMuted(muted: boolean): void { this.lifecycle.setAudioMuted(muted) }
  setAudioVolume(percent: number): void { this.lifecycle.setAudioVolume(percent) }
  acceptSenderTelemetry(payload: unknown): boolean {
    this.syncTelemetrySelection()
    if (!this.senderTelemetry.accept(payload)) return false
    this.notify()
    return true
  }
  clearSenderTelemetry(): void {
    this.senderTelemetry.clear()
    this.syncTelemetrySelection()
    this.notify()
  }
  clear(): void { this.setWatchers([]); this.lifecycle.clear(); void this.watcherRefresh() }
  stop(): void { this.watcherRefresh = async () => undefined; this.clearThumbnails(); this.setWatchers([]); this.setOwnerWatchers([]); this.lifecycle.stop(); this.listeners.clear() }
  reconcile(): void {
    const previousId = this.selectedId
    this.lifecycle.reconcile()
    if (previousId !== this.selectedId) void this.watcherRefresh()
  }
  reconnecting(): void { this.clearSenderTelemetry(); this.lifecycle.reconnecting() }
  reconnected(): void { this.clearSenderTelemetry(); this.lifecycle.reconnected() }
  disconnected(): void { this.clearSenderTelemetry(); this.lifecycle.disconnected() }
  select(id: string | null, video: HTMLVideoElement | null, audio: HTMLAudioElement | null): void {
    this.lifecycle.select(id, video, audio)
    void this.watcherRefresh()
  }
  rebindElements(video: HTMLVideoElement | null, audio: HTMLAudioElement | null): void { this.lifecycle.rebindElements(video, audio) }
  retry(automatic = false): boolean { return this.lifecycle.retry(automatic) }
  markSubscriptionFailed(trackSid: string, participantId: string): boolean { return this.lifecycle.markSubscriptionFailed(trackSid, participantId) }
  markSubscriptionSucceeded(trackSid: string, participantId: string): boolean { return this.lifecycle.markSubscriptionSucceeded(trackSid, participantId) }

  setThumbnail(participantId: string, bytes: Uint8Array): void {
    if (!participantId || !validScreenThumbnail(bytes)) return
    const previous = this.thumbnailUrls.get(participantId)
    if (previous) URL.revokeObjectURL(previous)
    this.thumbnailUrls.set(participantId, URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/jpeg' })))
    this.notify()
  }

  removeThumbnail(participantId: string): void {
    const previous = this.thumbnailUrls.get(participantId)
    if (!previous) return
    URL.revokeObjectURL(previous)
    this.thumbnailUrls.delete(participantId)
    this.notify()
  }

  private clearThumbnails(): void { for (const url of this.thumbnailUrls.values()) URL.revokeObjectURL(url); this.thumbnailUrls.clear() }
  private lifecycleChanged(): void { this.syncTelemetrySelection(); this.notify() }
  private syncTelemetrySelection(): void {
    const selected = this.source().find(stream => stream.id === this.lifecycle.selectedId)
    const descriptor = selected?.descriptor
    this.senderTelemetry.setSelection(selected && !selected.isLocal && selected.ownerLeaseId && descriptor?.publisher_state === 'sharing'
      ? {
          streamId: selected.id,
          track: selected.video.track,
          profileRevision: descriptor.profile_revision,
          ownerLeaseId: selected.ownerLeaseId,
          mediaSessionId: descriptor.scope.media_session_id,
          publicationGeneration: descriptor.scope.publication_generation,
        }
      : null)
  }
  private notify(): void { this.listeners.forEach((listener) => listener()) }
}
