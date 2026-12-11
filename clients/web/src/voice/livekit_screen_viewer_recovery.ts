import type { ScreenViewerController } from './screen_viewer_controller'
import type { LiveKitScreenViewerEvents, LiveKitScreenViewerRoom } from './livekit_screen_viewer_types'
import type { VoiceParticipantSoundTracker } from './voice_participant_sound_tracker'

export function bindScreenRecovery(
  room: LiveKitScreenViewerRoom,
  events: LiveKitScreenViewerEvents,
  participantSounds: VoiceParticipantSoundTracker,
  viewer: ScreenViewerController,
  refresh: () => void,
): void {
  if (events.reconnecting) room.on(events.reconnecting, () => {
    participantSounds.pause()
    viewer.reconnecting()
  })
  if (events.signalReconnecting) room.on(events.signalReconnecting, () => participantSounds.pause())
  if (events.reconnected) room.on(events.reconnected, () => {
    participantSounds.seed(room.remoteParticipants.keys())
    refresh()
    viewer.reconnected()
  })
  if (events.disconnected) room.on(events.disconnected, () => {
    participantSounds.reset()
    viewer.disconnected()
  })
}
