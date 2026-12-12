import assert from 'node:assert/strict'
import { test } from 'node:test'
import { recoverRoster } from './roster_outage.mjs'

function fixture(click) {
  let recovered = false
  return {
    isHidden: async () => false,
    getByText: () => ({ isVisible: async () => recovered }),
    getByRole: () => ({
      isVisible: async () => true,
      click: async () => click(() => { recovered = true }),
    }),
  }
}
const timeout = () => Object.assign(new Error('retry control disappeared'), { name: 'TimeoutError' })

test('records a completed manual retry', async () => {
  assert.equal(await recoverRoster(fixture(done => done())), true)
})

test('accepts automatic recovery if it removes the retry control during click', async () => {
  assert.equal(await recoverRoster(fixture(done => { done(); throw timeout() })), false)
})

test('rejects a click timeout while the roster remains unavailable', async () => {
  await assert.rejects(recoverRoster(fixture(() => { throw timeout() })), { name: 'TimeoutError' })
})
