import { unknownScreenDiagnostics } from '../../src/voice/screen_diagnostics'
import type { ScreenViewerCard } from '../../src/voice/screen_viewer_controller'
import type { VoiceVolumeParticipant } from '../../src/voice/voice_volume_controls'
import type { QaWatchEvent } from './roster_watch_support'

export type QaVolumeEvent = { action: string; accountId: string; volume: number; admitted: boolean }

/** The fake voice-connection boundary of the mounted card fixture (issue #963 U09 B): the QA leaf
 * fakes only the external boundary and records the owner hand-offs (watch id + media tags) instead
 * of media. The live card-grid state is passed in by the fixture, so the very stamps the card
 * composition reads stay the source of truth — no copied app state. Split out of the fixture to
 * keep every fixture-side file under the 120-line bound without touching its behavior. */
export function createVoiceCardMenuConnection(deps: {
  cards: ScreenViewerCard[]; participants: VoiceVolumeParticipant[]; watchEvents: QaWatchEvent[]
}) {
  return {
    active: null, deafened: false, deafenChanging: false, disconnectNotice: null, error: null, microphoneMuted: false,
    microphonePermissionDenied: false, ownerScreenWatcherIds: [], screenAudioMuted: false, screenDiagnostics: unknownScreenDiagnostics(),
    screenError: null, screenProfile: null, screenState: 'IDLE', screenViewerCards: deps.cards, screenViewerEnded: false, screenViewerError: null,
    screenWatcherIds: [], selectedScreenAudioVolume: 100, selectedScreenStreamId: null, selfSpeaking: false, state: 'CONNECTED',
    transferRequired: false, voiceVolumeError: null, voiceVolumeParticipants: deps.participants,
    clearScreenStream: () => {}, refreshScreenDiagnostics: () => {}, retryScreenStream: () => {}, setScreenVolume: () => {},
    stopScreen: () => {}, toggleDeafen: () => {}, toggleMicrophone: () => {}, toggleScreenAudio: () => {},
    selectScreenStream: (id: string, video: HTMLVideoElement | null, audio: HTMLAudioElement | null) => {
      deps.watchEvents.push({ id, video: video?.tagName ?? null, audio: audio?.tagName ?? null })
    },
  }
}