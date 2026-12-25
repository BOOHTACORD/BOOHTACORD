import { nextTick } from 'vue'

// The owner-side focus contract of the reviewed comparison decisions, shared by the channel
// rename and channel order owners: a recorded target regains focus only when the focus actually
// fell to the body and the target is still connected and enabled, so an independent focus is
// never stolen from. The getter resolves after the render flush, when the review has already
// disappeared and the retained owner control is re-admitted.
export function restoreDecisionFocus(get: () => HTMLElement | null): Promise<void> {
  return nextTick().then(() => {
    const target = get()
    if (!target) return
    if (document.activeElement !== document.body || !target.isConnected || target.hasAttribute('disabled')) return
    target.focus()
  })
}