import { nextTick, onBeforeUnmount, ref, watch } from 'vue'

export function useViewerRosterNames(names: () => string) {
  const roster = ref<HTMLUListElement | null>(null)
  const overflowingNames = ref<Set<string>>(new Set())
  let nameResizeObserver: ResizeObserver | null = null

  function isOverflowing(key: string): boolean {
    return overflowingNames.value.has(key)
  }

  function placeNameHints(): void {
    const list = roster.value
    if (!list) return
    const bounds = list.getBoundingClientRect()
    for (const wrap of list.querySelectorAll<HTMLElement>('.voice-viewer-participant-name-wrap:is(:focus-within,:hover)')) {
      const hint = wrap.querySelector<HTMLElement>('[role="tooltip"]')
      if (!hint) continue
      const name = wrap.getBoundingClientRect()
      const below = bounds.bottom - name.bottom
      hint.classList.toggle('opens-above', below < hint.offsetHeight + 6 && name.top - bounds.top > below)
    }
  }

  function updateNameOverflow(): void {
    const next = new Set<string>()
    roster.value?.querySelectorAll<HTMLElement>('[data-roster-name]').forEach((name) => {
      const key = name.dataset.rosterName
      if (key && (name.scrollHeight > name.clientHeight + 1 || name.scrollWidth > name.clientWidth + 1)) next.add(key)
    })
    overflowingNames.value = next
    void nextTick(placeNameHints)
  }

  function observeNames(element: HTMLUListElement | null): void {
    nameResizeObserver?.disconnect()
    nameResizeObserver = null
    if (!element || typeof ResizeObserver === 'undefined') return
    nameResizeObserver = new ResizeObserver(updateNameOverflow)
    nameResizeObserver.observe(element)
    element.querySelectorAll<HTMLElement>('[data-roster-name]').forEach((name) => nameResizeObserver?.observe(name))
    void nextTick(updateNameOverflow)
  }

  watch(roster, observeNames, { flush: 'post' })
  watch(names, () => { void nextTick(updateNameOverflow) }, { flush: 'post' })
  onBeforeUnmount(() => nameResizeObserver?.disconnect())
  return { roster, isOverflowing, placeNameHints }
}
