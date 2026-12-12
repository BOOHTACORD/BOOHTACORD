import { readFileSync } from 'node:fs'
import { vi } from 'vitest'
import { Track, type RemoteTrackPublication, type Room } from 'livekit-client'
import { soundQueue } from '../sound_playback/runtime'
import { bindVoiceSounds } from './livekit'

const fixture = JSON.parse(readFileSync(new URL('../../../../../contracts/screen-share-profile-v1.fixtures.json', import.meta.url), 'utf8')).validDescriptor
export const ORIGIN = 'https://app.example.test', ROOM = 'voice:channel-a'
export const SELF = '33333333-3333-4333-8333-333333333333', OTHER = '11111111-1111-4111-8111-111111111111', LEASE = 'voice-lease:lease-a'

export const descriptor = (sessionId: string, generation: number, operation: number, accountId: string = OTHER, publisherState: string = 'sharing'): string => JSON.stringify({ ...fixture, publisher_state: publisherState,
  scope: { ...fixture.scope, origin_id: ORIGIN, account_id: accountId, room_id: ROOM, media_session_id: sessionId, publication_generation: generation, operation_revision: operation } })
export const publication = (trackSid: string) => ({ source: Track.Source.ScreenShare, trackSid }) as unknown as RemoteTrackPublication
export interface FakeParticipant { identity: string; metadata: string; attributes: Record<string, string>; trackPublications: Map<string, RemoteTrackPublication> }
export const remoteParticipant = (attributes: Record<string, string> = {}): FakeParticipant => ({ identity: LEASE, metadata: `account:${OTHER}`, attributes, trackPublications: new Map() })

// The verified #676 fixture binds descriptor metadata; current master ignores the extra argument.
type SoundBinding = (room: Room, options: { originId: string; descriptorMetadataEnabled: boolean }) => { seed: () => void; pause: () => void }
const bind: SoundBinding = bindVoiceSounds
export function binding(options: { descriptorMetadataEnabled?: boolean } = {}) {
  const handlers = new Map<string, (publication: unknown, participant: unknown) => void>()
  const remoteParticipants = new Map<string, FakeParticipant>()
  const room = { name: ROOM, localParticipant: { metadata: `account:${SELF}` }, remoteParticipants,
    on: (event: string, handler: (publication: unknown, participant: unknown) => void) => { handlers.set(event, handler) } } as unknown as Room
  return { emit: (event: string, publication?: unknown, participant?: unknown) => handlers.get(event)?.(publication, participant), remoteParticipants, sounds: bind(room, { originId: ORIGIN, descriptorMetadataEnabled: true, ...options }) }
}
export const submitted = () => vi.mocked(soundQueue.submit).mock.calls.map(([event]) => event.type)
export const resetQueueMocks = () => { vi.mocked(soundQueue.submit).mockClear(); vi.mocked(soundQueue.clear).mockClear() }