import { ref, type Ref } from 'vue'

// Roving tabindex navigation for the open category menu: exactly one enabled
// item carries tabindex=0, a disabled item is never a stop, ArrowUp/ArrowDown/
// Home/End move focus within the enabled set, and Tab hands control back to the
// opener's neighbour instead of trapping focus inside the menu.
export function useCategoryMenuRovingFocus(menu: Ref<HTMLElement | null>, onExit: (shiftKey: boolean) => void) {
  const activeItem = ref<HTMLButtonElement | null>(null)
  function enabledMenuItems(): HTMLButtonElement[] {
    return Array.from(menu.value?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not([disabled])') ?? [])
  }
  function hasEnabledItems(): boolean { return enabledMenuItems().length > 0 }
  function menuitemTabindex(key: string): number {
    const element = menu.value?.querySelector<HTMLButtonElement>(`[data-menuitem="${key}"]`)
    return element && element === activeItem.value && !element.disabled ? 0 : -1
  }
  function focusMenuItem(index: number, scroll = true): void {
    const items = enabledMenuItems()
    if (!items.length) return
    const target = items[(index + items.length) % items.length]!
    activeItem.value = target
    target.focus()
    if (scroll) target.scrollIntoView({ block: 'nearest' })
  }
  function moveActiveItem(delta: number): void {
    const items = enabledMenuItems()
    const current = items.indexOf(activeItem.value as HTMLButtonElement)
    focusMenuItem(current < 0 ? (delta > 0 ? 0 : items.length - 1) : current + delta)
  }
  function onMenuKeydown(event: KeyboardEvent): void {
    if (!menu.value) return
    switch (event.key) {
      case 'ArrowDown': event.preventDefault(); moveActiveItem(1); break
      case 'ArrowUp': event.preventDefault(); moveActiveItem(-1); break
      case 'Home': event.preventDefault(); focusMenuItem(0); break
      case 'End': event.preventDefault(); focusMenuItem(-1); break
      case 'Tab': event.preventDefault(); onExit(event.shiftKey); break
    }
  }
  return { activeItem, menuitemTabindex, focusMenuItem, onMenuKeydown, hasEnabledItems }
}