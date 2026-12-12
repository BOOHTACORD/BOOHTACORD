import { expect, origin } from '../../client_lifecycle/request.mjs'
import { fields, one } from '../otlp_decode/fields.mjs'

const EXPORT = origin + '/api/v1/telemetry/traces'

function attribute(span, key) {
  for (const pair of fields(span, 9)) {
    if (one(pair, 1).toString() === key) return one(one(pair, 2), 1).toString()
  }
}

export function observeMessageExports(page) {
  const terminals = new Map()
  page.on('response', response => {
    if (response.status() !== 202 || response.url() !== EXPORT || response.request().method() !== 'POST') return
    const body = response.request().postDataBuffer()
    if (!body || body.length > 262144) return
    try {
      for (const resource of fields(body, 1)) {
        for (const scope of fields(resource, 2)) {
          for (const span of fields(scope, 2)) {
            const name = one(span, 5).toString()
            if ((name !== 'message.send' && name !== 'realtime.process') ||
                attribute(span, 'app.flow.record') !== 'terminal') continue
            const trace = one(span, 1).toString('hex')
            const id = one(span, 2).toString('hex')
            if (!/^[0-9a-f]{32}$/.test(trace) || !/^[0-9a-f]{16}$/.test(id)) continue
            if (terminals.size >= 64) continue
            terminals.set(trace + id, {
              trace, id, name, flow: attribute(span, 'app.flow.id'), outcome: attribute(span, 'app.flow.outcome'),
              links: [...fields(span, 13)].slice(0, 8).map(link => ({
                trace: one(link, 1).toString('hex'), id: one(link, 2).toString('hex'),
              })),
            })
          }
        }
      }
    } catch { /* An undecodable batch cannot prove delivery. */ }
  })
  return async query => {
    let found
    await expect.poll(() => {
      found = [...terminals.values()].filter(query)
      return found.length
    }, { timeout: 50000 }).toBe(1)
    return found[0]
  }
}

export function observeMessageEvents(page, eventKind = 'message.created') {
  const delivered = new Map()
  page.on('websocket', socket => {
    const url = new URL(socket.url())
    if (url.origin !== origin?.replace('https:', 'wss:') || url.pathname !== '/api/v1/realtime') return
    socket.on('framereceived', ({ payload }) => {
      try {
        const { kind, payload: content, telemetry } = JSON.parse(payload.toString())
        const id = content?.message_id
        if (kind !== eventKind || typeof id !== 'string' || delivered.size >= 32 && !delivered.has(id)) return
        const seen = delivered.get(id) ?? { count: 0, cause: null }
        seen.count++
        if (seen.count === 1) seen.cause = telemetry
        delivered.set(id, seen)
      } catch { /* Only parsed message events count. */ }
    })
  })
  return id => delivered.get(id)
}
