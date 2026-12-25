// The native contract for the kick boundary's sanitized held-state observations (issue #963
// packet 15): one record per real browser command, carrying only booleans, counts and fixed
// labels — never the target's name or label, never an id or token. A read that cannot answer is
// a counted failure, never a silent pass and never a throw into the run, so the governing
// assertions stay the authority while an unobserved held state stays visible in the outcome.
// The fail-closed boundary verdict and its evidence report are pinned too: every loss channel and
// every contradictory record fails the boundary. No browser and no node_modules are required.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createKickObservations, captureMenuSurface, captureFeedbackSurface, verdictKickBoundary } from './participant_menu_observation.mjs'

// The observation lines are the run's evidence: capture them instead of printing into the test log.
function captureLogs(run) {
  const lines = []
  const original = console.log
  console.log = (line) => { lines.push(String(line)) }
  return Promise.resolve(run()).then((result) => { console.log = original; return { result, lines } },
    (error) => { console.log = original; throw error })
}

function fakeMenu(label, notes) {
  return {
    getAttribute: async (name) => { assert.equal(name, 'aria-label'); return label },
    locator: (selector) => { assert.equal(selector, '.participant-menu-note'); return { count: async () => notes } },
  }
}

test('a recorded observation carries its state and logs exactly one evidence line', async () => {
  const obs = createKickObservations()
  const { lines } = await captureLogs(async () => {
    obs.observe('command:kick-hold-dispatch', { pendingAction: 'second', captured: 2 })
  })
  assert.deepEqual(obs.outcome(), { observed: 1, failures: 0 })
  assert.equal(lines.length, 1)
  assert.deepEqual(JSON.parse(lines[0].slice('roster-kick-observation '.length)), { command: 'command:kick-hold-dispatch', pendingAction: 'second', captured: 2 })
})

test('a guarded read records its sanitized state', async () => {
  const obs = createKickObservations()
  await captureLogs(async () => {
    await captureMenuSurface(obs, 'command:trigger-member-reopen', { menu: fakeMenu('Действия с участником member', 1), kick: { count: async () => 0 }, expectedLabel: 'Действия с участником member' })
  })
  assert.deepEqual(obs.outcome(), { observed: 1, failures: 0 })
})

test('a read that cannot answer is a counted failure, never a throw or a silent pass', async () => {
  const obs = createKickObservations()
  const broken = { getAttribute: async () => { throw new Error('locator resolved to 0 elements') } }
  const { lines } = await captureLogs(async () => {
    await captureMenuSurface(obs, 'command:trigger-flow-open', { menu: broken, kick: { count: async () => 0 }, expectedLabel: 'x' })
  })
  assert.equal(obs.lost(), 1)
  assert.deepEqual(obs.outcome(), { observed: 1, failures: 1 })
  assert.deepEqual(JSON.parse(lines[0].slice('roster-kick-observation '.length)), { command: 'command:trigger-flow-open', observed: false })
})

test('the menu surface record reports the target match, the note and the moderation count only', async () => {
  const obs = createKickObservations()
  let record = null
  await captureLogs(async () => {
    record = await captureMenuSurface(obs, 'command:trigger-member-reopen', { menu: fakeMenu('other label', 0), kick: { count: async () => 1 }, expectedLabel: 'Действия с участником member' })
  })
  assert.deepEqual(record, { command: 'command:trigger-member-reopen', menuTargetMatchesExpected: false, pendingNotePresent: false, kickItems: 1 })
})

test('the feedback surface record reports the pending line and the captured-target match only', async () => {
  const obs = createKickObservations()
  // The target line renders as "Участник: <name>" (the component's identity header); the record
  // verifies that exact rendered label and keeps only the boolean, never the name.
  const line = (rendered) => ({ getByTestId: (id) => id === 'roster-kick-pending'
    ? { count: async () => 1 }
    : { textContent: async () => rendered } })
  const records = []
  await captureLogs(async () => {
    records.push(await captureFeedbackSurface(obs, 'command:kick-hold-dispatch', { feedback: line('Участник: member'), expectedTarget: 'member' }))
    records.push(await captureFeedbackSurface(obs, 'command:kick-hold-dispatch', { feedback: line('Участник: another'), expectedTarget: 'member' }))
    records.push(await captureFeedbackSurface(obs, 'command:kick-hold-dispatch', { feedback: line('member'), expectedTarget: 'member' }))
  })
  assert.deepEqual(records, [
    { command: 'command:kick-hold-dispatch', pendingLinePresent: true, targetMatchesCaptured: true },
    { command: 'command:kick-hold-dispatch', pendingLinePresent: true, targetMatchesCaptured: false },
    { command: 'command:kick-hold-dispatch', pendingLinePresent: true, targetMatchesCaptured: false },
  ])
})

test('no observation record or line carries the target name, label, id or token', async () => {
  const obs = createKickObservations()
  const { lines } = await captureLogs(async () => {
    await captureMenuSurface(obs, 'command:trigger-member-reopen', { menu: fakeMenu('Действия с участником secret-member', 1), kick: { count: async () => 0 }, expectedLabel: 'Действия с участником secret-member' })
    await captureFeedbackSurface(obs, 'command:hold-settled', { feedback: { getByTestId: (id) => id === 'roster-kick-pending' ? { count: async () => 0 } : { textContent: async () => 'Участник: secret-member' } }, expectedTarget: 'secret-member' })
  })
  const serialized = JSON.stringify({ records: obs.outcome(), lines })
  assert.ok(!serialized.includes('secret-member'))
  assert.ok(!serialized.includes('http'))
})

const heldSurfaces = () => ({ heldFeedback: { pendingLinePresent: true, targetMatchesCaptured: true },
  memberReopen: { menuTargetMatchesExpected: true, pendingNotePresent: true, kickItems: 0 },
  secondTarget: { menuTargetMatchesExpected: true, pendingNotePresent: true, kickItems: 0 } })

const boundary = (over = {}) => ({ hold: { outcome: () => ({ lost: 0 }) }, dialogs: { settleLosses: () => 0 },
  removed: 'removed', obs: createKickObservations(), ...heldSurfaces(), ...over })

test('the verdict admits a fully observed, cleanly cleaned boundary and returns its sanitized evidence', () => {
  assert.deepEqual(verdictKickBoundary(boundary()), { observed: 0, failures: 0 })
})

test('the verdict fails closed on a lost settle, a lost cleanup, a lost read or any contradictory record', () => {
  assert.throws(() => verdictKickBoundary(boundary({ hold: { outcome: () => ({ lost: 1 }) } })))
  assert.throws(() => verdictKickBoundary(boundary({ removed: 'lost' })))
  assert.throws(() => verdictKickBoundary(boundary({ dialogs: { settleLosses: () => 1 } })))
  assert.throws(() => verdictKickBoundary(boundary({ obs: { lost: () => 1 } })))
  for (const [surface, flip] of [
    ['heldFeedback', { pendingLinePresent: false }], ['heldFeedback', { targetMatchesCaptured: false }],
    ['memberReopen', { menuTargetMatchesExpected: false }], ['memberReopen', { pendingNotePresent: false }], ['memberReopen', { kickItems: 1 }],
    ['secondTarget', { menuTargetMatchesExpected: false }], ['secondTarget', { pendingNotePresent: false }], ['secondTarget', { kickItems: 1 }],
  ]) assert.throws(() => verdictKickBoundary(boundary({ [surface]: { ...heldSurfaces()[surface], ...flip } })))
})