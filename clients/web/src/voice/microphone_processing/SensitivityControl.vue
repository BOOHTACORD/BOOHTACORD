<script setup lang="ts">
import { computed } from 'vue'
import { microphoneSettings, microphoneMeter, microphoneSettingsError, setMicrophoneSettings } from './runtime'
import ActionButton from '../../shared/action_button/ActionButton.vue'
defineProps<{ vad: boolean }>()
const position = (db: number) => Math.max(0, Math.min(100, (db + 90) / 90 * 100))
const threshold = computed(() => position(microphoneSettings.value.vadThresholdDb))
function change(event: Event) { setMicrophoneSettings({ ...microphoneSettings.value, vadThresholdDb: Number((event.target as HTMLInputElement).value) }) }
// The sensitivity reset stays enabled in every mode — in PTT the slider is natively disabled while
// the saved inactive threshold is still resettable — and this control renders no busy or disabled
// gate, so the named owner reset is the synchronous admission authority: it changes only
// vadThresholdDb to -50 through the real runtime, leaving the mode, the slider gate, the meter,
// the status alerts and the focus untouched. The reset is synchronous, so no busy state is needed.
function resetSensitivity(): void {
  setMicrophoneSettings({ ...microphoneSettings.value, vadThresholdDb: -50 })
}
</script>
<template>
  <div class="microphone-control">
    <label for="microphone-vad-threshold">Чувствительность <output>{{ microphoneSettings.vadThresholdDb }} dBFS</output></label>
    <input id="microphone-vad-threshold" type="range" min="-70" max="-20" step="1" :value="microphoneSettings.vadThresholdDb" :disabled="!vad" :aria-valuetext="`${microphoneSettings.vadThresholdDb} dBFS`" @input="change">
    <div class="microphone-control-labels"><span>Слышно тихую речь</span><span>Меньше фоновых звуков</span></div>
    <p v-if="!vad">В режиме PTT порог не используется.</p>
    <div class="microphone-level" role="meter" aria-label="Уровень микрофона до усиления" aria-valuemin="-90" aria-valuemax="0" :aria-valuenow="microphoneMeter.levelDb" :aria-valuetext="`${Math.round(microphoneMeter.levelDb)} dBFS`">
      <span :style="{ width: position(microphoneMeter.levelDb) + '%' }" /><i :style="{ left: threshold + '%' }" />
    </div>
    <small>Линия — порог активации. Уровень доступен при включённом микрофоне в звонке.</small>
    <ActionButton variant="secondary" label="Сбросить чувствительность" @click="resetSensitivity" />
    <p v-if="microphoneMeter.status === 'unsupported' || microphoneMeter.status === 'error'" role="alert">Обработка микрофона недоступна. Отправка звука выключена.</p>
    <p v-if="microphoneSettingsError" role="alert">{{ microphoneSettingsError }}</p>
  </div>
</template>
<style scoped>
.microphone-control { display:grid; min-width:0; grid-template-columns:minmax(0,1fr); gap:8px; margin-block:16px; overflow-wrap:anywhere; }
label,.microphone-control-labels { display:flex; justify-content:space-between; gap:12px; }
input { width:100%; box-sizing:border-box; margin-inline:0; } small,.microphone-control-labels { color:var(--text-muted); }
.microphone-level { position:relative; height:10px; border-radius:5px; background:var(--bg-elevated,#20283a); }
.microphone-level span { display:block; height:100%; background:var(--accent,#7084ff); border-radius:5px; }
.microphone-level i { position:absolute; top:-3px; width:2px; height:16px; background:var(--text-primary,#fff); }
button { justify-self:start; }
/* The shared ActionButton owns the semantic paint; the owner keeps the gc-button--secondary box the
   sensitivity reset always had. The owner-local scroll margin keeps the whole 5px focus-ring reach
   inside the scrolling audio-settings viewport on a natural Tab walk: the default focus scroll
   aligns the control flush with the scrollport edge, which clips the ring at the viewport edge. */
.microphone-control > button.action-button {
  min-inline-size: 0; max-inline-size: 100%;
  min-block-size: max(var(--gc-size-control), 2.25rem);
  border-radius: var(--gc-radius-md);
  padding: var(--gc-space-2) var(--gc-space-3);
  color: var(--gc-text-primary);
  background: var(--gc-surface-raised);
  font-size: var(--gc-text-body); line-height: var(--gc-line-body); font-weight: var(--gc-weight-medium);
  scroll-margin: var(--gc-space-2);
}
@media (max-width: 720px), (pointer: coarse) { .microphone-control > button.action-button { min-block-size: max(var(--gc-size-touch), 2.75rem); } }
.microphone-control > button.action-button:not(:disabled):hover { background: var(--gc-surface-hover); }
.microphone-control > button.action-button:not(:disabled):active { background: var(--gc-surface-selected); }
.microphone-control > button.action-button:disabled { opacity: .48; cursor: not-allowed; }
</style>
