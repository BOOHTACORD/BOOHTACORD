<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { loadMember, type GuildMember } from '../identity/profile_client'
import { avatarBackground, avatarForeground } from '../design/avatar_color'
import { avatarInitials } from '../design/avatar_initials'
import { useMemberPopoverPosition } from './use_member_popover_position'
import { focusBoundaryTarget } from './workspace_drawer_focus'
import { focusMemberPopover } from './member_popover_focus'
import { kickAttemptAllowed, kickCheckVisible as checkControlVisible, kickPendingMessage, kickRecheckMessage, kickRetryVisible as retryControlVisible, useMemberKickCommand, type KickContext } from './member_popover_kick'
import { keyboardRowAnchor, pointerRowAnchor, triggerAnchor } from '../voice/participant_menu/anchor'
import type { ParticipantMenuAnchor } from './participant_menu/menu_surface'
import ParticipantVolumeControls from '../voice/participant_volume/ParticipantVolumeControls.vue'

const props = defineProps<{ memberID: string; self: boolean; viewerRole: 'MEMBER' | 'ADMINISTRATOR'; sameVoice: boolean; volume: number; anchor: HTMLElement | null; voiceStatus?: string; modal: boolean; accountID?: string; voiceChannelID?: string | null; participantSessionID?: string | null; volumeUnavailableReason?: string | null }>()
const emit = defineEmits<{ close: [restoreFocus?: boolean]; openDM: [userID: string]; participantMenu: [anchor: ParticipantMenuAnchor]; setVolume: [volume: number]; restoreVolume: []; resetVolume: [] }>()
const member = ref<GuildMember | null>(null); const loading = ref(true); const loadError = ref<string | null>(null); const status = ref<string | null>(null)
const panel = ref<HTMLElement | null>(null)
const content = ref<HTMLElement | null>(null)
const kickAction = ref<HTMLElement | null>(null)
const kickRetry = ref<HTMLElement | null>(null)
const kickCheck = ref<HTMLElement | null>(null)
const menuTrigger = ref<HTMLElement | null>(null)
const placement = useMemberPopoverPosition(panel, content, () => props.anchor)
let alive = true
function kickContext(): KickContext { return { account: props.accountID, channel: props.voiceChannelID ?? null, session: props.participantSessionID ?? null } }
const { pending: kickPending, failure: kickFailure, blocked: kickBlocked, recheck: kickRecheck, run: runKick, checkState: checkKickState, dispose: disposeKick } = useMemberKickCommand({
  memberID: () => props.memberID,
  context: kickContext,
  visible: () => kickVisible.value,
  status, panel, action: kickAction, retry: kickRetry, check: kickCheck,
  modal: () => props.modal,
})
const kickVisible = computed(() => !props.self && props.viewerRole === 'ADMINISTRATOR' && props.sameVoice && !kickBlocked.value)
const kickReady = computed(() => kickAttemptAllowed(kickContext(), kickFailure.value, kickRecheck.value))
const kickCheckVisible = computed(() => kickVisible.value && checkControlVisible(kickFailure.value, kickRecheck.value))
const kickRetryVisible = computed(() => kickVisible.value && retryControlVisible(kickFailure.value, kickRecheck.value))
async function load(): Promise<void> {
  const ownedFocus = Boolean(panel.value?.contains(document.activeElement))
  loading.value = true; loadError.value = null
  try { const loaded = await loadMember(props.memberID); if (alive) member.value = loaded }
  catch (cause) { if (alive) loadError.value = cause instanceof Error ? cause.message : 'Не удалось загрузить профиль участника.' }
  finally {
    if (alive) {
      loading.value = false
      await nextTick()
      const lostOwnedControl = ownedFocus && document.activeElement === document.body
      if (alive && ((!props.modal && panel.value?.contains(document.activeElement)) || lostOwnedControl)) focusMemberPopover(panel.value, props.modal)
    }
  }
}
function escape(event: KeyboardEvent): void {
  if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); emit('close'); return }
  if (event.key !== 'Tab' || !props.modal || !panel.value) return
  const items = Array.from(panel.value.querySelectorAll<HTMLElement>('button, input, [href], [tabindex]:not([tabindex="-1"])')).filter(node => !node.matches(':disabled') && node.getClientRects().length > 0)
  const target = focusBoundaryTarget(items, document.activeElement, event.shiftKey)
  if (target) { event.preventDefault(); event.stopPropagation(); target.focus() }
}
function outsidePointer(event: PointerEvent): void {
  if (!panel.value || event.composedPath().includes(panel.value)) return
  // The panel's single participant menu is the profile's companion surface: interacting with the
  // open menu must never dismiss the profile (issue #963 U09 B packet 7 coexistence).
  if (event.composedPath().some((node) => node instanceof Element && node.classList.contains('participant-menu'))) return
  emit('close', props.modal)
}
// The profile entry of the accepted participant menu (issue #963 U09 B, Web packet 7): the open
// profile offers the very same entries as the roster rows and the cards — the contextmenu, the
// keyboard anchor and the visible trailing trigger — for its confirmed person, and hands the
// anchor to the panel's single menu composition. The self profile carries no entry at all,
// mirroring the roster rows' and the cards' guard.
function popoverContextmenu(event: MouseEvent): void {
  if (!panel.value || props.self) return
  event.preventDefault()
  const anchor = pointerRowAnchor(panel.value, event)
  emit('participantMenu', anchor.initiator ? anchor : triggerAnchor(menuTrigger.value as HTMLElement))
}
function popoverKeydown(event: KeyboardEvent): void {
  if (!(event.key === 'F10' && event.shiftKey || event.key === 'ContextMenu') || !panel.value || props.self) return
  event.preventDefault()
  const anchor = keyboardRowAnchor(panel.value)
  emit('participantMenu', anchor.initiator ? anchor : triggerAnchor(menuTrigger.value as HTMLElement))
}
function popoverTriggerClick(): void {
  if (menuTrigger.value) emit('participantMenu', triggerAnchor(menuTrigger.value))
}
onMounted(() => {
  document.addEventListener('keydown', escape)
  document.addEventListener('pointerdown', outsidePointer, true)
  void nextTick(() => { if (alive) focusMemberPopover(panel.value, props.modal) })
  void load()
})
onBeforeUnmount(() => {
  alive = false
  disposeKick()
  document.removeEventListener('keydown', escape)
  document.removeEventListener('pointerdown', outsidePointer, true)
})
</script>

<template>
  <section ref="panel" class="member-popover" role="dialog" :aria-modal="props.modal ? 'true' : 'false'" aria-label="Профиль участника" data-testid="member-popover" tabindex="-1" :style="placement" @contextmenu="popoverContextmenu" @keydown="popoverKeydown">
    <div ref="content" class="member-popover-content">
    <!-- Close stays the sheet's first focusable element so the modal Tab wrap returns to it (issue #963 U09 B packet 11); the CSS flex order keeps the trigger's visual slot beside close. -->
    <header><span>Профиль участника</span><button type="button" class="member-popover-close" aria-label="Закрыть профиль" @click="emit('close')">×</button><button v-if="!props.self" ref="menuTrigger" type="button" class="member-popover-menu-trigger" data-testid="member-popover-menu-trigger" aria-label="Действия участника" title="Действия участника" @click="popoverTriggerClick"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button></header>
    <p v-if="loading" class="state" aria-live="polite">Загружаем профиль…</p><p v-else-if="loadError" class="state state-error" role="alert">{{ loadError }} <button type="button" @click="load">Повторить загрузку профиля</button></p>
    <template v-else-if="member">
      <div class="member-popover-identity" :data-presence="member.presence"><span class="member-popover-avatar-wrap"><img v-if="member.avatar_url" :src="member.avatar_url" alt="" class="member-popover-avatar"><span v-else class="member-popover-avatar member-popover-avatar--empty" :style="{ backgroundColor: avatarBackground(props.memberID), color: avatarForeground(props.memberID) }">{{ avatarInitials(member.display_name) }}</span><span class="member-popover-avatar-presence" aria-hidden="true"></span></span><div><h2 :title="member.display_name">{{ member.display_name }}</h2><p :title="`@${member.login}`">@{{ member.login }}</p><small>{{ member.role === 'ADMINISTRATOR' ? 'Администратор' : 'Пользователь' }}</small><small class="member-popover-presence">{{ member.presence === 'online' ? 'В сети' : member.presence === 'offline' ? 'Не в сети' : 'Статус неизвестен' }}</small></div></div>
      <p v-if="props.voiceStatus" class="member-popover-voice-state">{{ props.voiceStatus }}</p>
      <div class="member-popover-actions"><button v-if="!props.self" type="button" @click="emit('openDM', member.user_id)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M16 8v6a2 2 0 0 0 4 0v-2a8 8 0 1 0-3 6"/></svg>Написать сообщение</button><button v-if="kickVisible" ref="kickAction" type="button" :disabled="kickPending || !kickReady" :aria-busy="kickPending ? 'true' : undefined" @click="runKick">Отключить от голоса</button></div>
      <ParticipantVolumeControls v-if="(props.sameVoice || props.volumeUnavailableReason) && !props.self" class="member-volume" :participant-name="member.display_name" :volume="props.volume" :disabled="!props.sameVoice || Boolean(props.volumeUnavailableReason)" :disabled-reason="props.volumeUnavailableReason ?? null" @set-volume="emit('setVolume', $event)" @restore-volume="emit('restoreVolume')" @reset-volume="emit('resetVolume')" />
      <p v-if="kickPending" class="state" aria-live="polite">{{ kickPendingMessage() }}</p>
      <p v-if="kickFailure" class="state state-error" role="alert">{{ kickFailure.message }} <button v-if="kickCheckVisible" ref="kickCheck" type="button" :disabled="kickRecheck === 'checking'" @click="checkKickState">Проверить состояние</button><button v-if="kickRetryVisible" ref="kickRetry" type="button" @click="runKick">Повторить отключение</button></p>
      <p v-if="kickRecheck" class="member-popover-status" aria-live="polite">{{ kickRecheckMessage(kickRecheck) }}</p>
      <p v-if="status" class="member-popover-status" aria-live="polite">{{ status }}</p>
    </template>
    </div>
  </section>
</template>