<script setup lang="ts">
// Reusable participant menu surface (issue #963 U09 B): renders the resolved applicable command
// set from the live authority, revalidates the immutable opening snapshot at every dispatch and
// emits typed commands to their existing owners; volume stays the real U17 family in its own
// form group and the destructive kick delegates its confirmation to the existing flow. The
// grouped action roving focus and keyboard helpers live in the menu_keyboard leaf.
import { computed, nextTick, ref } from 'vue'
import ActionButton from '../../shared/action_button/ActionButton.vue'
import ParticipantVolumeControls from '../../voice/participant_volume/ParticipantVolumeControls.vue'
import { resolveParticipantActions, watchableScreenSources } from '../participant_actions/resolve'
import { revalidateParticipantAction } from '../participant_actions/invoke'
import type { ParticipantActionAuthority, ParticipantActionCommand, ParticipantActionRefusal } from '../participant_actions/types'
import { clampMenuPosition, placeMenu, ESTIMATED_MENU_HEIGHT, ESTIMATED_MENU_WIDTH } from '../../channel/channel_context_menu_placement'
import { menuItems } from '../../channel/channel_context_menu_keyboard'
import { useMenuKeyboard } from './menu_keyboard'
import { useParticipantMenuDismissal } from './participant_menu_dismissal'
import { captureOpeningAuthority, focusInitiator, menuLabel, refusalMessage, PENDING_MESSAGE, VERIFICATION_PENDING_MESSAGE, type ParticipantMenuAnchor, type ParticipantMenuState, type ParticipantMenuTargetRef } from './menu_surface'

const props = defineProps<{ authority: () => ParticipantActionAuthority; participantName: string; volume: number }>()
const emit = defineEmits<{ openProfile: [target: ParticipantMenuTargetRef]; openDm: [userID: string]; watchScreen: [sourceIDs: string[]]; setVolume: [percent: number]; restoreVolume: []; resetVolume: []; kickVoice: [target: ParticipantMenuTargetRef]; closed: [initiator: HTMLElement | null] }>()
const state = ref<ParticipantMenuState | null>(null)
const surface = ref<HTMLElement | null>(null)
const position = ref({ x: 0, y: 0 })
const { activeCommand, onKeydown, onFocusIn } = useMenuKeyboard(() => Boolean(state.value), surface, () => state.value?.initiator ?? null, close)
const refusal = ref<ParticipantActionRefusal | null>(null)
const model = computed(() => (state.value ? resolveParticipantActions(props.authority()) : null))
const identity = computed(() => (model.value?.identity ?? []).filter((action) => action.refusal === null))
const volumeVisible = computed(() => Boolean(model.value?.volume.length) && model.value!.volume.every((action) => action.refusal === null))
const kickVisible = computed(() => (model.value?.moderation ?? []).some((action) => action.command === 'kick-voice' && action.refusal === null))
const pendingVisible = computed(() => Boolean(state.value) && props.authority().kickPending)
// The cold-directory handshake's waiting state: the existing directory owner's lookup for the
// target is still in flight, so the menu shows an honest pending note instead of dead controls or
// a timing-driven disablement; the settle clears it and the resolved entries become live.
const verificationPending = computed(() => Boolean(state.value) && props.authority().target.verificationPending === true)

function open(anchor: ParticipantMenuAnchor): void {
  const current = props.authority()
  const resolved = resolveParticipantActions(current)
  if (![...resolved.identity, ...resolved.volume, ...resolved.moderation].some((action) => action.refusal === null)) return
  refusal.value = null
  activeCommand.value = [...resolved.identity, ...resolved.moderation].find((action) => action.refusal === null)?.command ?? 'open-profile'
  position.value = clampMenuPosition(anchor.x, anchor.y, ESTIMATED_MENU_WIDTH, ESTIMATED_MENU_HEIGHT)
  state.value = { ...anchor, captured: captureOpeningAuthority(current) }
  void nextTick(() => {
    const element = surface.value
    if (!element || !state.value) return
    position.value = placeMenu(element, position.value.x, position.value.y, state.value.anchorRect)
    menuItems(element)[0]?.focus({ preventScroll: true })
  })
}
function close(restoreFocus: boolean): void {
  const initiator = state.value?.initiator ?? null
  state.value = null
  refusal.value = null
  if (restoreFocus) focusInitiator(initiator)
}
// Every dispatch revalidates the captured snapshot against the live authority; only an accepted
// verdict reaches the existing owner, which keeps its own confirmation and server-side check.
function dispatch(command: ParticipantActionCommand, percent?: number): void {
  const opened = state.value
  if (!opened) return
  const current = props.authority()
  const verdict = revalidateParticipantAction({ command, captured: opened.captured, current })
  if (!verdict.ok) { refusal.value = verdict.refusal; return }
  refusal.value = null
  if (command === 'set-volume') { emit('setVolume', percent ?? 0); return }
  if (command === 'restore-volume') { emit('restoreVolume'); return }
  if (command === 'reset-volume') { emit('resetVolume'); return }
  // The target identity stays the captured one; only the cold-directory handshake's settle reaches
  // further — the accepted verdict already pinned the very same account and the verified id comes
  // from the existing directory owner's live authority, never inferred from the account id.
  const target: ParticipantMenuTargetRef = { accountID: opened.captured.target.accountID ?? '', userID: opened.captured.target.userID ?? current.target.userID, sessionID: opened.captured.target.sessionID, channelID: opened.captured.room.targetChannelID }
  close(true)
  if (command === 'kick-voice') emit('kickVoice', target)
  else if (command === 'open-profile') emit('openProfile', target)
  else if (command === 'open-dm' && target.userID !== null) emit('openDm', target.userID)
  else if (command === 'watch-screen') emit('watchScreen', watchableScreenSources(current, target.accountID).map((screen) => screen.id).sort())
}
// Issue #963 packet 6 review: only the Escape close reports the surface end to the composition —
// it is the one dismissal that promises focus back to the initiator, which a drawer hand-off may
// have left inert or hidden. The outside tap and focus-out closes keep their current
// no-focus-restore behavior, and a dispatch close must never end a session a follow-up surface
// (the profile popover) continues.
useParticipantMenuDismissal(() => Boolean(state.value), surface, (restoreFocus) => {
  const initiator = state.value?.initiator ?? null
  close(restoreFocus)
  if (restoreFocus) emit('closed', initiator)
})
defineExpose({ open })
</script>
<template>
  <!-- The panel is the members drawer: a positioned, z-indexed stacking context, so a menu mounted
       inside it could never paint above root-level drawer chrome (the header's members toggle sits
       at a higher z than the whole drawer). The surface teleports beside the app root, where its
       own z applies in the root stacking context; placement, dismissal and focus stay element-bound. -->
  <Teleport to="body">
  <div v-if="state" ref="surface" class="participant-menu" role="dialog" aria-modal="false" :aria-label="`Действия с участником ${props.participantName}`" :style="{ left: `${position.x}px`, top: `${position.y}px` }" data-testid="participant-menu" @keydown="onKeydown" @focusin="onFocusIn">
    <div class="participant-menu-group" role="menu" aria-label="Действия">
      <button v-for="action in identity" :key="action.command" type="button" role="menuitem" :data-menu-action="action.command" :tabindex="activeCommand === action.command ? 0 : -1" @click="dispatch(action.command)">{{ menuLabel(action.command) }}</button>
    </div>
    <p v-if="verificationPending" class="participant-menu-note" role="status" data-testid="participant-menu-verification">{{ VERIFICATION_PENDING_MESSAGE }}</p>
    <div v-if="volumeVisible" class="participant-menu-volume" role="group" aria-label="Звук только для меня">
      <ParticipantVolumeControls :participant-name="props.participantName" :volume="props.volume" heading="Звук только для меня" @set-volume="dispatch('set-volume', $event)" @restore-volume="dispatch('restore-volume')" @reset-volume="dispatch('reset-volume')" />
    </div>
    <template v-if="kickVisible">
      <div class="participant-menu-separator" role="separator"></div>
      <div class="participant-menu-group" role="menu" aria-label="Модерация">
        <ActionButton variant="destructive" :label="menuLabel('kick-voice')" role="menuitem" data-menu-action="kick-voice" :tabindex="activeCommand === 'kick-voice' ? 0 : -1" @click="dispatch('kick-voice')" />
      </div>
    </template>
    <p v-if="pendingVisible" class="participant-menu-note" role="status">{{ PENDING_MESSAGE }}</p>
    <p v-if="refusal" class="participant-menu-error" role="alert">{{ refusalMessage(refusal) }}</p>
  </div>
  </Teleport>
</template>
<style scoped src="./participant_menu.css"></style>