import type { bindLiveKitRemoteParticipants, LiveKitRemoteParticipant } from './livekit_remote_participants'
import type { RemoteVoicePlayback } from './remote_voice_playback'
import type { ScreenViewerController } from './screen_viewer_controller'

export interface LiveKitScreenViewerRoom {
  name?: string
  localParticipant?: LiveKitRemoteParticipant
  on(event: unknown, listener: (...arguments_: any[]) => void): unknown
  remoteParticipants: Map<string, LiveKitRemoteParticipant>
}

export interface LiveKitScreenViewerEvents {
  attributesChanged?: unknown
  activeSpeakersChanged: unknown
  localTrackPublished: unknown
  localTrackUnpublished: unknown
  participantConnected: unknown
  participantDisconnected: unknown
  reconnecting?: unknown
  signalReconnecting?: unknown
  reconnected?: unknown
  disconnected?: unknown
  trackMuted: unknown
  trackPublished: unknown
  trackSubscribed: unknown
  trackSubscriptionFailed?: unknown
  trackUnmuted: unknown
  trackUnpublished: unknown
  trackUnsubscribed: unknown
}

export interface LiveKitScreenSources {
  microphone: unknown
  screenAudio: unknown
  screenVideo: unknown
}

export interface LiveKitScreenViewerBinding {
  clear(): void
  refresh(): void
  participants: ReturnType<typeof bindLiveKitRemoteParticipants>
  remoteVoices: RemoteVoicePlaybackController
  pauseVoiceParticipantSounds(): void
  resetVoiceParticipantSounds(): void
  seedVoiceParticipantSounds(): void
  setDeafened(deafened: boolean): void
  subscribeMicrophones(): void
  viewer: ScreenViewerController
}

export type RemoteVoicePlaybackController = Pick<RemoteVoicePlayback, 'attach' | 'cards' | 'clear' | 'detach' | 'forget' | 'isSpeaking' | 'onChange' | 'setDeafened' | 'setSpeaking' | 'setVolume'>
