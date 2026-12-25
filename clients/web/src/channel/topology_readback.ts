import { computed, nextTick, ref, watch, type ComputedRef, type Ref } from 'vue'

export interface ChannelReadbackOptions {
  // The actual store loading: the owner's busy signal and the shared admission's settle signal.
  topologyRefreshing: () => boolean
  // The owner's mutation pending: a held owner mutation refuses a new readback the same way.
  editorPending: () => boolean
  // The shared cross-owner admission from the common owner; absent in standalone mounts, where
  // the owner's local pending ref stays the only admission authority.
  admitReadback?: () => boolean
  // The owner's selected channel: the recorded selection must still match at release.
  selection: () => string
  // The owner's changed event: only an admitted explicit readback emits it.
  changed: () => void
  // The control that receives the focus when the admitted trigger disappears or stays disabled.
  focusFallback: () => HTMLElement | null
}

export interface ChannelReadback {
  busy: ComputedRef<boolean>
  pending: Ref<boolean>
  request: (event: MouseEvent) => void
  release: () => Promise<void>
  // Records a readback hold with its focus trigger: an explicit request records the actually
  // focused trigger, the successful mutation's automatic tail records its pre-mutation target.
  latch: (trigger: HTMLElement | null, selection: string, focused: boolean) => void
}

// The common owner's shared explicit-readback admission: one synchronous latch across all owners,
// so same-task cross-owner duplicates are refused before the actual prop flush and only the
// admitted owner emits the single explicit GET. The latch lifts when the actual loading falls or,
// in a standalone mount where no readback ever rises, on the next tick. Future destructive
// topology readback consumers (archive/voice) accept the same callback unchanged.
export function createSharedReadbackAdmission(refreshing: () => boolean): () => boolean {
  let latched = false
  watch(refreshing, (current, previous) => { if (previous && !current) latched = false })
  return () => {
    if (latched) return false
    latched = true
    void nextTick(() => { if (!refreshing()) latched = false })
    return true
  }
}

// The owner's bounded readback state: the local pending ref stays the synchronous admission
// authority (Vue updates the busy props only at render flush), the shared admission refuses the
// cross-owner duplicates, and a recorded trigger regains focus only when it actually held focus,
// the selection is unchanged, the focus actually fell to the body and the trigger is still
// connected and enabled — an independent focus is never stolen from.
export function createChannelReadback(options: ChannelReadbackOptions): ChannelReadback {
  const pending = ref(false)
  const busy = computed(() => pending.value || options.topologyRefreshing())
  let trigger: HTMLElement | null = null
  let hadFocus = false
  let selection = ''

  watch(() => options.topologyRefreshing(), (current, previous) => {
    if (previous && !current) void release()
  })

  function latch(triggered: HTMLElement | null, recorded: string, focused: boolean): void {
    pending.value = true
    trigger = triggered
    hadFocus = focused
    selection = recorded
    void nextTick(() => { if (!options.topologyRefreshing()) void release() })
  }

  function request(event: MouseEvent): void {
    if (pending.value || options.topologyRefreshing() || options.editorPending()) return
    if (options.admitReadback && !options.admitReadback()) return
    latch(event.currentTarget as HTMLElement, options.selection(), document.activeElement === event.currentTarget)
    options.changed()
  }

  async function release(): Promise<void> {
    if (!pending.value) return
    pending.value = false
    const admitted = trigger, focus = hadFocus, recorded = selection
    trigger = null
    hadFocus = false
    await nextTick()
    if (!focus || recorded !== options.selection()) return
    if (document.activeElement !== document.body && document.activeElement !== admitted) return
    if (admitted?.isConnected && !admitted.hasAttribute('disabled')) admitted.focus()
    else options.focusFallback()?.focus()
  }

  return { busy, pending, request, release, latch }
}
