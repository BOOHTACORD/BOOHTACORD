// The native regression for the 390 touch leaf's outside-tap geometry (issue #963 U09 B packet 17):
// the real-stack touch acceptance opens the participant menu from one row's trigger and closes it
// with one genuine outside tap, after which the tapped row's own profile action runs as a normal
// tap. The roster order varies between runs, so the open menu can cover another row's center (the
// 393 lifecycle's observed failure), and the browser's touch hit test diverges from elementFromPoint
// near the menu's edge — so the dismissal tap must stay in the widest clear viewport band, proven by
// a real hit read. These cases pin both orderings on the boxes the 390 probe actually measured
// (menu 280 wide clamped to x=102 at the 390 viewport; row x=95 w=271 h=44), the left-menu and
// no-clear-band honest-empty cases, and the sanitized record shape. Import-free like the other
// acceptance leaves; no browser and no node_modules are required.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { OUTSIDE_CLEARANCE, hitProofRecord, outsideTapPoint, rowCenterCovered } from './participant_menu_touch_geometry.mjs'

// The boxes the 390 touch probe measured on the real mounted roster: the menu placed over the row
// (the covered ordering) and below it (the open ordering), plus the 390x844 touch viewport.
const VIEWPORT = { width: 390, height: 844 }
const ROW = { x: 95, y: 218, width: 271, height: 44 }
const MENU_OVER_ROW = { x: 102, y: 220, width: 280, height: 416 }
const MENU_BELOW_ROW = { x: 102, y: 266, width: 280, height: 416 }

test('the covered ordering keeps the red-geometry fact and the dismissal tap stays clear of the menu', () => {
  assert.equal(rowCenterCovered(ROW, MENU_OVER_ROW), true)
  const tap = outsideTapPoint(MENU_OVER_ROW, VIEWPORT)
  assert.ok(tap !== null)
  assert.ok(MENU_OVER_ROW.x - tap.x >= OUTSIDE_CLEARANCE)
  assert.ok(tap.x >= 0 && tap.x <= VIEWPORT.width && tap.y >= 0 && tap.y <= VIEWPORT.height)
  assert.equal(tap.y, VIEWPORT.height / 2)
})

test('the open ordering records the row as uncovered and still taps clear of the menu', () => {
  assert.equal(rowCenterCovered(ROW, MENU_BELOW_ROW), false)
  const tap = outsideTapPoint(MENU_BELOW_ROW, VIEWPORT)
  assert.ok(tap !== null)
  assert.ok(MENU_BELOW_ROW.x - tap.x >= OUTSIDE_CLEARANCE)
})

test('a menu against the left border falls back to the right band', () => {
  const menu = { x: 8, y: 220, width: 280, height: 416 }
  const tap = outsideTapPoint(menu, VIEWPORT)
  assert.ok(tap !== null)
  assert.ok(tap.x - (menu.x + menu.width) >= OUTSIDE_CLEARANCE)
})

test('a menu leaving no clear band yields no tap point — the leaf must fail honestly, never force', () => {
  assert.equal(outsideTapPoint({ x: 0, y: 0, width: 390, height: 400 }, VIEWPORT), null)
})

test('the sanitized hit proof keeps booleans only', () => {
  const record = hitProofRecord({ centerCovered: true, hitOutsideMenu: true })
  assert.deepEqual(record, { centerCovered: true, hitOutsideMenu: true })
  assert.deepEqual(JSON.parse(JSON.stringify(record)), record)
  assert.deepEqual(Object.keys(record), ['centerCovered', 'hitOutsideMenu'])
  assert.deepEqual(hitProofRecord({ centerCovered: false, hitOutsideMenu: false }), { centerCovered: false, hitOutsideMenu: false })
})