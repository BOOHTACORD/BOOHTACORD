import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RoomEvent } from 'livekit-client'
import { SCREEN_DESCRIPTOR_ATTRIBUTE } from '../screen_profile_metadata/descriptor'
import { binding, descriptor, LEASE, OTHER, publication, remoteParticipant, resetQueueMocks, submitted } from './sound_lifecycle.fixture'

vi.mock('../sound_playback/runtime', () => ({
  soundQueue: { submit: vi.fn(), clear: vi.fn() },
  voiceSoundPreferences: { settings: { value: { allow_custom: false } } },
}))

describe('voice sound stream session lifecycle', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-08T12:00:00.000Z')); resetQueueMocks() })
  afterEach(() => { vi.useRealTimers(); vi.clearAllTimers() })

  it('keeps a republished screen silent while the publisher session is unchanged', () => {
    const { emit, remoteParticipants, sounds } = binding()
    const publisher = remoteParticipant()
    remoteParticipants.set(LEASE, publisher)
    sounds.seed()
    emit(RoomEvent.TrackPublished, publication('sid-a'), publisher)
    expect(submitted()).toEqual(['started'])
    publisher.attributes = { [SCREEN_DESCRIPTOR_ATTRIBUTE]: descriptor('share-a', 1, 1) }
    emit(RoomEvent.TrackUnpublished, publication('sid-a'), publisher)
    emit(RoomEvent.TrackPublished, publication('sid-b'), publisher)
    vi.advanceTimersByTime(1500)
    expect(submitted()).toEqual(['started'])
  })

  it('suppresses a retained capture when the same-session descriptor lands after the replacement', () => {
    const { emit, remoteParticipants, sounds } = binding()
    const publisher = remoteParticipant({ [SCREEN_DESCRIPTOR_ATTRIBUTE]: descriptor('share-a', 1, 1) })
    remoteParticipants.set(LEASE, publisher)
    sounds.seed()
    emit(RoomEvent.TrackPublished, publication('sid-a'), publisher)
    emit(RoomEvent.TrackUnpublished, publication('sid-a'), publisher)
    vi.advanceTimersByTime(300)
    emit(RoomEvent.TrackPublished, publication('sid-b'), publisher)
    publisher.attributes = { [SCREEN_DESCRIPTOR_ATTRIBUTE]: descriptor('share-a', 2, 2) }
    emit(RoomEvent.ParticipantAttributesChanged, publisher.attributes, publisher)
    vi.advanceTimersByTime(1500)
    expect(submitted()).toEqual(['started'])
  })

  it('plays exactly one stop and one start for a genuine new session when its descriptor lands after the track', () => {
    const { emit, remoteParticipants, sounds } = binding()
    const publisher = remoteParticipant({ [SCREEN_DESCRIPTOR_ATTRIBUTE]: descriptor('share-a', 1, 1) })
    remoteParticipants.set(LEASE, publisher)
    sounds.seed()
    emit(RoomEvent.TrackPublished, publication('sid-a'), publisher)
    emit(RoomEvent.TrackUnpublished, publication('sid-a'), publisher)
    vi.advanceTimersByTime(1500)
    expect(submitted()).toEqual(['started', 'stopped'])
    vi.advanceTimersByTime(4000)
    // stopScreen leaves the previous session's idle descriptor exposed when the next track is published.
    publisher.attributes = { [SCREEN_DESCRIPTOR_ATTRIBUTE]: descriptor('share-a', 1, 2, OTHER, 'idle') }
    emit(RoomEvent.TrackPublished, publication('sid-x'), publisher)
    expect(submitted()).toEqual(['started', 'stopped', 'started'])
    publisher.attributes = { [SCREEN_DESCRIPTOR_ATTRIBUTE]: descriptor('share-b', 1, 2) }
    emit(RoomEvent.TrackUnpublished, publication('sid-x'), publisher)
    emit(RoomEvent.TrackPublished, publication('sid-y'), publisher)
    vi.advanceTimersByTime(1500)
    expect(submitted()).toEqual(['started', 'stopped', 'started'])
    emit(RoomEvent.TrackUnpublished, publication('sid-y'), publisher)
    vi.advanceTimersByTime(1500)
    expect(submitted()).toEqual(['started', 'stopped', 'started', 'stopped'])
  })

  it('stays silent for late replacement events after the publisher leaves', () => {
    const { emit, remoteParticipants, sounds } = binding()
    const publisher = remoteParticipant({ [SCREEN_DESCRIPTOR_ATTRIBUTE]: descriptor('share-a', 1, 1) })
    remoteParticipants.set(LEASE, publisher)
    sounds.seed()
    emit(RoomEvent.TrackPublished, publication('sid-a'), publisher)
    emit(RoomEvent.TrackUnpublished, publication('sid-a'), publisher)
    emit(RoomEvent.ParticipantDisconnected, publisher)
    vi.advanceTimersByTime(1500)
    expect(submitted()).toEqual(['started', 'left'])
    emit(RoomEvent.TrackPublished, publication('sid-b'), publisher)
    emit(RoomEvent.TrackUnpublished, publication('sid-a'), publisher)
    vi.advanceTimersByTime(1500)
    expect(submitted()).toEqual(['started', 'left'])
  })

  it('reseeds silently on reconnect and keeps replacement events silent', () => {
    const { emit, remoteParticipants, sounds } = binding()
    const publisher = remoteParticipant({ [SCREEN_DESCRIPTOR_ATTRIBUTE]: descriptor('share-a', 1, 1) })
    remoteParticipants.set(LEASE, publisher)
    sounds.seed()
    emit(RoomEvent.TrackPublished, publication('sid-a'), publisher)
    expect(submitted()).toEqual(['started'])
    publisher.trackPublications.set('sid-a', publication('sid-a'))
    emit(RoomEvent.Reconnecting)
    emit(RoomEvent.Reconnected)
    expect(submitted()).toEqual(['started'])
    emit(RoomEvent.TrackUnpublished, publication('sid-a'), publisher)
    emit(RoomEvent.TrackPublished, publication('sid-b'), publisher)
    vi.advanceTimersByTime(1500)
    expect(submitted()).toEqual(['started'])
  })
})