// Session check OTLP witness.

import { expect, origin } from '../../client_lifecycle/request.mjs'

import { fields, one } from '../otlp_decode/fields.mjs'

const TRACE = /^(?!0{32}$)[0-9a-f]{32}$/
const SPAN = /^(?!0{16}$)[0-9a-f]{16}$/

function attribute(span, key) {
  for (const pair of fields(span, 9)) {
    if (one(pair, 1).toString() === key) return one(one(pair, 2), 1).toString()
  }
}

// Callers create this only after the baseline and before the controlled realtime socket disconnect.
export function observeSessionChecks(page) {
  const records = []
  const seen = new Set()
  const bySpan = new Map()
  let invalid = false
  page.on('response', response => {
    if (response.request().method() !== 'POST' ||
        response.url() !== origin + '/api/v1/telemetry/traces' ||
        response.status() !== 202) return
    try {
      const body = response.request().postDataBuffer()
      for (const resource of fields(body, 1)) for (const scope of fields(resource, 2)) {
        for (const span of fields(scope, 2)) {
          if (one(span, 5).toString() !== 'realtime.session_check' ||
              attribute(span, 'app.flow.record') !== 'terminal' ||
              attribute(span, 'app.flow.stage') !== 'authorize' ||
              attribute(span, 'app.flow.outcome') !== 'failed' ||
              attribute(span, 'app.flow.reason') !== 'session_check_inconclusive' ||
              attribute(span, 'app.provenance') !== 'client_observed') continue
          const trace = one(span, 1).toString('hex')
          const id = one(span, 2).toString('hex')
          const visit = attribute(span, 'app.visit.id')
          const flow = attribute(span, 'app.flow.id')
          if (!TRACE.test(trace) || !SPAN.test(id) ||
              !visit || /^0+$/.test(visit) || !flow || /^0+$/.test(flow)) {
            invalid = true
            continue
          }
          const tuple = `${trace}/${id}/${visit}/${flow}`
          if (seen.has(tuple)) continue
          const key = `${trace}/${id}`
          if (bySpan.has(key)) {
            invalid = true
            continue
          }
          if (records.length >= 8) continue
          seen.add(tuple)
          bySpan.set(key, tuple)
          records.push({ trace, id, visit, flow })
        }
      }
    } catch { invalid = true }
  })
  const read = async () => {
    await expect.poll(() => records.length, { timeout: 45000 }).toBeGreaterThan(0)
    if (invalid) throw new Error('invalid or ambiguous session check telemetry')
    return records.map(({ trace, id, visit, flow }) => ({ trace, id, visit, flow }))
  }
  return read
}
