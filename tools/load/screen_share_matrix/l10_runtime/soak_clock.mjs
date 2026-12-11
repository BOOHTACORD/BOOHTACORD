import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'

// Monotonic scheduler for the L10 browser child, ported from the verified bounded L10 soak clock
// reference (.out/l10-port-reference/l10-soak-clock.mjs): sampling and scheduled faults run
// concurrently, every offset comes from performance.now(), a failing task aborts the window, and
// each fault must recover before the window closes. Fault rows use the typed schedule fields
// (kind, atSeconds, maxEvents) so the validated Python payload passes through unchanged.
export async function until(deadlineMs) {
  while (performance.now() < deadlineMs) await delay(Math.ceil(deadlineMs - performance.now()))
}

export async function runSoak({ durationSeconds, faults, sampleIntervalSeconds }, { sample, inject, record }) {
  assert.ok(Number.isFinite(durationSeconds) && durationSeconds > 0)
  assert.ok(Number.isFinite(sampleIntervalSeconds) && sampleIntervalSeconds > 0)
  assert.ok(faults.every((fault, index) => fault.maxEvents === 1 && fault.atSeconds > 0 &&
    fault.atSeconds < durationSeconds && (!index || fault.atSeconds > faults[index - 1].atSeconds)))
  assert.equal(new Set(faults.map(fault => fault.kind)).size, faults.length)

  const controller = new AbortController()
  const { signal } = controller
  const started = performance.now()
  const finish = durationSeconds * 1000
  const interval = sampleIntervalSeconds * 1000
  const elapsed = () => performance.now() - started
  const waitUntil = async offsetMs => {
    while (elapsed() < offsetMs) await delay(Math.ceil(offsetMs - elapsed()), undefined, { signal })
    signal.throwIfAborted()
  }

  async function samples() {
    let due = 0
    while (due < finish) {
      await waitUntil(due)
      const observedAtMs = elapsed()
      const data = await sample({ signal })
      record({ kind: 'sample', scheduledMs: due, observedAtMs, data })
      due = Math.max(due + interval, (Math.floor(elapsed() / interval) + 1) * interval)
    }
    await waitUntil(finish)
    const observedAtMs = elapsed()
    const data = await sample({ signal })
    record({ kind: 'final-sample', scheduledMs: finish, observedAtMs, data })
  }

  async function scheduledFaults() {
    for (const fault of faults) {
      const scheduledMs = fault.atSeconds * 1000
      await waitUntil(scheduledMs)
      const observedAtMs = elapsed()
      assert.ok(observedAtMs < finish, `Missed fault window for ${fault.kind}`)
      record({ kind: 'fault-start', fault: fault.kind, scheduledMs, observedAtMs })
      const data = await inject(fault, { signal })
      assert.ok(elapsed() < finish, `Fault did not recover within soak for ${fault.kind}`)
      record({ kind: 'fault-complete', fault: fault.kind, observedAtMs: elapsed(), data })
    }
  }

  const run = async task => {
    try { await task() }
    catch (error) {
      if (!signal.aborted) controller.abort(error)
      throw error
    }
  }
  const results = await Promise.allSettled([run(samples), run(scheduledFaults)])
  if (signal.aborted) throw signal.reason
  assert.ok(results.every(item => item.status === 'fulfilled'))
  return { elapsedMs: elapsed(), faults: faults.length }
}
