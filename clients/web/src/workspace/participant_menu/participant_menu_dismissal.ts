import { onBeforeUnmount, onMounted, type Ref } from 'vue'

// Document-level dismissal for the open participant menu (issue #963 U09 B), mirroring the
// accepted channel menu dismissal leaf: an outside pointerdown or a focus loss that leaves the
// surface closes it without stealing focus, Escape closes it and hands focus back to the
// initiator through the composition's close. The composition owns the menu state and the close.
export function useParticipantMenuDismissal(
  isOpen: () => boolean,
  menuElement: Ref<HTMLElement | null>,
  close: (restoreFocus: boolean) => void,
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
  function dismissOnFocusout(event: FocusEvent): void {
    if (!isOpen() || !(event.target instanceof Node) || !menuElement.value?.contains(event.target)) return
    const next = event.relatedTarget
    if (next instanceof Node && menuElement.value.contains(next)) return
    close(false)
  }
  onMounted(() => {
    document.addEventListener('pointerdown', dismissOnOutsidePointer, true)
    document.addEventListener('keydown', dismissOnEscape, true)
    document.addEventListener('focusout', dismissOnFocusout)
  })
  onBeforeUnmount(() => {
    document.removeEventListener('pointerdown', dismissOnOutsidePointer, true)
    document.removeEventListener('keydown', dismissOnEscape, true)
    document.removeEventListener('focusout', dismissOnFocusout)
  })
}