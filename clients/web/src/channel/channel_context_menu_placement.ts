// Geometry and scroll-state helpers for the channel action menu (#948).
export const MENU_MARGIN = 8
export const ESTIMATED_MENU_WIDTH = 268
export const ESTIMATED_MENU_HEIGHT = 200
export interface ScrollBaseline { top: number; left: number }

export function clampMenuPosition(x: number, y: number, width: number, height: number): { x: number; y: number } {
  return { x: Math.max(MENU_MARGIN, Math.min(x, innerWidth - width - MENU_MARGIN)), y: Math.max(MENU_MARGIN, Math.min(y, innerHeight - height - MENU_MARGIN)) }
}

// Place below the anchor, flip above when the bottom edge has no room, then clamp.
export function placeMenu(element: HTMLElement, x: number, y: number, anchorRect: DOMRect | null): { x: number; y: number } {
  const width = element.offsetWidth || ESTIMATED_MENU_WIDTH
  const height = element.offsetHeight || ESTIMATED_MENU_HEIGHT
  if (!anchorRect) return clampMenuPosition(x, y, width, height)
  const below = anchorRect.bottom + 4
  const flipped = below + height + MENU_MARGIN <= innerHeight ? below : Math.max(MENU_MARGIN, anchorRect.top - height - 4)
  return clampMenuPosition(anchorRect.left, flipped, width, height)
}

export function isScrollable(element: Element): boolean {
  const { overflowX, overflowY } = getComputedStyle(element)
  return /auto|scroll|overlay/.test(`${overflowX}${overflowY}`)
}

// Baseline the trigger's scrollable ancestors when the menu opens, so a queued
// scroll event describing the already-held position cannot dismiss it.
export function seedScrollBaselines(trigger: HTMLElement | null, into: Map<EventTarget, ScrollBaseline>): void {
  let node = trigger?.parentElement
  while (node && node !== document.body) {
    if (isScrollable(node)) into.set(node, { top: node.scrollTop, left: node.scrollLeft })
    node = node.parentElement
  }
}

export function scrollBaselineUnchanged(target: EventTarget, baselines: Map<EventTarget, ScrollBaseline>): boolean {
  const baseline = baselines.get(target)
  if (!baseline || !(target instanceof Element)) return false
  return target.scrollTop === baseline.top && target.scrollLeft === baseline.left
}