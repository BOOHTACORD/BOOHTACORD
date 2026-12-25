import { createApp, computed, defineComponent, h, ref } from 'vue'
import ChannelTopologyActions from '../../src/channel/member_topology/ChannelTopologyActions.vue'
import { buildVoiceNavigationPresence } from '../../src/channel/voice_navigation_presence'
import type { ChannelTopology } from '../../src/channel/topology_client'
import WorkspaceMain from '../../src/workspace/WorkspaceMain.vue'
import WorkspaceMembersPanel from '../../src/workspace/WorkspaceMembersPanel.vue'
import { useWorkspaceDrawers } from '../../src/workspace/useWorkspaceDrawers'
import { createParticipantSurfaceBoundary } from '../../src/workspace/participant_surface_boundary'
import { isParticipantSurfaceMounted } from '../../src/workspace/participant_surface_bridge'
import type { VoiceVolumeParticipant } from '../../src/voice/voice_volume_controls'
import { accountID, activePanel, applyVolume, cards, channel, connection, dmEvents, participants, parityPinia, profile, role, selectedDirectMessage } from './parity_state'
import '../../src/style.css'

// The parity fixture mounts all four accepted participant surfaces — the voice tree, the members
// list, the participant card and the viewer strip — around one QA world and the very production
// shared surface boundary, wired exactly like the WorkspaceApp root: the real useWorkspaceDrawers
// drawer chain, the real createParticipantSurfaceBoundary admission bridge every tree, card and
// viewer entry travels through, the persistent panel gated by the real mount predicate and the
// root's computed shell bindings. The fixture plays the composition-root role only; the fake
// connection stays the external boundary and no boundary, menu, resolver or owner logic is
// duplicated here.
const topology = computed<ChannelTopology>(() => ({ revision: 1, categories: [{ id: 'qa-cat', name: 'Общение', position: 0, channels: [channel.value, { id: 'qa-text', name: 'Текст', kind: 'TEXT', position: 1, admissionClosed: false }] }] }))
const permissions = Object.fromEntries(['category.create', 'category.delete', 'channel.text.create', 'channel.text.delete', 'channel.voice.create', 'channel.voice.delete'].map((key) => [key, false]))

createApp(defineComponent({
  setup() {
    const { navOpen, membersOpen, modalDrawer, closeDrawers, rememberDrawerHandoff, restoreDrawerHandoff, toggleMembers, toggleNavigation } = useWorkspaceDrawers(activePanel)
    const workspaceMain = ref<InstanceType<typeof WorkspaceMain> | null>(null)
    const membersPanel = ref<InstanceType<typeof WorkspaceMembersPanel> | null>(null)
    const overlayPanel = ref<InstanceType<typeof WorkspaceMembersPanel> | null>(null)
    // The root's very admission boundary: the persistent-mount predicate, the single temporary
    // presentation and the bridge every entry travels through.
    const { surfaceBridge, surfaceOverlayActive } = createParticipantSurfaceBoundary({
      membersOpen, navOpen, toggleMembers, rememberDrawerHandoff,
      selectedDirectMessage, activePanel, voiceConnection: connection, profile, membersPanel, overlayPanel,
    })
    // The real presence builder consumes the very same live roster the tree renders.
    const voicePresence = computed(() => buildVoiceNavigationPresence(channel.value.id, { account_id: 'qa-self', display_name: 'Вы' }, connection))
    // The root's computed bindings, not hardcoded copies: the stage width follows the selection
    // and the panel mounts exactly while the surface is mounted.
    const voiceStageWide = computed(() => channel.value.kind === 'VOICE' && !selectedDirectMessage.value && activePanel.value === 'none')
    const participantSurfaceMounted = computed(() => isParticipantSurfaceMounted(selectedDirectMessage.value, activePanel.value))
    // One object feeds the persistent panel element and the temporary overlay, so both
    // presentations of the same surface can never drift.
    const panelBindings = computed(() => ({
      open: membersOpen.value,
      activeVoiceChannel: connection.state === 'LEAVING' ? null : channel.value,
      selectedVoiceChannel: channel.value.kind === 'VOICE' ? channel.value : null,
      participants, screenSources: cards,
      presenceResolver: (_id: string, fallback: unknown) => fallback,
      role: role.value, accountID: accountID.value,
      selfMicrophoneMuted: false, selfMicrophoneUnavailable: false, selfDeafened: false, selfName: 'Вы',
      modal: modalDrawer.value === 'members',
      watchOwnerReady: () => workspaceMain.value?.canWatchScreen() ?? false,
      onMemberCount: () => {},
      onOpenDM: (userID: string) => { dmEvents.push({ userID }) },
      onSetVolume: (participant: VoiceVolumeParticipant, volume: number) => applyVolume('set', participant, volume),
      onRestoreVolume: (participant: VoiceVolumeParticipant) => applyVolume('restore', participant, 100),
      onResetVolume: (participant: VoiceVolumeParticipant) => applyVolume('reset', participant, 100),
      onWatchScreen: (sourceID: string) => { workspaceMain.value?.watchScreen(sourceID) },
      onParticipantSurfaceClosed: restoreDrawerHandoff,
    }))
    const stopPointer = (event: PointerEvent) => event.stopPropagation()
    return () => h('div', { class: 'app-frame' }, h('div', {
      class: ['gc-shell', {
        'voice-stage-wide': voiceStageWide.value,
        'members-collapsed': membersOpen.value && !voiceStageWide.value && activePanel.value === 'none',
        'surface-stage': surfaceOverlayActive.value,
      }], 'data-testid': 'app-shell',
    }, [
      h('aside', { id: 'nav-sidebar', class: ['sidebar', { 'is-open': navOpen.value }], 'aria-label': 'Навигация гильдии', 'data-testid': 'nav-sidebar' },
        h('div', { class: 'nav-drawer', tabindex: -1 }, h(ChannelTopologyActions, {
          accountId: 'qa-self', activeVoiceChannelId: channel.value.id, selectedChannelId: channel.value.id,
          topology: topology.value, permissions, voicePresence: voicePresence.value,
          onSelect: () => {}, onParticipantMenu: surfaceBridge.treeParticipantMenu, onParticipantProfile: surfaceBridge.treeParticipantProfile, onChanged: () => {},
        }))),
      h('main', { id: 'main-region', class: 'main', 'data-testid': 'main-region' }, h(WorkspaceMain, {
        ref: workspaceMain, accountId: accountID.value, activeVoiceChannel: channel.value, panel: 'none', channel: channel.value,
        directMessage: null, joinVoice: async () => {}, leaveVoice: async () => {}, activationMode: 'VAD', startScreen: () => {},
        selectedScreenProfile: 'P1080_30', navOpen: navOpen.value, membersOpen: membersOpen.value, showMembers: true, selfDisplayName: 'Вы',
        voiceConnection: connection, voiceRoster: null, voiceRosterError: null,
        onOpenParticipantMenu: surfaceBridge.cardParticipantMenu, onOpenParticipantProfile: surfaceBridge.cardParticipantProfile,
        onToggleNav: toggleNavigation, onToggleMembers: toggleMembers,
      })),
      participantSurfaceMounted.value ? h(WorkspaceMembersPanel, { ref: membersPanel, ...panelBindings.value }) : null,
      surfaceOverlayActive.value ? h(WorkspaceMembersPanel, { ref: overlayPanel, ...panelBindings.value }) : null,
      navOpen.value || membersOpen.value ? h('button', { class: 'drawer-scrim', type: 'button', 'aria-label': 'Закрыть навигацию и участников', onClick: () => { closeDrawers(); activePanel.value = 'none' } }) : null,
      // Fixed to the far corner above the scrim z-order so the open menu never covers it and an
      // outside tap lands here, never on the scrim.
      h('button', { 'data-testid': 'outside-control', style: 'position:fixed;right:16px;bottom:16px;z-index:40;', onPointerdown: stopPointer }, 'Внешний элемент'),
    ]))
  },
})).use(parityPinia).mount('#app')