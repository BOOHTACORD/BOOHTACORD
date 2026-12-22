const focusableSelector = 'button:not([disabled]):not([tabindex="-1"]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// The live opener is the stable navigation point after the menu closes; a removed
// opener falls back to the same category's disclosure or the first navigation
// control, so dismissal never drops focus into the document body.
export function stableNavigationControl(trigger: HTMLElement | null, categoryName: string): HTMLElement | null {
  if (trigger?.isConnected) return trigger
  const navigation = document.querySelector<HTMLElement>('.channel-navigation')
  if (!navigation) return null
  const disclosures = Array.from(navigation.querySelectorAll<HTMLElement>('.channel-category-disclosure'))
  return disclosures.find(button => button.textContent?.trim() === categoryName.trim())
    ?? navigation.querySelector<HTMLElement>('button:not([disabled])')
    ?? null
}

// Tab/Shift+Tab continue the ordinary document order from the opener instead of
// the removed menu; without a neighbour in that direction focus stays on the opener.
export function focusAdjacentTo(opener: HTMLElement | null, shiftKey: boolean): void {
  const targets = Array.from(document.querySelectorAll<HTMLElement>(focusableSelector))
    .filter(element => element.getClientRects().length > 0)
  const index = opener ? targets.indexOf(opener) : -1
  const destination = (index >= 0 ? targets[index + (shiftKey ? -1 : 1)] : undefined)
    ?? (opener?.isConnected ? opener : null)
  destination?.focus()
}
