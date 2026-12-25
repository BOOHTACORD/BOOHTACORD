import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isApiMutation, volumeStorageDigest } from './member_profile.mjs'

test('the no-mutation gate counts product API mutations and excludes only the trace export', () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    assert.equal(isApiMutation(method, 'https://localhost:4810/api/v1/voice/leases/lease-1'), true)
    assert.equal(isApiMutation(method, 'https://localhost:4810/api/v1/admin/accounts/account-1/voice-kick'), true)
    assert.equal(isApiMutation(method, 'https://localhost:4810/api/v1/telemetry/traces/extra'), true)
  }
  for (const method of ['GET', 'HEAD', 'OPTIONS']) {
    assert.equal(isApiMutation(method, 'https://localhost:4810/api/v1/channels'), false)
  }
  assert.equal(isApiMutation('POST', 'https://localhost:4810/api/v1/telemetry/traces'), false)
  assert.equal(isApiMutation('POST', 'https://localhost:4810/api/v1/channels?before=5'), true)
  assert.equal(isApiMutation('POST', 'https://localhost:4810/livekit/sfu'), false)
  assert.equal(isApiMutation('POST', 'not-a-url'), false)
})

test('the storage digest is key-sorted, stable and value-sensitive without exposing pairs', () => {
  const pairs = [['voice-volume:v2:account-a', '{"version":2}'], ['voice-volume:v1:account-a:x', 'null']]
  const digest = volumeStorageDigest(pairs)
  assert.match(digest, /^[0-9a-f]{64}$/)
  assert.equal(digest, volumeStorageDigest([...pairs].reverse()))
  assert.notEqual(digest, volumeStorageDigest([['voice-volume:v2:account-a', '{"version":3}'], ['voice-volume:v1:account-a:x', 'null']]))
  assert.notEqual(digest, volumeStorageDigest([]))
})
