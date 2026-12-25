// The native race reproduction for the controlled kick boundary (issue #963 packet 12): the mock
// mirrors the Playwright 1.63 route semantics behind the "Route is already handled!" crash — when
// a route handler is removed while its request is still active, the removal pre-settles the pending
// request with a fallback continue (the destructive POST reaching the real server), and the
// handler's late fulfill then rejects. The old cleanup ordering (release, then unroute without
// awaiting settlement) deterministically loses that race whenever the sequence fails first; the
// guarded lifecycle records the loss instead of rejecting, and the fixed ordering (release, await
// settlement, then unroute) never loses it. No browser and no node_modules are required.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHoldLifecycle } from './participant_menu_hold.mjs'

// A mock controlled request: fulfill settles exactly once and a second settle raises the same
// error Playwright raises; fallbackContinue pre-settles it like Playwright's removeHandler does
// when the handler being removed is still the route's current handler.
function createMockRequest() {
  let settled = false
  let continues = 0
  return {
    fulfill() {
      if (settled) throw new Error('Route is already handled!')
      settled = true
      return Promise.resolve()
    },
    fallbackContinue() { if (!settled) { settled = true; continues += 1 } },
    state: () => ({ settled, continues }),
  }
}

test('the old cleanup ordering pre-settles the held POST and loses the settle', async () => {
  const request = createMockRequest()
  const hold = createHoldLifecycle()
  hold.setPhase('hold')
  const work = hold.capture(() => request.fulfill())
  // The old finally: release, then remove without awaiting settlement — the removal lands before
  // the handler's fulfill resumes and pre-settles the request with a destructive continue.
  hold.release()
  request.fallbackContinue()
  await work
  const outcome = hold.outcome()
  assert.equal(outcome.captured, 1)
  assert.equal(outcome.lost, 1)
  assert.deepEqual(outcome.losses, ['already-handled'])
  assert.equal(request.state().continues, 1)
})

test('the fixed ordering observes the settlement before removal and keeps the POST synthetic', async () => {
  const request = createMockRequest()
  const hold = createHoldLifecycle()
  hold.setPhase('hold')
  const work = hold.capture(() => request.fulfill())
  hold.release()
  await hold.awaitSettlements()
  request.fallbackContinue()
  await work
  const outcome = hold.outcome()
  assert.deepEqual(outcome.phases, ['hold'])
  assert.deepEqual(outcome.settles, ['settled'])
  assert.equal(outcome.lost, 0)
  assert.equal(request.state().continues, 0)
})

test('a single capture settles exactly once and release is idempotent', async () => {
  const request = createMockRequest()
  const hold = createHoldLifecycle()
  hold.setPhase('hold')
  const work = hold.capture(() => request.fulfill())
  hold.release()
  hold.release()
  await work
  await work
  assert.deepEqual(hold.outcome().settles, ['settled'])
  assert.equal(request.state().settled, true)
})

test('a reject-phase capture settles without waiting for the hold gate', async () => {
  const request = createMockRequest()
  const hold = createHoldLifecycle()
  const work = hold.capture(() => request.fulfill())
  await work
  assert.deepEqual(hold.outcome().settles, ['settled'])
  assert.deepEqual(hold.outcome().phases, ['reject'])
})

test('an aborted settle is recorded with a sanitized loss, never thrown', async () => {
  const hold = createHoldLifecycle()
  hold.setPhase('hold')
  const work = hold.capture(() => { throw new Error('Target page, context or browser has been closed') })
  hold.release()
  await work
  const outcome = hold.outcome()
  assert.equal(outcome.lost, 1)
  assert.deepEqual(outcome.losses, ['target-closed'])
})

test('the outcome record carries no request content, only phases and settle labels', async () => {
  const request = createMockRequest()
  const hold = createHoldLifecycle()
  hold.setPhase('hold')
  const work = hold.capture(() => request.fulfill('https://host/api/v1/admin/accounts/secret-id/voice-kick'))
  hold.release()
  await work
  const serialized = JSON.stringify(hold.outcome())
  assert.ok(!serialized.includes('secret-id'))
  assert.ok(!serialized.includes('http'))
  assert.deepEqual(hold.outcome().settles, ['settled'])
})