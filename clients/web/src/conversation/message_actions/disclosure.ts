import { nextTick, onBeforeUnmount, ref, watch } from 'vue'

export function useMessageActionDisclosure(target: () => string | null) {
  const actionsOpen = ref(false)
  const actionsToggle = ref<HTMLButtonElement | null>(null)
  const row = ref<HTMLElement | null>(null)
  let touchPress: { pointerId: number; x: number; y: number } | null = null
  let longPressTimer: number | null = null

  function cancelLongPress(): void {
    if (longPressTimer !== null) window.clearTimeout(longPressTimer)
    longPressTimer = null
    touchPress = null
  }

  const pickerOpen = ref(false)
  let pickerTrigger: HTMLElement | null = null

  function reset() {
    cancelLongPress()
    pickerOpen.value = false
    actionsOpen.value = false
    pickerTrigger = null
  }
  watch(target, reset)
  function closeActions() {
    if (pickerOpen.value) {
      pickerOpen.value = false
      if (pickerTrigger?.isConnected) pickerTrigger.focus()
      pickerTrigger = null
    } else if (actionsOpen.value) {
      actionsOpen.value = false
      actionsToggle.value?.focus()
    }
  }

  function togglePicker(event: MouseEvent) {
    if (pickerOpen.value) return closeActions()
    pickerTrigger = event.currentTarget as HTMLElement
    pickerOpen.value = true
    void nextTick(() => row.value?.querySelector<HTMLButtonElement>('.reaction-palette button')?.focus())
  }
  function toggleMenu() {
    if (actionsOpen.value) return reset()
    showMenu()
  }
  function showMenu() {
    reset()
    actionsOpen.value = true
    actionsToggle.value?.focus({ preventScroll: true })
  }
  function contextMenu(event: MouseEvent | KeyboardEvent) {
    if (!target() || !(event.target instanceof Element)) return
    if (event.target.closest('a, input, textarea, select, [contenteditable]')) return
    if (event instanceof MouseEvent && (event.target.closest('button, [role="button"]') || window.getSelection()?.isCollapsed === false)) return
    event.preventDefault()
    showMenu()
  }
  function rowKey(event: KeyboardEvent) {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) contextMenu(event)
    if (event.key === 'Escape' && (pickerOpen.value || actionsOpen.value)) {
      event.stopPropagation()
      closeActions()
    }
  }

  function onRowPointerDown(event: PointerEvent): void {
    if (!target()) return
    if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return
    if (!(event.target instanceof Element) || event.target.closest('button, a, input, textarea, select, [role="button"]')) return
    cancelLongPress()
    touchPress = { pointerId: event.pointerId, x: event.clientX, y: event.clientY }
    row.value?.focus({ preventScroll: true })
    const pointerId = event.pointerId
    longPressTimer = window.setTimeout(() => {
      if (touchPress?.pointerId !== pointerId) return
      if (window.getSelection()?.isCollapsed !== false) showMenu()
    }, 500)
  }

  function onRowPointerMove(event: PointerEvent): void {
    const press = touchPress
    if (press?.pointerId !== event.pointerId) return
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) cancelLongPress()
  }

  function onRowPointerEnd(event: PointerEvent): void {
    if (touchPress?.pointerId === event.pointerId) cancelLongPress()
  }

  function onRowFocusOut(event: FocusEvent): void {
    if (event.relatedTarget instanceof Node && row.value?.contains(event.relatedTarget)) return
    reset()
  }

  onBeforeUnmount(cancelLongPress)

  return {
    actionsOpen,
    actionsToggle,
    row,
    pickerOpen, togglePicker, toggleMenu, rowKey, contextMenu, reset,
    onRowPointerDown,
    onRowPointerMove,
    onRowPointerEnd,
    onRowFocusOut,
  }
}
