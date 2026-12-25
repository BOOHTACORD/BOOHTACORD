// Sanitized held-state observations, their fail-closed boundary verdict and compact evidence
// report for the native kick boundary (issue #963 packet 15): one record per real browser command
// of the pending-attempt lifecycle, carrying only booleans, counts and fixed labels — never names,
// account ids, tokens, URLs or dialog bodies. The menu's current target is captured as a boolean
// match against the expected identity label, so the two concrete pending actions and the surface's
// actual target stay attributable without content. Fail-closed: a read that cannot answer records
// an explicit observation failure instead of throwing into the run or passing silently, and the
// boundary reports those failures with its outcome so an unobserved held state never counts as
// evidence. Covered natively by participant_menu_observation.test.mjs; built-in imports only
// (node:assert), no bare deps.

import assert from 'node:assert/strict'

export function createKickObservations() {
  const records = []
  let failures = 0

  function observe(command, state) {
    const record = { command, ...state }
    records.push(record)
    console.log('roster-kick-observation ' + JSON.stringify(record))
    return record
  }

  // Runs one guarded state read: a read that answers records its sanitized state, and a read that
  // cannot (a locator gone, a surface never opened) is counted as a failure — never rethrown, so
  // the governing assertions stay the run's authority and the loss stays visible in the outcome.
  async function capture(command, read) {
    try {
      return observe(command, await read())
    } catch {
      failures += 1
      return observe(command, { observed: false })
    }
  }

  function outcome() { return { observed: records.length, failures } }
  function lost() { return failures }

  return { observe, capture, outcome, lost }
}

// The open menu surface's held-state record: the surface's current target (a boolean match against
// the expected identity label — never the label itself), the pending note's presence and the
// moderation item's count. These are the three facts the pending-fence contract turns on: the
// surface still reads the captured identity, the scoped pending note replaces the moderation item,
// and no second mutation entry exists anywhere in the room.
export async function captureMenuSurface(obs, command, { menu, kick, expectedLabel }) {
  return obs.capture(command, async () => ({
    menuTargetMatchesExpected: (await menu.getAttribute('aria-label')) === expectedLabel,
    pendingNotePresent: (await menu.locator('.participant-menu-note').count()) === 1,
    kickItems: await kick.count(),
  }))
}

// The held feedback block's record: the pending line's presence and the target line's identity
// match — the exact rendered label "Участник: <name>" the component itself prints (RosterKickFeedback.vue),
// so a different target or a label missing the identity prefix can never pass; the record keeps
// only the boolean, never the name. The failure text stays covered by the boundary's own
// assertions; this record only proves the attempt's feedback stays scoped to one captured target.
export async function captureFeedbackSurface(obs, command, { feedback, expectedTarget }) {
  return obs.capture(command, async () => ({
    pendingLinePresent: (await feedback.getByTestId('roster-kick-pending').count()) === 1,
    targetMatchesCaptured: (await feedback.getByTestId('roster-kick-target').textContent()).trim() === `Участник: ${expectedTarget}`,
  }))
}

// The boundary's compact sanitized evidence report: the lifecycle outcome (hold phases, settle
// labels, route removal and confirmation-settle losses) and the observation outcome — counts and
// labels only, never URLs, account ids, tokens or dialog bodies. Logged on every exit, failure
// included: an unobserved held state never counts as evidence.
export function reportKickBoundaryEvidence({ hold, dialogs, removed, obs }) {
  console.log('roster-kick-lifecycle=' + JSON.stringify({ ...hold.outcome(), removed, dialogSettlesLost: dialogs.settleLosses() }))
  console.log('roster-kick-observations=' + JSON.stringify(obs.outcome()))
}

// The boundary's fail-closed verdict, run once cleanup has settled and the primary failure (if
// any) has already been rethrown. Every loss channel fails closed: a lost held settle, a lost
// route removal or a lost confirmation settle means the boundary no longer owns its synthetic
// responses — the run never passes over a lost teardown. Over the sanitized records every fact
// the pending-fence contract turns on is enforced: a lost read, a feedback record not scoped to
// the captured target, or — on either concrete pending action — a menu whose actual target is not
// the expected identity, a missing scoped pending note or a moderation entry fails the boundary.
// A contradictory record is never a silent pass; the sanitized outcome is returned as evidence.
// Covered natively by participant_menu_observation.test.mjs.
export function verdictKickBoundary({ hold, dialogs, removed, obs, heldFeedback, memberReopen, secondTarget }) {
  const outcome = hold.outcome()
  if (outcome.lost > 0) throw new Error('The controlled kick boundary lost a settle: ' + JSON.stringify(outcome))
  if (removed !== 'removed' || dialogs.settleLosses() > 0) throw new Error('The controlled kick boundary lost its route cleanup: ' + JSON.stringify({ removed, dialogSettlesLost: dialogs.settleLosses() }))
  assert.equal(obs.lost(), 0, 'The controlled kick boundary lost an observation read')
  assert.ok(heldFeedback.pendingLinePresent === true && heldFeedback.targetMatchesCaptured === true, 'The held kick feedback was not observed scoped to the captured target')
  assert.ok(memberReopen.menuTargetMatchesExpected === true, 'The held member reopen was not observed on the captured target menu')
  assert.ok(memberReopen.pendingNotePresent === true, 'The held member reopen was not observed in the pending hold state')
  assert.ok(memberReopen.kickItems === 0, 'The held member reopen was not observed without a kick entry')
  assert.ok(secondTarget.menuTargetMatchesExpected === true, 'The second target was not observed on its own menu')
  assert.ok(secondTarget.pendingNotePresent === true, 'The second target was not observed in the pending hold state')
  assert.ok(secondTarget.kickItems === 0, 'The second target was not observed without a kick entry')
  return obs.outcome()
}