import { expect, origin } from '../../client_lifecycle/request.mjs'

import { fields, one } from '../otlp_decode/fields.mjs'

function attribute(span, key) {
  for (const pair of fields(span, 9)) {
    if (one(pair, 1).toString() === key) return one(one(pair, 2), 1).toString()
  }
}

export function observeTerminals(page, operations) {
  const results = new Map()
  let invalid = false
  page.on('response', response => {
    if (response.url() !== origin + '/api/v1/telemetry/traces' || response.status() !== 202) return
    try {
      const body = response.request().postDataBuffer()
      for (const resource of fields(body, 1)) for (const scope of fields(resource, 2)) {
        for (const span of fields(scope, 2)) {
          const name = one(span, 5).toString()
          const outcome = attribute(span, 'app.flow.outcome')
          const key = outcome === 'timeout' && name === 'screen.view' ? 'screen.view.timeout' : name
          if (!operations.includes(key) || attribute(span, 'app.flow.record') !== 'terminal' ||
              (outcome !== 'success' && key !== 'screen.view.timeout')) continue
          const trace = one(span, 1).toString('hex')
          const id = one(span, 2).toString('hex')
          if (trace.length !== 32 || id.length !== 16) invalid = true
          if (results.has(key) && results.get(key).id !== id) invalid = true
          results.set(key, { trace, id })
        }
      }
    } catch { invalid = true }
  })
  const read = async () => {
    await expect.poll(() => results.size, { timeout: 65000 }).toBe(operations.length)
    if (invalid) throw new Error('invalid or ambiguous telemetry')
    return Object.fromEntries(results)
  }
  read.seen = name => results.has(name)
  return read
}
