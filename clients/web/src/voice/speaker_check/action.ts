import { nextTick, ref, type Ref } from 'vue'

export const SPEAKER_PENDING = 'Воспроизводим короткий сигнал…'
export const SPEAKER_PLAYED = 'Сигнал воспроизведён. Если его не слышно, проверьте громкость и динамик.'
export const SPEAKER_FAILED = 'Не удалось воспроизвести сигнал.'

export interface SpeakerCheckStages {
  // The selected output, read once at admission so a selection change during a held signal can
  // never retarget the run that is already playing.
  outputId: () => string
  // The real local speaker-check playback of that snapshot.
  play: (outputId: string) => Promise<void>
}

export interface SpeakerCheck {
  busy: Ref<boolean>
  status: Ref<string>
  // Explicit intent: admitted once while a signal plays; duplicates are never queued. The caller
  // hands over the real trigger and whether it held the focus, captured before the first await.
  run: (trigger: HTMLElement, wasFocused: boolean) => Promise<void>
  // Owner teardown: invalidates the admitted run so a late settle writes nothing and hands nothing off.
  stop: () => void
}

// The owner-local admission for one speaker-check signal. The busy ref is raised synchronously
// before the first await, because Vue renders the busy props only at flush: same-task duplicate
// clicks and later synthetic dispatches are refused here while the rendered control cannot gate
// them yet. The rendered disabled gate drops the focus to the body, so the focus returns only for
// the admitted run — rechecked after the render flush that releases the gate — only while that
// trigger is still connected and the focus actually fell to the body, so an independent focus is
// never stolen and an unmount never receives a stale handoff. The playback itself is never cut
// short: its own finally stays the single cleanup authority.
export function createSpeakerCheck(stages: SpeakerCheckStages): SpeakerCheck {
  const busy = ref(false)
  const status = ref('')
  let generation = 0
  async function run(trigger: HTMLElement, wasFocused: boolean): Promise<void> {
    if (busy.value) return
    const version = ++generation
    const outputId = stages.outputId()
    busy.value = true
    status.value = SPEAKER_PENDING
    try {
      await stages.play(outputId)
      if (version === generation) status.value = SPEAKER_PLAYED
    } catch (cause) {
      if (version === generation) status.value = cause instanceof Error ? cause.message : SPEAKER_FAILED
    } finally {
      if (version === generation) {
        busy.value = false
        await nextTick()
        if (version === generation && wasFocused && trigger.isConnected && document.activeElement === document.body) trigger.focus()
      }
    }
  }
  return { busy, status, run, stop: () => { generation++ } }
}