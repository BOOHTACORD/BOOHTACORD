import { test } from 'node:test'
import assert from 'node:assert/strict'
import { counter, constraints } from './probe.mjs'

test('discard warm-up, reject repeated timestamps and include empty seconds', () => {
  const meter = counter(100)
  const frame = { displayWidth: 1920, displayHeight: 1080, timestamp: 0 }
  meter.add(frame, 30099)
  meter.add(frame, 30100)
  meter.add({ ...frame, timestamp: 1 }, 30101)
  meter.add({ ...frame, timestamp: 1 }, 30102)
  meter.add({ ...frame, timestamp: 2, displayWidth: 320 }, 329100)
  meter.add({ ...frame, timestamp: 3 }, 330100)
  const stats = meter.finish(330100)
  assert.equal(stats.bins.length, 300)
  assert.equal(stats.bins[0], 1)
  assert.equal(stats.bins[299], 1)
  assert.equal(stats.mean, 2 / 300)
  assert.equal(stats.p5, 0)
  assert.equal(stats.offSize, 1)
  assert.equal(stats.nonIncreasing, 2)
  assert.equal(stats.scope, 'capture_only')
})

test('incomplete sample, missing timestamps and hidden page never yield a full run', () => {
  const meter = counter(0)
  assert.throws(() => meter.finish(320000))
  assert.throws(() => meter.finish(330000))
  assert.throws(() => meter.add({}, 30000))
  assert.throws(() => meter.add({ timestamp: 42 }, 31000, true))
})

test('requests monitor motion limits after selection only', async () => {
  let requested
  const run = surface => constraints({
    getSettings: () => ({ displaySurface: surface }),
    applyConstraints: async options => { requested = options },
  })
  await assert.rejects(run('window'))
  assert.equal(requested, undefined)
  await run('monitor')
  assert.deepEqual(requested, { width: { max: 1920 }, height: { max: 1080 },
    frameRate: { min: 60, ideal: 90, max: 90 } })
})

test('release all tracks and reject early stop without producing a score', async () => {
  const { capture } = await import('./probe.mjs')
  const original = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices')
  let stops = 0, closed = 0, cancelled = 0
  const track = { getSettings: () => ({ displaySurface: 'monitor' }),
    applyConstraints: async () => {}, stop() { stops++ } }
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
    async getDisplayMedia(options) {
      assert.equal(options.audio, false)
      return { getVideoTracks: () => [track], getTracks: () => [track] }
    },
  } })
  globalThis.document = { hidden: false }
  globalThis.MediaStreamTrackProcessor = class {
    readable = { getReader: () => ({
      read: async () => closed ? { done: true } : {
        value: { timestamp: 0, close() { closed++ } }, done: false },
      cancel: async () => { cancelled++ },
    }) }
  }
  try {
    await assert.rejects(capture(new AbortController().signal), /Stopped early/)
    assert.equal(stops, 1)
    assert.equal(closed, 1)
    assert.equal(cancelled, 1)
  } finally {
    if (original) Object.defineProperty(navigator, 'mediaDevices', original)
    else delete navigator.mediaDevices
    delete globalThis.document
    delete globalThis.MediaStreamTrackProcessor
  }
})
