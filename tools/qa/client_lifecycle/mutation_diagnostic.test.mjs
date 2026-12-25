import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createMutationTracker, describeMutation, isConnectionScreenMetrics } from './mutation_diagnostic.mjs'

test('mutation families follow the explicit allowlist and fall back to unclassified', () => {
  const family = (method, url) => describeMutation(method, url)?.family
  assert.equal(family('POST', 'https://localhost:4810/api/v1/admin/accounts/account-1/voice-kick'), 'product:voice-kick')
  assert.equal(family('PUT', 'https://localhost:4810/api/v1/admin/accounts/account-1/voice-timeout'), 'product:voice-timeout')
  assert.equal(family('PUT', 'https://localhost:4810/api/v1/voice/leases/lease-1/deafen/v1'), 'product:voice-deafen')
  assert.equal(family('PATCH', 'https://localhost:4810/api/v1/me/voice-sound-preferences'), 'product:voice-sound-preferences')
  assert.equal(family('PUT', 'https://localhost:4810/api/v1/channels/channel-1/read-cursor'), 'product:read-cursor')
  assert.equal(family('PUT', 'https://localhost:4810/api/v1/direct-messages/dm-1/read-cursor'), 'product:read-cursor')
  assert.equal(family('POST', 'https://localhost:4810/api/v1/voice/channels/channel-1/leases'), 'background:voice-lease')
  assert.equal(family('DELETE', 'https://localhost:4810/api/v1/voice/leases/lease-1'), 'background:voice-lease')
  assert.equal(family('POST', 'https://localhost:4810/api/v1/voice/leases/lease-1/credential'), 'background:voice-lease')
  assert.equal(family('POST', 'https://localhost:4810/api/v1/telemetry/traces'), 'background:telemetry-traces')
  assert.equal(family('POST', 'https://localhost:4810/api/v1/voice/screen-metrics'), 'background:screen-metrics')
  assert.equal(family('POST', 'https://localhost:4810/api/v1/voice/leases/lease-1/screen-telemetry'), 'background:screen-telemetry')
  assert.equal(family('PUT', 'https://localhost:4810/api/v1/voice/leases/viewer-1/screen-viewers/owner-1'), 'background:screen-viewer-heartbeat')
  assert.equal(family('DELETE', 'https://localhost:4810/api/v1/voice/leases/owner-1/screen-viewers'), 'background:screen-viewer-heartbeat')
  assert.equal(family('POST', 'https://localhost:4810/api/v1/voice/leases/lease-1/screen-previews/v1'), 'background:screen-previews')
  assert.equal(family('PUT', 'https://localhost:4810/api/v1/voice/leases/lease-1/screen-profile/v1'), 'background:screen-profile')
  assert.equal(family('POST', 'https://localhost:4810/api/v1/channels/channel-1/messages'), 'unclassified')
  assert.equal(describeMutation('GET', 'https://localhost:4810/api/v1/channels'), null)
  assert.equal(describeMutation('POST', 'not-a-url'), null)
})

test('described mutations stay categorical and redact URLs, queries, IDs and credentials', () => {
  const event = describeMutation('PUT', 'https://qa_member:t0ken-secret@localhost:4810/api/v1/voice/leases/11111111-1111-4111-8111-111111111111/deafen/v1?token=t0ken-secret&user=qa_member')
  const rendered = JSON.stringify(event)
  assert.deepEqual(event, { method: 'PUT', family: 'product:voice-deafen' })
  for (const sensitive of ['qa_member', 't0ken-secret', '11111111', 'token=', 'localhost', '4810']) {
    assert.ok(!rendered.includes(sensitive), rendered)
  }
})

test('the tracker counts only gate-counted mutations and summarises windows as method plus family', () => {
  const handlers = new Map()
  const page = { on: (name, handler) => handlers.set(name, handler) }
  const tracker = createMutationTracker([page], (method, url) => method === 'PUT' && url.startsWith('https://localhost:4810/api/'))
  const send = (method, url) => handlers.get('request')({ method: () => method, url: () => url })
  assert.equal(tracker.countOf(page), 0)
  const mark = tracker.countOf(page)
  send('PUT', 'https://localhost:4810/api/v1/voice/leases/lease-secret-1/deafen/v1')
  send('PUT', 'https://localhost:4810/api/v1/voice/leases/viewer-secret-2/screen-viewers/owner-secret-3')
  send('GET', 'https://localhost:4810/api/v1/voice/participants')
  send('PUT', 'https://elsewhere.invalid:9999/outside-the-gate')
  assert.equal(tracker.countOf(page), 2)
  const summary = tracker.summary(page, mark)
  assert.deepEqual(summary, { 'PUT background:screen-viewer-heartbeat': 1, 'PUT product:voice-deafen': 1 })
  const rendered = JSON.stringify(summary)
  for (const sensitive of ['lease-secret-1', 'viewer-secret-2', 'owner-secret-3', '9999']) assert.ok(!rendered.includes(sensitive))
})

// #962 the real 393-width run attributed its unexpected mutations to the connection-quality poller;
// these regressions pin the narrow separation: exact POST screen-metrics + reporter shape only.
const METRICS_URL = 'https://localhost:4810/api/v1/voice/screen-metrics'
const connectionReport = (extra = {}) => ({ platform: 'desktop_web', direction: 'connection', state: 'playing', connection_quality: 'GOOD', sample_age_ms: 0, ...extra })
const check = (method, url, body) => isConnectionScreenMetrics(method, url, { postDataJSON: () => body })

test('only the exact connection-only screen-metrics POST separates; sender, malformed and off-shape bodies remain mutations', () => {
  assert.equal(check('POST', METRICS_URL, connectionReport()), true)
  assert.equal(check('POST', METRICS_URL, connectionReport({ rtt_ms: 42 })), true)
  assert.equal(check('POST', METRICS_URL, connectionReport({ platform: 'ios_web', connection_quality: 'UNKNOWN' })), true)
  assert.equal(check('PUT', METRICS_URL, connectionReport()), false)
  assert.equal(check('DELETE', METRICS_URL, connectionReport()), false)
  assert.equal(check('POST', METRICS_URL + '/extra', connectionReport()), false)
  assert.equal(check('POST', 'https://localhost:4810/api/v1/voice/screen-metrics-v2', connectionReport()), false)
  assert.equal(check('POST', 'not-a-url', connectionReport()), false)
  assert.equal(check('POST', METRICS_URL, connectionReport({ direction: 'sender' })), false)
  assert.equal(check('POST', METRICS_URL, connectionReport({ direction: 'receiver', state: 'stalled' })), false)
  assert.equal(check('POST', METRICS_URL, connectionReport({ state: 'waiting_first_frame' })), false)
  assert.equal(check('POST', METRICS_URL, undefined), false)
  assert.equal(check('POST', METRICS_URL, null), false)
  assert.equal(check('POST', METRICS_URL, 'broken body'), false)
  assert.equal(check('POST', METRICS_URL, [connectionReport()]), false)
  assert.equal(check('POST', METRICS_URL, { platform: 'desktop_web', direction: 'connection' }), false)
  assert.equal(check('POST', METRICS_URL, connectionReport({ sample_age_ms: 500 })), false)
  assert.equal(check('POST', METRICS_URL, connectionReport({ connection_quality: 'excellent-ish' })), false)
  assert.equal(check('POST', METRICS_URL, connectionReport({ platform: 'windows_desktop' })), false)
  assert.equal(check('POST', METRICS_URL, connectionReport({ rtt_ms: -1 })), false)
  assert.equal(check('POST', METRICS_URL, connectionReport({ rtt_ms: '42' })), false)
  assert.equal(check('POST', METRICS_URL, connectionReport({ voice_lease_id: 'lease-secret-1' })), false)
  assert.equal(check('POST', METRICS_URL, connectionReport({ encoded_fps: 30 })), false)
  assert.equal(isConnectionScreenMetrics('POST', METRICS_URL, { postDataJSON: () => { throw new Error('malformed json') } }), false)
})

test('the tracker separates validated connection telemetry from counted mutations and keeps output categorical', () => {
  const handlers = new Map()
  const page = { on: (name, handler) => handlers.set(name, handler) }
  const tracker = createMutationTracker([page], (method, url) => method !== 'GET' && url.includes('/api/'))
  const send = request => handlers.get('request')(request)
  const metrics = body => send({ method: () => 'POST', url: () => METRICS_URL, postDataJSON: () => body })
  assert.equal(tracker.telemetryOf(page), 0)
  assert.equal(tracker.countOf(page), 0)
  metrics(connectionReport())
  metrics(connectionReport({ rtt_ms: 12 }))
  metrics(connectionReport({ direction: 'sender' }))
  metrics(undefined)
  metrics('broken body')
  send({ method: () => 'POST', url: () => 'https://localhost:4810/api/v1/admin/accounts/account-secret-1/voice-kick', postDataJSON: () => ({ reason: 'x' }) })
  send({ method: () => 'PUT', url: () => 'https://localhost:4810/api/v1/voice/leases/lease-secret-2/deafen/v1', postDataJSON: () => ({ deafened: true }) })
  assert.equal(tracker.telemetryOf(page), 2)
  assert.equal(tracker.countOf(page), 5)
  const summary = tracker.summary(page, 0)
  assert.deepEqual(summary, { 'POST background:screen-metrics': 3, 'POST product:voice-kick': 1, 'PUT product:voice-deafen': 1 })
  const rendered = JSON.stringify([summary, tracker.telemetryOf(page)])
  for (const sensitive of ['account-secret-1', 'lease-secret-2', 'desktop_web', 'GOOD', 'deafened']) assert.ok(!rendered.includes(sensitive), rendered)
})