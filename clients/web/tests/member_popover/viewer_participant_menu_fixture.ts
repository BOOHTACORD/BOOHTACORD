import { createApp, computed, defineComponent, h, ref } from 'vue'
import WorkspaceMain from '../../src/workspace/WorkspaceMain.vue'
import WorkspaceMembersPanel from '../../src/workspace/WorkspaceMembersPanel.vue'
import { useWorkspaceDrawers } from '../../src/workspace/useWorkspaceDrawers'
import { useMemberHeaderExpanded } from '../../src/workspace/member_header_expanded'
import { createParticipantSurfaceBoundary } from '../../src/workspace/participant_surface_boundary'
import type { VoiceVolumeParticipant } from '../../src/voice/voice_volume_controls'
import { accountID, activePanel, applyVolume, cards, channel, connection, dmEvents, participants, profile, role, selectedDirectMessage, viewerPinia } from './viewer_participant_state'
import '../../src/style.css'

// Mounted viewer+panel fixture on the real production chain (issue #963 U09 B, Web packet 8 drawer
// follow-up): the real viewer chain (WorkspaceMain -> ConversationPane -> ScreenViewer ->
// ScreenViewerParticipantStrip) beside the real members panel, wired exactly like the WorkspaceApp
// root — the real useWorkspaceDrawers drawer chain (real scrim, real inert focus ownership, real
// hand-off record), the real createParticipantSurfaceBoundary admission bridge the root's
// WorkspaceMain emits bind to, and the root's computed shell bindings. The fake connection stays
// the external boundary; no drawer state is copied into the fixture, no entry is handed to the
// panel directly and no focus result is hardcoded.
createApp(defineComponent({
  setup() {
    const { navOpen, membersOpen, modalDrawer, closeDrawers, rememberDrawerHandoff, restoreDrawerHandoff, toggleMembers, toggleNavigation } = useWorkspaceDrawers(activePanel)
    const workspaceMain = ref<InstanceType<typeof WorkspaceMain> | null>(null)
    const membersPanel = ref<InstanceType<typeof WorkspaceMembersPanel> | null>(null)
    const overlayPanel = ref<InstanceType<typeof WorkspaceMembersPanel> | null>(null)
    // The root's very admission boundary: the persistent-mount predicate, the single temporary
    // presentation and the card bridge every participant entry of the view travels through.
    const { surfaceBridge, surfaceOverlayActive } = createParticipantSurfaceBoundary({
      membersOpen, navOpen, toggleMembers, rememberDrawerHandoff,
      selectedDirectMessage, activePanel, voiceConnection: connection, profile, membersPanel, overlayPanel,
    })
    // The root's computed bindings, not hardcoded copies: voice-stage-wide follows the selection,
    // the shell classes follow the view state and the members column follows the drawer session.
    const voiceStageWide = computed(() => channel.value.kind === 'VOICE' && !selectedDirectMessage.value && activePanel.value === 'none')
    const memberHeaderExpandedState = useMemberHeaderExpanded(voiceStageWide, membersOpen, closeDrawers)
    // The root's persistent-mount bindings: one object feeds the persistent panel element and the
    // temporary overlay, so both presentations of the same surface can never drift.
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
    return () => h('div', { class: 'app-frame' }, h('div', {
      class: ['gc-shell', {
        'no-aside': (activePanel.value === 'search' && voiceStageWide.value) || (activePanel.value !== 'search' && (voiceStageWide.value || selectedDirectMessage.value || activePanel.value !== 'none')),
        'voice-stage-wide': voiceStageWide.value,
        'members-collapsed': membersOpen.value && !voiceStageWide.value && !selectedDirectMessage.value && activePanel.value === 'none',
        'surface-stage': surfaceOverlayActive.value,
      }], 'data-testid': 'app-shell',
    }, [
      h('aside', { id: 'nav-sidebar', class: ['sidebar', { 'is-open': navOpen.value }], role: modalDrawer.value === 'nav' ? 'dialog' : undefined, 'aria-modal': modalDrawer.value === 'nav' ? 'true' : undefined, 'aria-label': 'Навигация гильдии', 'data-testid': 'nav-sidebar' }),
      h('main', { id: 'main-region', class: 'main', 'data-testid': 'main-region' }, h(WorkspaceMain, {
        ref: workspaceMain, accountId: accountID.value, activeVoiceChannel: channel.value, panel: 'none', channel: channel.value,
        directMessage: selectedDirectMessage.value, joinVoice: async () => {}, leaveVoice: async () => {}, activationMode: 'VAD', startScreen: () => {},
        selectedScreenProfile: 'P1080_30', navOpen: navOpen.value, membersOpen: memberHeaderExpandedState.value, showMembers: true, selfDisplayName: 'Вы',
        voiceConnection: connection, voiceRoster: null, voiceRosterError: null,
        onOpenParticipantMenu: surfaceBridge.cardParticipantMenu, onOpenParticipantProfile: surfaceBridge.cardParticipantProfile,
        onToggleNav: toggleNavigation, onToggleMembers: toggleMembers,
      })),
      !selectedDirectMessage.value && activePanel.value === 'none' ? h(WorkspaceMembersPanel, { ref: membersPanel, ...panelBindings.value }) : null,
      surfaceOverlayActive.value ? h(WorkspaceMembersPanel, { ref: overlayPanel, ...panelBindings.value }) : null,
      navOpen.value || membersOpen.value || activePanel.value === 'search'
        ? h('button', { class: 'drawer-scrim', type: 'button', 'aria-label': 'Закрыть навигацию и участников', onClick: () => { closeDrawers(); activePanel.value = 'none' } }) : null,
    ]))
  },
})).use(viewerPinia).mount('#app')