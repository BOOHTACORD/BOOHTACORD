const test = require('node:test')
const assert = require('node:assert/strict')
const { matches, isRosterSnapshot } = require('./roster_evidence.cjs')

test('requires exact distinct participants in both roster views', () => {
  assert.equal(matches(['admin', 'member'], ['member', 'admin'], ['admin', 'member']), true)
  assert.equal(matches(['admin', 'admin'], ['admin', 'member'], ['admin', 'member']), false)
  assert.equal(matches(['admin', 'member'], ['admin'], ['admin', 'member']), false)
  assert.equal(matches([], [], []), true)
})

test('counts both supported authenticated roster snapshot kinds only', () => {
  assert.equal(isRosterSnapshot('voice.roster.snapshot'), true)
  assert.equal(isRosterSnapshot('voice.roster.snapshot.v2'), true)
  assert.equal(isRosterSnapshot('voice.roster.unavailable'), false)
  assert.equal(isRosterSnapshot('voice.roster.unavailable.v2'), false)
  assert.equal(isRosterSnapshot('direct_message.message_created'), false)
  assert.equal(isRosterSnapshot('session.state_changed'), false)
  assert.equal(isRosterSnapshot('connection.ready'), false)
})
