import { expect, origin } from '../../client_lifecycle/request.mjs'
import { fields, one } from '../otlp_decode/fields.mjs'

const ENDPOINT = origin + '/api/v1/telemetry/traces'
const CAPACITY = 96

function messageTerminal(body, trace) {
  try {
    for (const resource of fields(body, 1)) {
      for (const scope of fields(resource, 2)) {
        for (const span of fields(scope, 2)) {
          if (one(span, 1).toString('hex') !== trace || one(span, 5).toString() !== 'message.send') continue
          const attrs = new Map([...fields(span, 9)].map(pair => [one(pair, 1).toString(), one(one(pair, 2), 1).toString()]))
          if (attrs.get('app.flow.record') !== 'terminal' || attrs.get('app.flow.outcome') !== 'success') continue
          const id = one(span, 2).toString('hex')
          if (/^[0-9a-f]{16}$/.test(id)) return id
        }
      }
    }
  } catch { /* An undecodable batch cannot prove a client attempt. */ }
}

export function observeUnavailableExports(page) {
  const requests = new Map()
  let overflow = false
  page.on('request', request => {
    if (request.url() !== ENDPOINT || request.method() !== 'POST') return
    const body = request.postDataBuffer()
    if (!body || body.length > 262144) return
    if (requests.size >= CAPACITY) {
      overflow = true
      return
    }
    requests.set(request, { body, start: performance.now(), terminal: null })
  })
  function complete(request, outcome) {
    const attempt = requests.get(request)
    if (!attempt || attempt.terminal) return
    attempt.terminal = { outcome, duration: performance.now() - attempt.start }
  }
  page.on('response', response => complete(response.request(), response.status()))
  page.on('requestfailed', request => {
    complete(request, request.failure()?.errorText === 'net::ERR_ABORTED' ? 'aborted' : 'failed')
  })

  return async trace => {
    function matching() {
      if (overflow) throw new Error('export-attempt-capacity')
      return [...requests.values()].flatMap(attempt => {
        const id = messageTerminal(attempt.body, trace)
        return id ? [{ ...attempt, id }] : []
      })
    }
    await expect.poll(() => matching().filter(item => item.terminal).length, { timeout: 50000 }).toBe(3)
    const attempts = matching()
    expect(attempts).toHaveLength(3)
    const first = attempts[0]
    for (const attempt of attempts) {
      expect(attempt.id).toBe(first.id)
      expect(attempt.body.equals(first.body)).toBe(true)
      expect([503, 'aborted']).toContain(attempt.terminal.outcome)
      expect(attempt.terminal.duration).toBeLessThan(4800)
    }
    expect(attempts[2].start - first.start).toBeLessThan(18000)
    return {
      trace, id: first.id, name: 'message.send', outcome: 'success',
      failures: attempts.map(item => item.terminal.outcome),
    }
  }
}
