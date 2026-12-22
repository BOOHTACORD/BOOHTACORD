export interface PlacementViewport { width: number; height: number }
export interface PlacementAnchor { x: number; y: number }
export interface PlacementSize { width: number; height: number }
export interface PlacementBox { x: number; y: number; maxHeight: number }

const margin = 8
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max))

// Places the measured menu box near its open anchor inside the viewport: keep the
// anchor point when the box fits below it, flip above when only the upper side
// fits, otherwise pin to the margin. The returned maxHeight bounds the inner
// scroller, so the box always stays inside the viewport regardless of content.
export function placeCategoryMenu(viewport: PlacementViewport, anchor: PlacementAnchor, size: PlacementSize): PlacementBox {
  const availableWidth = Math.max(0, viewport.width - 2 * margin)
  const availableHeight = Math.max(0, viewport.height - 2 * margin)
  const width = Math.min(Math.max(0, size.width), availableWidth)
  const maxHeight = Math.min(Math.max(0, size.height), availableHeight)
  const x = clamp(anchor.x, margin, Math.max(margin, viewport.width - margin - width))
  const fitsBelow = anchor.y + maxHeight <= viewport.height - margin
  const fitsAbove = anchor.y - maxHeight >= margin
  const raw = fitsBelow ? anchor.y : fitsAbove ? anchor.y - maxHeight : margin
  const y = clamp(raw, margin, Math.max(margin, viewport.height - margin - maxHeight))
  return { x, y, maxHeight }
}
