import { type Page, expect } from '@playwright/test'
import { cardMenuTrigger } from './voice_card_menu_support'

// Pure, Node-safe probe helpers for the card-name hit-zone leaf (issue #963 U09 B follow-up):
// the live name-zone facts and their fixed-contract assertions, split out of the spec the way the
// voice_tree_drawer_probe precedent does (specs must not import fixture-support chains).
export const LONG_NAME = 'длинное-имя-участника-для-геометрии-карточки'

export interface NameZoneFacts {
  glyphsUnderTrigger: number; glyphPoints: number; glyphPointsOnName: number; ellipsisGap: number
  targetX: number; targetY: number; iconCenterClear: boolean; summaryCoversIconCenter: boolean
}

/** Live name-zone facts from the real row: every rendered glyph's range against the trigger box,
 * the clip-edge gap to the trigger and the elementFromPoint answer at each rendered glyph point. */
export async function nameZoneFacts(page: Page): Promise<NameZoneFacts> {
  return cardMenuTrigger(page, LONG_NAME).evaluate((trigger): NameZoneFacts => {
    const card = trigger.closest('.participant') as HTMLElement
    const nameButton = card.querySelector('.participant-name-trigger') as HTMLElement
    const icon = card.querySelector('.voice-person-state-icon') as HTMLElement
    const summary = card.querySelector('.participant-volume summary') as HTMLElement
    const tb = trigger.getBoundingClientRect(), nb = nameButton.getBoundingClientRect()
    const ib = icon.getBoundingClientRect(), sb = summary.getBoundingClientRect()
    const cs = getComputedStyle(nameButton)
    const contentEdge = nb.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth)
    const textNode = nameButton.firstChild as Text
    const range = document.createRange()
    let glyphsUnderTrigger = 0, glyphPoints = 0, glyphPointsOnName = 0
    let targetX = -1, targetY = -1, lastX = -1, lastY = -1
    for (let i = 0; i < textNode.length; i += 1) {
      range.setStart(textNode, i); range.setEnd(textNode, i + 1)
      const rects = range.getClientRects()
      if (!rects.length) continue
      const r = rects[rects.length - 1]
      // Only a rendered glyph counts: a clipped glyph keeps a phantom layout rect extending past
      // the clip edge that is never painted, so it can neither cover nor steal anything visibly.
      if (r.right > contentEdge + 0.5 || (r.top + r.bottom) / 2 >= nb.bottom || (r.top + r.bottom) / 2 < nb.top) continue
      if (r.left < tb.right && r.right > tb.left) glyphsUnderTrigger += 1
      const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2
      glyphPoints += 1
      const top = document.elementFromPoint(x, y)
      if (top === nameButton || nameButton.contains(top)) glyphPointsOnName += 1
      // The trailing-most rendered glyph strictly under the trigger is the action's target; with
      // the reservation in place none lies under it, so the trailing-most rendered glyph answers.
      if (x > tb.left + 1 && x < tb.right - 1 && (targetX < 0 || x > targetX)) { targetX = x; targetY = y }
      if (lastX < 0 || x > lastX) { lastX = x; lastY = y }
    }
    range.detach()
    if (targetX < 0) { targetX = lastX; targetY = lastY }
    const icx = (ib.left + ib.right) / 2, icy = (ib.top + ib.bottom) / 2
    return {
      glyphsUnderTrigger, glyphPoints, glyphPointsOnName, ellipsisGap: tb.left - contentEdge,
      targetX, targetY, iconCenterClear: tb.right < icx || tb.left > icx,
      summaryCoversIconCenter: sb.left <= icx && icx <= sb.right && sb.top <= icy && icy <= sb.bottom,
    }
  })
}

/** The fixed contract at one real card: nothing of the name renders under the trigger, every
 * rendered glyph point answers the name, and the U17 overlay geometry stays untouched. */
export function expectNameZoneClear(f: NameZoneFacts): void {
  expect(f.glyphsUnderTrigger, 'no rendered name glyph lies under the trigger').toBe(0)
  expect(f.ellipsisGap, 'the name ellipsizes at least 4px before the trailing trigger').toBeGreaterThanOrEqual(4)
  expect(f.glyphPointsOnName, 'every rendered glyph point answers the name button').toBe(f.glyphPoints)
  // The reservation narrows the content, so a long name renders fewer glyphs at 200% wide (4);
  // the floor only guards against a vacuously empty scan — the tap assertion catches those.
  expect(f.glyphPoints).toBeGreaterThan(3)
  expect(f.iconCenterClear && !f.summaryCoversIconCenter, 'status, volume and menu have separate targets').toBe(true)
}