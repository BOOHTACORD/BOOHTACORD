// The 390 touch leaf's outside-tap geometry (issue #963 U09 B packet 17): the real-stack touch
// acceptance opens the participant menu from one row's trigger and closes it with one genuine
// outside tap, after which the tapped row's own profile action runs as a normal tap. The roster
// order varies between runs, so the open menu can cover another row's center (the 393 lifecycle's
// observed failure: the default center tap timed out on the row directly below the member row) —
// and the browser's touch hit test does not agree with elementFromPoint near a menu's edge: a
// touch measured 5px from the menu's edge targeted the menu while elementFromPoint said the row
// beneath. The dismissal tap therefore stays in the widest viewport band the menu leaves clear,
// well away from its touchable edge; the caller proves the point with a real elementFromPoint read
// and records only the sanitized hit proof — never a forced tap. Import-free like the other
// acceptance leaves; covered by participant_menu_touch_geometry.test.mjs.

/** Keep the outside tap well clear of the menu's touchable edge and of the viewport borders. */
export const OUTSIDE_CLEARANCE = 16
export const OUTSIDE_EDGE_BIAS = 24

/**
 * The honest outside-dismissal tap point: a point in the widest viewport band the menu's box leaves
 * clear (left band preferred, right band otherwise), biased toward the viewport edge and always
 * OUTSIDE_CLEARANCE away from the menu, so the browser's touch hit test cannot capture the tap
 * toward the menu's touchable edge. Null when the menu leaves no clear band — the caller then fails
 * honestly instead of forcing a tap.
 */
export function outsideTapPoint(menuBox, viewport) {
  const y = viewport.height / 2
  const leftBand = menuBox.x - OUTSIDE_CLEARANCE
  if (leftBand >= OUTSIDE_CLEARANCE) return { x: Math.min(leftBand / 2, OUTSIDE_EDGE_BIAS), y }
  const rightBand = viewport.width - (menuBox.x + menuBox.width + OUTSIDE_CLEARANCE)
  if (rightBand >= OUTSIDE_CLEARANCE) return { x: viewport.width - Math.min(rightBand / 2, OUTSIDE_EDGE_BIAS), y }
  return null
}

/** The red-geometry fact: the target row's center lands on the menu's box — exactly when a default
 * center tap's hit test fails. */
export function rowCenterCovered(rowBox, menuBox) {
  const center = { x: rowBox.x + rowBox.width / 2, y: rowBox.y + rowBox.height / 2 }
  return center.x >= menuBox.x && center.x <= menuBox.x + menuBox.width
    && center.y >= menuBox.y && center.y <= menuBox.y + menuBox.height
}

/** The sanitized hit proof: booleans only — never names, ids, tokens, coordinates or content. */
export function hitProofRecord({ centerCovered, hitOutsideMenu }) {
  return { centerCovered: Boolean(centerCovered), hitOutsideMenu: Boolean(hitOutsideMenu) }
}