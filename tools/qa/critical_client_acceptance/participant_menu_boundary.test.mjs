import { test } from 'node:test'
import assert from 'node:assert/strict'
import { kickRequestTarget } from './participant_menu_boundary.mjs'

test('the controlled boundary names exactly one kick target from the real endpoint', () => {
  assert.equal(kickRequestTarget('POST', 'https://localhost:4810/api/v1/admin/accounts/6f1c2ab4-0d9e-4a63-9b21-77aa10c4de02/voice-kick'), '6f1c2ab4-0d9e-4a63-9b21-77aa10c4de02')
  assert.equal(kickRequestTarget('POST', 'https://localhost:4810/api/v1/admin/accounts/qa%20admin/voice-kick?note=1'), 'qa admin')
  assert.equal(kickRequestTarget('POST', 'https://localhost:4810/api/v1/admin/accounts/account-9/voice-kick/'), 'account-9')
})

test('the controlled boundary never classifies a non-kick request as a kick target', () => {
  for (const url of [
    'https://localhost:4810/api/v1/admin/accounts/account-9/voice-kick-sibling',
    'https://localhost:4810/api/v1/admin/accounts/account-9/voice-kick/extra/segment',
    'https://localhost:4810/api/v1/admin/accounts//voice-kick',
    'https://localhost:4810/api/v1/admin/accounts/account-9/voice/leases',
    'https://localhost:4810/livekit/sfu',
  ]) assert.equal(kickRequestTarget('POST', url), null)
  assert.equal(kickRequestTarget('GET', 'https://localhost:4810/api/v1/admin/accounts/account-9/voice-kick'), null)
  assert.equal(kickRequestTarget('DELETE', 'https://localhost:4810/api/v1/admin/accounts/account-9/voice-kick'), null)
  assert.equal(kickRequestTarget('POST', 'not-a-url'), null)
})