<script setup lang="ts">
import { ref } from 'vue'
import { captureVoiceShortcutAssignment, formatVoiceShortcut, type VoiceShortcutAction, type VoiceShortcutBinding } from '../voice_shortcut'
import ActionButton from '../../shared/action_button/ActionButton.vue'
const props = defineProps<{ microphoneShortcut?: VoiceShortcutBinding | null; deafenShortcut?: VoiceShortcutBinding | null }>()
const emit = defineEmits<{ resetShortcuts: []; setShortcut: [action: VoiceShortcutAction, binding: VoiceShortcutBinding | null] }>()
const recordingShortcut = ref<VoiceShortcutAction | null>(null)
const shortcutActions: VoiceShortcutAction[] = ['microphone', 'deafen']
function captureShortcut(event: KeyboardEvent): void {
  const action = recordingShortcut.value
  if (!action) return
  captureVoiceShortcutAssignment(event, () => { recordingShortcut.value = null }, (binding) => emit('setShortcut', action, binding), () => emit('setShortcut', action, null))
}

function shortcutValue(action: VoiceShortcutAction): VoiceShortcutBinding | null {
  return action === 'microphone' ? props.microphoneShortcut ?? null : props.deafenShortcut ?? null
}

// The shortcut reset stays enabled in every state and renders no busy or disabled gate, so the
// named owner function is the synchronous admission authority: it clears the recording state and
// emits exactly the original resetShortcuts command, leaving both saved bindings' reset, their real
// persistence and the capture Escape/blur/conflict/clear semantics untouched. The reset is
// synchronous, so no busy state is needed.
function resetShortcuts(): void {
  recordingShortcut.value = null
  emit('resetShortcuts')
}
</script>
<template>
      <section class="audio-shortcuts-section" aria-labelledby="audio-shortcuts-title"><header><h2 id="audio-shortcuts-title">Быстрые клавиши</h2><p>Работают в активной вкладке, кроме полей ввода и диалогов.</p></header>
        <div v-for="shortcut in shortcutActions" :key="shortcut" class="audio-shortcut-row">
          <span>{{ shortcut === 'microphone' ? 'Микрофон' : 'Выключить звук' }}<small>{{ formatVoiceShortcut(shortcutValue(shortcut)) }}</small></span>
          <span class="audio-shortcut-actions"><button class="gc-button gc-button--secondary" type="button" :aria-label="`Назначить сочетание: ${shortcut === 'microphone' ? 'микрофон' : 'выключить звук'}`" :aria-keyshortcuts="shortcutValue(shortcut) ? formatVoiceShortcut(shortcutValue(shortcut)).replace(/^Ctrl/, 'Control') : undefined" @blur="recordingShortcut = null" @click="recordingShortcut = shortcut" @keydown="captureShortcut">{{ recordingShortcut === shortcut ? 'Нажмите сочетание…' : 'Назначить' }}</button><button v-if="shortcutValue(shortcut)" class="gc-button gc-button--ghost" type="button" @click="emit('setShortcut', shortcut, null)">Очистить</button></span>
        </div>
        <ActionButton variant="secondary" label="Сбросить быстрые клавиши" @click="resetShortcuts" />
      </section>
</template>
<style scoped>
/* The shared ActionButton owns the semantic paint; the owner keeps the gc-button--secondary box the
   shortcut reset always had. The owner-local scroll margin keeps the whole 5px focus-ring reach
   inside the scrolling audio-settings viewport on a natural Tab walk: the default focus scroll
   aligns the control flush with the scrollport edge, which clips the ring at the viewport edge
   (RED measured ring bottom 645 against a 640 viewport at 320x640 root 200 percent). */
.audio-shortcuts-section > button.action-button {
  min-inline-size: 0; max-inline-size: 100%;
  min-block-size: max(var(--gc-size-control), 2.25rem);
  border-radius: var(--gc-radius-md);
  padding: var(--gc-space-2) var(--gc-space-3);
  color: var(--gc-text-primary);
  background: var(--gc-surface-raised);
  font-size: var(--gc-text-body); line-height: var(--gc-line-body); font-weight: var(--gc-weight-medium);
  scroll-margin: var(--gc-space-2);
}
@media (max-width: 720px), (pointer: coarse) { .audio-shortcuts-section > button.action-button { min-block-size: max(var(--gc-size-touch), 2.75rem); } }
.audio-shortcuts-section > button.action-button:not(:disabled):hover { background: var(--gc-surface-hover); }
.audio-shortcuts-section > button.action-button:not(:disabled):active { background: var(--gc-surface-selected); }
.audio-shortcuts-section > button.action-button:disabled { opacity: .48; cursor: not-allowed; }
</style>
