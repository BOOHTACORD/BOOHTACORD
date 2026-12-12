import assert from 'node:assert/strict'
import test from 'node:test'
import { loginWithBudget, parseRetryAfter } from './login_budget.mjs'

test('uses a bounded server Retry-After and retries once', async () => {
  const events = []
  await loginWithBudget(async () => {
    events.push('login')
    if (events.length === 1) throw new Error('test 429')
  }, () => parseRetryAfter('12'), async ms => { events.push(ms) })
  assert.deepEqual(events, ['login', 12000, 'login'])
})

test('never retries an ambiguous or malformed result', async () => {
  for (const header of [undefined, '0', '301', '1.1', 'Mon, 14 Dec 2026 12:00:00 GMT']) {
    let calls = 0
    await assert.rejects(loginWithBudget(async () => {
      calls++
      throw new Error('ambiguous')
    }, () => parseRetryAfter(header), () => assert.fail('unexpected wait')), /ambiguous/)
    assert.equal(calls, 1)
  }
})

test('a repeated denial stops the diagnostic', async () => {
  let calls = 0
  await assert.rejects(loginWithBudget(async () => {
    calls++
    throw new Error('test denial')
  }, () => parseRetryAfter('300'), async () => {}), /denial/)
  assert.equal(calls, 2)
})
