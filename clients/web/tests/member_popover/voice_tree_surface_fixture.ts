import { createApp, computed, defineComponent, h, ref, type Ref } from 'vue'
import { createPinia } from 'pinia'
import ChannelTopologyActions from '../../src/channel/member_topology/ChannelTopologyActions.vue'
import { buildVoiceNavigationPresence } from '../../src/channel/voice_navigation_presence'
import type { ChannelTopology } from '../../src/channel/topology_client'
import WorkspaceMembersPanel from '../../src/workspace/WorkspaceMembersPanel.vue'
import { useWorkspaceDrawers } from '../../src/workspace/useWorkspaceDrawers'
import { createParticipantSurfaceBridge, isParticipantSurfaceMounted } from '../../src/workspace/participant_surface_bridge'
import { createSurfaceOverlay } from '../../src/workspace/participant_surface_overlay'
import type { VoiceVolumeParticipant } from '../../src/voice/voice_volume_controls'
import { accountID, activePanel, applyVolume, cards, channel, createQaConnection, dmEvents, participants, profileDraft, registerTreeSurfaceHooks, role, selected, selectedDirectMessage, takeRevealGate, voiceState } from './voice_tree_surface_support'
import '../../src/style.css'

/** The production root's panel bindings, mirrored by the fixture: one object feeds both the
 * persistent panel element and the temporary overlay, so the two presentations of the very same
 * surface can never drift. Every value reads the fixture's real QA sources — no copied state. */
function surfacePanelBindings(deps: { membersOpen: Ref<boolean>; modalDrawer: { readonly value: string | null }; restoreDrawerHandoff: (opener: HTMLElement | null) => void }) {
  return computed(() => ({
    open: deps.membersOpen.value,
    activeVoiceChannel: voiceState.value === 'LEAVING' ? null : channel.value,
    selectedVoiceChannel: selected.value.kind === 'VOICE' ? selected.value : null,
    participants, screenSources: cards,
    presenceResolver: (_id: string, fallback: unknown) => fallback,
    role: role.value, accountID: accountID.value,
    selfMicrophoneMuted: false, selfMicrophoneUnavailable: false, selfName: 'Вы',
    modal: deps.modalDrawer.value === 'members',
    // The root's real readiness edge, mirrored honestly: this fixture's world mounts no
    // WorkspaceMain, so the root's `workspaceMain.value?.canWatchScreen() ?? false` resolves to
    // no live screen viewer owner — watch-screen is unavailable here, exactly as in the root.
    watchOwnerReady: () => false,
    onOpenDM: (userID: string) => { dmEvents.push({ type: 'dm', userID }) },
    onSetVolume: (participant: VoiceVolumeParticipant, volume: number) => applyVolume('set', participant, volume),
    onRestoreVolume: (participant: VoiceVolumeParticipant) => applyVolume('restore', participant, 100),
    onResetVolume: (participant: VoiceVolumeParticipant) => applyVolume('reset', participant, 100),
    onMemberCount: () => {}, onWatchScreen: () => {},
    onParticipantSurfaceClosed: deps.restoreDrawerHandoff,
  }))
}

// Mounted-surface fixture (issue #963 U09 B follow-up, packet 6 views): mirrors the production
// root — the real drawer chain, the real tree, the persistent panel gated by the real production
// mount predicate, the real temporary-overlay leaf, the real scrim, the root's computed shell
// bindings and the view stand-ins whose state must survive a surface session. The tree entries run
// through the very production bridge (createParticipantSurfaceBridge) — no duplicated hand-off
// logic and no hand-rolled refusal events; availability, mount, overlay and focus come from the
// real composables under test, never from copied state. The optional settle seam only holds the
// drawer-switch window so a test can move the world mid-reveal; every decision stays the bridge's.
const topology = computed<ChannelTopology>(() => ({ revision: 1, categories: [{ id: 'qa-cat', name: 'Общение', position: 0, channels: [channel.value, { id: 'qa-text', name: 'Текст', kind: 'TEXT', position: 1, admissionClosed: false }] }] }))
const permissions = Object.fromEntries(['category.create', 'category.delete', 'channel.text.create', 'channel.text.delete', 'channel.voice.create', 'channel.voice.delete'].map((key) => [key, false]))
createApp(defineComponent({
  setup() {
    const { navOpen, membersOpen, modalDrawer, closeDrawers, closeDrawersForNavigation, rememberDrawerHandoff, restoreDrawerHandoff, toggleMembers, toggleNavigation } = useWorkspaceDrawers(activePanel)
    registerTreeSurfaceHooks(closeDrawersForNavigation, toggleNavigation)
    const membersPanel = ref<InstanceType<typeof WorkspaceMembersPanel> | null>(null)
    const overlayPanel = ref<InstanceType<typeof WorkspaceMembersPanel> | null>(null)
    const connection = createQaConnection()
    const voicePresence = computed(() => buildVoiceNavigationPresence(channel.value.id, { account_id: 'qa-self', display_name: 'Вы' }, connection))
    // The root's computed bindings, not hardcoded copies: voiceStageWide follows the selection, the
    // shell classes follow the view state and the panel mounts exactly while the surface is mounted.
    const voiceStageWide = computed(() => selected.value.kind === 'VOICE' && !selectedDirectMessage.value && activePanel.value === 'none')
    // The very production predicates the root computes for the bridge and the temporary overlay.
    const participantSurfaceMounted = computed(() => isParticipantSurfaceMounted(selectedDirectMessage.value, activePanel.value))
    const surfaceOverlay = createSurfaceOverlay(participantSurfaceMounted, membersOpen)
    const surfacePanel = surfacePanelBindings({ membersOpen, modalDrawer, restoreDrawerHandoff })
    // The root's world bindings, read from the very same sources: the actor the panel presents, the
    // connection's active room endpoint and its phase — never copies held by the fixture.
    const surfaceBridge = createParticipantSurfaceBridge({
      membersOpen, navOpen, toggleMembers, rememberDrawerHandoff,
      panel: () => membersPanel.value ?? overlayPanel.value,
      roster: () => participants,
      surfaceMounted: () => participantSurfaceMounted.value || surfaceOverlay.active.value,
      requestSurface: surfaceOverlay.request,
      actor: () => accountID.value ?? null,
      activeRoom: () => connection.active?.channelId ?? null,
      phase: () => connection.state,
      settle: async () => { const gate = takeRevealGate(); if (gate) await gate },
    })
    return () => h('div', { class: 'app-frame' }, h('div', {
      class: ['gc-shell', {
        'no-aside': (activePanel.value === 'search' && voiceStageWide.value) || (activePanel.value !== 'search' && (voiceStageWide.value || selectedDirectMessage.value || activePanel.value !== 'none')),
        'search-active': activePanel.value === 'search',
        'voice-stage-wide': voiceStageWide.value,
        'members-collapsed': membersOpen.value && !voiceStageWide.value && !selectedDirectMessage.value && activePanel.value === 'none',
        'surface-stage': surfaceOverlay.active.value,
      }], 'data-testid': 'app-shell',
    }, [
      h('aside', { id: 'nav-sidebar', class: ['sidebar', { 'is-open': navOpen.value }], role: modalDrawer.value === 'nav' ? 'dialog' : undefined, 'aria-modal': modalDrawer.value === 'nav' ? 'true' : undefined, 'aria-label': 'Навигация гильдии', 'data-testid': 'nav-sidebar' },
        h('div', { class: 'nav-drawer', tabindex: -1 }, h(ChannelTopologyActions, {
          accountId: 'qa-self', activeVoiceChannelId: channel.value.id, selectedChannelId: selected.value.id,
          topology: topology.value, permissions, voicePresence: voicePresence.value,
          onSelect: () => { closeDrawersForNavigation() }, onParticipantMenu: surfaceBridge.treeParticipantMenu, onParticipantProfile: surfaceBridge.treeParticipantProfile, onChanged: () => {},
        }))),
      h('main', { id: 'main-region', class: 'main', 'data-testid': 'main-region' }, [
        selectedDirectMessage.value ? h('div', { 'data-testid': 'dm-stand-in' }, 'Диалог') : null,
        activePanel.value === 'profile' ? h('div', { 'data-testid': 'profile-panel-stand-in' }, h('input', { 'data-testid': 'profile-draft', value: profileDraft.value, onInput: (event: Event) => { profileDraft.value = (event.target as HTMLInputElement).value } })) : null,
        activePanel.value === 'admin' ? h('div', { 'data-testid': 'admin-panel-stand-in' }, 'Панель') : null,
      ]),
      participantSurfaceMounted.value ? h(WorkspaceMembersPanel, { ref: membersPanel, ...surfacePanel.value }) : null,
      activePanel.value === 'search' ? h('aside', { id: 'search-aside-panel', class: ['members', 'search-aside', 'is-open'], 'aria-label': 'Поиск сообщений', 'data-testid': 'search-aside-panel' }, h('input', { 'data-testid': 'search-query', 'aria-label': 'Поисковый запрос' })) : null,
      surfaceOverlay.active.value ? h(WorkspaceMembersPanel, { ref: overlayPanel, ...surfacePanel.value }) : null,
      navOpen.value || membersOpen.value || activePanel.value === 'search'
        ? h('button', { class: 'drawer-scrim', type: 'button', 'aria-label': 'Закрыть навигацию и участников', onClick: () => { closeDrawers(); activePanel.value = 'none' } }) : null,
    ]))
  },
})).use(createPinia()).mount('#app')