<script setup lang="ts">
import { computed, nextTick, onMounted, onBeforeUnmount, ref } from 'vue'
import { provideNavigationDensity } from '../channel/navigation_density/preferences'
import '../channel/navigation_density/rows.css'
import GuildName from '../guild/profile/GuildName.vue'
import ChannelTopologyActions from '../channel/member_topology/ChannelTopologyActions.vue'
import AdminConfirmation from '../channel/AdminConfirmation.vue'
import DirectMessageNavigation from '../direct_message/DirectMessageNavigation.vue'
import ShortcutStatus from '../voice/shortcuts/Status.vue'
import VoiceDock from '../voice/VoiceDock.vue'
import { nearbyStatus } from '../voice/voice_nearby_status'
import ScreenShareSetupDialog from '../voice/ScreenShareSetupDialog.vue'
import AudioSettings from '../voice/AudioSettings.vue'
import { useRealtimeStore } from '../realtime/realtime_store'
import { startVoiceActivityHeartbeat } from '../realtime/voice_activity_heartbeat'
import { startAppInteraction } from '../realtime/system_activity/app_interaction'
import { createBrowserSystemActivity } from '../realtime/system_activity/browser'
import { bindWorkspaceLogout } from './logout_flow'
import { expireWorkspaceSession } from './session_expiry_media'
import { useWorkspaceVoiceControls } from './voice_controls'
import WorkspaceMain from './WorkspaceMain.vue'
import WorkspaceMembersPanel from './WorkspaceMembersPanel.vue'
import WorkspaceSidebarTabs from './WorkspaceSidebarTabs.vue'
import WorkspaceUserFooter from './WorkspaceUserFooter.vue'
import ProfileSettings from '../identity/ProfileSettings.vue'
import AdminPanel from '../admin/panel/AdminPanel.vue'
import SearchLauncher from '../search/SearchLauncher.vue'
import WorkspaceSearchPanel from './search/WorkspaceSearchPanel.vue'
import ConnectionStatus from './connection_status/Status.vue'
import type { ActionScope } from '../telemetry/action_scope/scope'
import { latestNotificationHint } from '../notification/remote_push/hints'
import { useWorkspaceComposition } from './composition/setup'
import { createParticipantSurfaceBoundary } from './participant_surface_boundary'
import { createParticipantVolumeSurfaceActions } from '../voice/participant_volume/surface_actions'
import type { VoiceVolumeParticipant } from '../voice/participant_volume/types'
const props = defineProps<{ role: 'MEMBER' | 'ADMINISTRATOR'; accountId: string;readiness?:ActionScope }>()
const emit = defineEmits<{ sessionExpired: []; loggedOut: [] }>()
const navigationDensity = provideNavigationDensity(() => props.accountId)
const controls = useWorkspaceVoiceControls(props.accountId)
const { voiceConnection, leaveVoice, refreshPending } = controls
const volumeSurface = createParticipantVolumeSurfaceActions(() => voiceConnection)
// The roster's single watch choice (issue #963 packet 4) reaches the existing screen owner through
// WorkspaceMain -> ConversationPane, and the owner's live readiness (issue #963 U09 B cross-view
// follow-up) reaches back through the same edge; this root only carries the command, the readiness
// predicate and the viewer's live card set — never a view-derived copy of the owner's state.
const workspaceMain = ref<{ focusConversation: () => void; watchScreen: (sourceID: string) => void; canWatchScreen: () => boolean } | null>(null)
// The participant-card entries (issue #963 U09 B, Web packet 5) reach the panel's single accepted
// participant-menu composition: the root first reveals the members drawer — the panel is the menu,
// the profile popover and the kick feedback's only visible surface — then hands the entry over.
const conversationActive = computed(() => Boolean(voiceConnection.active || voiceConnection.recovering ||
  ['JOINING', 'RECONNECTING', 'LEAVING'].includes(voiceConnection.state)))
async function focusConversation() {
  if (activePanel.value === 'search') activePanel.value = 'none'
  if (navOpen.value) toggleNavigation()
  await nextTick()
  // The drawer owner restores focus and clears inert in its post-flush tick.
  await nextTick()
  workspaceMain.value?.focusConversation()
}
const membersPanel = ref<InstanceType<typeof WorkspaceMembersPanel> | null>(null)
const realtimeStore = useRealtimeStore()
const reportActivity = () => realtimeStore.reportActivity()
let stopVoiceActivityHeartbeat: () => void = () => {}, stopAppInteraction: () => void = () => {}
const systemActivity = createBrowserSystemActivity(reportActivity, () => realtimeStore.reportInactive())
realtimeStore.setConfirmedActivity(() => systemActivity.enabled.value, () => systemActivity.isConfirmedIdle())
const systemActivityRestored = systemActivity.restore()
onMounted(() => {
  stopAppInteraction = startAppInteraction(window, () => { if (systemActivity.allowAppInteraction()) reportActivity() })
  stopVoiceActivityHeartbeat = startVoiceActivityHeartbeat(
    () => voiceConnection.state === 'CONNECTED' && voiceConnection.selfSpeaking && !voiceConnection.microphoneMuted && !voiceConnection.deafened && voiceConnection.active?.microphoneAllowed !== false,
    reportActivity,
  )
})
onBeforeUnmount(() => {
  stopAppInteraction(); systemActivity.stop()
  realtimeStore.setConfirmedActivity(null)
  stopVoiceActivityHeartbeat()
})
const expireSession = () => expireWorkspaceSession(voiceConnection, () => emit('sessionExpired'))
const { busy: logoutBusy, error: logoutError, signOut } = bindWorkspaceLogout(voiceConnection, leaveVoice, realtimeStore, () => emit('loggedOut'), props.accountId)
const { personal, refreshProfile, activeVoiceChannel, audioSettings, loadAudioDevices, joinVoice, selectAudioDevice, selectedChannel, selectedChannelId, topologyStore, voiceActivation, adminSection, confirmScreenShare, openScreenShareSetup, screenShareSetupOpen, selectedScreenProfile, selectedScreenMode,
  activePanel, directMessageStore, memberHeaderExpandedState, membersOpen, modalDrawer, navOpen, rememberDrawerHandoff, restoreDrawerHandoff, selectedDirectMessage, selectChannel, selectDirectMessage, sidebarSection, toggleMembers, toggleNavigation, voiceStageWide, profileSettings, profileExitConfirmation,
  voiceRoster, guildVoicePresence, guildPresence, guildMemberCount, permissions, profile, profileError, profileLoading, setProfile, voiceNavigationPresence, requestSupport, requestPanel, requestGuildPanel, requestSelectChannel, requestSelectDirectMessage, remoteNotifications, notificationTap, requestOpenDirectMessage, requestReturnToVoice, requestOpenDirectMessageFromMember, requestWorkspaceScrimClose, refreshTopology } = useWorkspaceComposition(props, controls, realtimeStore, expireSession, systemActivityRestored)
// Issue #963 U09 B: the surface's admission wiring — the persistent-mount predicate, the single
// temporary presentation and the admission bridge — lives in one bounded boundary leaf. The root
// keeps the panel instance refs, the surface's rendered bindings and every owner the leaf reads;
// the design-fidelity source contract pins the persistent mount's literal bindings below.
const overlayPanel = ref<InstanceType<typeof WorkspaceMembersPanel> | null>(null)
const { surfaceBridge, surfaceOverlayActive } = createParticipantSurfaceBoundary({
  membersOpen, navOpen, toggleMembers, rememberDrawerHandoff,
  selectedDirectMessage, activePanel, voiceConnection, profile, membersPanel, overlayPanel,
  hasRosterMember: (channel, id) => voiceRoster.status.value === 'fresh' &&
    Boolean(voiceRoster.channels.value?.find(room => room.channelId === channel)?.participants.some(user => user.accountId === id)),
})
// The temporary surface renders the very same bindings as the persistent panel element below; this
// object keeps the two presentations identical, and both carry the same watch-owner readiness edge
// read from the real owner chain, so neither presentation can offer the command to a missing owner.
const surfaceOverlayBindings = computed(() => ({
  open: membersOpen.value,
  activeVoiceChannel: voiceConnection.state === 'LEAVING' ? null : activeVoiceChannel.value,
  selectedVoiceChannel: selectedChannel.value?.kind === 'VOICE' ? selectedChannel.value : null,
  participants: voiceConnection.voiceVolumeParticipants,
  voicePresence: guildVoicePresence.value,
  presenceResolver: guildPresence.resolve,
  role: props.role,
  accountID: profile.value?.account_id,
  selfName: profile.value?.display_name ?? null,
  selfMicrophoneMuted: voiceConnection.microphoneMuted,
  selfMicrophoneUnavailable: voiceConnection.microphonePermissionDenied,
  selfDeafened: voiceConnection.deafened,
  modal: modalDrawer.value === 'members',
  screenSources: voiceConnection.screenViewerCards,
  watchOwnerReady: () => workspaceMain.value?.canWatchScreen() ?? false,
  onMemberCount: (count: number) => { guildMemberCount.value = count },
  onOpenDM: requestOpenDirectMessageFromMember,
  onSetVolume: (participant: VoiceVolumeParticipant, volume: number) => volumeSurface.set(participant, volume),
  onRestoreVolume: (participant: VoiceVolumeParticipant) => volumeSurface.restore(participant),
  onResetVolume: (participant: VoiceVolumeParticipant) => volumeSurface.reset(participant),
  onWatchScreen: (sourceID: string) => workspaceMain.value?.watchScreen(sourceID),
  onParticipantSurfaceClosed: restoreDrawerHandoff,
}))
</script>
<template>
  <div class="app-frame" :data-navigation-density="navigationDensity">
    <div v-if="remoteNotifications.hint" role="status" class="state notification-hint">{{ remoteNotifications.hint }} <button type="button" @click="notificationTap.accept(latestNotificationHint());remoteNotifications.hint=''">Открыть</button><button type="button" aria-label="Скрыть уведомление" @click="remoteNotifications.hint=''">Закрыть</button></div>
    <p v-if="notificationTap.error.value" role="status" class="state">{{ notificationTap.error.value }}</p>
    <a class="gc-sr-only" href="#main-region">Перейти к содержимому</a>
    <ShortcutStatus :message="voiceActivation.shortcutStatus" />
      <div class="gc-shell" :class="{ 'no-aside': (activePanel === 'search' && voiceStageWide) || (activePanel !== 'search' && (voiceStageWide || selectedDirectMessage || activePanel !== 'none')), 'search-active': activePanel === 'search', 'voice-stage-wide': voiceStageWide, 'members-collapsed': membersOpen && !voiceStageWide && !selectedDirectMessage && activePanel === 'none', 'surface-stage': surfaceOverlayActive }" data-testid="app-shell">
      <aside id="nav-sidebar" class="sidebar" :class="{ 'is-open': navOpen }" :role="modalDrawer === 'nav' ? 'dialog' : undefined" :aria-modal="modalDrawer === 'nav' ? 'true' : undefined" aria-label="Навигация гильдии" data-testid="nav-sidebar">
        <button class="guild-header" type="button" :aria-expanded="activePanel === 'admin'" @click="requestGuildPanel"><img class="guild-mark" src="/brand.png" alt=""><span class="guild-header-copy"><GuildName id="app-title" /><small v-if="guildMemberCount !== null" class="guild-member-count">{{ guildMemberCount }} {{ guildMemberCount === 1 ? 'участник' : guildMemberCount < 5 ? 'участника' : 'участников' }}</small></span><span class="guild-chevron" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m8 10 4 4 4-4" /></svg></span></button>
        <button v-if="navOpen" class="mobile-nav-close" type="button" aria-label="Закрыть навигацию" @click="toggleNavigation"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
        <div class="nav-drawer" tabindex="-1">
          <SearchLauncher :active="activePanel === 'search'" @open="requestPanel('search')" @close="activePanel = 'none'" />
          <WorkspaceSidebarTabs class="sidebar-tabs" :active="sidebarSection" @select="sidebarSection = $event" />
          <div class="nav-content">
          <ConnectionStatus :chat="realtimeStore.state" :voice="voiceConnection.state" :voice-recovering="voiceConnection.recovering" :roster-available="voiceRoster.channels.value !== null && !voiceRoster.error.value" :last-updated-at="voiceRoster.lastUpdatedAt.value" :roster-retained="voiceRoster.channels.value !== null" @retry-chat="realtimeStore.reconnect()" @retry-roster="voiceRoster.reconnect()" />
          <template v-if="sidebarSection === 'channels'">
            <p v-if="topologyStore.loading" class="state" aria-live="polite">Загружаем каналы…</p>
            <p v-else-if="topologyStore.error" class="state state-error" role="alert">{{ topologyStore.error }}</p>
            <template v-if="topologyStore.topology">
              <ChannelTopologyActions :account-id="props.accountId" :active-voice-channel-id="activeVoiceChannel?.id" :selected-channel-id="selectedChannelId ?? undefined" :topology="topologyStore.topology" :permissions="permissions.snapshot?.permissions ?? { 'channel.text.create': false, 'channel.text.delete': false, 'channel.voice.create': false, 'channel.voice.delete': false, 'category.create': false, 'category.delete': false }" :voice-presence="voiceNavigationPresence" :voice-rosters="voiceRoster.channels.value" @select="requestSelectChannel" @changed="refreshTopology" @participant-menu="surfaceBridge.treeParticipantMenu" @participant-profile="surfaceBridge.treeParticipantProfile" />
            </template>
            <p v-else-if="!topologyStore.loading && !topologyStore.error" class="state">Каналы пока не созданы.</p>
          </template>
          <DirectMessageNavigation
            v-else
            :direct-messages="directMessageStore.directMessages"
            :support-contact="directMessageStore.supportContact" :support-opening="directMessageStore.supportOpening" :support-notice="directMessageStore.supportNotice" :support-changed="directMessageStore.supportChanged" @support="requestSupport"
            :error="directMessageStore.memberOpenError ?? directMessageStore.error" :refresh-error="directMessageStore.navigationError"
            :loading="directMessageStore.loadingNavigation" @retry="directMessageStore.refreshNavigation(undefined, 'sidebar')"
            :selected-direct-message-id="directMessageStore.directMessageId ?? undefined"
            @open="requestOpenDirectMessage"
            @select="requestSelectDirectMessage"
          />
          </div>
        </div>
        <button v-if="conversationActive"
          class="voice-sidebar-status" type="button" aria-controls="voice-nearby" @click="focusConversation">
          Разговор · {{ nearbyStatus(voiceConnection) }}
        </button>
        <p v-else-if="voiceConnection.disconnectNotice && voiceConnection.disconnectNotice.reason !== 'VOLUNTARY_LEAVE'" class="state state-error" role="status">{{ voiceConnection.disconnectNotice.message }}</p>
        <p v-else-if="voiceConnection.error" class="state state-error" role="alert">{{ voiceConnection.error }}</p>
        <WorkspaceUserFooter :online="realtimeStore.state === 'CONNECTED'" :role="props.role" :display-name="profile?.display_name" :avatar-u-r-l="profile?.avatar_url" :account-i-d="profile?.account_id" @open-support="requestSupport" :support-opening="directMessageStore.supportOpening" :last-setting="personal.last.value" @open-profile="personal.request('profile')" @open-settings="personal.request($event)" />
      </aside>
      <main id="main-region" class="main" data-testid="main-region">
        <WorkspaceMain ref="workspaceMain" :navigate-to-voice="requestReturnToVoice" :account-id="props.accountId" :active-voice-channel="activeVoiceChannel" :panel="activePanel === 'search' ? 'none' : activePanel" :channel="selectedChannel" :direct-message="selectedDirectMessage" :join-voice="joinVoice" :leave-voice="controls.leaveVoiceByUser" :activation-mode="voiceActivation.mode" :start-screen="openScreenShareSetup" :selected-screen-profile="selectedScreenProfile"
          :self-display-name="profile?.display_name ?? null" :nav-open="navOpen" :members-open="memberHeaderExpandedState" :show-members="!selectedDirectMessage && activePanel === 'none'" :voice-connection="voiceConnection" :voice-roster="voiceRoster.channels.value?.find((room) => room.channelId === selectedChannel?.id) ?? null" :voice-roster-error="voiceRoster.error.value"
          @return-voice="requestReturnToVoice" @toggle-nav="toggleNavigation" @toggle-members="toggleMembers" @close-panel="requestPanel($event)" @open-participant-menu="surfaceBridge.cardParticipantMenu" @open-participant-profile="surfaceBridge.cardParticipantProfile">
          <template #voiceControls>
        <VoiceDock :notice="voiceConnection.disconnectNotice" settings-available @settings="personal.request('audio')" :activation-mode="voiceActivation.mode" :touch-ptt-enabled="voiceActivation.touchPttEnabled" :set-touch-ptt-pressed="voiceActivation.setTouchPttPressed" :channel="activeVoiceChannel" :participant-count="voiceConnection.voiceVolumeParticipants.length + 1" :active-session="voiceConnection.active !== null" :error="voiceConnection.error" :join-outcome="voiceConnection.joinOutcome" :deafen-changing="voiceConnection.deafenChanging" :deafened="voiceConnection.deafened" :audio-playback-blocked="voiceConnection.audioPlaybackBlocked" :microphone-allowed="voiceConnection.active?.microphoneAllowed !== false"
          :microphone-muted="voiceConnection.microphoneMuted" :microphone-permission-denied="voiceConnection.microphonePermissionDenied" :screen-share-state="voiceConnection.screenState" :connection-quality="voiceConnection.connectionQuality" :ping-ms="voiceConnection.pingMs" :state="voiceConnection.recovering ? 'RECONNECTING' : voiceConnection.state" @leave="controls.leaveVoiceByUser" @start-screen="openScreenShareSetup" @stop-screen="voiceConnection.stopScreen"
          @toggle-deafen="voiceConnection.toggleDeafen" @toggle-microphone="voiceConnection.toggleMicrophone" @resume-audio="voiceConnection.resumeAudioPlayback" />
          </template>
          <template #admin>
            <AdminPanel v-if="props.role === 'ADMINISTRATOR'" v-model:section="adminSection" :account-id="props.accountId" :categories="topologyStore.topology?.categories ?? []" :revision="topologyStore.topology?.revision ?? 0" :topology-refreshing="topologyStore.loading" @topology-changed="refreshTopology" />
          </template>
          <template #profile><ProfileSettings ref="profileSettings" :section="personal.tab.value" @section="personal.request($event, true)" @retry="refreshProfile" :profile="profile" :loading="profileLoading" :load-error="profileError" :logout-busy="logoutBusy" :logout-error="logoutError" :system-activity="systemActivity" @saved="setProfile" @logout="signOut" @session-expired="expireSession" /></template>
          <template #audio>
            <AudioSettings :refreshing="refreshPending" :reset-audio-volumes="voiceConnection.resetAudioVolumes" :volume-warning="voiceConnection.voiceVolumeError" :activation-error="voiceActivation.error" :activation-mode="voiceActivation.mode" :touch-ptt-enabled="voiceActivation.touchPttEnabled" :connected="Boolean(voiceConnection.active)" :input-device-id="audioSettings.selectedInput" :input-warning="audioSettings.inputWarning" :input-switching="audioSettings.inputSwitching" :devices="audioSettings.devices" :error="audioSettings.error" :processing="audioSettings.processing"
              :actual-audio-diagnostics="voiceConnection.voiceAudioDiagnostics" :audio-profile-locked="!voiceConnection.canJoin" :processing-diagnostics="voiceConnection.audioProcessingDiagnostics" :microphone-track="voiceConnection.microphoneTrack" :ptt-key="voiceActivation.pttKey" :microphone-shortcut="voiceActivation.microphoneShortcut" :deafen-shortcut="voiceActivation.deafenShortcut" :state="audioSettings.state" @load="loadAudioDevices" @select="selectAudioDevice" @set-activation="voiceActivation.setMode"
              @set-processing="audioSettings.setProcessing($event, voiceConnection.setAudioProcessing)" @set-ptt-key="voiceActivation.setPttKey" @set-shortcut="voiceActivation.setShortcut" @reset-shortcuts="voiceActivation.resetShortcuts" />
          </template>
        </WorkspaceMain>
      </main>
      <WorkspaceMembersPanel v-if="!selectedDirectMessage && activePanel === 'none'" ref="membersPanel" :open="membersOpen" :active-voice-channel="voiceConnection.state === 'LEAVING' ? null : activeVoiceChannel" :selected-voice-channel="selectedChannel?.kind === 'VOICE' ? selectedChannel : null" :participants="voiceConnection.voiceVolumeParticipants" :voice-presence="guildVoicePresence" :presence-resolver="guildPresence.resolve" :role="props.role" :account-i-d="profile?.account_id" :self-name="profile?.display_name ?? null" :self-microphone-muted="voiceConnection.microphoneMuted" :self-microphone-unavailable="voiceConnection.microphonePermissionDenied" :self-deafened="voiceConnection.deafened" :modal="modalDrawer === 'members'" :screen-sources="voiceConnection.screenViewerCards" :watch-owner-ready="() => workspaceMain?.canWatchScreen() ?? false" @member-count="guildMemberCount = $event" @open-d-m="requestOpenDirectMessageFromMember" @set-volume="(participant, volume) => volumeSurface.set(participant, volume)" @restore-volume="(participant) => volumeSurface.restore(participant)" @reset-volume="(participant) => volumeSurface.reset(participant)" @watch-screen="(sourceID) => workspaceMain?.watchScreen(sourceID)" @participant-surface-closed="restoreDrawerHandoff" />
      <aside v-else-if="activePanel === 'search'" id="search-aside-panel" class="members search-aside" :class="{ 'is-open': activePanel === 'search' }" :role="modalDrawer === 'search' ? 'dialog' : undefined" :aria-modal="modalDrawer === 'search' ? 'true' : undefined" aria-label="Поиск сообщений" tabindex="-1" data-testid="search-aside-panel">
        <button v-if="conversationActive && modalDrawer === 'search'" class="voice-sidebar-status voice-search-status" type="button" aria-controls="voice-nearby" @click="focusConversation">Разговор · {{ nearbyStatus(voiceConnection) }}</button>
        <WorkspaceSearchPanel @open-channel="selectChannel" @open-direct-message="selectDirectMessage" @close="activePanel = 'none'" /></aside>
      <WorkspaceMembersPanel v-if="surfaceOverlayActive" ref="overlayPanel" v-bind="surfaceOverlayBindings" />
      <button v-if="navOpen || membersOpen || activePanel === 'search'" class="drawer-scrim" type="button" aria-label="Закрыть навигацию и участников" @click="requestWorkspaceScrimClose" />
    </div>
    <ScreenShareSetupDialog v-if="screenShareSetupOpen" :initial-profile="voiceConnection.screenProfile ?? selectedScreenProfile" :initial-mode="selectedScreenMode" :updating="voiceConnection.screenState === 'SHARING'" @cancel="screenShareSetupOpen = false" @start="confirmScreenShare" />
    <AdminConfirmation ref="profileExitConfirmation" id="profile-unsaved-exit" title="Несохранённые изменения" confirm-label="Выйти без сохранения" />
  </div>
</template>

<style scoped>
.voice-search-status { width: 100%; }
.voice-sidebar-status { min-height: 44px; padding: 8px; border: 0; border-top: 1px solid var(--gc-border-subtle); background: var(--gc-surface); color: var(--gc-text-primary); font-size: .8125rem; cursor: pointer; overflow-wrap: anywhere; }
@media (max-width: 1023px) {
  .sidebar:not(.is-open) > :is(.voice-sidebar-status, .state) { display: none; }
  .sidebar.is-open > .voice-sidebar-status { grid-row: 4; }
  .gc-shell:has(.voice-layout.with-voice) { grid-template-rows: minmax(0, 1fr); }
}
</style>