import { ConnectionState, LogLevel, Room, RoomEvent, Track, setLogLevel } from 'livekit-client'
import { sanitizeTrackStats } from './baseline/stats'
import { SyntheticScreenPublisher } from './screen_share_sfu/publisher'
import { rtpFromScopedStats } from './screen_matrix_l01_sampling'
import { ScreenSourceReceiver } from './screen_matrix_l01_receiver'
import { compareRoomVisibility } from './screen_matrix_l01_visibility'

import { allowedSources, type MatrixOpenOptions, type MatrixSnapshot } from './screen_matrix_l01_types'
import { createMatrixVoiceProbe } from './screen_matrix_l09_voice'
export type { MatrixOpenOptions, MatrixSnapshot } from './screen_matrix_l01_types'
export type { MatrixSourceSnapshot } from './screen_matrix_l01_receiver'

class MatrixActor {
  private room: Room | null = null
  private publisher: SyntheticScreenPublisher | null = null
  private publishes = false
  private subscribeTo: string | null = null
  private readonly receivers = new Map<string, ScreenSourceReceiver>()
  async open(options: MatrixOpenOptions) {
    if (this.room) throw new Error('matrix actor already connected')
    const sources = allowedSources(options)
    setLogLevel(LogLevel.silent)
    this.publishes = options.publishes
    this.subscribeTo = options.subscribeTo ?? null
    const room = new Room({ adaptiveStream: false, dynacast: false })
    room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
      if (this.room === room && participant) this.receivers.get(participant.identity)?.onTrackSubscribed(track, publication, participant)
    })
    room.on(RoomEvent.TrackUnsubscribed, track => {
      if (this.room === room) for (const receiver of this.receivers.values()) receiver.onTrackUnsubscribed(track)
    })
    this.room = room
    await room.connect(options.url, options.token, { autoSubscribe: false })
    this.receivers.clear()
    for (const source of sources) {
      const receiver = new ScreenSourceReceiver(source)
      receiver.bind(room)
      this.receivers.set(source, receiver)
    }
  }
  voiceRoom() { return this.room }
  async publish() {
    if (!this.room || !this.publishes) throw new Error('matrix publisher actor required')
    this.publisher ??= new SyntheticScreenPublisher()
    await this.publisher.publish(this.room)
  }
  select() {
    if (!this.room || !this.subscribeTo) throw new Error('matrix viewer actor required')
    const receiver = this.receivers.get(this.subscribeTo)
    if (!receiver) throw new Error('prescribed publisher publication not found')
    receiver.select()
  }
  selectSource(source: string) { this.requireReceiver(source).select() }
  deselectSource(source: string) { this.requireReceiver(source).deselect() }
  remoteVisibility(expectedPeers: string[]) { return compareRoomVisibility(this.room, expectedPeers) }
  async snapshot(): Promise<MatrixSnapshot> {
    // Multi-source receiver counters are available only through snapshotSource.
    const local = this.publisher ? await this.publisher.snapshot() : null
    const receiver = this.subscribeTo === null ? null : this.receivers.get(this.subscribeTo) ?? null
    const inbound = receiver ? await receiver.inbound() : sanitizeTrackStats(undefined, 'inbound')
    const sender = this.room?.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.videoTrack
    const outbound = sanitizeTrackStats(await sender?.getRTCStatsReport(), 'outbound')
    return {
      connected: this.room?.state === ConnectionState.Connected,
      publicationDiscovered: receiver !== null && receiver.findPublication() !== null,
      subscriptionActive: receiver?.subscribed ?? false,
      identityMatch: receiver?.identityMatch ?? false,
      sourceMatch: receiver?.sourceMatch ?? false,
      outboundFramesEncoded: local?.outboundFramesEncoded ?? 0,
      presentedFrameCallbacks: receiver?.presentedFrameCallbacks ?? 0,
      inboundFramesDecoded: inbound.layers.reduce((sum, layer) => sum + (layer.framesDecoded ?? 0), 0),
      videoWidth: receiver?.videoWidth ?? 0,
      rtp: rtpFromScopedStats(inbound, outbound),
    }
  }
  snapshotSource(source: string) { return this.requireReceiver(source).snapshot() }
  private requireReceiver(source: string) {
    const receiver = this.receivers.get(source)
    if (!receiver) throw new Error(`unknown source ${source}`)
    return receiver
  }
  async stop() {
    voice.stop()
    const room = this.room
    this.room = null
    for (const receiver of this.receivers.values()) receiver.stop()
    await this.publisher?.stop(room)
    this.publisher = null
    await room?.disconnect(true)
    room?.removeAllListeners()
  }
}

const actor = new MatrixActor()
const voice = createMatrixVoiceProbe(() => actor.voiceRoom())
const screenMatrixL01 = {
  voice,
  open: (options: MatrixOpenOptions) => actor.open(options), publish: () => actor.publish(),
  select: () => actor.select(), selectSource: (source: string) => actor.selectSource(source),
  deselectSource: (source: string) => actor.deselectSource(source),
  snapshot: () => actor.snapshot(), snapshotSource: (source: string) => actor.snapshotSource(source),
  stop: () => actor.stop(), remoteVisibility: (expectedPeers: string[]) => actor.remoteVisibility(expectedPeers),
}
window.screenMatrixL01 = screenMatrixL01

declare global { interface Window { screenMatrixL01: typeof screenMatrixL01 } }
