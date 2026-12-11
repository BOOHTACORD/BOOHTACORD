import { expect, origin } from '../../client_lifecycle/request.mjs'
import { fields, one } from '../otlp_decode/fields.mjs'

export function watchHealth(page) {
  const traces = []
  page.on('response', response => {
    if (response.status() !== 202 || response.url() !== origin + '/api/v1/telemetry/traces') return
    const request = response.request()
    if (request.method() !== 'POST' || traces.length >= 32) return
    try {
      for (const resource of fields(request.postDataBuffer(), 1)) {
        for (const scope of fields(resource, 2)) {
          for (const span of fields(scope, 2)) {
            if (one(span, 5).toString() !== 'telemetry.export.health') continue
            const trace = one(span, 1).toString('hex')
            const spanId = one(span, 2).toString('hex')
            if (/^[0-9a-f]{32}$/.test(trace) && /^[0-9a-f]{16}$/.test(spanId) && traces.length < 32) {
              traces.push({ trace, spanId, started: request.timing().startTime })
            }
          }
        }
      }
    } catch { /* Invalid batches cannot satisfy the readback. */ }
  })
  return async earliest => {
    const accepted = () => traces.filter(item => item.started > earliest)
    await expect.poll(() => accepted().length, { timeout: 90000 }).toBeGreaterThanOrEqual(2)
    return accepted().map(({ trace, spanId }) => ({ trace, spanId }))
  }
}
