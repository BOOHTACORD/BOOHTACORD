import { createApp, computed, defineComponent, h, nextTick, ref } from 'vue'
import { createPinia } from 'pinia'
import ChannelTopologyActions from '../../src/channel/member_topology/ChannelTopologyActions.vue'
import { buildVoiceNavigationPresence } from '../../src/channel/voice_navigation_presence'
import type { ChannelTopology, TopologyChannel } from '../../src/channel/topology_client'
import WorkspaceMain from '../../src/workspace/WorkspaceMain.vue'
import WorkspaceMembersPanel from '../../src/workspace/WorkspaceMembersPanel.vue'
import { useWorkspaceDrawers } from '../../src/workspace/useWorkspaceDrawers'
import type { ParticipantMenuAnchor } from '../../src/workspace/participant_menu/menu_surface'
import type { VoiceVolumeParticipant } from '../../src/voice/voice_volume_controls'
import type { VoiceRoomRoster } from '../../src/voice/voice_roster_client'
import { accountID, applyVolume, cards, channel, createQaConnection, dmEvents, participants, registerTreeDrawerHooks, role, selected, treeEvents } from './voice_tree_drawer_support'
import '../../src/style.css'

// Mounted real-drawer-chain fixture (issue #963 packet 6 review): the nav drawer, the members
// drawer, the scrim and the inert focus ownership come from the real useWorkspaceDrawers
// composable — the very toggleMembers the app root calls, with useWorkspaceDrawerFocus
// transferring inert focus ownership on the nav→members switch. The fixture plays the root's
// tree bridge over the real tree, the real panel and the real card chain; no drawer state is
// copied into the fixture and no focus result is hardcoded.
const topology = computed<ChannelTopology>(() => ({ revision: 1, categories: [{ id: 'qa-cat', name: 'Общение', position: 0, channels: [channel.value, { id: 'qa-voice-3', name: 'Канал №3', kind: 'VOICE', position: 1, admissionClosed: false }, { id: 'qa-text', name: 'Текст', kind: 'TEXT', position: 2, admissionClosed: false }]}] }))
const permissions = Object.fromEntries(['category.create', 'category.delete', 'channel.text.create', 'channel.text.delete', 'channel.voice.create', 'channel.voice.delete'].map((key) => [key, false]))
// A non-active voice room keeps the compact roster preview: no tree entries may appear there. The
// preview room id stays distinct from every switch target so a room change never duplicates a node.
const rosters: VoiceRoomRoster[] = [{ channelId: 'qa-voice-3', revision: 1, participants: [{ accountId: 'qa-away', displayName: 'покойный', screenSharing: false, microphoneMuted: false, deafened: false }] }]
registerTreeDrawerHooks()
createApp(defineComponent({
  setup() {
    const activePanel = ref('none')
    const { navOpen, membersOpen, modalDrawer, closeDrawers, closeDrawersForNavigation, rememberDrawerHandoff, restoreDrawerHandoff, toggleMembers, toggleNavigation } = useWorkspaceDrawers(activePanel)
    const workspaceMain = ref<InstanceType<typeof WorkspaceMain> | null>(null)
    const membersPanel = ref<InstanceType<typeof WorkspaceMembersPanel> | null>(null)
    const connection = createQaConnection()
    // The real presence builder consumes the very same live roster the panel renders.
    const voicePresence = computed(() => buildVoiceNavigationPresence(channel.value.id, { account_id: 'qa-self', display_name: 'Вы' }, connection))
    // The root's reveal-then-hand-off bridge on the composable's real toggleMembers: the tree entry
    // remembers its originating trigger for the drawer focus owner BEFORE the nav→members switch,
    // and the surface opens only after the drawer focus owner's switch tick has settled — exactly
    // the production root bridge, so the sync can never dismiss or steal the surface's first action.
    async function revealMembersSurface(): Promise<void> { if (!membersOpen.value) { toggleMembers(); await nextTick(); await nextTick() } }
    function liveTreeParticipant(account: string): VoiceVolumeParticipant | null { return participants.find((candidate) => candidate.accountId === account) ?? null }
    function treeParticipantMenu(account: string, anchor: ParticipantMenuAnchor): void {
      const participant = liveTreeParticipant(account)
      if (!participant) { treeEvents.push({ kind: 'menu-refused', value: account }); return }
      rememberDrawerHandoff(anchor.initiator)
      void revealMembersSurface().then(() => membersPanel.value?.openParticipantMenuFromAnchor(participant, anchor))
    }
    function treeParticipantProfile(account: string, initiator: HTMLElement): void {
      if (!liveTreeParticipant(account)) { treeEvents.push({ kind: 'profile-refused', value: account }); return }
      rememberDrawerHandoff(initiator)
      void revealMembersSurface().then(() => membersPanel.value?.openVoiceProfileFromCard(account, initiator))
    }
    // The card bridge plays the fixed root: the card entries remember their originating trigger
    // before the switch, exactly like the tree entries above.
    const cardMenu = (participant: VoiceVolumeParticipant, anchor: ParticipantMenuAnchor): void => { rememberDrawerHandoff(anchor.initiator); void revealMembersSurface().then(() => membersPanel.value?.openParticipantMenuFromAnchor(participant, anchor)) }
    const cardProfile = (account: string, initiator: HTMLElement | null): void => { rememberDrawerHandoff(initiator); void revealMembersSurface().then(() => membersPanel.value?.openVoiceProfileFromCard(account, initiator)) }
    // The shell classes mirror the real root's bindings: voice-stage-wide follows the selected
    // channel's kind (the scrim — and therefore modal drawer ownership — only exists with it at
    // >=1280), members-collapsed follows the open members drawer outside the wide voice stage.
    return () => h('div', { class: 'app-frame' }, h('div', { class: ['gc-shell', { 'voice-stage-wide': selected.value.kind === 'VOICE', 'members-collapsed': membersOpen.value && selected.value.kind !== 'VOICE' }], 'data-testid': 'app-shell' }, [
      h('aside', { id: 'nav-sidebar', class: ['sidebar', { 'is-open': navOpen.value }], role: modalDrawer.value === 'nav' ? 'dialog' : undefined, 'aria-modal': modalDrawer.value === 'nav' ? 'true' : undefined, 'aria-label': 'Навигация гильдии', 'data-testid': 'nav-sidebar' },
        h('div', { class: 'nav-drawer', tabindex: -1 }, h(ChannelTopologyActions, {
          accountId: 'qa-self', activeVoiceChannelId: channel.value.id, selectedChannelId: selected.value.id,
          topology: topology.value, permissions, voicePresence: voicePresence.value, voiceRosters: rosters,
          onSelect: (selected: TopologyChannel) => { treeEvents.push({ kind: 'select', value: selected.id }); closeDrawersForNavigation() },
          onParticipantMenu: treeParticipantMenu, onParticipantProfile: treeParticipantProfile, onChanged: () => {},
        }))),
      h('main', { id: 'main-region', class: 'main', 'data-testid': 'main-region' }, h(WorkspaceMain, {
        ref: workspaceMain, accountId: accountID.value, activeVoiceChannel: channel.value, panel: 'none', channel: channel.value,
        directMessage: null, joinVoice: async () => {}, leaveVoice: async () => {}, activationMode: 'VAD', startScreen: () => {},
        selectedScreenProfile: 'P1080_30', navOpen: navOpen.value, membersOpen: membersOpen.value, showMembers: true, selfDisplayName: 'Вы',
        voiceConnection: connection, voiceRoster: null, voiceRosterError: null,
        onOpenParticipantMenu: cardMenu, onOpenParticipantProfile: cardProfile, onToggleNav: toggleNavigation, onToggleMembers: toggleMembers,
      })),
      h(WorkspaceMembersPanel, {
        ref: membersPanel, activeVoiceChannel: channel.value, selectedVoiceChannel: selected.value, participants, screenSources: cards,
        presenceResolver: (_id: string, fallback: unknown) => fallback, role: role.value, accountID: accountID.value,
        selfMicrophoneMuted: false, selfMicrophoneUnavailable: false, selfName: 'Вы', open: membersOpen.value, modal: modalDrawer.value === 'members',
        onOpenDM: (userID: string) => { dmEvents.push({ type: 'dm', userID }) },
        onSetVolume: (participant: VoiceVolumeParticipant, volume: number) => applyVolume('set', participant, volume),
        onRestoreVolume: (participant: VoiceVolumeParticipant) => applyVolume('restore', participant, 100),
        onResetVolume: (participant: VoiceVolumeParticipant) => applyVolume('reset', participant, 100),
        onMemberCount: () => {}, onWatchScreen: (sourceID: string) => { workspaceMain.value?.watchScreen(sourceID) },
        onParticipantSurfaceClosed: restoreDrawerHandoff,
      }),
      navOpen.value || membersOpen.value ? h('button', { class: 'drawer-scrim', type: 'button', 'aria-label': 'Закрыть навигацию и участников', onClick: () => { closeDrawers(); activePanel.value = 'none' } }) : null,
      // Fixed to the far corner above the scrim z-order so the open menu never covers it and an
      // outside tap lands here, never on the scrim (which would also close the drawer session).
      h('button', { 'data-testid': 'outside-control', style: 'position:fixed;right:16px;bottom:16px;z-index:40;', onPointerdown: (event: PointerEvent) => event.stopPropagation() }, 'Внешний элемент'),
    ]))
  },
})).use(createPinia()).mount('#app')