<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { VoiceVolumeParticipant } from './voice_volume_controls'
import { avatarBackground, avatarForeground } from '../design/avatar_color'
import { useAuthorDirectory } from '../identity/author_directory'
import { findParticipantScreen } from './find_participant_screen'
import type { ScreenViewerCard } from './screen_viewer_controller'
import { keyboardRowAnchor, pointerRowAnchor, triggerAnchor } from '../workspace/participant_roster_actions/roster_triggers'
import type { ParticipantMenuAnchor } from '../workspace/participant_menu/menu_surface'
import VoiceParticipantStatus from './VoiceParticipantStatus.vue'
import ParticipantScreenPreview from './ParticipantScreenPreview.vue'
import ParticipantVolumeControls from './participant_volume/ParticipantVolumeControls.vue'

const NO_ACCOUNT_VOLUME_REASON = 'У участника нет учётной записи — громкость недоступна'
const props = withDefaults(defineProps<{ error: string | null; participants: VoiceVolumeParticipant[]; screenStreams: ScreenViewerCard[]; screenWatcherIds?: string[]; ownerScreenWatcherIds?: string[]; ownScreenSharing?: boolean; selectedScreenStreamId: string | null; selfAccountId?: string; selfName: string | null; selfDeafened: boolean; selfMicrophoneMuted: boolean; selfMicrophoneUnavailable: boolean; selfSpeaking: boolean }>(), { screenWatcherIds: () => [], ownerScreenWatcherIds: () => [], ownScreenSharing: false })
const emit = defineEmits<{ setVolume: [participant: VoiceVolumeParticipant, percent: number]; restoreVolume: [participant: VoiceVolumeParticipant]; resetVolume: [participant: VoiceVolumeParticipant]; watchScreen: [id: string]; openParticipantMenu: [participant: VoiceVolumeParticipant, anchor: ParticipantMenuAnchor]; openParticipantProfile: [accountID: string, initiator: HTMLElement] }>()
const participantGrid = ref<HTMLElement | null>(null)
const authors = useAuthorDirectory()
function initial(name: string | null | undefined): string { return name?.trim().slice(0, 2).toLocaleUpperCase('ru-RU') || 'У' }
function selfDisplayName(name: string | null): string { return name?.trim() || 'Вы' }
function avatarUrl(accountId: string | null | undefined): string | undefined { return accountId ? authors.avatarUrl(accountId) : undefined }
function screenForParticipant(participantId: string): ScreenViewerCard | null { return findParticipantScreen(props.screenStreams, participantId) }
function localScreen(): ScreenViewerCard | null { return props.screenStreams.find(screen => screen.isLocal) ?? null }
function viewingRemoteScreen(): boolean { return Boolean(props.screenStreams.find(screen => screen.id === props.selectedScreenStreamId && !screen.isLocal)) }
function watcherLabel(): string { return viewingRemoteScreen() ? 'Смотрит эту трансляцию' : 'Смотрит вашу трансляцию' }
function watchesSelectedScreen(participantId: string): boolean {
  if (viewingRemoteScreen()) return props.screenWatcherIds.includes(participantId)
  return props.ownScreenSharing && props.ownerScreenWatcherIds.includes(participantId)
}
// The participant-card entries of the accepted participant menu (issue #963 U09 B, Web packet 5):
// the card builds its opening anchors from its own real elements and emits them; the composition
// root carries them to the panel's single owner — no second menu authorization, no copied state.
// The self card and account-less rows carry no entry at all, mirroring the roster rows' guard.
function cardProfile(participant: VoiceVolumeParticipant, initiator: HTMLElement): void {
  if (!participant.accountId) return
  // The avatar is a decorative aria-hidden pointer shortcut and can never take focus back, so the
  // name button — the card's accessible trigger for the very same profile action — becomes the
  // focus-return target; the name button's own click already carries itself.
  const focusTarget = initiator instanceof HTMLButtonElement ? initiator
    : initiator.closest('.participant')?.querySelector<HTMLButtonElement>('.participant-name-trigger') ?? initiator
  emit('openParticipantProfile', participant.accountId, focusTarget)
}
function cardContextmenu(participant: VoiceVolumeParticipant, event: MouseEvent): void {
  event.preventDefault()
  emit('openParticipantMenu', participant, pointerRowAnchor(event.currentTarget as HTMLElement, event))
}
function cardKeydown(participant: VoiceVolumeParticipant, event: KeyboardEvent): void {
  if (!(event.key === 'F10' && event.shiftKey || event.key === 'ContextMenu')) return
  event.preventDefault()
  emit('openParticipantMenu', participant, keyboardRowAnchor(event.currentTarget as HTMLElement))
}
function cardTriggerClick(participant: VoiceVolumeParticipant, event: MouseEvent): void {
  event.stopPropagation()
  emit('openParticipantMenu', participant, triggerAnchor(event.currentTarget as HTMLElement))
}
function openVolumeMenus(): HTMLDetailsElement[] {
  return Array.from(participantGrid.value?.querySelectorAll<HTMLDetailsElement>('.participant-volume[open]') ?? [])
}
function closeVolumeMenusOutside(event: PointerEvent): void {
  const target = event.target
  if (!(target instanceof Node)) return
  for (const menu of openVolumeMenus()) {
    if (!menu.contains(target)) menu.open = false
  }
}
function closeVolumeMenusOnEscape(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  const menus = openVolumeMenus()
  if (!menus.length) return
  event.preventDefault()
  for (const menu of menus) menu.open = false
  menus[0]?.querySelector<HTMLElement>('summary')?.focus()
}
onMounted(() => {
  document.addEventListener('pointerdown', closeVolumeMenusOutside)
  document.addEventListener('keydown', closeVolumeMenusOnEscape)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', closeVolumeMenusOutside)
  document.removeEventListener('keydown', closeVolumeMenusOnEscape)
})
</script>

<template>
  <section ref="participantGrid" class="voice-participant-volumes participant-grid" aria-label="Участники голосового канала" data-testid="voice-participants">
    <h3 class="gc-sr-only">Участники голосового канала</h3>
    <p v-if="error" class="state state-error participant-grid-message" role="status">{{ error }}</p>
    <article v-for="participant in participants" :key="participant.accountId ?? participant.id" class="participant" :class="[{ talking: participant.speaking && !participant.microphoneMuted }, screenForParticipant(participant.id) ? 'participant--streaming' : 'participant--voice-only']" data-testid="participant-card" @contextmenu="participant.accountId && cardContextmenu(participant, $event)" @keydown="participant.accountId && cardKeydown(participant, $event)">
      <ParticipantScreenPreview v-if="screenForParticipant(participant.id)" :screen="screenForParticipant(participant.id)!" :selected="screenForParticipant(participant.id)?.id === selectedScreenStreamId" @select="emit('watchScreen', $event)" />
      <div v-else class="participant-voice-placeholder" aria-label="В голосовом канале">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 13v-2a9 9 0 0 1 18 0v2m-18 0h4v6H5a2 2 0 0 1-2-2v-4Zm18 0h-4v6h2a2 2 0 0 0 2-2v-4Z" /></svg>
        <span>В голосовом канале</span>
      </div>
      <div class="participant-card-info">
        <span class="avatar lg" :style="{ backgroundColor: avatarBackground(participant.accountId ?? participant.id), color: avatarForeground(participant.accountId ?? participant.id) }" aria-hidden="true" @click="cardProfile(participant, $event.currentTarget as HTMLElement)"><img v-if="avatarUrl(participant.accountId)" :src="avatarUrl(participant.accountId)" alt=""><template v-else>{{ initial(participant.name) }}</template></span>
        <div class="participant-card-copy">
          <div class="participant-card-name-row">
            <button type="button" class="participant-name participant-name-trigger" :disabled="!participant.accountId" :aria-label="`Профиль: ${participant.name || 'Участник'}`" @click="cardProfile(participant, $event.currentTarget as HTMLElement)">{{ participant.name || 'Участник' }}</button>
            <VoiceParticipantStatus class="participant-card-status" compact :deafened="participant.deafened" :microphone-muted="participant.microphoneMuted" :speaking="participant.speaking" />
            <div class="participant-card-actions">
              <details class="participant-volume">
                <summary :aria-label="`Настройки громкости ${participant.name || 'участника'}`" title="Настройки участника"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></summary>
                <ParticipantVolumeControls :participant-name="participant.name || 'участника'" :volume="participant.volume" :disabled="!participant.accountId" :disabled-reason="participant.accountId ? null : NO_ACCOUNT_VOLUME_REASON" heading="Громкость" @set-volume="emit('setVolume', participant, $event)" @restore-volume="emit('restoreVolume', participant)" @reset-volume="emit('resetVolume', participant)" />
              </details>
            </div>
            <button v-if="participant.accountId" type="button" class="participant-card-menu-trigger" data-testid="participant-card-menu-trigger" :aria-label="`Действия участника ${participant.name || 'Участник'}`" title="Действия участника" @click="cardTriggerClick(participant, $event)"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button>
          </div>
          <span v-if="watchesSelectedScreen(participant.id)" class="participant-watcher-indicator" role="img" :aria-label="watcherLabel()" :title="watcherLabel()"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></svg><span>Смотрит</span></span>
        </div>
      </div>
    </article>
    <article class="participant participant-self voice-participant-self" :class="[{ talking: selfSpeaking && !selfDeafened && !selfMicrophoneMuted && !selfMicrophoneUnavailable }, localScreen() ? 'participant--streaming' : 'participant--voice-only']" data-testid="participant-card">
      <ParticipantScreenPreview v-if="localScreen()" :screen="localScreen()!" :selected="localScreen()?.id === selectedScreenStreamId" @select="emit('watchScreen', $event)" />
      <div v-else class="participant-voice-placeholder" aria-label="В голосовом канале">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 13v-2a9 9 0 0 1 18 0v2m-18 0h4v6H5a2 2 0 0 1-2-2v-4Zm18 0h-4v6h2a2 2 0 0 0 2-2v-4Z" /></svg>
        <span>В голосовом канале</span>
      </div>
      <div class="participant-card-info">
        <span class="avatar lg" :style="{ backgroundColor: avatarBackground(selfAccountId ?? selfName ?? 'Вы'), color: avatarForeground(selfAccountId ?? selfName ?? 'Вы') }" aria-hidden="true"><img v-if="avatarUrl(selfAccountId)" :src="avatarUrl(selfAccountId)" alt=""><template v-else>{{ initial(selfName ?? 'Вы') }}</template></span>
        <div class="participant-card-copy">
          <div class="participant-card-name-row">
            <span class="participant-name">{{ selfDisplayName(selfName) }}</span>
            <VoiceParticipantStatus class="participant-card-status" compact :deafened="selfDeafened" :microphone-muted="selfMicrophoneMuted" :microphone-unavailable="selfMicrophoneUnavailable" :speaking="selfSpeaking" />
          </div>
          <span v-if="selfAccountId && viewingRemoteScreen() && screenWatcherIds.includes(selfAccountId)" class="participant-watcher-indicator" role="img" :aria-label="watcherLabel()" :title="watcherLabel()"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></svg><span>Смотрит</span></span>
        </div>
      </div>
    </article>
  </section>
</template>
