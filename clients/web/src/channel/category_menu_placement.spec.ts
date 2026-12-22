import { describe, expect, it } from 'vitest'
import { placeCategoryMenu } from './category_menu_placement'

describe('placeCategoryMenu', () => {
  it('keeps the measured box inside the viewport at all four edges', () => {
    const viewport = { width: 1008, height: 720 }
    const size = { width: 268, height: 460 }
    for (const anchor of [{ x: 4, y: 4 }, { x: 1004, y: 4 }, { x: 4, y: 716 }, { x: 1004, y: 716 }]) {
      const placed = placeCategoryMenu(viewport, anchor, size)
      expect(placed.x).toBeGreaterThanOrEqual(8)
      expect(placed.y).toBeGreaterThanOrEqual(8)
      expect(placed.x + size.width).toBeLessThanOrEqual(1008 - 8)
      expect(placed.y + placed.maxHeight).toBeLessThanOrEqual(720 - 8)
    }
  })

  it('keeps the anchor point when the box fits below it', () => {
    expect(placeCategoryMenu({ width: 1008, height: 720 }, { x: 120, y: 200 }, { width: 268, height: 220 }))
      .toEqual({ x: 120, y: 200, maxHeight: 220 })
  })

  it('flips above the anchor when only the upper side fits', () => {
    expect(placeCategoryMenu({ width: 1008, height: 720 }, { x: 120, y: 600 }, { width: 268, height: 220 }))
      .toEqual({ x: 120, y: 380, maxHeight: 220 })
  })

  it('pins to the margin and bounds the scroller when neither side fits', () => {
    expect(placeCategoryMenu({ width: 1008, height: 300 }, { x: 120, y: 150 }, { width: 268, height: 900 }))
      .toEqual({ x: 120, y: 8, maxHeight: 284 })
  })

  it('shifts horizontally inside a narrower viewport', () => {
    const placed = placeCategoryMenu({ width: 320, height: 568 }, { x: 300, y: 100 }, { width: 268, height: 220 })
    expect(placed.x).toBe(320 - 8 - 268)
    expect(placed.x + 268).toBeLessThanOrEqual(320 - 8)
    expect(placed.maxHeight).toBe(220)
  })

  it('never produces negative geometry on degenerate viewports', () => {
    const placed = placeCategoryMenu({ width: 8, height: 8 }, { x: 4, y: 4 }, { width: 268, height: 900 })
    expect(placed.x).toBeGreaterThanOrEqual(0)
    expect(placed.y).toBeGreaterThanOrEqual(0)
    expect(placed.maxHeight).toBeGreaterThanOrEqual(0)
  })
})
