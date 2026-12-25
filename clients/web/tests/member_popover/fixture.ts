import { computed, createApp, defineComponent, h, reactive, ref } from 'vue'
import { createPinia } from 'pinia'
import WorkspaceMembersPanel from '../../src/workspace/WorkspaceMembersPanel.vue'
import type { TopologyChannel } from '../../src/channel/topology_client'
import type { VoiceVolumeParticipant } from '../../src/voice/voice_volume_controls'
import '../../src/style.css'

const channel: TopologyChannel = { id: 'qa-voice', name: 'Канал №1', kind: 'VOICE', position: 0, admissionClosed: false }
const params = new URLSearchParams(location.search)
document.documentElement.style.fontSize = params.get('scale') === '200' ? '200%' : '100%'
const modal = window.innerWidth < 1024
interface QaVolumeEvent { action: 'set' | 'restore' | 'reset'; sessionId: string; volume: number }
interface QaHooks {
  __qaSetOwnerInVoice?: (value: boolean) => void
  __qaSetAccountID?: (value: string | undefined) => void
  __qaSetVoiceChannel?: (value: TopologyChannel) => void
  __qaChangeSession?: (accountId: string, sessionId: string) => void
  __qaVolumeEvents?: QaVolumeEvent[]
  __qaRoster?: () => { id: string; accountId: string; volume: number }[]
}
createApp(defineComponent({
  setup() {
    const ownerVoice = reactive<VoiceVolumeParticipant>({ id: 'qa-session-owner', accountId: 'qa-owner', name: 'owner', microphoneMuted: false, speaking: true, volume: 100 })
    const memberVoice = reactive<VoiceVolumeParticipant>({ id: 'qa-session-member', accountId: 'qa-member', name: 'member', microphoneMuted: false, speaking: false, volume: 100 })
    const ownerInVoice = ref(true)
    const participants = computed<VoiceVolumeParticipant[]>(() => ownerInVoice.value ? [ownerVoice, memberVoice] : [memberVoice])
    const accountID = ref<string | undefined>('qa-self')
    const activeChannel = ref<TopologyChannel>({ ...channel })
    const selectedChannel = ref<TopologyChannel>({ ...channel })
    const hooks = window as unknown as QaHooks
    hooks.__qaSetOwnerInVoice = (value: boolean) => { ownerInVoice.value = value }
    hooks.__qaSetAccountID = (value: string | undefined) => { accountID.value = value }
    hooks.__qaSetVoiceChannel = (value: TopologyChannel) => { activeChannel.value = value; selectedChannel.value = value }
    hooks.__qaChangeSession = (accountId: string, sessionId: string) => {
      const participant = participants.value.find((candidate) => candidate.accountId === accountId)
      if (participant) participant.id = sessionId
    }
    hooks.__qaRoster = () => participants.value.map((candidate) => ({ id: candidate.id, accountId: candidate.accountId, volume: candidate.volume }))
    // The fixture plays the composition-root role: an event carries the rendered row, and the
    // action resolves through the CURRENT roster by account, so a departed or replaced row never
    // applies the volume to a different account.
    const lastNonZero = new Map<string, number>()
    function currentRow(participant: VoiceVolumeParticipant): VoiceVolumeParticipant | undefined {
      return participants.value.find((candidate) => candidate.accountId === participant.accountId)
    }
    function recordVolumeEvent(action: QaVolumeEvent['action'], participant: VoiceVolumeParticipant, volume: number): void {
      if (!hooks.__qaVolumeEvents) hooks.__qaVolumeEvents = []
      hooks.__qaVolumeEvents.push({ action, sessionId: participant.id, volume })
    }
    const stopPointer = (event: PointerEvent) => event.stopPropagation()
    return () => h('div', { class: 'app-frame' }, h('div', { class: 'gc-shell' }, [
      h('aside', { class: 'sidebar' }, h('div', { class: 'nav-drawer' }, [
        h('button', { 'data-testid': 'sidebar-control', onPointerdown: stopPointer }, 'Каналы'),
      ])),
      h('main', { class: 'main', onPointerdown: stopPointer }, [
        h('header', { class: 'main-header' }, [
          h('span', {}, 'Канал №1'),
          h('button', { 'data-testid': 'header-control' }, 'Настройки канала'),
        ]),
        h('div', { 'data-testid': 'voice-stage', style: 'flex:1;min-height:300px;' }, 'Голосовой канал'),
      ]),
      h(WorkspaceMembersPanel, {
        activeVoiceChannel: activeChannel.value, selectedVoiceChannel: selectedChannel.value, participants: participants.value,
        presenceResolver: (_id, fallback) => fallback, role: 'ADMINISTRATOR', accountID: accountID.value,
        selfMicrophoneMuted: false, selfMicrophoneUnavailable: false, selfName: 'Вы', open: true, modal,
        onSetVolume: (participant: VoiceVolumeParticipant, volume: number) => {
          const current = currentRow(participant)
          if (current) {
            if (volume > 0) lastNonZero.set(participant.accountId ?? '', volume)
            current.volume = volume
          }
          recordVolumeEvent('set', participant, volume)
        },
        onRestoreVolume: (participant: VoiceVolumeParticipant) => {
          const current = currentRow(participant)
          const volume = lastNonZero.get(participant.accountId ?? '') ?? 100
          if (current) current.volume = volume
          recordVolumeEvent('restore', participant, volume)
        },
        onResetVolume: (participant: VoiceVolumeParticipant) => {
          const current = currentRow(participant)
          if (current) {
            current.volume = 100
            lastNonZero.set(participant.accountId ?? '', 100)
          }
          recordVolumeEvent('reset', participant, 100)
        },
      }),
    ]))
  },
})).use(createPinia()).mount('#app')