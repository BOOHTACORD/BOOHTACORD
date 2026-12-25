import { createApp, defineComponent, h, reactive, ref } from 'vue'
import { createPinia } from 'pinia'
import WorkspaceMembersPanel from '../../src/workspace/WorkspaceMembersPanel.vue'
import WorkspaceMain from '../../src/workspace/WorkspaceMain.vue'
import { useMemberDirectory } from '../../src/identity/member_directory'
import type { TopologyChannel } from '../../src/channel/topology_client'
import { unknownScreenDiagnostics } from '../../src/voice/screen_diagnostics'
import type { ScreenViewerCard } from '../../src/voice/screen_viewer_controller'
import type { VoiceVolumeParticipant } from '../../src/voice/voice_volume_controls'
import type { QaWatchEvent } from './roster_watch_support'
import '../../src/style.css'

// The mounted roster+composition fixture (issue #963 U09 B, Web packet 4): the real members panel,
// WorkspaceMain and ConversationPane wired exactly like the WorkspaceApp root wires them, so the
// watch command travels the actual composition edges into the existing screen owner. The fake
// connection records the owner hand-off (id + the real video/audio element tags) instead of media.
const channel = ref<TopologyChannel>({ id: 'qa-voice', name: 'Канал №1', kind: 'VOICE', position: 0, admissionClosed: false })
// The view WorkspaceMain renders: an open panel view (the root's DM/panel/search states reach the
// pane the same way) unmounts the pane's real screen viewer owner while the connection keeps its
// live cards — the cross-view watch-owner state the panel must see, never re-derive.
const viewPanel = ref<'none' | 'admin' | 'audio' | 'profile'>('none')
const memberSession = 'qa-session-member'
const participants = reactive<VoiceVolumeParticipant[]>([{
  accountId: 'qa-member', deafened: false, id: memberSession, microphoneMuted: false, name: 'member', speaking: false, volume: 100,
  token: { id: memberSession, accountId: 'qa-member', scope: 1, source: 1 },
}])
const cards = reactive<ScreenViewerCard[]>([{ accountId: 'qa-member', hasAudio: true, id: 'qa-member:screen', participantId: memberSession, participantName: 'member' }])
const role = ref<'MEMBER' | 'ADMINISTRATOR'>('ADMINISTRATOR')
const accountID = ref<string | undefined>('qa-self')
const watchEvents: QaWatchEvent[] = []
const workspaceMain = ref<InstanceType<typeof WorkspaceMain> | null>(null)
const connection = {
  active: null, deafened: false, deafenChanging: false, disconnectNotice: null, error: null, microphoneMuted: false,
  microphonePermissionDenied: false, ownerScreenWatcherIds: [], screenAudioMuted: false, screenDiagnostics: unknownScreenDiagnostics(),
  screenError: null, screenProfile: null, screenState: 'IDLE', screenViewerCards: cards, screenViewerEnded: false, screenViewerError: null,
  screenWatcherIds: [], selectedScreenAudioVolume: 100, selectedScreenStreamId: null, selfSpeaking: false, state: 'CONNECTED',
  transferRequired: false, voiceVolumeError: null, voiceVolumeParticipants: participants,
  clearScreenStream: () => {}, refreshScreenDiagnostics: () => {}, retryScreenStream: () => {}, setScreenVolume: () => {},
  stopScreen: () => {}, toggleDeafen: () => {}, toggleMicrophone: () => {}, toggleScreenAudio: () => {},
  selectScreenStream: (id: string, video: HTMLVideoElement | null, audio: HTMLAudioElement | null) => {
    watchEvents.push({ id, video: video?.tagName ?? null, audio: audio?.tagName ?? null })
  },
}
interface QaWindow extends Window {
  __qaWatchEvents?: QaWatchEvent[]
  __qaSetCards?: (cards: ScreenViewerCard[]) => void
  __qaReusedSession?: (accountId: string, sessionId: string) => void
  __qaSwitchRoom?: (id: string, name: string) => void
  __qaSetAccountID?: (value: string | undefined) => void
  __qaSetRole?: (value: 'MEMBER' | 'ADMINISTRATOR') => void
  __qaSetPanel?: (panel: 'none' | 'admin' | 'audio' | 'profile') => void
  __qaPanel?: () => string
  __qaWarmMember?: (accountId: string) => Promise<void>
}
const hooks = window as unknown as QaWindow
hooks.__qaWatchEvents = watchEvents
hooks.__qaSetPanel = (panel) => { viewPanel.value = panel }
hooks.__qaPanel = () => viewPanel.value
hooks.__qaSetCards = (next) => { cards.splice(0, cards.length, ...next) }
hooks.__qaSetRole = (value) => { role.value = value }
hooks.__qaSetAccountID = (value) => { accountID.value = value }
hooks.__qaSwitchRoom = (id, name) => { channel.value = { id, name, kind: 'VOICE', position: 0, admissionClosed: false } }
// The production identity owner verifies a row lazily; warming it here settles the verified
// user id before the menu opens so the drift fence compares a stable identity, exactly as the
// packet-3 roster fixture does.
hooks.__qaWarmMember = (accountId: string) => useMemberDirectory().ensureMember(accountId)
hooks.__qaReusedSession = (accountId, sessionId) => {
  const participant = participants.find((candidate) => candidate.accountId === accountId)
  const card = cards.find((candidate) => candidate.accountId === accountId)
  if (participant) { participant.id = sessionId; participant.token = { id: sessionId, accountId, scope: 1, source: 1 } }
  if (card) card.participantId = sessionId
}

createApp(defineComponent({
  setup() {
    return () => h('div', { class: 'app-frame' }, h('div', { class: 'gc-shell' }, [
      h('main', { class: 'main' }, h(WorkspaceMain, {
        ref: workspaceMain, accountId: accountID.value, activeVoiceChannel: channel.value, panel: viewPanel.value, channel: channel.value,
        directMessage: null, joinVoice: async () => {}, leaveVoice: async () => {}, activationMode: 'VAD', startScreen: () => {},
        selectedScreenProfile: 'P1080_30', navOpen: false, membersOpen: false, showMembers: true, selfDisplayName: 'Вы',
        voiceConnection: connection, voiceRoster: null, voiceRosterError: null,
      })),
      h(WorkspaceMembersPanel, {
        activeVoiceChannel: channel.value, selectedVoiceChannel: channel.value, participants, screenSources: cards,
        // The root's real readiness edge, not a fixture copy: the panel asks WorkspaceMain — and
        // through it ConversationPane's mounted viewer — whether a watch dispatch is executable.
        watchOwnerReady: () => workspaceMain.value?.canWatchScreen() ?? false,
        presenceResolver: (_id: string, fallback: unknown) => fallback, role: role.value, accountID: accountID.value,
        selfMicrophoneMuted: false, selfMicrophoneUnavailable: false, selfName: 'Вы', open: true, modal: false,
        onOpenDM: () => {}, onSetVolume: () => {}, onRestoreVolume: () => {}, onResetVolume: () => {}, onMemberCount: () => {},
        onWatchScreen: (sourceID: string) => { workspaceMain.value?.watchScreen(sourceID) },
      }),
    ]))
  },
})).use(createPinia()).mount('#app')