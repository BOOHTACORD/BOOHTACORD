<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{ active: boolean; status: string }>()
const host = ref<HTMLElement>()
const minimum = ref<HTMLElement>()
const panel = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const compact = ref(false)
const open = ref(false)
let observer: ResizeObserver | undefined

function focusControls() {
  const action = panel.value?.querySelector<HTMLElement>('.voice-actions button:enabled')
    ?? panel.value?.querySelector<HTMLElement>('.voice-dock button:enabled')
  if (action) action.focus()
  else panel.value?.focus()
}
function reveal() {
  open.value = compact.value
  void nextTick(focusControls)
}
function close() {
  if (!open.value) return
  open.value = false
  void nextTick(() => trigger.value?.focus())
}
function onPanelClick(event: MouseEvent) {
  if (event.target instanceof Element && event.target.closest('.near-audio-settings')) close()
}
function escape(event: KeyboardEvent) {
  if (!open.value || event.defaultPrevented || panel.value?.querySelector('details[open]')) return
  event.preventDefault()
  event.stopPropagation()
  close()
}
function measure() {
  if (!host.value || !minimum.value) return
  const narrow = host.value.clientWidth < minimum.value.offsetWidth
  if (compact.value === narrow) return
  const focused = document.activeElement
  const moveToTrigger = narrow && panel.value?.contains(focused)
  const moveToControls = !narrow && (trigger.value === focused || focused === panel.value?.querySelector('.near-close'))
  compact.value = narrow
  open.value = false
  if (moveToTrigger) void nextTick(() => trigger.value?.focus())
  if (moveToControls) void nextTick(focusControls)
}
onMounted(() => {
  observer = new ResizeObserver(measure)
  observer.observe(host.value!)
  observer.observe(minimum.value!)
  measure()
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => props.active, active => { if (!active) open.value = false })
defineExpose({ reveal, close })
</script>

<template>
  <div ref="host" class="voice-layout" :class="{ 'with-voice': active, compact }">
    <div class="near-measure" aria-hidden="true"><i ref="minimum"></i></div>
    <slot />
    <button v-if="active && compact" ref="trigger" class="near-trigger" type="button" aria-controls="voice-nearby"
      data-testid="voice-nearby-toggle" :aria-expanded="open" @click="open ? close() : reveal()">
      Разговор · {{ status }}
    </button>
    <aside v-if="active" v-show="!compact || open" id="voice-nearby" ref="panel" tabindex="-1"
      aria-label="Разговор рядом" class="voice-nearby" @keydown.esc="escape" @click="onPanelClick">
      <header>
        <strong>Разговор рядом</strong>
        <button v-if="compact" class="near-close" type="button" aria-label="Свернуть разговор" @click="close">×</button>
      </header>
      <slot name="roster" />
      <slot name="controls" />
    </aside>
  </div>
</template>

<style scoped>
.voice-layout { position: relative; display: grid; height: 100%; min-height: 0; grid-template: minmax(0, 1fr) / minmax(0, 1fr); }
.near-measure { position: absolute; overflow: hidden; width: 0; height: 0; }
.near-measure i { display: block; width: calc(300px + 30rem); }
.voice-layout.with-voice:not(.compact) { grid-template-columns: minmax(0, 1fr) clamp(248px, 22vw, 300px); }
.voice-layout.with-voice.compact { grid-template-rows: minmax(0, 1fr) auto; }
.voice-nearby {
  display: flex;
  min-height: 0;
  min-width: 0;
  flex-direction: column;
  overflow: auto;
  border-left: 1px solid var(--gc-border-subtle);
  background: var(--gc-sidebar);
}
.voice-layout:has(.voice-viewer-participant-strip) .voice-nearby :deep(.participant-list) { display: none; }
.voice-nearby header { display: flex; padding: 8px 12px; align-items: center; justify-content: space-between; gap: 8px; overflow-wrap: anywhere; }
.voice-nearby :deep(.participant-list) { flex: 1 1 auto; min-height: 64px; }
.compact .voice-nearby { position: absolute; inset: 0 0 0 auto; z-index: 20; width: min(100%, 300px); box-shadow: var(--gc-shadow-shell); }
.near-close, .near-trigger { min-height: 44px; min-width: 44px; background: var(--gc-surface-raised); color: var(--gc-text-primary); border: 0; cursor: pointer; }
.near-trigger { font-size: .875rem; overflow-wrap: anywhere; border-top: 1px solid var(--gc-border-subtle); }
.voice-nearby :deep(.voice-dock) { position: relative; flex: none; margin-top: auto; padding: 12px; }
.voice-nearby :deep(.voice-dock-headset) { display: none; }
.voice-nearby :deep(.voice-actions) { display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-start; }
.voice-nearby :deep(.voice-icon-button) { width: 44px; height: 44px; }
.voice-nearby :deep(.voice-room-controls__leave) { margin-left: auto; background: var(--gc-danger-solid); color: var(--gc-on-danger); }
.voice-nearby :deep(.voice-status), .voice-nearby :deep(.voice-dock-subtitle) { white-space: normal; overflow-wrap: anywhere; line-height: 1.3; }
</style>
