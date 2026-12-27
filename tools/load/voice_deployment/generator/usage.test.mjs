import test from 'node:test'
import assert from 'node:assert/strict'
import { summarize } from './usage.mjs'

const snapshot = (time, ticks) => ({
  time, node: time * 0.1, processes: new Map([[12, ticks], [23, ticks]]),
  nodeRss: 100, browserRss: 300, browserFds: 16,
})
const sample = bytes => ({ txBytes: bytes, rxBytes: bytes * 2 })
const start = new Map([[1, sample(100)], [2, sample(40)], [3, sample(90)]])
const end = new Map([[1, sample(120)], [2, sample(60)], [3, sample(1)]])

test('combine only stable Chromium processes and continuous audio counters', () => {
  const report = summarize(snapshot(0, 1000), snapshot(2000, 2500), start, end, 3)
  assert.deepEqual(report, {
    interval_ms: 2000, chromium_cpu_ms: 3000, node_cpu_ms: 200,
    chromium_processes_start: 2, chromium_matched: 2, chromium_matched_cpu_ms: 3000,
    chromium_processes_end: 2, chromium_rss_end_bytes: 300, chromium_fds_end: 16,
    node_rss_end_bytes: 100, rtp_actors: 2, rtp_tx_bytes: 40, rtp_rx_bytes: 80,
  })
  assert.throws(() => summarize(snapshot(0, 0), snapshot(2000, 50), start, end))
})

test('incomplete CPU data cannot be presented as a low-load result', () => {
  const after = snapshot(2000, 1500)
  after.processes.delete(23)
  after.processes.set(27, 1800)
  after.browserFds = null
  const report = summarize(snapshot(0, 1000), after, start, end, 3)
  assert.equal(report.chromium_cpu_ms, null)
  assert.equal(report.chromium_processes_start, 2)
  assert.equal(report.chromium_matched, 1)
  assert.equal(report.chromium_matched_cpu_ms, 500)
  assert.equal(report.chromium_fds_end, null)
  assert.equal(report.chromium_rss_end_bytes, 300)
})
