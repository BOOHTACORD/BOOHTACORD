// Focus and keyboard-order helpers for the channel action menu (#948, #955 U01/U09).
const TABBABLE_SELECTOR = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function menuItems(menu: HTMLElement): HTMLElement[] {
  return [...menu.querySelectorAll<HTMLElement>('button[role="menuitem"]:not(:disabled)')]
}

export function nextMenuItem(items: HTMLElement[], key: string, current: number): HTMLElement | null {
  if (!items.length) return null
  if (key === 'Home') return items[0]!
  if (key === 'End') return items.at(-1)!
  if (key === 'ArrowDown') return current < 0 || current >= items.length - 1 ? items[0]! : items[current + 1]!
  if (key === 'ArrowUp') return current <= 0 ? items.at(-1)! : items[current - 1]!
  return null
}

export function tabbableElements(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)].filter(element => {
    // Negative tabindex and popup items are not part of the page tab order (#948 R6).
    if (element.getAttribute('tabindex') === '-1') return false
    if (element.closest('[role="menu"]')) return false
    return element.getClientRects().length > 0
  })
}

// Continue the page tab order from the menu trigger, as if the menu were not open.
export function nextTabbableAfter(anchor: HTMLElement | null, backwards: boolean): HTMLElement | null {
  const focusables = tabbableElements()
  const index = anchor ? focusables.indexOf(anchor) : -1
  return focusables[index + (backwards ? -1 : 1)] ?? null
}

// Move roving focus and reveal the item by scrolling only the popup (#948 R6).
export function moveMenuFocus(menu: HTMLElement, key: string): string | null {
  const items = menuItems(menu)
  const next = nextMenuItem(items, key, items.indexOf(document.activeElement as HTMLElement))
  if (!next) return null
  next.focus({ preventScroll: true })
  revealMenuItem(menu, next)
  return next.dataset.menuAction ?? null
}

export function revealMenuItem(menu: HTMLElement, item: HTMLElement): void {
  const menuBox = menu.getBoundingClientRect()
  const itemBox = item.getBoundingClientRect()
  if (itemBox.top < menuBox.top) menu.scrollTop += itemBox.top - menuBox.top
  else if (itemBox.bottom > menuBox.bottom) menu.scrollTop += itemBox.bottom - menuBox.bottom
}

export function focusableIndex(element: HTMLElement | null): number {
  const navigation = element?.closest('.channel-navigation')
  if (!navigation || !element) return 0
  return [...navigation.querySelectorAll<HTMLElement>('button:not([disabled])')].indexOf(element)
}

export function restoreFocusToTrigger(trigger: HTMLElement | null, triggerIndex: number): void {
  if (trigger?.isConnected && trigger.getClientRects().length > 0) { trigger.focus({ preventScroll: true }); return }
  // The originating row may be gone; fall back to the nearest live navigation control.
  const navigation = document.querySelector<HTMLElement>('.channel-navigation')
  const focusables = navigation ? [...navigation.querySelectorAll<HTMLElement>('button:not([disabled])')].filter(button => button.getClientRects().length > 0) : []
  if (!focusables.length) return
  focusables[Math.max(0, Math.min(triggerIndex, focusables.length - 1))]?.focus({ preventScroll: true })
}