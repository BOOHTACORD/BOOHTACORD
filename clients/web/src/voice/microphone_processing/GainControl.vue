<script setup lang="ts">
import { microphoneSettings, microphoneMeter, setMicrophoneSettings } from './runtime'
import ActionButton from '../../shared/action_button/ActionButton.vue'
const props = withDefaults(defineProps<{ agc: boolean; showClipping?: boolean }>(), { showClipping: true })
function change(event: Event) { setMicrophoneSettings({ ...microphoneSettings.value, microphoneGainPercent: Number((event.target as HTMLInputElement).value) }) }
// The shared ActionButton forwards synthetic click events even while the native disabled gate is
// rendered, so the owner — not the disabled attribute — is the authority for the reset: while AGC
// owns the level every intent is refused and the remembered manual value survives untouched; only
// an admitted reset restores 100 synchronously, leaving the slider, the stored value, the clipping
// status and the AGC semantics unchanged. The reset is synchronous, so no busy state is needed.
function resetGain(): void {
  if (props.agc) return
  setMicrophoneSettings({ ...microphoneSettings.value, microphoneGainPercent: 100 })
}
</script>
<template>
  <div class="microphone-gain">
    <label for="microphone-input-gain">Громкость микрофона <output>{{ agc ? '100' : microphoneSettings.microphoneGainPercent }}%</output></label>
    <input id="microphone-input-gain" type="range" min="0" max="200" step="1" :disabled="agc" :value="microphoneSettings.microphoneGainPercent" :aria-valuetext="agc ? 'Управляется автоматически' : `${microphoneSettings.microphoneGainPercent}%`" @input="change">
    <p v-if="agc">Управляется автоматически. Ручное значение сохранено: {{ microphoneSettings.microphoneGainPercent }}%.</p>
    <p v-else>Усиление отправляемого сигнала. 100% — без дополнительного усиления.</p>
    <p v-if="showClipping" role="status">{{ microphoneMeter.clipping ? 'Перегрузка: уменьшите громкость микрофона.' : 'Перегрузка не обнаружена.' }}</p>
    <ActionButton variant="secondary" label="Сбросить громкость" :disabled="agc" @click="resetGain" />
  </div>
</template>
<style scoped>
.microphone-gain { display:grid; gap:8px; margin-block:16px; }
label { display:flex; justify-content:space-between; gap:12px; } input { width:100%; }
/* The shared ActionButton owns the semantic paint; the owner keeps the gc-button--secondary box the
   gain reset always had. The owner-local scroll margin keeps the whole 5px focus-ring reach inside
   the scrolling audio-settings viewport on a natural Tab walk: the default focus scroll aligns the
   control flush with the scrollport edge, which clips the ring at the viewport edge. */
.microphone-gain > button.action-button {
  min-inline-size: 0; max-inline-size: 100%;
  min-block-size: max(var(--gc-size-control), 2.25rem);
  border-radius: var(--gc-radius-md);
  padding: var(--gc-space-2) var(--gc-space-3);
  color: var(--gc-text-primary);
  background: var(--gc-surface-raised);
  font-size: var(--gc-text-body); line-height: var(--gc-line-body); font-weight: var(--gc-weight-medium);
  scroll-margin: var(--gc-space-2);
}
@media (max-width: 720px), (pointer: coarse) { .microphone-gain > button.action-button { min-block-size: max(var(--gc-size-touch), 2.75rem); } }
.microphone-gain > button.action-button:not(:disabled):hover { background: var(--gc-surface-hover); }
.microphone-gain > button.action-button:not(:disabled):active { background: var(--gc-surface-selected); }
.microphone-gain > button.action-button:disabled { opacity: .48; cursor: not-allowed; }
</style>
