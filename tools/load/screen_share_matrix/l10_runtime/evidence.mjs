import { appendFileSync } from 'node:fs'
import { join } from 'node:path'

export function scenarioEvidence(evidenceDirectory, startedAt) {
  const event = row => appendFileSync(join(evidenceDirectory, 'events.jsonl'), JSON.stringify({ at: new Date().toISOString(), tMs: Math.round(performance.now() - startedAt), ...row }) + '\n')
  console.log = line => appendFileSync(join(evidenceDirectory, 'stages.log'), String(line) + '\n')
  const record = (window, row) => {
    const base = { kind: row.kind, window, observedAtMs: Math.round(row.observedAtMs) }
    if (row.fault !== undefined) base.fault = row.fault
    if (row.kind === 'fault-complete') base.receipt = row.data
    event(base)
    if (Array.isArray(row.data)) for (const [ordinal, data] of row.data.entries()) appendFileSync(join(evidenceDirectory, 'samples.jsonl'), JSON.stringify({ at: new Date().toISOString(), tMs: Math.round(performance.now() - startedAt), ...base, ordinal: ordinal + 1, ...data }) + '\n')
  }
  return { event, record }
}
