import { fields, one } from '../otlp_decode/fields.mjs'

// Observation-only probe: records bounded 429 responses for the telemetry endpoint and
// verifies one OTLP protobuf batch was attempted exactly 3 times with processor-capped waits.
const ORIGIN = 'https://localhost:4810'
const TRACE_PATH = '/api/v1/telemetry/traces'
const TRACEPARENT = /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/
const MAX_REQUESTS = 48
const WAIT_MS = 50000
const MIN_GAP_MS = 1800
const MAX_GAP_MS = 5500
const MIN_RETRY_AFTER = 3
const MAX_RETRY_AFTER = 60

export function observeRetries(page) {
  const seen = []
  let overflow = false
  page.on('response', (r) => {
    try {
      const request = r.request()
      if (request.method() !== 'POST') return
      const url = new URL(request.url())
      if (url.origin !== ORIGIN || url.pathname !== TRACE_PATH) return
      if (r.status() !== 429) return
      const body = request.postDataBuffer()
      if (!body || body.length > 262144) return
      if (seen.length >= MAX_REQUESTS) {
        overflow = true
        return
      }
      seen.push({ body, start: request.timing()?.startTime, retryAfter: Number(r.headers()['retry-after']) })
    } catch { /* A dropped observation can only fail validation later; never throw into the page. */ }
  })

  return async function waitForRetries(traceparent) {
    const value = String(traceparent)
    if (!TRACEPARENT.test(value)) throw new Error('bad-traceparent')
    const [, traceID, spanID] = value.split('-')
    const trace = Buffer.from(traceID, 'hex')
    const span = Buffer.from(spanID, 'hex')
    const deadline = Date.now() + WAIT_MS
    const matching = () => seen.filter(({ body }) => batchContainsSpan(body, trace, span))
    let matches = []
    while (Date.now() < deadline) {
      matches = matching()
      if (matches.length >= 3) break
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
    if (matches.length !== 3) throw new Error('expected-three-copies')
    matches.sort((a, b) => a.start - b.start)
    const attempts = matches.map((m) => m.start)
    if (!attempts.every((start) => Number.isFinite(start) && start >= 0) || new Set(attempts).size !== 3) throw new Error('bad-start-times')
    const retryAfter = matches.map(item => item.retryAfter)
    if (!retryAfter.every((value, index) => Number.isInteger(value) &&
        value >= MIN_RETRY_AFTER && value <= MAX_RETRY_AFTER &&
        (index === 0 || value <= retryAfter[index - 1]))) throw new Error('bad-retry-after')
    if (!matches[1].body.equals(matches[0].body) || !matches[2].body.equals(matches[0].body)) throw new Error('batch-changed')
    const intervals = [matches[1].start - matches[0].start, matches[2].start - matches[1].start]
    // The processor caps its retry wait at 2000ms once Retry-After >= 3; the slack band absorbs timer and network jitter.
    if (!intervals.every((gap) => gap >= MIN_GAP_MS && gap <= MAX_GAP_MS)) throw new Error('bad-retry-intervals')
    function assertBounded() {
      if (overflow || matching().length !== 3) throw new Error('unexpected-extra-retries')
    }
    assertBounded()
    return { attempts: attempts.length, intervals, retryAfter, lastStarted: attempts.at(-1), assertBounded }
  }
}

function batchContainsSpan(body, trace, id) {
  try {
    for (const resource of fields(body, 1)) {
      for (const scope of fields(resource, 2)) {
        for (const span of fields(scope, 2)) {
          if (one(span, 1).equals(trace) && one(span, 2).equals(id)) return true
        }
      }
    }
  } catch { /* Invalid batches cannot prove a retry. */ }
  return false
}
