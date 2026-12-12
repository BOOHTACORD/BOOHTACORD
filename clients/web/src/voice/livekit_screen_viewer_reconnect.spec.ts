import { describe, expect, it, vi } from 'vitest'

import { bindLiveKitScreenViewer, type LiveKitScreenViewerRoom } from './livekit_screen_viewer_adapter'
import { streamStartChime } from './stream_start_runtime'

describe('LiveKit viewer reconnect order', () => {
  it('retains the selected screen through the SDK full-reconnect order and rebinds the rebuilt publication', async () => {
    const ownerLeaseId = '99999999-9999-4999-8999-999999999999'
    const ownerAccountId = '88888888-8888-4888-8888-888888888888'
    const ownerIdentity = `voice-lease:${ownerLeaseId}`
    const makeOwner = () => {
      const video = { isMuted: false, setSubscribed: vi.fn(), source: 'screen-video', trackSid: 'TR_owner', track: { attach: vi.fn(), detach: vi.fn() } }
      const participant = { identity: ownerIdentity, metadata: `account:${ownerAccountId}`, name: 'Ведущий', getTrackPublication: (source: unknown) => source === 'screen-video' ? video : undefined }
      return { participant, video }
    }
    const first = makeOwner()
    const listeners = new Map<string, (...arguments_: any[]) => void>()
    const room: LiveKitScreenViewerRoom = {
      on: vi.fn((event: string, listener: (...arguments_: any[]) => void) => listeners.set(event, listener)),
      remoteParticipants: new Map([[ownerIdentity, first.participant]]),
    }
    const sound = vi.spyOn(streamStartChime, 'playVoiceEvent').mockImplementation(() => undefined)
    const binding = bindLiveKitScreenViewer(room, {
      activeSpeakersChanged: 'active-speakers-changed', participantConnected: 'participant-connected',
      participantDisconnected: 'participant-disconnected', localTrackPublished: 'local-track-published',
      localTrackUnpublished: 'local-track-unpublished', reconnecting: 'reconnecting',
      signalReconnecting: 'signal-reconnecting', reconnected: 'reconnected', disconnected: 'disconnected',
      trackMuted: 'track-muted', trackPublished: 'track-published', trackSubscribed: 'track-subscribed',
      trackUnmuted: 'track-unmuted', trackUnpublished: 'track-unpublished', trackUnsubscribed: 'track-unsubscribed',
    }, { microphone: 'microphone', screenAudio: 'screen-audio', screenVideo: 'screen-video' })

    binding.refresh()
    const selected = binding.viewer.cards()[0]!
    const videoElement = {} as HTMLVideoElement
    const audioElement = {} as HTMLAudioElement
    binding.viewer.select(selected.id, videoElement, audioElement)

    // LiveKit 2.22.3 handleRestarting removes remote participants synchronously, then emits Reconnecting.
    room.remoteParticipants.delete(ownerIdentity)
    listeners.get('participant-disconnected')!(first.participant)
    listeners.get('reconnecting')!()
    await Promise.resolve()
    expect(binding.viewer.selectedId).toBe(selected.id)

    // The restarted join applies the new participant wrappers before Reconnected.
    const second = makeOwner()
    room.remoteParticipants.set(ownerIdentity, second.participant)
    listeners.get('reconnected')!()
    listeners.get('participant-connected')!(second.participant)

    expect(binding.viewer.selectedId).toBe(selected.id)
    expect(second.video.setSubscribed).toHaveBeenCalledTimes(1)
    expect(second.video.setSubscribed).toHaveBeenLastCalledWith(true)
    expect(second.video.track!.attach).toHaveBeenCalledWith(videoElement)
    expect(first.video.track!.detach).toHaveBeenCalledWith(videoElement)
    expect(first.video.setSubscribed).toHaveBeenLastCalledWith(false)

    binding.clear()
    sound.mockRestore()
  })

})
