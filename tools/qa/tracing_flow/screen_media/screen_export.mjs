import { createRequire } from 'node:module'
import { expect, origin } from '../../client_lifecycle/request.mjs'

const require = createRequire(new URL('../../../../clients/web/package.json', import.meta.url))
const { BinaryReader } = require('@bufbuild/protobuf')

// OTLP ExportTraceServiceRequest → ResourceSpans → ScopeSpans → Span.
// Keep only the identity of successful terminal records, never the serialized payload.
function* fields(bytes, number) {
  const reader = new BinaryReader(bytes)
  while (reader.pos < reader.len) {
    const [field, type] = reader.tag()
    if (field === number && type === 2) yield reader.bytes()
    else reader.skip(type)
  }
}
function one(bytes, field) {
  return Buffer.from(fields(bytes, field).next().value ?? [])
}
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
          if (!operations.includes(name) || attribute(span, 'app.flow.record') !== 'terminal' ||
              attribute(span, 'app.flow.outcome') !== 'success') continue
          const trace = one(span, 1).toString('hex')
          const id = one(span, 2).toString('hex')
          if (trace.length !== 32 || id.length !== 16) invalid = true
          if (results.has(name) && results.get(name).id !== id) invalid = true
          results.set(name, { trace, id })
        }
      }
    } catch { invalid = true }
  })
  return async () => {
    await expect.poll(() => results.size, { timeout: 65000 }).toBe(operations.length)
    if (invalid) throw new Error('invalid or ambiguous telemetry')
    return Object.fromEntries(results)
  }
}
