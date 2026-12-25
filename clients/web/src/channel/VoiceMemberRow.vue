<script setup lang="ts">
import { vActionHint } from '../shared/action_hint/directive'
import { watch } from 'vue'
import { avatarBackground, avatarForeground } from '../design/avatar_color'
import { avatarInitials } from '../design/avatar_initials'
import { useAuthorDirectory } from '../identity/author_directory'
import VoiceParticipantStatus from '../voice/VoiceParticipantStatus.vue'
import type { VoiceNavigationMember } from './voice_navigation_presence'
import { keyboardRowAnchor, pointerRowAnchor, triggerAnchor } from '../workspace/participant_roster_actions/roster_triggers'
import type { ParticipantMenuAnchor } from '../workspace/participant_menu/menu_surface'

// The active voice-tree row (issue #963 U09 B, Web packet 6; split out of ChannelNavigation.vue):
// the row owns its presentation and the participant-menu/profile entry guards, and emits them typed;
// ChannelNavigation keeps the channel binding — the list renders only under the connected voice
// channel — and forwards the two emits unchanged to the wrapper, so the composition root and the
// panel owners stay untouched. Every moved line keeps its original text; the only adaptation is the
// avatar prefetch watch, which became per-row and makes the very same ensure calls for the same ids.
const props = defineProps<{ member: VoiceNavigationMember }>()
const emit = defineEmits<{
  participantMenu: [accountID: string, anchor: ParticipantMenuAnchor]
  participantProfile: [accountID: string, initiator: HTMLElement]
}>()
const authors = useAuthorDirectory()
watch(() => [props.member.id], (ids) => {
  ids.filter((id) => id !== 'self').forEach((id) => { void authors.ensure(id) })
}, { immediate: true })

// The active voice-tree entries of the accepted participant menu (issue #963 U09 B, Web packet 6):
// every entry is guarded by the row's own verified account — the self row and the account-less
// (session-id fallback) row carry no entry at all, and no verified account is ever inferred from
// `id`. View availability (issue #963 U09 B packet 6 views): an active participant stays real and
// authorized in every view — a direct message or an open panel unmounts the persistent surface, but
// the composition boundary presents the very same surface once, temporarily and reachable, so the
// entries never gate on the persistent mount state; only the entry-free rows keep the section's
// existing fall-through. The row builds its own opening anchors and emits them; the composition
// root carries them to the panel's single owner. The trailing trigger press stops propagation so
// it never also runs the row's profile path.
function treeProfile(member: VoiceNavigationMember, initiator: HTMLElement): void {
  if (member.self || !member.accountId) return
  // The avatar is a decorative aria-hidden pointer shortcut and can never take focus back, so the
  // name button — the row's accessible trigger for the very same profile action — becomes the
  // focus-return target; the name button's own click already carries itself.
  const focusTarget = initiator instanceof HTMLButtonElement ? initiator
    : initiator.closest('.voice-member-row')?.querySelector<HTMLButtonElement>('.voice-member-profile') ?? initiator
  emit('participantProfile', member.accountId, focusTarget)
}
// The handled row owns its menu event: without the stop, the same press would also bubble to the
// enclosing category section and open its menu beside the participant menu (the channel row's
// #948/#955 integration guard). Unhandled rows — the self row and the account-less row — keep the
// section's existing fall-through.
function treeContextmenu(member: VoiceNavigationMember, event: MouseEvent): void {
  if (member.self || !member.accountId) return
  event.preventDefault()
  event.stopPropagation()
  const row = event.currentTarget as HTMLElement
  const anchor = pointerRowAnchor(row, event)
  // A press outside any child button (the avatar or the row's own padding) has no pressed control,
  // so the row's accessible name button — the very trigger the LMB entry uses — becomes the opening
  // initiator: a closing surface must return focus to a usable origin, never to null.
  emit('participantMenu', member.accountId, anchor.initiator ? anchor : { ...anchor, initiator: row.querySelector<HTMLElement>('.voice-member-profile') })
}
function treeKeydown(member: VoiceNavigationMember, event: KeyboardEvent): void {
  if (member.self || !member.accountId || !(event.key === 'F10' && event.shiftKey || event.key === 'ContextMenu')) return
  event.preventDefault()
  event.stopPropagation()
  emit('participantMenu', member.accountId, keyboardRowAnchor(event.currentTarget as HTMLElement))
}
function treeTriggerClick(member: VoiceNavigationMember, event: MouseEvent): void {
  event.stopPropagation()
  if (member.self || !member.accountId) return
  emit('participantMenu', member.accountId, triggerAnchor(event.currentTarget as HTMLElement))
}
</script>

<template>
  <li class="voice-member-row" :class="{ 'is-speaking': member.isSpeaking }" @contextmenu="treeContextmenu(member, $event)" @keydown="treeKeydown(member, $event)">
    <span class="voice-member-avatar" :style="{ backgroundColor: avatarBackground(member.id), color: avatarForeground(member.id) }" aria-hidden="true" @click="treeProfile(member, $event.currentTarget as HTMLElement)"><img v-if="authors.avatarUrl(member.id)" :src="authors.avatarUrl(member.id)" alt=""><template v-else>{{ avatarInitials(member.name) }}</template></span>
    <button v-if="!member.self" type="button" class="voice-member-name voice-member-profile" :disabled="!member.accountId" :aria-label="`Профиль: ${member.name}`" @click="treeProfile(member, $event.currentTarget as HTMLElement)">{{ member.name }}</button>
    <span v-else class="voice-member-name">{{ member.name }}</span>
    <span v-if="member.screenSharing" class="voice-member-share" role="img" aria-label="Показывает экран" title="Показывает экран"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H4zM9 20h6m-3-4v4" /></svg></span>
    <VoiceParticipantStatus compact :deafened="member.deafened" :microphone-muted="member.microphoneMuted" :microphone-unavailable="member.microphoneUnavailable" :speaking="member.speaking" />
    <button v-if="!member.self && member.accountId" v-action-hint type="button" class="voice-tree-menu-trigger" data-testid="voice-tree-menu-trigger" :aria-label="`Действия участника ${member.name}`" title="Действия участника" @click="treeTriggerClick(member, $event)">⋯</button>
  </li>
</template>