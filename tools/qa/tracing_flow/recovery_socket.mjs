import { expect, origin } from '../client_lifecycle/request.mjs'

const REALTIME_PATH = '/api/v1/realtime'
const TRACEPARENT = /^[0-9a-f]{2}-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$/i

export async function watchRecovery(page, expectedStatus) {
  await page.addInitScript(() => {
    const native = window.WebSocket
    const captured = []
    window.__qaWebSockets = captured
    window.WebSocket = new Proxy(native, {
      construct(target, args) {
        const socket = new target(...args)
        captured.push(socket)
        return socket
      },
    })
  })
  const sockets = []
  let current, baseline, recovered, replayID, cursor
  page.on('websocket', (ws) => {
    const href = ws.url()
    let url
    try { url = new URL(href) } catch { return }
    if (url.origin !== origin.replace('https:', 'wss:') || url.pathname !== REALTIME_PATH) return
    const { searchParams: query } = url
    query.delete('telemetry_session')
    const tracked = { query, after: query.get('after') ?? '', ready: false, closed: false, counts: new Map() }
    sockets.push(tracked)
    current = tracked
    ws.on('framereceived', ({ payload }) => {
      try {
        const event = JSON.parse(payload.toString())
        if (event.kind === 'connection.ready') tracked.ready = true
        if (event.kind === 'connection.resync_required') tracked.resync = true
        const id = event.payload?.message_id
        if (event.kind === 'message.created') tracked.cursor = event.event_id
        if (event.kind === 'message.created' && typeof id === 'string') tracked.counts.set(id, (tracked.counts.get(id) ?? 0) + 1)
      } catch { /* Non-JSON frames cannot satisfy the recovery checks. */ }
    })
    ws.on('close', () => { tracked.closed = true })
  })
  const batches = []
  let exportRequests = 0
  const traceExport = origin + '/api/v1/telemetry/traces'
  if (expectedStatus === null) {
    page.on('request', request => {
      if (request.method() === 'POST' && request.url() === traceExport) exportRequests++
    })
  }
  page.on('response', (r) => {
    if (r.url() === traceExport && r.status() === expectedStatus && batches.length < 64) {
      const body = r.request().postDataBuffer()
      if (body) batches.push(body)
    }
  })
  return {
    assertNoExports() { expect(exportRequests).toBe(0) },
    async ready() {
      await expect.poll(() => Boolean(current?.ready && !current.closed), { timeout: 30000 }).toBe(true)
    },
    async received(id) {
      await expect.poll(() => Boolean(current && (current.counts.get(id) ?? 0) > 0), { timeout: 30000 }).toBe(true)
    },
    async cut() {
      baseline = current
      cursor = baseline.cursor
      if (!cursor || baseline.closed) throw new Error('no-cursor')
      await page.context().setOffline(true)
      await page.evaluate(() => {
        for (const socket of globalThis.__qaWebSockets ?? []) if (socket.readyState === 1 && new URL(socket.url).pathname === "/api/v1/realtime") socket.close()
      })
      await expect.poll(() => Boolean(baseline.closed), { timeout: 15000 }).toBe(true)
    },
    async restore(id) {
      replayID = id
      if (sockets.some((tracked) => tracked.counts.has(id))) throw new Error('delivered-while-offline')
      await page.context().setOffline(false)
      await expect.poll(() => Boolean(current && current !== baseline && current.after === cursor && current.ready && !current.closed), { timeout: 30000 }).toBe(true)
      recovered = current
      await expect.poll(() => recovered.counts.get(id), { timeout: 15000 }).toBe(1)
    },
    async receipt() {
      const query = recovered.query
      if (query.get('flow_name') !== 'realtime.reconnect') throw new Error('not-reconnected')
      const traceparent = query.get('traceparent') ?? ''
      if (!TRACEPARENT.test(traceparent)) throw new Error('bad-traceparent')
      const [, traceID, spanID] = traceparent.split('-')
      if (expectedStatus === null) {
        expect(traceparent.endsWith('-00')).toBe(true)
      } else {
        await expect.poll(() => batches.some((body) => body.includes(Buffer.from(traceID, 'hex')) && body.includes(Buffer.from(spanID, 'hex'))), { timeout: 50000 }).toBe(true)
      }
      if (current !== recovered || recovered.closed || recovered.resync) throw new Error('unstable-socket')
      expect(sockets.reduce((n, socket) => n + (socket.counts.get(replayID) ?? 0), 0)).toBe(1)
      return { traceparent, visit: query.get('visit'), flow: query.get('flow'), attempt: query.get('attempt') }
    },
  }
}
