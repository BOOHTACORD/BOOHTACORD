import { expect, origin } from '../../client_lifecycle/request.mjs'

const ORIGIN = 'https://localhost:4810'
const WSS = 'wss://localhost:4810'
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/

export async function delayOwnedDirectHint(page) {
  if (origin !== ORIGIN || process.env.QA_PRIVATE_PIPE !== '1' || process.stdout.isTTY) {
    throw new Error('private-loopback-only')
  }
  let conversation, held, released = false
  let matches = 0
  await page.routeWebSocket(url => url.origin === WSS && url.pathname === '/api/v1/realtime', route => {
    const server = route.connectToServer()
    server.onMessage(raw => {
      let event
      try { event = JSON.parse(raw.toString()) } catch { route.send(raw); return }
      const payload = event?.payload
      if (conversation && event?.kind === 'direct_message.message_created' &&
          payload?.direct_message_id === conversation && UUID.test(payload.message_id)) {
        matches++
        if (!held && !released) {
          held = { raw, route, id: payload.message_id }
          return
        }
      }
      route.send(raw)
    })
  })

  return {
    arm(id) {
      if (conversation || !UUID.test(id)) throw new Error('bad-owned-conversation')
      conversation = id
    },
    async observed(id) {
      await expect.poll(() => held?.id === id || matches > 1, { timeout: 15000 }).toBe(true)
      if (held?.id !== id || matches !== 1) throw new Error('unexpected-owned-hint')
    },
    release(id) {
      if (released || held?.id !== id || matches !== 1) throw new Error('unexpected-owned-hint')
      released = true
      held.route.send(held.raw)
      held = null
    },
  }
}
