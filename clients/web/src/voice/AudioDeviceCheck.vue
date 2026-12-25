<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import type { AudioProcessingOptions } from './noise_suppression/types'
import { playSpeakerCheck, startMicrophoneCheck, type MicrophoneCheck } from './audio_check'
import ActionButton from '../shared/action_button/ActionButton.vue'
import { createSpeakerCheck } from './speaker_check/action'

const props = defineProps<{ inputId: string; outputId: string; processing: AudioProcessingOptions; connected: boolean; microphoneTrack?: MediaStreamTrack }>()
const level = ref(0)
const inputState = ref('Проверка микрофона выключена.')
const speaker = createSpeakerCheck({ outputId: () => props.outputId, play: playSpeakerCheck })
const outputBusy = speaker.busy, outputState = speaker.status
const inputBusy = ref(false)
let probe: MicrophoneCheck | null = null
let removeEndedListener: (() => void) | null = null
let timer: ReturnType<typeof setInterval> | null = null
let generation = 0

function stopInput(): void {
  generation++
  inputBusy.value = false
  if (timer) clearInterval(timer)
  timer = null
  removeEndedListener?.()
  removeEndedListener = null
  const old = probe
  probe = null
  level.value = 0
  inputState.value = 'Проверка микрофона выключена.'
  if (old) void old.stop()
}

function failInput(): void {
  generation++
  inputBusy.value = false
  if (timer) clearInterval(timer)
  timer = null
  removeEndedListener?.()
  removeEndedListener = null
  const old = probe
  probe = null
  level.value = 0
  inputState.value = 'Не удалось проверить микрофон. Проверьте разрешение и выбранное устройство.'
  if (old) void old.stop()
}

// The rendered disabled gate drops the focus to the body while the capture request is held, so the
// actual trigger and its focus state are captured before the first await; the focus returns only for
// the admitted generation, only while that trigger is still connected and the focus really fell to
// the body, so an independent focus is never stolen and an input change or an unmount never hands off.
async function toggleInput(event: MouseEvent): Promise<void> {
  if (inputBusy.value) return
  if (probe || timer) { stopInput(); return }
  const version = ++generation
  const trigger = event.currentTarget as HTMLElement
  const wasFocused = document.activeElement === trigger
  inputBusy.value = true
  inputState.value = 'Запрашиваем доступ к микрофону…'
  try {
    const started = await startMicrophoneCheck(props.inputId, undefined, undefined, { processing: props.processing, inCall: props.connected, borrowedTrack: props.connected ? props.microphoneTrack : undefined })
    if (version !== generation) { await started.stop(); return }
    probe = started
    removeEndedListener = started.onEnded(() => {
      if (version === generation) failInput()
    })
    inputState.value = props.connected ? 'Индикатор показывает уровень микрофона во время звонка.' : 'Говорите: индикатор показывает уровень микрофона.'
    timer = setInterval(() => { level.value = started.level() }, 100)
  } catch (cause) {
    if (version === generation) inputState.value = cause instanceof Error ? cause.message : 'Не удалось проверить микрофон. Проверьте разрешение и выбранное устройство.'
  } finally {
    if (version === generation) {
      inputBusy.value = false
      await nextTick()
      if (version === generation && wasFocused && trigger.isConnected && document.activeElement === document.body) trigger.focus()
    }
  }
}

// The rendered disabled gate drops the focus to the body while the signal is held, so the actual
// trigger and its focus state are captured here before the first await; the leaf returns the focus
// only for the admitted run, only while that trigger is still connected and the focus really fell
// to the body, so an independent focus is never stolen and an unmount never hands off.
const checkOutput = (event: MouseEvent): void => {
  const trigger = event.currentTarget as HTMLElement
  void speaker.run(trigger, document.activeElement === trigger)
}

watch(() => props.inputId, stopInput)
watch(() => [props.processing, props.connected, props.microphoneTrack], stopInput)
onBeforeUnmount(stopInput)
onBeforeUnmount(speaker.stop)
</script>

<template>
  <section class="audio-device-check" aria-label="Проверка звука на этом устройстве">
    <div class="audio-level-row"><span>Уровень входа</span><div class="audio-level-meter" role="meter" aria-label="Уровень микрофона" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="level"><i v-for="index in 28" :key="index" :class="{ active: index <= Math.round(level * 28 / 100) }" /></div></div>
    <div class="audio-device-check__actions">
      <ActionButton variant="secondary" :label="probe ? 'Остановить проверку микрофона' : 'Проверить микрофон'" busy-label="Запрос доступа…" :busy="inputBusy" :disabled="inputBusy" @click="toggleInput"><template #icon><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/></svg></template></ActionButton>
      <ActionButton variant="secondary" label="Тестовый звук" busy-label="Идёт сигнал…" :busy="outputBusy" :disabled="outputBusy" @click="checkOutput"><template #icon><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m11 5-6 4H2v6h3l6 4V5ZM15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14"/></svg></template></ActionButton>
    </div>
    <p v-if="probe || inputBusy || inputState !== 'Проверка микрофона выключена.'" role="status">{{ inputState }}</p>
    <p v-if="outputState" role="status">{{ outputState }}</p>
    <details class="audio-check-details"><summary>О проверке устройств</summary><p>Проверка локальная: она не подтверждает слышимость у другого участника.</p></details>
  </section>
</template>
<style scoped>
/* The shared ActionButton owns the semantic paint; this owner keeps the box and the typography the
   microphone trigger always had, because the gc-button rules that supplied the raised surface, the
   text-body label and the .48 disabled compositing stop matching once the control renders through
   the shared component. The owner-local scroll margin keeps the whole 5px focus-ring reach inside
   the scrolling audio-settings viewport on a natural Tab walk. */
.audio-device-check__actions > button.action-button { min-inline-size: 0; max-inline-size: 100%; font-size: var(--gc-text-body); line-height: var(--gc-line-body); font-weight: var(--gc-weight-medium); background: var(--gc-surface-raised); scroll-margin: var(--gc-space-2); }
.audio-device-check__actions > button.action-button:not(:disabled):hover { background: var(--gc-surface-hover); }
.audio-device-check__actions > button.action-button:not(:disabled):active { background: var(--gc-surface-selected); }
.audio-device-check__actions > button.action-button:disabled { opacity: .48; cursor: not-allowed; }
</style>
