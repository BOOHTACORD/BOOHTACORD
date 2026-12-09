import { RoomEvent, Track, type Room, type RemoteParticipant, type RemoteTrackPublication, type LocalParticipant } from 'livekit-client'
import { accountIdFromMetadata } from '../participant_identity'
import { createScreenDescriptorEvidence } from './screen_descriptor_evidence'
import { SupersededTrackSids } from './superseded_track_sids'
import { VoiceSoundPolicy, staleMs, type VoiceSoundEvent } from './policy'
import { soundQueue, voiceSoundPreferences } from '../sound_playback/runtime'

export interface VoiceSoundBindingOptions {
  descriptorMetadataEnabled?: boolean
  originId?: string
}

export function bindVoiceSounds(room: Room, options: VoiceSoundBindingOptions = {}) {
  let policy: VoiceSoundPolicy | null = null, timer: ReturnType<typeof setInterval> | null = null
  let sequence = 0
  const custom = new Map<string, string>()
  // Per-actor lineage of the live screen publication: the session key its start/stop events use, so a
  // republished track (new trackSid, same publisher media session) stays one stream.
  const lineage = new Map<string, { session: string; sid: string; verified: boolean }>()
  const superseded = new SupersededTrackSids()
  // Session key and acceptance time of the stop a TrackUnpublished most recently retired per actor. A
  // republish still exposing that session's verified descriptor waits for fresh evidence within the stale lifetime.
  const lastStopped = new Map<string, { session: string; time: number }>()
  // The flush driver's period; the deferral deadline sits one flush period before the pending stop's stale cutoff.
  const flushMs = 100
  const deferred = new Map<string, { sid: string; session: string; floorSession: string; floorGeneration: number; deadline: number; publishedAt: number }>()
  const evidence = createScreenDescriptorEvidence(options, () => room.name)
  const actor = (p: RemoteParticipant | LocalParticipant) => accountIdFromMetadata(p.metadata)
  const descriptorOf = (p: RemoteParticipant | LocalParticipant, account: string) => evidence.descriptorOf(p.attributes, account)
  const emit = (e: VoiceSoundEvent) => soundQueue.submit({ type: ({ 'voice.member_joined':'joined', 'voice.member_left':'left', 'voice.stream_started':'started', 'voice.stream_stopped':'stopped' } as const)[e.type],
    ...(e.type === 'voice.member_joined' && voiceSoundPreferences.settings.value.allow_custom ? { customId: custom.get(e.actor) } : {}) })
  const accept = (p: RemoteParticipant | LocalParticipant, type: VoiceSoundEvent['type'], session: string) => {
    const account = actor(p); if (!account || !policy) return
    const id = p.attributes?.['boohtacord.join_sound_id']
    if (id) custom.set(account, id); else custom.delete(account)
    const time = Date.now()
    policy.accept({ actor: account, type, channel: room.name, session, time, id: `${++sequence}` }, time)
  }
  // Bounded legacy fallback: an ambiguous pair unresolved at the pending stop's stale-cue deadline resolves
  // on the track's own identity, keeping the genuine publication timestamp so a stalled loop suppresses cues.
  const expireDeferred = (now: number) => {
    if (!policy) return
    for (const [account, waiting] of deferred) {
      if (now < waiting.deadline) continue
      deferred.delete(account)
      policy.release(account, waiting.session)
      lineage.set(account, { session: waiting.sid, sid: waiting.sid, verified: false })
      policy.accept({ actor: account, type: 'voice.stream_started', channel: room.name, session: waiting.sid, time: waiting.publishedAt, id: `${++sequence}` }, now)
    }
  }
  const pause = () => { policy?.pause(); policy = null; custom.clear(); lineage.clear(); lastStopped.clear(); deferred.clear(); superseded.clear(); soundQueue.clear(); if (timer) clearInterval(timer); timer = null }
  const seed = () => {
    pause(); policy = new VoiceSoundPolicy(room.name, accountIdFromMetadata(room.localParticipant.metadata) ?? '', emit)
    const participants = [...room.remoteParticipants.values()].filter(p => actor(p))
    policy.seed(participants.map(p => ({ actor: actor(p)!, lease: p.identity })), participants.flatMap(p => [...p.trackPublications.values()].filter(t => t.source === Track.Source.ScreenShare).map(t => {
      const account = actor(p)!, descriptor = descriptorOf(p, account)
      const session = descriptor?.scope.media_session_id ?? t.trackSid
      lineage.set(account, { session, sid: t.trackSid, verified: Boolean(descriptor) })
      return { actor: account, session }
    })))
    timer = setInterval(() => { const now = Date.now(); expireDeferred(now); policy?.flush(now) }, flushMs)
  }
  room.on(RoomEvent.ParticipantConnected, p => accept(p, 'voice.member_joined', p.identity))
  room.on(RoomEvent.ParticipantDisconnected, p => { const account = actor(p); if (account) { lineage.delete(account); lastStopped.delete(account); deferred.delete(account); superseded.delete(account) } accept(p, 'voice.member_left', p.identity) })
  const track = (type: VoiceSoundEvent['type']) => (t: RemoteTrackPublication, p: RemoteParticipant) => {
    if (t.source !== Track.Source.ScreenShare) return
    const account = actor(p); if (!account || !policy) return
    const descriptor = descriptorOf(p, account), current = lineage.get(account)
    let session = descriptor?.scope.media_session_id ?? t.trackSid
    // A descriptor-less lineage was keyed by its trackSid; the owner-verified descriptor attests the
    // publisher session it belonged to, so re-key before the event to keep replacement tracks one stream.
    let bridged = false
    if (current && !current.verified && descriptor && current.session !== session) { policy.relink(account, current.session, session); bridged = true }
    if (type === 'voice.stream_stopped') {
      if (superseded.isRetired(account, t.trackSid)) return
      const waiting = deferred.get(account)
      if (waiting?.sid === t.trackSid) { policy.release(account, waiting.session); deferred.delete(account) }
      if (current?.sid === t.trackSid) { lineage.delete(account); if (!bridged) session = current.session }
      lastStopped.set(account, { session, time: Date.now() })
      accept(p, type, session)
      return
    }
    const previous = lastStopped.get(account)
    if (descriptor && previous && previous.session === session) {
      // The republished track still exposes the retired session's 'sharing' attribute, so fresh descriptor
      // evidence decides; expireDeferred() ends the wait one flush period before the stop's stale cutoff.
      const waiting = deferred.get(account)
      if (waiting) policy.release(account, waiting.session)
      deferred.set(account, { sid: t.trackSid, session, floorSession: descriptor.scope.media_session_id, floorGeneration: descriptor.scope.publication_generation, deadline: previous.time + staleMs - flushMs, publishedAt: Date.now() })
      policy.hold(account, session)
      return
    }
    if (current?.verified && descriptor && current.session === session && current.sid !== t.trackSid) superseded.retire(account, current.sid)
    lineage.set(account, { session, sid: t.trackSid, verified: Boolean(descriptor) })
    accept(p, type, session)
  }
  room.on(RoomEvent.TrackPublished, track('voice.stream_started')); room.on(RoomEvent.TrackUnpublished, track('voice.stream_stopped'))
  room.on(RoomEvent.ParticipantAttributesChanged, (_changed: Record<string, string>, participant: RemoteParticipant | LocalParticipant) => {
    const account = actor(participant)
    if (!account || !policy) return
    const waiting = deferred.get(account)
    if (!waiting) return
    const candidate = descriptorOf(participant, account)
    if (!candidate) return
    if (!evidence.isFresh(candidate, { session: waiting.floorSession, generation: waiting.floorGeneration })) return
    deferred.delete(account)
    if (candidate.scope.media_session_id === waiting.floorSession) {
      policy.cancel(account, waiting.session)
      lineage.set(account, { session: waiting.floorSession, sid: waiting.sid, verified: true })
      return
    }
    policy.release(account, waiting.session)
    lineage.set(account, { session: candidate.scope.media_session_id, sid: waiting.sid, verified: true })
    accept(participant, 'voice.stream_started', candidate.scope.media_session_id)
  })
  room.on(RoomEvent.Reconnecting, pause); room.on(RoomEvent.SignalReconnecting, pause); room.on(RoomEvent.Reconnected, seed); room.on(RoomEvent.Disconnected, pause)
  return { seed, pause }
}
