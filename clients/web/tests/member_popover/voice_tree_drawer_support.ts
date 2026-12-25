import { reactive, ref } from 'vue'
import { useMemberDirectory } from '../../src/identity/member_directory'
import { unknownScreenDiagnostics } from '../../src/voice/screen_diagnostics'
import type { TopologyChannel } from '../../src/channel/topology_client'
import type { ScreenViewerCard } from '../../src/voice/screen_viewer_controller'
import type { VoiceVolumeParticipant } from '../../src/voice/voice_volume_controls'
import type { QaWatchEvent } from './roster_watch_support'

// QA state + owner hand-off recording for the real-drawer-chain voice-tree fixture (issue #963
// packet 6 review): the fixture mounts the real useWorkspaceDrawers composable, the real tree, the
// real panel and the real card chain; this leaf only fakes the voice connection and records the
// owner hand-offs (volume admission, DM, watch id + media tags, tree refusals), so no production
// owner is duplicated or copied here.
export const memberSession = 'qa-session-member'
export const channel = ref<TopologyChannel>({ id: 'qa-voice', name: 'Канал №1', kind: 'VOICE', position: 0, admissionClosed: false })
// The root's selected channel is a view of its own: voiceStageWide (and the shell's members-collapsed
// binding) follow the SELECTION, while the presence/cards follow the connection. The fixture keeps
// both so a text selection reproduces the real wide non-modal drawer state.
export const selected = ref<TopologyChannel>(channel.value)
export const role = ref<'MEMBER' | 'ADMINISTRATOR'>('ADMINISTRATOR')
export const accountID = ref<string | undefined>('qa-self')
const stamp = (participant: Omit<VoiceVolumeParticipant, 'token'>): VoiceVolumeParticipant => ({ ...participant, token: participant.accountId ? { id: participant.id, accountId: participant.accountId, scope: 1, source: 1 } : null })
export const participants = reactive<VoiceVolumeParticipant[]>([stamp({ accountId: 'qa-member', deafened: false, id: memberSession, microphoneMuted: false, name: 'member', speaking: false, volume: 100 }), stamp({ accountId: null, deafened: false, id: 'qa-session-guest', microphoneMuted: false, name: 'гость', speaking: false, volume: 100 })])
export const cards = reactive<ScreenViewerCard[]>([{ accountId: 'qa-member', hasAudio: true, id: 'qa-member:screen', participantId: memberSession, participantName: 'member' }])
export type QaVolumeEvent = { action: string; accountId: string; volume: number; admitted: boolean }
export const watchEvents: QaWatchEvent[] = []
export const volumeEvents: QaVolumeEvent[] = []
export const dmEvents: { type: string; userID: string }[] = []
export const treeEvents: { kind: string; value: string }[] = []

// The fixture plays the composition-root admission rule: an emitted record applies only through
// the CURRENT roster row carrying the very same render-bound stamp.
export function applyVolume(action: QaVolumeEvent['action'], participant: VoiceVolumeParticipant, volume: number): void {
  const current = participants.find((candidate) => candidate.accountId === participant.accountId)
  const emitted = participant.token
  const admitted = Boolean(current && emitted && current.token && emitted.id === current.token.id && emitted.accountId === current.token.accountId && emitted.scope === current.token.scope && emitted.source === current.token.source)
  if (current && admitted) current.volume = volume
  volumeEvents.push({ action, accountId: participant.accountId ?? '', volume, admitted })
}

export function createQaConnection() {
  return {
    active: null, deafened: false, deafenChanging: false, disconnectNotice: null, error: null, microphoneMuted: false,
    microphonePermissionDenied: false, ownerScreenWatcherIds: [], screenAudioMuted: false, screenDiagnostics: unknownScreenDiagnostics(),
    screenError: null, screenProfile: null, screenState: 'IDLE', screenViewerCards: cards, screenViewerEnded: false, screenViewerError: null,
    screenWatcherIds: [], selectedScreenAudioVolume: 100, selectedScreenStreamId: null, selfSpeaking: false, state: 'CONNECTED',
    transferRequired: false, voiceVolumeError: null, voiceVolumeParticipants: participants,
    clearScreenStream: () => {}, refreshScreenDiagnostics: () => {}, retryScreenStream: () => {}, setScreenVolume: () => {},
    stopScreen: () => {}, toggleDeafen: () => {}, toggleMicrophone: () => {}, toggleScreenAudio: () => {},
    selectScreenStream: (id: string, video: HTMLVideoElement | null, audio: HTMLAudioElement | null) => { watchEvents.push({ id, video: video?.tagName ?? null, audio: audio?.tagName ?? null }) },
  }
}

interface QaWindow extends Window {
  __qaWatchEvents?: QaWatchEvent[]; __qaVolumeEvents?: QaVolumeEvent[]; __qaDmEvents?: { type: string; userID: string }[]; __qaTreeEvents?: { kind: string; value: string }[]
  __qaSetCards?: (cards: ScreenViewerCard[]) => void; __qaSetRole?: (value: 'MEMBER' | 'ADMINISTRATOR') => void; __qaSetAccountID?: (value: string | undefined) => void
  __qaRemoveParticipant?: (accountId: string) => void; __qaChangeSession?: (accountId: string, sessionId: string) => void; __qaSwitchRoom?: (id: string, name: string) => void
  __qaWarmMember?: (accountId: string) => Promise<void>; __qaRoster?: () => { id: string; accountId: string; volume: number }[]
  __qaSelectRoom?: (id: string, kind: TopologyChannel['kind']) => void
}

export function registerTreeDrawerHooks(): void {
  const hooks = window as unknown as QaWindow
  hooks.__qaWatchEvents = watchEvents; hooks.__qaVolumeEvents = volumeEvents; hooks.__qaDmEvents = dmEvents; hooks.__qaTreeEvents = treeEvents
  hooks.__qaSetCards = (next) => { cards.splice(0, cards.length, ...next) }
  hooks.__qaSetRole = (value) => { role.value = value }
  hooks.__qaSetAccountID = (value) => { accountID.value = value }
  hooks.__qaRemoveParticipant = (accountId) => { const index = participants.findIndex((candidate) => candidate.accountId === accountId); if (index >= 0) participants.splice(index, 1) }
  hooks.__qaChangeSession = (accountId, sessionId) => {
    const participant = participants.find((candidate) => candidate.accountId === accountId)
    if (participant) { participant.id = sessionId; participant.token = { id: sessionId, accountId, scope: 1, source: 1 } }
    // The owner's card set follows the switched session while keeping the very same source id —
    // the ID-reuse drift the dispatch fence and the watch guard must refuse, not a vanished source.
    for (const card of cards) if (card.accountId === accountId) card.participantId = sessionId
  }
  hooks.__qaWarmMember = (accountId) => useMemberDirectory().ensureMember(accountId)
  hooks.__qaSwitchRoom = (id, name) => { channel.value = { id, name, kind: 'VOICE', position: 0, admissionClosed: false } }
  hooks.__qaSelectRoom = (id, kind) => { selected.value = { id, name: id, kind, position: 0, admissionClosed: false } }
  hooks.__qaRoster = () => participants.map((candidate) => ({ id: candidate.id, accountId: candidate.accountId ?? '', volume: candidate.volume }))
}