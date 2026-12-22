import { onBeforeUnmount, onMounted, type Ref } from 'vue'
import { scrollBaselineUnchanged, type ScrollBaseline } from './channel_context_menu_placement'

// Document-level dismissal for the open channel menu (#948). Scroll dismissal
// ignores queued events describing a position already held when the menu opened.
export function useChannelMenuDismissal(
  isOpen: () => boolean,
  menuElement: Ref<HTMLElement | null>,
  baselines: Map<EventTarget, ScrollBaseline>,
  close: (restoreFocus?: boolean) => void,
): void {
  function dismissOnOutsidePointer(event: PointerEvent): void {
    if (!isOpen() || !(event.target instanceof Node) || menuElement.value?.contains(event.target)) return
    close(false)
  }
  function dismissOnEscape(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || !isOpen()) return
    event.preventDefault()
    event.stopPropagation()
    close(true)
  }
  function dismissOnScroll(event: Event): void {
    if (!isOpen()) return
    const target = event.target
    if (target instanceof Node && menuElement.value?.contains(target)) return
    if (scrollBaselineUnchanged(target as EventTarget, baselines)) return
    close(true)
  }
  function dismissOnFocusout(event: FocusEvent): void {
    if (!isOpen() || !(event.target instanceof Node) || !menuElement.value?.contains(event.target)) return
    const next = event.relatedTarget
    if (next instanceof Node && menuElement.value.contains(next)) return
    close(false)
  }
  onMounted(() => {
    document.addEventListener('pointerdown', dismissOnOutsidePointer, true)
    document.addEventListener('keydown', dismissOnEscape, true)
    document.addEventListener('scroll', dismissOnScroll, true)
    document.addEventListener('focusout', dismissOnFocusout)
  })
  onBeforeUnmount(() => {
    document.removeEventListener('pointerdown', dismissOnOutsidePointer, true)
    document.removeEventListener('keydown', dismissOnEscape, true)
    document.removeEventListener('scroll', dismissOnScroll, true)
    document.removeEventListener('focusout', dismissOnFocusout)
  })
}