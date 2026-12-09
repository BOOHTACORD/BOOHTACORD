import { expect, it, vi } from 'vitest'
import { RoomEvent } from 'livekit-client'
import { SCREEN_DESCRIPTOR_ATTRIBUTE } from '../screen_profile_metadata/descriptor'
import { binding, descriptor, LEASE, publication, remoteParticipant, resetQueueMocks, submitted } from './sound_lifecycle.fixture'

vi.mock('../sound_playback/runtime', () => ({
  soundQueue: { submit: vi.fn(), clear: vi.fn() },
  voiceSoundPreferences: { settings: { value: { allow_custom: false } } },
}))

it('preserves one live stream when the replacement publish overtakes the old unpublish', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-08T12:00:00.000Z'))
  resetQueueMocks()
  const { emit, remoteParticipants, sounds } = binding()
  const publisher = remoteParticipant({ [SCREEN_DESCRIPTOR_ATTRIBUTE]: descriptor('share-a', 1, 1) })
  try {
    remoteParticipants.set(LEASE, publisher)
    sounds.seed()
    emit(RoomEvent.TrackPublished, publication('sid-a'), publisher)
    publisher.attributes = { [SCREEN_DESCRIPTOR_ATTRIBUTE]: descriptor('share-a', 2, 2) }
    emit(RoomEvent.TrackPublished, publication('sid-b'), publisher)
    emit(RoomEvent.TrackUnpublished, publication('sid-a'), publisher)
    emit(RoomEvent.TrackUnpublished, publication('sid-a'), publisher)
    vi.advanceTimersByTime(1500)
    expect(submitted()).toEqual(['started'])
    emit(RoomEvent.TrackUnpublished, publication('sid-b'), publisher)
    vi.advanceTimersByTime(1500)
    expect(submitted()).toEqual(['started', 'stopped'])
  } finally {
    sounds.pause()
    vi.clearAllTimers()
    vi.useRealTimers()
  }
})