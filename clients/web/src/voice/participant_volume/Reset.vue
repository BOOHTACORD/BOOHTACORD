<script setup lang="ts">
import { nextTick, ref } from 'vue'
import ActionButton from '../../shared/action_button/ActionButton.vue'

const props = defineProps<{ reset: () => Promise<void>; warning?: string | null }>()
const busy = ref(false)
// The busy ref flips before the first await, so this owner—not ActionButton's post-flush busy prop—
// is the synchronous admission authority: same-task duplicates and later synthetic dispatches are
// refused at once. The actual trigger and its focus state are captured before the gate can drop
// them; the settled command returns focus only while this trigger is still connected and focus
// really fell to the body, so an independent focus is never stolen and an unmounted owner never
// receives a stale handoff.
async function resetClicked(event: MouseEvent): Promise<void> {
  if (busy.value) return
  busy.value = true
  const trigger = event.currentTarget as HTMLElement
  const wasFocused = document.activeElement === trigger
  try { await props.reset() }
  finally {
    busy.value = false
    await nextTick()
    if (wasFocused && trigger.isConnected && document.activeElement === document.body) trigger.focus()
  }
}
</script>
<template>
  <section class="audio-device-section">
    <ActionButton variant="secondary" label="Сбросить громкость участников и трансляций" busy-label="Сбрасываем громкость…" :busy="busy" :disabled="busy" @click="resetClicked" />
    <p>Возвращает громкость участников и демонстраций к 100% на этом устройстве.</p>
    <p v-if="warning" class="state state-error" role="status">{{ warning }}</p>
  </section>
</template>
<style scoped>
/* The shared ActionButton owns the semantic paint; this owner keeps the gc-button--secondary box the
   playback reset always had. The desktop card keeps the shared two-column grid track; only at the narrow
   breakpoint does the owner drop the content minimum and keep the shrinkable max-width fit, so the long
   label wraps instead of overflowing the playback card at 320px root text 200 percent. */
@media (max-width: 1023px) {
  .audio-playback-section .audio-device-section { min-width: 0; grid-template-columns: minmax(0, 1fr); }
}
.audio-playback-section .audio-device-section > button.action-button {
  min-inline-size: 0;
  max-inline-size: 100%;
  min-height: 44px;
  border-radius: var(--gc-radius-md);
  padding: var(--gc-space-2) var(--gc-space-3);
  font-size: var(--gc-text-body);
  line-height: var(--gc-line-body);
  font-weight: var(--gc-weight-medium);
  background: var(--gc-surface-raised);
}
.audio-playback-section .audio-device-section > button.action-button:not(:disabled):hover { background: var(--gc-surface-hover); }
.audio-playback-section .audio-device-section > button.action-button:not(:disabled):active { background: var(--gc-surface-selected); }
</style>