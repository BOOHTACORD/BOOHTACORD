import { ref, type Ref } from 'vue'

export interface AudioDeviceRefreshStages {
  // The owner's actual input preflight, catalogue scan and reconcile steps, in admission order.
  loadInput: () => Promise<unknown>
  load: () => Promise<unknown>
  reconcileInput: () => Promise<unknown>
}

export interface AudioDeviceRefresh {
  pending: Ref<boolean>
  // Explicit intent: admitted once while anything is pending; duplicates are never queued.
  request: (done?: () => void) => Promise<void>
  // Hardware reconciliation: while pending it coalesces into a single latest follow-up.
  deviceChanged: () => Promise<void>
}

// The owner-local admission for the audio device refresh pipeline. The pending ref is raised
// synchronously before the first loadInput await, because Vue renders the busy props only at
// flush: same-task duplicate explicit clicks are refused here while the rendered control cannot
// gate them yet. A real devicechange is not a user duplicate: during pending work it raises one
// coalesced follow-up so the newest catalogue lands after the admitted pipeline instead of being
// dropped or queued without bound, and once idle it runs its own pass. The store's scanSequence
// stale guard stays the last-resort result authority, and nothing here aborts a pipeline on
// owner teardown, so an unmounted surface simply never receives a focus handoff.
export function createAudioDeviceRefresh(stages: AudioDeviceRefreshStages): AudioDeviceRefresh {
  const pending = ref(false)
  let followUp = false
  async function run(done?: () => void): Promise<void> {
    pending.value = true
    try {
      do {
        followUp = false
        await stages.loadInput()
        await stages.load()
        await stages.reconcileInput()
      } while (followUp)
    } finally {
      pending.value = false
      done?.()
    }
  }
  return {
    pending,
    request: (done?: () => void) => (pending.value ? Promise.resolve() : run(done)),
    deviceChanged: () => { if (pending.value) { followUp = true; return Promise.resolve() } return run() },
  }
}