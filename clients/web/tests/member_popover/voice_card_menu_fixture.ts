import { createApp, defineComponent, h, reactive, ref } from 'vue'
import { createPinia } from 'pinia'
import WorkspaceMain from '../../src/workspace/WorkspaceMain.vue'
import WorkspaceMembersPanel from '../../src/workspace/WorkspaceMembersPanel.vue'
import { useMemberDirectory } from '../../src/identity/member_directory'
import type { TopologyChannel } from '../../src/channel/topology_client'
import type { ScreenViewerCard } from '../../src/voice/screen_viewer_controller'
import type { VoiceVolumeParticipant } from '../../src/voice/voice_volume_controls'
import type { QaWatchEvent } from './roster_watch_support'
import { createVoiceCardMenuConnection, type QaVolumeEvent } from './voice_card_menu_connection'
import '../../src/style.css'

// The mounted card+roster fixture (issue #963 U09 B, Web packet 5): the real participant-card
// chain (WorkspaceMain -> VoiceNearby -> VoiceParticipantVolumes) and
// the real members panel with the accepted participant-menu composition, wired like the
// WorkspaceApp root wires them. The fixture plays the root's card-bridge role: a card menu or
// profile entry first reveals the members drawer (the panel is its only visible surface), then
// hands the entry to the panel's exposed single-owner methods. The fake connection records the
// owner hand-offs (volume admission, DM, watch id + media tags) instead of media.
const channel = ref<TopologyChannel>({ id: 'qa-voice', name: 'Канал №1', kind: 'VOICE', position: 0, admissionClosed: false })
const memberSession = 'qa-session-member'
function stamp(participant: Omit<VoiceVolumeParticipant, 'token'>): VoiceVolumeParticipant {
  return { ...participant, token: participant.accountId ? { id: participant.id, accountId: participant.accountId, scope: 1, source: 1 } : null }
}
const participants = reactive<VoiceVolumeParticipant[]>([
  stamp({ accountId: 'qa-member', deafened: false, id: memberSession, microphoneMuted: false, name: 'member', speaking: false, volume: 100 }),
  stamp({ accountId: null, deafened: false, id: 'qa-session-guest', microphoneMuted: false, name: 'гость', speaking: false, volume: 100 }),
])
const cards = reactive<ScreenViewerCard[]>([{ accountId: 'qa-member', hasAudio: true, id: 'qa-member:screen', participantId: memberSession, participantName: 'member' }])
const role = ref<'MEMBER' | 'ADMINISTRATOR'>('ADMINISTRATOR')
const accountID = ref<string | undefined>('qa-self')
const drawerOpen = ref(false)
const workspaceMain = ref<InstanceType<typeof WorkspaceMain> | null>(null)
const membersPanel = ref<InstanceType<typeof WorkspaceMembersPanel> | null>(null)
const watchEvents: QaWatchEvent[] = []
const volumeEvents: QaVolumeEvent[] = [], dmEvents: { userID: string }[] = []
const connection = createVoiceCardMenuConnection({ cards, participants, watchEvents })
interface QaWindow extends Window {
  __qaWatchEvents?: QaWatchEvent[]; __qaVolumeEvents?: QaVolumeEvent[]; __qaDmEvents?: { userID: string }[]
  __qaSetCards?: (cards: ScreenViewerCard[]) => void; __qaReusedSession?: (accountId: string, sessionId: string) => void
  __qaSwitchRoom?: (id: string, name: string) => void; __qaSetAccountID?: (value: string | undefined) => void
  __qaSetRole?: (value: 'MEMBER' | 'ADMINISTRATOR') => void; __qaChangeSession?: (accountId: string, sessionId: string) => void
  __qaRemoveParticipant?: (accountId: string) => void; __qaWarmMember?: (accountId: string) => Promise<void>
  __qaRoster?: () => { id: string; accountId: string; volume: number }[]
  __qaCloseDrawer?: () => void; __qaSetCardName?: (accountId: string, name: string) => void
}
const hooks = window as unknown as QaWindow
hooks.__qaWatchEvents = watchEvents
hooks.__qaVolumeEvents = volumeEvents
hooks.__qaDmEvents = dmEvents
hooks.__qaSetCards = (next) => { cards.splice(0, cards.length, ...next) }
hooks.__qaSetRole = (value) => { role.value = value }
hooks.__qaSetAccountID = (value) => { accountID.value = value }
hooks.__qaRemoveParticipant = (accountId) => { const index = participants.findIndex((candidate) => candidate.accountId === accountId); if (index >= 0) participants.splice(index, 1) }
// Additive layout-review hook (issue #963 U09 B card-layout leaf): renames a live card row the
// very way the roster fixture's __qaSetName does, so the long-name geometry re-measures the real row.
hooks.__qaSetCardName = (accountId, name) => { const participant = participants.find((candidate) => candidate.accountId === accountId); if (participant) participant.name = name }
hooks.__qaChangeSession = (accountId, sessionId) => {
  const participant = participants.find((candidate) => candidate.accountId === accountId)
  if (participant) { participant.id = sessionId; participant.token = { id: sessionId, accountId, scope: 1, source: 1 } }
}
// The production identity owner verifies a row lazily; warming settles the verified user id
// before the menu opens so the drift fence compares a stable identity, as the packet-3/4 fixtures do.
hooks.__qaWarmMember = (accountId: string) => useMemberDirectory().ensureMember(accountId)
hooks.__qaSwitchRoom = (id, name) => { channel.value = { id, name, kind: 'VOICE', position: 0, admissionClosed: false } }
hooks.__qaReusedSession = (accountId, sessionId) => {
  const participant = participants.find((candidate) => candidate.accountId === accountId)
  const card = cards.find((candidate) => candidate.accountId === accountId)
  if (participant) { participant.id = sessionId; participant.token = { id: sessionId, accountId, scope: 1, source: 1 } }
  if (card) card.participantId = sessionId
}
hooks.__qaRoster = () => participants.map((candidate) => ({ id: candidate.id, accountId: candidate.accountId ?? '', volume: candidate.volume }))
// The overlay-review fixture edge: the composition root can also close the drawer again, so a
// check can verify a trigger becomes pointer-usable after the drawer closes.
hooks.__qaCloseDrawer = () => { drawerOpen.value = false }

createApp(defineComponent({
  setup() {
    // The fixture plays the composition-root admission rule: an emitted record applies only
    // through the CURRENT roster row carrying the very same render-bound stamp.
    function applyVolume(action: QaVolumeEvent['action'], participant: VoiceVolumeParticipant, volume: number): void {
      const current = participants.find((candidate) => candidate.accountId === participant.accountId)
      const emitted = participant.token
      const admitted = Boolean(current && emitted && current.token && emitted.id === current.token.id && emitted.accountId === current.token.accountId && emitted.scope === current.token.scope && emitted.source === current.token.source)
      if (current && admitted) current.volume = volume
      volumeEvents.push({ action, accountId: participant.accountId ?? '', volume, admitted })
    }
    function ensureMembersDrawer(): void { if (!drawerOpen.value) drawerOpen.value = true }
    return () => h('div', { class: 'app-frame' }, h('div', { class: 'gc-shell voice-stage-wide' }, [
      h('main', { class: 'main', style: 'grid-column: 1 / -1' }, h(WorkspaceMain, {
        ref: workspaceMain, accountId: accountID.value, activeVoiceChannel: channel.value, panel: 'none', channel: channel.value,
        directMessage: null, joinVoice: async () => {}, leaveVoice: async () => {}, activationMode: 'VAD', startScreen: () => {},
        selectedScreenProfile: 'P1080_30', navOpen: false, membersOpen: drawerOpen.value, showMembers: true, selfDisplayName: 'Вы',
        voiceConnection: connection, voiceRoster: null, voiceRosterError: null,
        onOpenParticipantMenu: (participant: VoiceVolumeParticipant, anchor: unknown) => { ensureMembersDrawer(); membersPanel.value?.openParticipantMenuFromAnchor(participant, anchor) },
        onOpenParticipantProfile: (account: string, initiator: HTMLElement | null) => { ensureMembersDrawer(); membersPanel.value?.openVoiceProfileFromCard(account, initiator) },
      })),
      h(WorkspaceMembersPanel, {
        ref: membersPanel, activeVoiceChannel: channel.value, selectedVoiceChannel: channel.value, participants, screenSources: cards,
        presenceResolver: (_id: string, fallback: unknown) => fallback, role: role.value, accountID: accountID.value,
        selfMicrophoneMuted: false, selfMicrophoneUnavailable: false, selfName: 'Вы', open: drawerOpen.value, modal: false,
        onOpenDM: (userID: string) => { dmEvents.push({ userID }) },
        onSetVolume: (participant: VoiceVolumeParticipant, volume: number) => applyVolume('set', participant, volume),
        onRestoreVolume: (participant: VoiceVolumeParticipant) => applyVolume('restore', participant, 100),
        onResetVolume: (participant: VoiceVolumeParticipant) => applyVolume('reset', participant, 100),
        onMemberCount: () => {},
        onWatchScreen: (sourceID: string) => { workspaceMain.value?.watchScreen(sourceID) },
      }),
      // Fixed to the far corner so the open menu never covers it: an outside tap must land here.
      h('button', { 'data-testid': 'outside-control', style: 'position:fixed;right:16px;bottom:16px;', onPointerdown: (event: PointerEvent) => event.stopPropagation() }, 'Внешний элемент'),
    ]))
  },
})).use(createPinia()).mount('#app')