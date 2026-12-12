import { expect, origin } from '../../client_lifecycle/request.mjs'

const REALTIME_ORIGIN = 'wss://localhost:4810'
const REALTIME_PATH = '/api/v1/realtime'
const LIMIT_MS = 30000

function parse(message) {
  try { return JSON.parse(message.toString()) } catch { return null }
}

// True only when exactly two matching frames were observed and their event
// ids, message ids and causal (trace, span) pairs are pairwise distinct.
function complete(state) {
  const frames = state.frames
  if (frames.length !== 2) return false
  for (const { eventId, messageId, traceId, spanId } of frames) {
    if (typeof eventId !== 'string' || typeof messageId !== 'string' || typeof traceId !== 'string' || typeof spanId !== 'string') return false
  }
  return new Set(frames.map(frame => frame.eventId)).size === 2
    && new Set(frames.map(frame => frame.messageId)).size === 2
    && new Set(frames.map(frame => `${frame.traceId}:${frame.spanId}`)).size === 2
}

// Register before navigation. Bridges the matching socket to the real server,
// forwards every frame unchanged and buffers at most two message.created
// frames of the armed synthetic channel until release() delivers them.
export async function watchHintBurst(page) {
  if (process.stdin.isTTY || process.stdout.isTTY) throw new Error('tty-forbidden')
  if (origin !== 'https://localhost:4810' || process.env.QA_PRIVATE_PIPE !== '1') throw new Error('loopback-only')
  let active, armed
  await page.routeWebSocket(url => url.origin === REALTIME_ORIGIN && url.pathname === REALTIME_PATH, route => {
    const server = route.connectToServer()
    const state = { route, ready: false, closed: false, channel: null, frames: [], released: false, extra: false }
    active = state
    server.onMessage(message => {
      const event = parse(message)
      if (event?.kind === 'connection.ready') state.ready = true
      const match = state === armed && event?.kind === 'message.created' && event.payload?.channel_id === state.channel
      if (match && !state.released && state.frames.length < 2) {
        state.frames.push({
          raw: message, eventId: event.event_id, messageId: event.payload?.message_id,
          traceId: event.telemetry?.trace_id, spanId: event.telemetry?.span_id,
        })
        return
      }
      if (match) state.extra = true
      route.send(message)
    })
    route.onClose(async (code, reason) => {
      state.closed = true
      await server.close({ code, reason }).catch(() => {})
    })
  })
  return {
    async arm(channelId) {
      if (typeof channelId !== 'string' || !channelId) throw new Error('bad-channel')
      if (armed) throw new Error('already-armed')
      await expect.poll(() => Boolean(active?.ready && !active.closed), { timeout: 10000 }).toBe(true)
      if (active.frames.length || active.extra) throw new Error('late-arm')
      active.channel = channelId
      armed = active
    },
    async caught() {
      if (!armed) throw new Error('not-armed')
      if (armed.extra) throw new Error('extra-frame')
      const state = armed
      await expect.poll(() => active === state && !state.closed && complete(state), { timeout: LIMIT_MS }).toBe(true)
      if (state.extra) throw new Error('extra-frame')
      // The private runner is the only consumer of these identifiers.
      return { messages: state.frames.map(frame => ({ id: frame.messageId, traceId: frame.traceId, spanId: frame.spanId })) }
    },
    release() {
      if (!armed) throw new Error('not-armed')
      if (armed.released) throw new Error('already-released')
      if (armed.extra) throw new Error('extra-frame')
      if (active !== armed || armed.closed || !complete(armed)) throw new Error('unstable-burst')
      armed.released = true
      for (const frame of armed.frames) armed.route.send(frame.raw)
    },
    cleanup() {
      if (!armed) return
      armed.frames.length = 0
      armed.channel = null
      armed = null
    },
  }
}
