import { fields, one } from '../otlp_decode/fields.mjs'

const TRACEPARENT = /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/

export function parseTraceparent(traceparent) {
  const value = String(traceparent)
  if (!TRACEPARENT.test(value)) throw new Error('bad-traceparent')
  const [, traceID, spanID] = value.split('-')
  return { trace: Buffer.from(traceID, 'hex'), span: Buffer.from(spanID, 'hex') }
}

export function batchContainsSpan(body, trace, id) {
  try {
    for (const resource of fields(body, 1)) {
      for (const scope of fields(resource, 2)) {
        for (const span of fields(scope, 2)) {
          if (one(span, 1).equals(trace) && one(span, 2).equals(id)) return true
        }
      }
    }
  } catch { /* Invalid batches cannot prove a match. */ }
  return false
}
