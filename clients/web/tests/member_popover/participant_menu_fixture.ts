import { createApp, defineComponent, h, reactive, ref, watch } from 'vue'
import ParticipantMenu from '../../src/workspace/participant_menu/ParticipantMenu.vue'
import type { ParticipantMenuAnchor } from '../../src/workspace/participant_menu/menu_surface'
import { useMemberKickCommand } from '../../src/workspace/member_popover_kick'
import type { ParticipantActionAuthority } from '../../src/workspace/participant_actions/types'
import '../../src/style.css'

export interface QaMenuEvent { type: string; detail?: Record<string, unknown> }
interface QaMenuHooks { __qaMenu?: { authority: ParticipantActionAuthority; events: QaMenuEvent[]; volume: () => number } }

if (new URLSearchParams(location.search).get('scale') === '200') document.documentElement.style.fontSize = '200%'

function openingAuthority(): ParticipantActionAuthority {
  const token = { id: 'qa-session-1', accountId: 'qa-target', scope: 1, source: 2 }
  return {
    actor: { accountId: 'qa-self', role: 'ADMINISTRATOR' },
    target: { self: false, accountID: 'qa-target', userID: 'qa-user-1', sessionID: 'qa-session-1' },
    room: { activeChannelID: 'qa-voice-1', targetChannelID: 'qa-voice-1', targetInActiveRoom: true },
    voice: { captured: { ...token }, current: { ...token } },
    screens: [{ id: 'qa-stream-1', accountId: 'qa-target' }],
    kickPending: false,
  }
}

createApp(defineComponent({
  setup() {
    // The fixture plays the composition-root role: it owns the live authority, the local volume
    // application and the existing kick confirmation owner, records every emitted menu command and
    // renders the owner's own pending/status/failure state scoped beside the row.
    const authority = reactive(openingAuthority())
    const volume = ref(100)
    const events: QaMenuEvent[] = []
    const lastNonZero = new Map<string, number>()
    const menu = ref<{ open: (anchor: ParticipantMenuAnchor) => void } | null>(null)
    const row = ref<HTMLElement | null>(null)
    const kickTarget = ref<{ accountID: string } | null>(null)
    const kickStatus = ref<string | null>(null)
    const kick = useMemberKickCommand({
      memberID: () => kickTarget.value?.accountID ?? '',
      context: () => ({ account: authority.actor.accountId ?? undefined, channel: authority.room.activeChannelID, session: authority.target.sessionID }),
      visible: () => true, status: kickStatus, panel: row, action: ref(null), retry: ref(null), check: ref(null), modal: () => false,
    })
    watch(kick.pending, (value) => { authority.kickPending = value })
    ;(window as unknown as QaMenuHooks).__qaMenu = { authority, events, volume: () => volume.value }

    function applyVolume(next: number): void { volume.value = next; if (next > 0) lastNonZero.set('qa-target', next) }
    function open(anchor: ParticipantMenuAnchor): void { menu.value?.open(anchor) }
    function record(type: string, detail?: Record<string, unknown>): void { events.push({ type, detail }) }
    const onContextmenu = (event: MouseEvent) => {
      event.preventDefault()
      open({ x: event.clientX, y: event.clientY, anchorRect: null, initiator: row.value })
    }
    const onRowKeydown = (event: KeyboardEvent) => {
      if (event.key === 'F10' && event.shiftKey && row.value) {
        event.preventDefault()
        open({ x: 0, y: 0, anchorRect: row.value.getBoundingClientRect(), initiator: row.value })
      }
    }
    const onTrigger = (event: MouseEvent) => {
      const trigger = event.currentTarget as HTMLElement
      event.stopPropagation()
      open({ x: 0, y: 0, anchorRect: trigger.getBoundingClientRect(), initiator: trigger })
    }
    return () => h('div', { class: 'qa-frame', style: 'padding:24px;font-family:sans-serif;color:#E6E8EE;' }, [
      h('div', {
        class: 'qa-row', ref: row, tabindex: 0, 'data-testid': 'member-row', style: 'display:flex;gap:8px;align-items:center;width:220px;padding:8px;border:1px solid #444;',
        onContextmenu, onKeydown: onRowKeydown, onClick: () => record('row-click'),
      }, [
        h('span', {}, 'owner'),
        h('button', { 'data-testid': 'member-menu-trigger', 'aria-label': 'Действия участника owner', onClick: onTrigger }, '⋯'),
      ]),
      h(ParticipantMenu, {
        ref: menu, authority: () => authority, participantName: 'owner', volume: volume.value,
        onOpenProfile: (target: Record<string, unknown>) => record('open-profile', target),
        onOpenDm: (userID: string) => record('open-dm', { userID }),
        onWatchScreen: (sourceIDs: string[]) => record('watch-screen', { sourceIDs }),
        onSetVolume: (percent: number) => { record('set-volume', { percent }); applyVolume(percent) },
        onRestoreVolume: () => { record('restore-volume'); applyVolume(lastNonZero.get('qa-target') ?? 100) },
        onResetVolume: () => { record('reset-volume'); applyVolume(100) },
        onKickVoice: (target: { accountID: string }) => { kickTarget.value = target; void kick.run() },
      }),
      // Fixed to the far corner so the open menu (anchored beside the row) never covers it:
      // an outside click/tap must land on this control, not on the floating surface.
      h('button', { 'data-testid': 'outside-control', style: 'position:fixed;right:16px;bottom:16px;' }, 'Внешний элемент'),
      kick.pending.value ? h('p', { 'data-testid': 'kick-pending', role: 'status' }, 'Отключаем участника…') : null,
      kickStatus.value ? h('p', { 'data-testid': 'kick-status', role: 'status' }, kickStatus.value) : null,
      kick.failure.value ? h('p', { 'data-testid': 'kick-failure', role: 'alert' }, kick.failure.value.message) : null,
    ])
  },
})).mount('#app')