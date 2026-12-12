import { expect, origin } from '../../client_lifecycle/request.mjs'

const REALTIME_PATH = '/api/v1/realtime'
const TRACEPARENT = /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function watchResync(page) {
  const wss = origin.replace('https:', 'wss:')
  await page.addInitScript(({ wssOrigin, path }) => {
    const native = window.WebSocket
    const matched = []
    window.__qaResyncSockets = matched
    window.WebSocket = new Proxy(native, {
      construct(target, args) {
        const socket = new target(...args)
        try {
          const url = new URL(socket.url)
          if (url.origin === wssOrigin && url.pathname === path) matched.push(socket)
        } catch { /* Sockets that cannot parse their URL are not the owned realtime endpoint. */ }
        return socket
      },
    })
  }, { wssOrigin: wss, path: REALTIME_PATH })
  const sockets = []
  let current, cutSocket, recovered, missingID
  page.on('websocket', (ws) => {
    let url
    try { url = new URL(ws.url()) } catch { return }
    if (url.origin !== wss || url.pathname !== REALTIME_PATH) return
    const query = url.searchParams
    const tracked = {
      after: query.get('after') ?? '',
      traceparent: query.get('traceparent') ?? '',
      visit: query.get('visit') ?? '',
      flow: query.get('flow') ?? '',
      attempt: query.get('attempt') ?? '',
      flowName: query.get('flow_name') ?? '',
      ready: false, resync: 0, expired: false, ordered: false, closed: false,
      counts: new Map(), eventIds: new Map(),
    }
    sockets.push(tracked)
    current = tracked
    ws.on('framereceived', ({ payload }) => {
      try {
        const event = JSON.parse(payload.toString())
        if (event.kind === 'connection.resync_required') {
          tracked.resync += 1
          tracked.expired = event.payload?.reason === 'cursor_expired'
          tracked.ordered = !tracked.ready
        }
        if (event.kind === 'connection.ready') tracked.ready = true
        if (event.kind === 'message.created' && typeof event.payload?.message_id === 'string') {
          const id = event.payload.message_id
          tracked.counts.set(id, (tracked.counts.get(id) ?? 0) + 1)
          tracked.eventIds.set(id, event.event_id)
        }
      } catch { /* Non-JSON frames cannot satisfy the resync checks. */ }
    })
    ws.on('close', () => { tracked.closed = true })
  })
  return {
    async ready() {
      await expect.poll(() => Boolean(current?.ready && !current.closed), { timeout: 30000 }).toBe(true)
    },
    async baseline(messageId) {
      await expect.poll(() => Boolean(current?.ready && !current.closed), { timeout: 30000 }).toBe(true)
      const socket = current
      await expect.poll(() => socket.counts.get(messageId) ?? 0, { timeout: 30000 }).toBe(1)
      const eventId = socket.eventIds.get(messageId)
      if (!UUID.test(eventId ?? '')) throw new Error('bad-event-id')
      return eventId
    },
    async cut() {
      cutSocket = current
      if (!cutSocket || cutSocket.closed) throw new Error('no-baseline')
      await page.context().setOffline(true)
      await page.evaluate(() => {
        for (const socket of globalThis.__qaResyncSockets ?? []) if (socket.readyState === 1) socket.close()
      })
      await expect.poll(() => Boolean(cutSocket.closed), { timeout: 15000 }).toBe(true)
    },
    async restore(expectedCursor, missingMessageId) {
      await page.context().setOffline(false)
      await expect.poll(() => Boolean(
        current && current !== cutSocket && current.after === expectedCursor &&
        current.flowName === 'realtime.reconnect' && current.resync === 1 && current.expired &&
        current.ordered && current.ready && !current.closed
      ), { timeout: 30000 }).toBe(true)
      recovered = current
      missingID = missingMessageId
      if (sockets.some((tracked) => tracked.counts.has(missingMessageId))) throw new Error('delivered-missing')
      const traceparent = recovered.traceparent
      if (!TRACEPARENT.test(traceparent)) throw new Error('bad-traceparent')
      return { traceparent, visit: recovered.visit, flow: recovered.flow, attempt: recovered.attempt }
    },
    async live(messageId) {
      await expect.poll(() => recovered?.counts.get(messageId) ?? 0, { timeout: 30000 }).toBe(1)
      expect(current === recovered && !recovered.closed && recovered.resync === 1).toBe(true)
      expect(sockets.some(socket => socket.counts.has(missingID))).toBe(false)
    },
  }
}
