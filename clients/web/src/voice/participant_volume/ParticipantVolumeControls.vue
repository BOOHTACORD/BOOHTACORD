<script setup lang="ts">
import ActionButton from '../../shared/action_button/ActionButton.vue'

const props = withDefaults(defineProps<{ participantName: string; volume: number; disabled?: boolean; disabledReason?: string | null; heading?: string }>(), { disabled: false, disabledReason: null, heading: 'Громкость участника' })
const emit = defineEmits<{ setVolume: [percent: number]; restoreVolume: []; resetVolume: [] }>()
function muted(): boolean { return props.volume === 0 }
function muteToggled(): void { if (muted()) emit('restoreVolume'); else emit('setVolume', 0) }
</script>
<template>
  <div class="participant-volume-controls">
    <span>{{ props.heading }}</span>
    <output>{{ props.volume }}%</output>
    <input :aria-label="`Громкость участника ${props.participantName}`" :aria-valuetext="`${props.volume} процентов`" type="range" min="0" max="200" step="1" :value="props.volume" :disabled="props.disabled" @input="emit('setVolume', Number(($event.target as HTMLInputElement).value))">
    <div class="participant-volume-actions">
      <ActionButton variant="secondary" :label="muted() ? 'Вернуть звук' : 'Приглушить для меня'" :disabled="props.disabled" @click="muteToggled" />
      <ActionButton variant="secondary" label="Сбросить 100%" :disabled="props.disabled" @click="emit('resetVolume')" />
    </div>
    <p class="participant-volume-note">Изменяется только то, как этот человек слышен текущему пользователю на данном устройстве. Это не выключает микрофон собеседника и не отключает его от комнаты.</p>
    <p v-if="props.disabled && props.disabledReason" class="participant-volume-reason" role="status">{{ props.disabledReason }}</p>
  </div>
</template>
<style scoped>
/* Geometry only: the shared ActionButton sheet owns the variant paint, the surfaces own the
   popup/popover box, so this owner keeps just the in-family layout and the compact control box. */
.participant-volume-actions { display: grid; gap: var(--gc-space-2); }
.participant-volume-actions > button.action-button { min-height: 40px; border-radius: var(--gc-radius-sm); padding: var(--gc-space-1) var(--gc-space-2); font-size: var(--gc-text-caption); line-height: var(--gc-line-caption); }
.participant-volume-note, .participant-volume-reason { margin: 0; font-size: var(--gc-text-caption); line-height: var(--gc-line-caption); overflow-wrap: anywhere; }
</style>