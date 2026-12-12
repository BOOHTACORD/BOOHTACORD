import { expect, origin } from '../../client_lifecycle/request.mjs'
import { fields, one } from '../otlp_decode/fields.mjs'

const ENDPOINT = origin + '/api/v1/telemetry/traces'

export function watchCursorExports(page) {
  const traces = new Set()
  page.on('response', response => {
    if (response.status() !== 202 || response.url() !== ENDPOINT || response.request().method() !== 'POST') return
    const body = response.request().postDataBuffer()
    if (!body || body.length > 262144) return
    try {
      for (const resource of fields(body, 1)) {
        for (const scope of fields(resource, 2)) {
          for (const span of fields(scope, 2)) {
            if (one(span, 5).toString() !== 'api.request' || traces.size >= 256) continue
            const trace = one(span, 1).toString('hex')
            const id = one(span, 2).toString('hex')
            if (/^[0-9a-f]{32}$/.test(trace) && /^[0-9a-f]{16}$/.test(id)) traces.add(trace + id)
          }
        }
      }
    } catch { /* An undecodable batch cannot attest an export. */ }
  })
  return async attempts => {
    const ids = attempts.map(({ traceparent }) => {
      if (!/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/.test(traceparent)) throw new Error('invalid-cursor-traceparent')
      return traceparent.split('-').slice(1, 3).join('')
    })
    await expect.poll(() => ids.every(id => traces.has(id)), { timeout: 50000 }).toBe(true)
  }
}
