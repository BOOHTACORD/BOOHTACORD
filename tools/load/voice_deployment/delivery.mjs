// Observe the listener's existing authenticated socket. Only bounded, transient
// correlations live in memory. Report numeric durations, never payloads or IDs.
const watches = new WeakMap()

export function watchDelivery(page) {
  const active = new Set()
  watches.set(page, active)
  page.on('websocket', socket => {
    const url = new URL(socket.url())
    if (url.origin !== 'wss://localhost:4810' || url.pathname !== '/api/v1/realtime') return
    socket.on('framereceived', ({ payload }) => {
      if (!active.size || typeof payload !== 'string') return
      const now = performance.now()
      let frame
      try { frame = JSON.parse(payload) } catch { return }
      for (const receive of active) receive(frame, now)
    })
  })
}

export async function measureDelivery(page, type, scope, publish, timeoutMs = 10000) {
  const active = watches.get(page)
  if (!active || !['text', 'dm'].includes(type)) throw new Error('delivery-unavailable')
  const kind = type === 'dm' ? 'direct_message.message_created' : 'message.created'
  const field = type === 'dm' ? 'direct_message_id' : 'channel_id'
  const early = new Map()
  let expected
  let timer
  let resolve
  const arrived = new Promise(done => { resolve = done })
  const start = performance.now()
  function receive(frame, now) {
    if (frame?.kind !== kind || frame.payload?.[field] !== scope) return
    const id = frame.payload.message_id
    if (typeof id !== 'string' || now - start > timeoutMs) return
    if (id === expected) resolve(now)
    else if (!expected && early.size < 100 && !early.has(id)) early.set(id, now)
  }
  active.add(receive)
  try {
    const { id, readbackMs } = await publish()
    expected = id
    // POST and the independent readback can finish after the broadcast.
    if (early.has(id)) resolve(early.get(id))
    timer = setTimeout(() => resolve(null), Math.max(0, timeoutMs - (performance.now() - start)))
    const end = await arrived
    if (end === null) throw new Error('delivery-' + type + '-timeout')
    return { readbackMs, wsMs: Math.round(end - start) }
  } finally {
    clearTimeout(timer)
    active.delete(receive)
    early.clear()
  }
}
