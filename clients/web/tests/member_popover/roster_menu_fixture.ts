import { createApp, defineComponent, h, reactive, ref } from 'vue'
import { createPinia } from 'pinia'
import WorkspaceMembersPanel from '../../src/workspace/WorkspaceMembersPanel.vue'
import { useMemberDirectory } from '../../src/identity/member_directory'
import type { TopologyChannel } from '../../src/channel/topology_client'
import type { VoiceVolumeParticipant } from '../../src/voice/voice_volume_controls'
import '../../src/style.css'

// The active room stays swappable so a drift regression can move the actor's room under a
// rendered attempt exactly like a production channel switch does.
const channel = ref<TopologyChannel>({ id: 'qa-voice', name: 'Канал №1', kind: 'VOICE', position: 0, admissionClosed: false })
const params = new URLSearchParams(location.search)
document.documentElement.style.fontSize = params.get('scale') === '200' ? '200%' : '100%'

interface QaVolumeEvent { action: 'set' | 'restore' | 'reset'; accountId: string; volume: number; admitted: boolean }
interface QaDmEvent { type: 'dm'; userID: string }
interface QaHooks {
  __qaSetRole?: (value: 'MEMBER' | 'ADMINISTRATOR') => void
  __qaSetAccountID?: (value: string | undefined) => void
  __qaRemoveParticipant?: (accountId: string) => void
  __qaReorderParticipants?: (accountIds: string[]) => void
  __qaSetName?: (accountId: string, name: string) => void
  __qaChangeSession?: (accountId: string, sessionId: string) => void
  __qaSwitchChannel?: (id: string, name: string) => void
  __qaWarmMember?: (accountId: string) => Promise<void>
  __qaVolumeEvents?: QaVolumeEvent[]
  __qaDmEvents?: QaDmEvent[]
  __qaRoster?: () => { id: string; accountId: string; volume: number }[]
}

// The production U17 owner stamps every rendered row with the scoped target at render time; the
// fixture mirrors that stamp so the menu volume commands carry the real admission contract.
function stamp(participant: Omit<VoiceVolumeParticipant, 'token'>): VoiceVolumeParticipant {
  return { ...participant, token: participant.accountId ? { id: participant.id, accountId: participant.accountId, scope: 1, source: 1 } : null }
}

createApp(defineComponent({
  setup() {
    const ownerVoice = reactive(stamp({ id: 'qa-session-owner', accountId: 'qa-owner', name: 'owner', microphoneMuted: false, speaking: true, volume: 100 }))
    const memberVoice = reactive(stamp({ id: 'qa-session-member', accountId: 'qa-member', name: 'member', microphoneMuted: false, speaking: false, volume: 100 }))
    const participants = reactive<VoiceVolumeParticipant[]>([ownerVoice, memberVoice])
    const role = ref<'MEMBER' | 'ADMINISTRATOR'>('ADMINISTRATOR')
    const accountID = ref<string | undefined>('qa-self')
    const hooks = window as unknown as QaHooks
    hooks.__qaSetRole = (value) => { role.value = value }
    hooks.__qaSetAccountID = (value) => { accountID.value = value }
    hooks.__qaRemoveParticipant = (accountId) => {
      const index = participants.findIndex((candidate) => candidate.accountId === accountId)
      if (index >= 0) participants.splice(index, 1)
    }
    // Additive roster-order hook (issue #963 U09 B packet 17): the real voice roster order varies
    // between runs, so the covered-row touch geometry regression reorders the very live roster
    // rows through the real reactive participants array.
    hooks.__qaReorderParticipants = (accountIds) => {
      const ordered = accountIds
        .map((accountId) => participants.find((candidate) => candidate.accountId === accountId))
        .filter((candidate): candidate is VoiceVolumeParticipant => candidate !== undefined)
      if (ordered.length === accountIds.length) participants.splice(0, participants.length, ...ordered)
    }
    // Additive row-rename hook (issue #963 U09 B roster layout follow-up): the long-name geometry
    // regression renames the very live roster row through the real reactive participants.
    hooks.__qaSetName = (accountId, name) => {
      const participant = participants.find((candidate) => candidate.accountId === accountId)
      if (participant) participant.name = name
    }
    hooks.__qaChangeSession = (accountId, sessionId) => {
      const participant = participants.find((candidate) => candidate.accountId === accountId)
      if (participant) { participant.id = sessionId; participant.token = { id: sessionId, accountId, scope: 1, source: 1 } }
    }
    hooks.__qaSwitchChannel = (id, name) => { channel.value = { id, name, kind: 'VOICE', position: 0, admissionClosed: false } }
    hooks.__qaWarmMember = (accountId) => useMemberDirectory().ensureMember(accountId)
    hooks.__qaRoster = () => participants.map((candidate) => ({ id: candidate.id, accountId: candidate.accountId ?? '', volume: candidate.volume }))
    // The fixture plays the composition-root role: an emitted record applies only through the
    // CURRENT roster row carrying the very same render-bound stamp (the production guard's
    // admission rule), so a departed or re-stamped row never receives the local volume.
    function applyVolume(action: QaVolumeEvent['action'], participant: VoiceVolumeParticipant, volume: number): void {
      const current = participants.find((candidate) => candidate.accountId === participant.accountId)
      const emitted = participant.token
      const admitted = Boolean(current && emitted && current.token && emitted.id === current.token.id && emitted.accountId === current.token.accountId && emitted.scope === current.token.scope && emitted.source === current.token.source)
      if (current && admitted) current.volume = volume
      if (!hooks.__qaVolumeEvents) hooks.__qaVolumeEvents = []
      hooks.__qaVolumeEvents.push({ action, accountId: participant.accountId ?? '', volume, admitted })
    }
    const stopPointer = (event: PointerEvent) => event.stopPropagation()
    return () => h('div', { class: 'app-frame' }, h('div', { class: 'gc-shell' }, [
      h('aside', { class: 'sidebar' }, h('div', { class: 'nav-drawer' }, [
        h('button', { 'data-testid': 'sidebar-control', onPointerdown: stopPointer }, 'Каналы'),
      ])),
      h('main', { class: 'main', onPointerdown: stopPointer }, [
        h('header', { class: 'main-header' }, h('span', {}, 'Канал №1')),
        h('div', { 'data-testid': 'voice-stage', style: 'flex:1;min-height:300px;' }, 'Голосовой канал'),
      ]),
      h(WorkspaceMembersPanel, {
        activeVoiceChannel: channel.value, selectedVoiceChannel: channel.value, participants,
        presenceResolver: (_id: string, fallback: any) => fallback, role: role.value, accountID: accountID.value,
        selfMicrophoneMuted: false, selfMicrophoneUnavailable: false, selfName: 'Вы', open: true,
        modal: window.innerWidth < 1024,
        onOpenDM: (userID: string) => { if (!hooks.__qaDmEvents) hooks.__qaDmEvents = []; hooks.__qaDmEvents.push({ type: 'dm', userID }) },
        onSetVolume: (participant: VoiceVolumeParticipant, volume: number) => applyVolume('set', participant, volume),
        onRestoreVolume: (participant: VoiceVolumeParticipant) => applyVolume('restore', participant, 100),
        onResetVolume: (participant: VoiceVolumeParticipant) => applyVolume('reset', participant, 100),
      }),
      // Fixed to the far corner so the open menu never covers it: an outside tap must land here.
      h('button', { 'data-testid': 'outside-control', style: 'position:fixed;right:16px;bottom:16px;', onPointerdown: stopPointer }, 'Внешний элемент'),
    ]))
  },
})).use(createPinia()).mount('#app')