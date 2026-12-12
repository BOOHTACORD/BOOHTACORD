// Per-source receive lifecycle for the screen-matrix browser fixture (L01/L02/L03/L08): one receiver
// owns exactly one allowed publisher identity plus its own video, publication, track and frame callbacks.
import { ConnectionState, Track, type RemoteParticipant, type RemoteTrack, type RemoteTrackPublication, type Room } from 'livekit-client'
import { sanitizeTrackStats } from './baseline/stats'
import { rtpFromScopedStats, type RtpFields } from './screen_matrix_l01_sampling'

export type MatrixSourceSnapshot = {
  source: string; connected: boolean; publicationDiscovered: boolean; subscriptionActive: boolean
  attached: boolean; identityMatch: boolean; sourceMatch: boolean
  presentedFrameCallbacks: number; inboundFramesDecoded: number; videoWidth: number; rtp: RtpFields
  deselectCount: number
}

export class ScreenSourceReceiver {
  readonly source: string
  private room: Room | null = null
  private publication: RemoteTrackPublication | null = null
  private track: RemoteTrack | null = null
  private identityMatched = false
  private frameCount = 0
  private deselectCount = 0
  private callbackId: number | null = null
  private stopped = false
  private readonly video: HTMLVideoElement
  constructor(source: string) {
    this.source = source
    this.video = Object.assign(document.createElement('video'), { muted: true, playsInline: true })
    document.body.append(this.video)
  }
  get identityMatch() { return this.identityMatched }
  get presentedFrameCallbacks() { return this.frameCount }
  get sourceMatch() { return this.track !== null && this.track.source === Track.Source.ScreenShare }
  get subscribed() { return this.publication?.isSubscribed ?? false }
  get videoWidth() { return this.video.videoWidth }
  bind(room: Room | null) { this.room = room }
  findPublication(): RemoteTrackPublication | null {
    const participant = this.room?.remoteParticipants.get(this.source)
    if (!participant) return null
    const matches = Array.from(participant.trackPublications.values())
      .filter(p => p.kind === Track.Kind.Video && p.source === Track.Source.ScreenShare)
    return matches.length > 0 ? matches[matches.length - 1] : null
  }
  select() {
    if (!this.room) throw new Error('matrix viewer actor required')
    const publication = this.findPublication()
    if (!publication) throw new Error('prescribed publisher publication not found')
    this.publication = publication
    publication.setSubscribed(true)
  }
  // L08 opt-in switch path: unsubscribe, cancel frame callbacks, detach the exact track and clear
  // per-selection state. The receiver, its video element and its room binding stay reusable.
  deselect() {
    if (this.stopped) return
    const publication = this.publication
    this.publication = null
    publication?.setSubscribed(false)
    this.releaseSelection()
    this.frameCount = 0
    this.deselectCount++
  }
  // A late TrackUnsubscribed only acts on the track this receiver still owns; events for an older
  // track, another source or a newer selection are ignored.
  onTrackUnsubscribed(track: RemoteTrack) {
    if (this.stopped || this.track !== track) return
    this.publication = null
    this.releaseSelection()
    this.frameCount = 0
  }
  private releaseSelection() {
    if (this.callbackId !== null) this.video.cancelVideoFrameCallback(this.callbackId)
    this.callbackId = null
    this.track?.detach(this.video)
    this.video.pause()
    this.video.srcObject = null
    this.track = null
    this.identityMatched = false
  }
  async inbound() { return sanitizeTrackStats(await this.track?.getRTCStatsReport(), 'inbound') }
  async snapshot(): Promise<MatrixSourceSnapshot> {
    const inbound = await this.inbound()
    return {
      source: this.source, connected: this.room?.state === ConnectionState.Connected,
      publicationDiscovered: this.findPublication() !== null,
      subscriptionActive: this.subscribed || this.findPublication()?.track != null,
      attached: this.track !== null, identityMatch: this.identityMatched, sourceMatch: this.sourceMatch,
      presentedFrameCallbacks: this.frameCount,
      inboundFramesDecoded: inbound.layers.reduce((sum, layer) => sum + (layer.framesDecoded ?? 0), 0),
      videoWidth: this.video.videoWidth, rtp: rtpFromScopedStats(inbound, sanitizeTrackStats(undefined, 'outbound')),
      deselectCount: this.deselectCount,
    }
  }
  onTrackSubscribed(track: RemoteTrack, publication: RemoteTrackPublication | null | undefined, participant: RemoteParticipant | null | undefined) {
    if (this.stopped || this.track !== null) return
    if (!this.publication || publication !== this.publication || participant?.identity !== this.source) return
    if (track.kind !== Track.Kind.Video || track.source !== Track.Source.ScreenShare) return
    this.track = track
    this.identityMatched = true
    track.attach(this.video)
    void this.video.play().catch(() => undefined)
    this.sampleFrames()
  }
  private sampleFrames() {
    if (this.stopped || !this.video.requestVideoFrameCallback || this.callbackId !== null) return
    this.callbackId = this.video.requestVideoFrameCallback(() => {
      this.callbackId = null
      if (this.stopped) return
      this.frameCount++
      this.sampleFrames()
    })
  }
  stop() {
    if (this.stopped) return
    this.stopped = true
    this.releaseSelection()
    this.video.remove()
    this.publication = null
    this.room = null
  }
}
