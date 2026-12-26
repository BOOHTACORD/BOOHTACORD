<script setup lang="ts">
import { computed, nextTick, ref, shallowRef } from 'vue'
import VoiceNearby from '../voice/VoiceNearby.vue'
import { nearbyStatus } from '../voice/voice_nearby_status'
import VoiceParticipantVolumes from '../voice/VoiceParticipantVolumes.vue'
import type { TopologyChannel } from '../channel/topology_client'
import ConversationPane from '../conversation/ConversationPane.vue'
import type { DirectMessageListItem } from '../direct_message/direct_message_client'
import type { VoiceActivationMode } from '../voice/activation_store'
import type { ScreenProfile } from '../voice/livekit_gateway'
import type { VoiceVolumeParticipant } from '../voice/voice_volume_controls'
import type { ParticipantMenuAnchor } from './participant_menu/menu_surface'
import { useVoiceConnectionStore } from '../voice/connection_store'
import type { VoiceRoomRoster } from '../voice/voice_roster_client'
import SettingsWorkspaceHeader from '../shared/workspace_header/SettingsWorkspaceHeader.vue'
import type { useWorkspaceVoiceControls } from './voice_controls'
import { streamStartNotice } from '../voice/stream_start_runtime'
import { createParticipantVolumeSurfaceActions } from '../voice/participant_volume/surface_actions'

type VoiceConnection = ReturnType<typeof useVoiceConnectionStore>
type WorkspaceVoiceControls = ReturnType<typeof useWorkspaceVoiceControls>

const props = defineProps<{
  accountId: string
  activeVoiceChannel: TopologyChannel | null
  panel: 'none' | 'admin' | 'audio' | 'profile'
  channel: TopologyChannel | null
  directMessage: DirectMessageListItem | null
  navigateToVoice?: (channelID: string) => Promise<void>
  joinVoice: WorkspaceVoiceControls['joinVoice']
  leaveVoice: WorkspaceVoiceControls['leaveVoice']
  activationMode: VoiceActivationMode
  startScreen: (profile: ScreenProfile) => void
  selectedScreenProfile: ScreenProfile
  navOpen: boolean
  membersOpen: boolean
  showMembers: boolean
  selfDisplayName: string | null
  voiceConnection: VoiceConnection
  voiceRoster?: VoiceRoomRoster | null
  voiceRosterError?: string | null
}>()
const miniPlayerTarget = shallowRef<HTMLElement | null>(null)
const volumeSurface = createParticipantVolumeSurfaceActions(() => props.voiceConnection)
const emit = defineEmits<{ returnVoice: [channelId: string]; toggleNav: []; toggleMembers: []; closePanel: [panel: 'admin' | 'audio' | 'profile']; openParticipantMenu: [participant: VoiceVolumeParticipant, anchor: ParticipantMenuAnchor]; openParticipantProfile: [accountID: string, initiator: HTMLElement] }>()
// The roster's watch command (issue #963 packet 4) travels WorkspaceApp -> here -> ConversationPane's
// existing screen owner, and the owner's live readiness (issue #963 U09 B cross-view follow-up)
// travels back through the same edge. This component holds no media state and mints no selection; it
// only forwards the single verified source id to the pane, which reaches useConversationScreenState.
// watchScreen, and reports whether that pane's mounted viewer can accept the dispatch.
const conversationPane = ref<{ watchScreen: (sourceID: string) => void; canWatchScreen: () => boolean } | null>(null)
function watchScreen(sourceID: string): void { conversationPane.value?.watchScreen(sourceID) }
function canWatchScreen(): boolean { return conversationPane.value?.canWatchScreen() ?? false }
const nearby = ref<InstanceType<typeof VoiceNearby> | null>(null)
const active = computed(() => Boolean(props.activeVoiceChannel || props.voiceConnection.active ||
  props.voiceConnection.recovering || ['JOINING', 'RECONNECTING', 'LEAVING'].includes(props.voiceConnection.state)))
const live = computed(() => !props.voiceConnection.recovering && props.activeVoiceChannel && !props.activeVoiceChannel.admissionClosed &&
  ['CONNECTED', 'LISTENER'].includes(props.voiceConnection.state))
async function watchScreenFromList(sourceID: string) {
  const room = props.activeVoiceChannel
  const source = props.voiceConnection.screenViewerCards.find(screen => screen.id === sourceID)
  if (!room || !source || !live.value) return
  if (props.channel?.id !== room.id || props.directMessage || props.panel !== 'none') {
    await props.navigateToVoice?.(room.id)
    await nextTick()
  }
  if (!live.value || props.activeVoiceChannel?.id !== room.id || props.channel?.id !== room.id ||
      props.directMessage || props.panel !== 'none' || !canWatchScreen()) return
  if (!props.voiceConnection.screenViewerCards.some(screen => screen.id === sourceID && screen.participantId === source.participantId)) return
  nearby.value?.close()
  watchScreen(sourceID)
}
defineExpose({ watchScreen, canWatchScreen, focusConversation: () => nearby.value?.reveal() })
</script>

<template>
  <VoiceNearby ref="nearby" :active="active" :status="nearbyStatus(voiceConnection)">
  <div class="workspace-main-layout">
  <div ref="miniPlayerTarget" class="screen-mini-dock"></div>
  <p v-if="streamStartNotice && voiceConnection.active" class="workspace-stream-alert" role="status">В канале началась демонстрация экрана</p>
  <div v-if="panel === 'admin'" class="workspace-main-panel workspace-main-panel--admin" data-testid="admin-workspace-panel">
    <SettingsWorkspaceHeader panel="admin" :nav-expanded="navOpen" @toggle-navigation="emit('toggleNav')" @close="emit('closePanel', 'admin')" />
    <slot name="admin" />
  </div>
  <div v-else-if="panel === 'audio'" class="workspace-main-panel workspace-main-panel--audio" data-testid="audio-workspace-panel">
    <SettingsWorkspaceHeader panel="audio" :nav-expanded="navOpen" @toggle-navigation="emit('toggleNav')" @close="emit('closePanel', 'audio')" />
    <slot name="audio" />
  </div>
  <div v-else-if="panel === 'profile'" class="workspace-main-panel workspace-main-panel--profile" data-testid="profile-workspace-panel">
    <SettingsWorkspaceHeader panel="profile" :nav-expanded="navOpen" @toggle-navigation="emit('toggleNav')" @close="emit('closePanel', 'profile')" />
    <slot name="profile" />
  </div>
  <ConversationPane
    ref="conversationPane"
    v-show="panel === 'none'"
    :mini-player-target="miniPlayerTarget"
    :account-id="accountId"
    :active-voice-channel="activeVoiceChannel"
    :visible="panel === 'none'"
    :channel="channel"
    :activation-mode="activationMode"
    :direct-message="directMessage"
    :nav-open="navOpen"
    :members-open="membersOpen"
    :show-members="showMembers"
    :self-display-name="selfDisplayName"
    :screen-diagnostics="voiceConnection.screenDiagnostics"
    :screen-error="voiceConnection.screenError"
    :screen-notice="voiceConnection.screenNotice"
    :screen-profile="voiceConnection.screenProfile"
    :selected-screen-profile="selectedScreenProfile"
    :screen-state="voiceConnection.screenState"
    :screen-viewer-cards="voiceConnection.screenViewerCards"
    :screen-watcher-ids="voiceConnection.screenWatcherIds"
    :owner-screen-watcher-ids="voiceConnection.ownerScreenWatcherIds"
    :screen-viewer-ended="voiceConnection.screenViewerEnded"
    :screen-viewer-error="voiceConnection.screenViewerError"
    :selected-screen-audio-volume="voiceConnection.selectedScreenAudioVolume"
    :screen-audio-muted="voiceConnection.screenAudioMuted"
    :selected-screen-stream-id="voiceConnection.selectedScreenStreamId"
    :self-microphone-muted="voiceConnection.microphoneMuted"
    :self-microphone-unavailable="voiceConnection.microphonePermissionDenied"
    :microphone-allowed="voiceConnection.active?.microphoneAllowed !== false"
    :self-deafened="voiceConnection.deafened"
    :deafen-changing="voiceConnection.deafenChanging"
    :self-speaking="voiceConnection.selfSpeaking"
    :voice-error="voiceConnection.error"
    :voice-join-outcome="voiceConnection.joinOutcome"
    :voice-disconnect-notice="voiceConnection.disconnectNotice"
    :voice-is-active="channel?.id === voiceConnection.active?.channelId"
    :voice-state="voiceConnection.state"
    :voice-recovering="voiceConnection.recovering"
    :voice-transfer-required="voiceConnection.transferRequired"
    :voice-volume-error="voiceConnection.voiceVolumeError"
    :voice-volume-participants="voiceConnection.voiceVolumeParticipants"
    :toggle-microphone="voiceConnection.toggleMicrophone"
    :toggle-deafen="voiceConnection.toggleDeafen"
    :voice-roster="voiceRoster ?? null"
    :voice-roster-error="voiceRosterError ?? null"
    @clear-screen-stream="voiceConnection.clearScreenStream"
    @join="joinVoice"
    @leave="leaveVoice"
    @refresh-screen="voiceConnection.refreshScreenDiagnostics"
    @return-voice="emit('returnVoice', $event)"
    @retry-screen-stream="voiceConnection.retryScreenStream"
    @select-screen-stream="voiceConnection.selectScreenStream"
    @set-participant-volume="(participant, percent) => volumeSurface.set(participant, percent)"
    @restore-participant-volume="(participant) => volumeSurface.restore(participant)"
    @reset-participant-volume="(participant) => volumeSurface.reset(participant)"
    @open-participant-menu="(participant, anchor) => emit('openParticipantMenu', participant, anchor)"
    @open-participant-profile="(accountID, initiator) => emit('openParticipantProfile', accountID, initiator)"
    @set-screen-volume="voiceConnection.setScreenVolume"
    @toggle-screen-audio="voiceConnection.toggleScreenAudio"
    @start-screen="startScreen"
    @stop-screen="voiceConnection.stopScreen"
    @transfer="joinVoice($event, true)"
    @toggle-nav="emit('toggleNav')"
    @toggle-members="emit('toggleMembers')"
  />
  </div>
  <template #roster>
    <VoiceParticipantVolumes v-if="live" :error="voiceConnection.voiceVolumeError"
      :participants="voiceConnection.voiceVolumeParticipants" :screen-streams="voiceConnection.screenViewerCards"
      :screen-watcher-ids="voiceConnection.screenWatcherIds" :owner-screen-watcher-ids="voiceConnection.ownerScreenWatcherIds"
      :own-screen-sharing="voiceConnection.screenState === 'SHARING'" :selected-screen-stream-id="voiceConnection.selectedScreenStreamId"
      :self-account-id="accountId" :self-name="selfDisplayName" :self-deafened="voiceConnection.deafened"
      :self-microphone-muted="voiceConnection.microphoneMuted" :self-microphone-unavailable="voiceConnection.microphonePermissionDenied || voiceConnection.active?.microphoneAllowed === false"
      :self-speaking="voiceConnection.selfSpeaking"
      @set-volume="(participant, percent) => volumeSurface.set(participant, percent)"
      @restore-volume="(participant) => volumeSurface.restore(participant)"
      @reset-volume="(participant) => volumeSurface.reset(participant)"
      @watch-screen="watchScreenFromList"
      @open-participant-menu="(participant, anchor) => emit('openParticipantMenu', participant, anchor)"
      @open-participant-profile="(accountID, initiator) => emit('openParticipantProfile', accountID, initiator)" />
  </template>
  <template #controls><slot name="voiceControls" /></template>
  </VoiceNearby>
</template>
