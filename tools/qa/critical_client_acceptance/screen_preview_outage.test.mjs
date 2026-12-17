import assert from 'node:assert/strict'
import { test } from 'node:test'

process.env.QA_ORIGIN = 'https://localhost:4810'
const { observeScreenPreviewHealth } = await import('./screen_preview_outage.mjs')
const lease = '11111111-1111-4111-8111-111111111111'
const generation = '22222222-2222-4222-8222-222222222222'
const otherGeneration = '33333333-3333-4333-8333-333333333333'
const otherLease = '44444444-4444-4444-8444-444444444444'

function pageFixture() {
  let listener
  return {
    on(event, handler) { assert.equal(event, 'response'); listener = handler },
    off(event, handler) { assert.equal(event, 'response'); assert.equal(handler, listener); listener = undefined },
    async emit(status, revision = 0, targetLease = lease, targetGeneration = generation, cookie = 'synthetic-cookie') {
      await listener?.({
        url: () => `${process.env.QA_ORIGIN}/api/v1/voice/screen-previews/v1/leases/${targetLease}/${targetGeneration}`,
        status: () => status,
        request: () => ({ method: () => 'GET', headerValue: async name => name === 'cookie' ? cookie : null }),
        headers: () => ({ 'x-screen-preview-revision': String(revision), 'content-type': status === 200 ? 'image/jpeg' : 'application/json' }),
      })
    },
  }
}

test('retains the healthy baseline without retaining an entire soak history', async () => {
  const page = pageFixture(), health = observeScreenPreviewHealth(page, lease)
  await page.emit(200, 17)
  for (let index = 0; index < 5000; index++) await page.emit(204)
  assert.ok(health.observations.length <= 64, `retained ${health.observations.length} observations`)
  assert.equal(health.latestHealthy.revision, 17)
  assert.equal(health.targetChanged, false)
  health.close()
})

test('fault and recovery counters stay exact after the diagnostic history rolls', async () => {
  const page = pageFixture(), health = observeScreenPreviewHealth(page, lease)
  await page.emit(503)
  await page.emit(200, 9)
  const activatedAt = performance.now()
  health.beginFault(activatedAt, health.latestHealthy.revision)
  for (let index = 0; index < 500; index++) await page.emit(503)
  for (let index = 0; index < 100; index++) await page.emit(204)
  assert.ok(health.firstFaultAt >= activatedAt)
  assert.equal(health.fault503Count, 500)
  const removedAt = performance.now()
  health.endFault(removedAt)
  await page.emit(503)
  await page.emit(200, 9)
  assert.equal(health.recovered, null)
  await page.emit(200, 10)
  assert.equal(health.fault503Count, 500)
  assert.equal(health.recovered.revision, 10)
  assert.ok(health.recovered.at >= removedAt)
  assert.ok(health.observations.length <= 64)
  health.close()
})

test('the observer rejects a foreign lease and preserves the target-generation change witness', async () => {
  const page = pageFixture(), health = observeScreenPreviewHealth(page, lease)
  await page.emit(200, 1, otherLease)
  assert.equal(health.latestHealthy, null)
  await page.emit(200, 2)
  await page.emit(200, 3, lease, otherGeneration)
  assert.equal(health.targetChanged, true)
  health.close()
  await page.emit(200, 4)
  assert.equal(health.latestHealthy.revision, 3)
})

test('closing the observer discards a pending asynchronous response', async () => {
  const page = pageFixture(), health = observeScreenPreviewHealth(page, lease)
  let release
  const cookie = new Promise(resolve => { release = resolve })
  const pending = page.emit(200, 21, lease, generation, cookie)
  health.close()
  release('synthetic-cookie')
  await pending
  assert.equal(health.latestHealthy, null)
  assert.equal(health.observations.length, 0)
})
