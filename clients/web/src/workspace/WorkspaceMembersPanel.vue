<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { TopologyChannel } from '../channel/topology_client'
import { avatarBackground, avatarForeground } from '../design/avatar_color'
import { avatarInitials } from '../design/avatar_initials'
import { useMemberDirectory } from '../identity/member_directory'
import type { MemberPresence } from '../identity/profile_client'
import type { ScreenViewerCard } from '../voice/screen_viewer_controller'
import type { VoiceVolumeParticipant } from '../voice/voice_volume_controls'
import VoiceParticipantStatus from '../voice/VoiceParticipantStatus.vue'
import GuildPresenceGroup from './GuildPresenceGroup.vue'
import MemberPopover from './MemberPopover.vue'
import ParticipantMenu from './participant_menu/ParticipantMenu.vue'
import { groupMembersByPresence } from './member_presence'
import RosterKickFeedback from './participant_roster_actions/RosterKickFeedback.vue'
import { useOpenedVolumeStamp } from './participant_roster_actions/opened_volume_stamp'
import { useRosterParticipantMenu } from './participant_roster_actions/use_roster_participant_menu'
import type { ParticipantMenuAnchor } from './participant_menu/menu_surface'
import type { GuildVoicePresence } from './guild_voice_presence'

const props = defineProps<{ activeVoiceChannel: TopologyChannel | null; selectedVoiceChannel: TopologyChannel | null; participants: VoiceVolumeParticipant[]; voicePresence?: ReadonlyMap<string, GuildVoicePresence>; presenceResolver: (userID: string, fallback: MemberPresence) => MemberPresence; role: 'MEMBER' | 'ADMINISTRATOR'; accountID?: string; selfMicrophoneMuted: boolean; selfMicrophoneUnavailable: boolean; selfDeafened?: boolean; selfName: string | null; open: boolean; modal: boolean; screenSources?: ScreenViewerCard[]; watchOwnerReady?: () => boolean }>()
const emit = defineEmits<{ openDM: [userID: string]; setVolume: [participant: VoiceVolumeParticipant, volume: number]; restoreVolume: [participant: VoiceVolumeParticipant]; resetVolume: [participant: VoiceVolumeParticipant]; memberCount: [count: number]; watchScreen: [sourceID: string]; participantSurfaceClosed: [opener: HTMLElement | null] }>()
const directory = useMemberDirectory()
const guildMembers = computed(() => directory.members)
const memberCursor = computed(() => directory.cursor)
const membersLoading = computed(() => directory.loading)
const membersError = computed(() => directory.error)
const presenceGroups = computed(() => groupMembersByPresence(guildMembers.value.map((member) => ({ ...member, presence: props.presenceResolver(member.user_id, member.presence) }))))
// The accepted participant menu (issue #963 U09 B) on the actual active voice roster: the
// composition owns only the menu's UI-local state and hands every command to its existing owner —
// the directory identity owner above, the U17 scoped volume stamps and the #956 kick command owner.
const {
  menu: rosterMenuHandle, authority: rosterAuthority, menuName: rosterMenuName, menuVolume: rosterMenuVolume,
  contextmenuRow: rosterContextmenu, keydownRow: rosterKeydown, triggerClick: rosterTriggerClick, registerTrigger: rosterRegisterTrigger,
  openFromAnchor: rosterOpenFromAnchor, openFromPopover: rosterOpenFromPopover, openProfileFromMenu: rosterOpenProfile, openDmFromMenu: rosterOpenDM, setVolumeFromMenu: rosterSetVolume,
  restoreVolumeFromMenu: rosterRestoreVolume, resetVolumeFromMenu: rosterResetVolume, kickFromMenu: rosterKickFromMenu,
  watchScreenFromMenu: rosterWatchScreen,
  kickPanel: rosterKickPanel, kickRetry: rosterKickRetry, kickCheck: rosterKickCheck, kickStatus: rosterKickStatus,
  kickPending: rosterKickPending, kickFailure: rosterKickFailure, kickRecheck: rosterKickRecheck,
  kickCheckVisible: rosterKickCheckVisible, kickRetryVisible: rosterKickRetryVisible, feedbackVisible: rosterKickFeedbackVisible, kickAttemptName: rosterKickAttemptName,
  runKick: rosterRunKick, checkKickState: rosterCheckKickState,
} = useRosterParticipantMenu({
  participants: () => props.participants,
  activeChannelID: () => props.activeVoiceChannel?.id ?? null,
  accountID: () => props.accountID,
  role: () => props.role,
  modal: () => props.modal,
  verifiedUserID: (accountID) => directory.byId[accountID] ? accountID : null,
  ensureVerified: (accountID) => directory.ensureMember(accountID),
  directoryName: (accountID) => directory.byId[accountID]?.display_name ?? null,
  openProfile: (accountID, initiator) => openProfileFor(accountID, initiator),
  openDM: (userID) => emit('openDM', userID),
  setVolume: (participant, volume) => emit('setVolume', participant, volume),
  restoreVolume: (participant) => emit('restoreVolume', participant),
  resetVolume: (participant) => emit('resetVolume', participant),
  screenSources: () => props.screenSources ?? [],
  // The production root wires the real owner-readiness edge (WorkspaceMain -> ConversationPane ->
  // the mounted viewer ref); a caller without a separate owner chain is its own owner boundary.
  watchOwnerReady: () => props.watchOwnerReady?.() ?? true,
  watchScreen: (sourceID) => emit('watchScreen', sourceID),
})
const selectedID = ref<string | null>(null)
const openedFromVoiceRoster = ref(false)
const trigger = ref<HTMLButtonElement | null>(null)
const selectedVoiceParticipant = computed(() => props.participants.find((participant) => participant.accountId === selectedID.value) ?? null)
// The U17 stamp admission of the open popover lives in its cohesive leaf: the captured row — taken
// when the profile opens, so no later selection or roster transition can rebind an already-rendered
// popover — stays actionable only while the current roster carries the very same render-bound
// stamp; the panel owns which row is captured on open, released on close, and the live row compared.
const { captured: openedVoiceParticipant, unavailableReason: volumeUnavailableReason } = useOpenedVolumeStamp({
  selectedRow: () => selectedVoiceParticipant.value,
  openedFromVoiceRoster: () => openedFromVoiceRoster.value,
  activeChannelID: () => props.activeVoiceChannel?.id ?? null,
})
// The kick view's focus targets are the kick owner's own refs; this script-scope binding keeps the
// Ref identities a template expression would unwrap.
const rosterKickFocusTargets = { panel: rosterKickPanel, check: rosterKickCheck, retry: rosterKickRetry }
const voiceRoomVisible = computed(() => Boolean(props.selectedVoiceChannel && props.activeVoiceChannel?.id === props.selectedVoiceChannel.id))
const visibleVoiceChannel = computed(() => props.selectedVoiceChannel)
const memberCount = computed(() => props.selectedVoiceChannel ? voiceRoomVisible.value ? props.participants.length + 1 : '—' : memberCursor.value ? '—' : guildMembers.value.length)
watch([() => guildMembers.value.length, memberCursor, membersLoading, membersError], ([count, cursor, loading, error]) => {
  if (!cursor && !loading && !error) emit('memberCount', count)
})

async function loadRoster(cursor?: string): Promise<void> {
  if (directory.loading) return
  if (cursor) await directory.loadNext()
  else await directory.refresh()
}
function openProfileFor(userID: string, initiator: HTMLElement | null): void {
  // Re-entering the already-selected profile keeps its exact anchor and voice-roster context:
  // the menu's own open-profile entry on the open profile is an honest no-op, never a re-anchor
  // that would strip the roster-bound volume and kick context (issue #963 U09 B, Web packet 7).
  if (selectedID.value === userID) return
  trigger.value = initiator as HTMLButtonElement | null
  openedFromVoiceRoster.value = Boolean(initiator?.closest('.members-voice-roster'))
  selectedID.value = userID
  openedVoiceParticipant.value = props.participants.find((participant) => participant.accountId === userID) ?? null
}
function openProfile(userID: string, event: MouseEvent): void { openProfileFor(userID, event.currentTarget as HTMLElement | null) }
// The profile popover's own menu entry (issue #963 U09 B, Web packet 7) reaches the panel's single
// menu composition through the very same open path the card entries use — no second menu owner.
function openProfileMenu(anchor: ParticipantMenuAnchor): void { rosterOpenFromPopover(selectedID.value, anchor) }
function closeProfile(restoreFocus = true): void {
  const closing = trigger.value
  selectedID.value = null
  openedVoiceParticipant.value = null
  // Issue #963 packet 6 review: a profile closed with focus return reports its opener to the
  // composition, so a tree drawer hand-off can return focus to the usable originating trigger
  // instead of the inert/hidden origin the nav→members switch stranded.
  if (restoreFocus) { emit('participantSurfaceClosed', closing); void nextTick(() => trigger.value?.focus()) }
}
function setVolume(volume: number): void { if (openedVoiceParticipant.value) emit('setVolume', openedVoiceParticipant.value, volume) }
function restoreVolume(): void { if (openedVoiceParticipant.value) emit('restoreVolume', openedVoiceParticipant.value) }
function resetVolume(): void { if (openedVoiceParticipant.value) emit('resetVolume', openedVoiceParticipant.value) }
function voiceStateLabel(muted: boolean, speaking: boolean, unavailable = false, deafened = false): string {
  if (deafened) return 'Не слышит участников'
  if (unavailable) return 'Микрофон недоступен'
  if (muted) return 'Микрофон выключен'
  return speaking ? 'Говорит' : 'В голосовом канале'
}
// Closing the drawer dismisses the popover; opening it must not dismiss a profile the
// participant-card entry (packet 5) opens through the same reveal-then-hand-off edge.
watch(() => props.open, (open) => { if (!open) closeProfile(false) })
watch(voiceRoomVisible, (visible) => { if (!visible && openedFromVoiceRoster.value) closeProfile(false) })
onMounted(() => { if (!props.selectedVoiceChannel) void loadRoster() })
// The participant-card entries (issue #963 U09 B, Web packet 5) reach this panel's single accepted
// participant-menu composition through the composition root; the panel stays the only owner of the
// menu, the profile popover and the kick feedback, and the card only carries target + opening anchor.
defineExpose({
  openParticipantMenuFromAnchor: (participant: VoiceVolumeParticipant, anchor: ParticipantMenuAnchor): void => rosterOpenFromAnchor(participant, anchor),
  openGuildProfile: openProfileFor,
  openVoiceProfileFromCard: (accountID: string, initiator: HTMLElement | null): void => { openProfileFor(accountID, initiator); openedFromVoiceRoster.value = true },
})
</script>

<template>
  <aside id="members-panel" class="members members-panel" :class="{ 'is-open': open, 'has-popover': Boolean(selectedID) }" :role="modal && !selectedID ? 'dialog' : undefined" :aria-modal="modal && !selectedID ? 'true' : undefined" aria-label="Участники" tabindex="-1" data-testid="members-panel">
    <h2 class="members-heading">Участники <span>{{ membersLoading && !guildMembers.length ? '—' : memberCount }}</span></h2>
    <p v-if="visibleVoiceChannel" class="members-summary">Голосовой канал · {{ visibleVoiceChannel.name }}</p>
    <p v-if="selectedVoiceChannel && !voiceRoomVisible" class="members-empty">{{ activeVoiceChannel ? `Вы подключены к «${activeVoiceChannel.name}». Перенесите подключение, чтобы увидеть участников этого канала.` : 'Подключитесь к каналу, чтобы увидеть его участников.' }}</p>
    <section v-if="voiceRoomVisible" class="members-voice-roster" aria-label="Подключённые к голосовому каналу" :inert="Boolean(selectedID) && modal">
      <h3 class="members-group">В голосовом канале · {{ participants.length + 1 }}</h3>
      <ul class="member-list">
        <li class="member-card member member-self"><span class="member-avatar" :style="{ backgroundColor: avatarBackground(accountID ?? selfName ?? 'Вы'), color: avatarForeground(accountID ?? selfName ?? 'Вы') }" aria-hidden="true">{{ avatarInitials(selfName ?? 'Вы') }}</span><span class="member-copy"><span :title="selfName ?? 'Вы'" class="member-name">{{ selfName || 'Вы' }}</span></span><VoiceParticipantStatus compact :deafened="selfDeafened" :microphone-muted="selfMicrophoneMuted" :microphone-unavailable="selfMicrophoneUnavailable" /></li>
        <li v-for="participant in participants" :key="participant.id">
          <button class="member-card member" :class="{ 'member-speaking': participant.speaking && !participant.deafened }" type="button" :title="`${participant.name || 'Участник'} · ${voiceStateLabel(participant.microphoneMuted, participant.speaking, false, participant.deafened)}`" :disabled="!participant.accountId" :aria-label="`Профиль: ${participant.name || 'Участник'} · ${voiceStateLabel(participant.microphoneMuted, participant.speaking, false, participant.deafened)}`" @click="participant.accountId && openProfile(participant.accountId, $event)" @contextmenu="participant.accountId && rosterContextmenu(participant, $event)" @keydown="participant.accountId && rosterKeydown(participant, $event)">
            <span class="member-avatar" :style="{ backgroundColor: avatarBackground(participant.accountId ?? participant.id), color: avatarForeground(participant.accountId ?? participant.id) }" aria-hidden="true">{{ avatarInitials(participant.name) }}</span><span class="member-copy"><span class="member-name">{{ participant.name || 'Участник' }}</span></span><VoiceParticipantStatus compact :deafened="participant.deafened" :microphone-muted="participant.microphoneMuted" :speaking="participant.speaking" />
          </button>
          <button v-if="participant.accountId" class="member-menu-trigger" data-testid="member-menu-trigger" type="button" :aria-label="`Действия участника ${participant.name || 'Участник'}`" :ref="(element) => rosterRegisterTrigger(participant.accountId, element)" @click="rosterTriggerClick(participant, $event)">⋯</button>
        </li>
      </ul>
      <RosterKickFeedback :visible="rosterKickFeedbackVisible" :attempt-name="rosterKickAttemptName" :pending="rosterKickPending" :failure="rosterKickFailure" :check-visible="rosterKickCheckVisible" :retry-visible="rosterKickRetryVisible" :recheck="rosterKickRecheck" :status="rosterKickStatus" :focus-targets="rosterKickFocusTargets" @check="rosterCheckKickState" @retry="rosterRunKick" />
    </section>
    <section v-if="!selectedVoiceChannel" class="members-guild-roster" aria-label="Участники гильдии" :inert="Boolean(selectedID) && modal">
      <p v-if="membersError" class="members-error" role="alert">{{ membersError }} <button type="button" @click="loadRoster()">Повторить</button></p>
      <p v-else-if="membersLoading && !guildMembers.length" class="members-empty" aria-live="polite">Загружаем участников…</p>
      <p v-else-if="!guildMembers.length" class="members-empty">В гильдии пока нет участников.</p>
      <div v-else class="members-presence-groups">
        <GuildPresenceGroup title="В сети" :members="presenceGroups.online" :voice-presence="props.voicePresence" @open="openProfile" />
        <GuildPresenceGroup title="Не в сети" :members="presenceGroups.offline" :voice-presence="props.voicePresence" @open="openProfile" />
        <GuildPresenceGroup title="Статус неизвестен" :members="presenceGroups.unknown" :voice-presence="props.voicePresence" @open="openProfile" />
      </div>
      <button v-if="memberCursor && !membersError" class="members-more" type="button" :disabled="membersLoading" @click="loadRoster(memberCursor)">{{ membersLoading ? 'Загружаем…' : 'Показать ещё' }}</button>
    </section>
    <div v-if="selectedID && modal" class="member-sheet-scrim" aria-hidden="true" @click="closeProfile()" />
    <MemberPopover v-if="selectedID" :key="selectedID" :member-i-d="selectedID" :self="selectedID === props.accountID" :viewer-role="props.role" :same-voice="Boolean(openedFromVoiceRoster && activeVoiceChannel && selectedVoiceParticipant)" :volume="selectedVoiceParticipant?.volume ?? 100" :anchor="trigger" :voice-status="openedFromVoiceRoster && selectedVoiceParticipant ? voiceStateLabel(selectedVoiceParticipant.microphoneMuted, selectedVoiceParticipant.speaking, false, selectedVoiceParticipant.deafened) : undefined" :modal="modal" :account-i-d="props.accountID" :voice-channel-i-d="props.activeVoiceChannel?.id ?? null" :participant-session-i-d="selectedVoiceParticipant?.id ?? null" :volume-unavailable-reason="volumeUnavailableReason" @close="closeProfile" @open-d-m="emit('openDM', $event)" @participant-menu="openProfileMenu" @set-volume="setVolume" @restore-volume="restoreVolume()" @reset-volume="resetVolume()" />
    <ParticipantMenu ref="rosterMenuHandle" :authority="rosterAuthority" :participant-name="rosterMenuName" :volume="rosterMenuVolume" @open-profile="rosterOpenProfile" @open-dm="rosterOpenDM" @set-volume="rosterSetVolume" @restore-volume="rosterRestoreVolume" @reset-volume="rosterResetVolume" @kick-voice="rosterKickFromMenu" @watch-screen="rosterWatchScreen" @closed="emit('participantSurfaceClosed', $event)" />
  </aside>
</template>
