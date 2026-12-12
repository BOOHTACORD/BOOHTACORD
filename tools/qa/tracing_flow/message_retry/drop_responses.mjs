import { expect } from '../../client_lifecycle/request.mjs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const TRACEPARENT = /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/
const ORIGIN = 'https://localhost:4810'

export async function loseMessageConfirmation(page, conversationID, { direct = false } = {}) {
  if (process.env.QA_PRIVATE_PIPE !== '1' || new URL(page.url()).origin !== ORIGIN || !UUID.test(conversationID)) {
    throw new Error('private-loopback-only')
  }
  const resource = direct ? 'direct-messages' : 'channels'
  const conversationPath = `/api/v1/${resource}/${conversationID}`
  const sendPath = `${conversationPath}/messages`
  const deliveryPath = `${conversationPath}/message-delivery/`
  let clientId, messageId, sendTrace, retryTrace
  let posts = 0, lookups = 0, failed = false
  const matchSend = url => url.origin === ORIGIN && url.pathname === sendPath
  const matchDelivery = url => url.origin === ORIGIN && url.pathname.startsWith(deliveryPath)

  const observe = action => async route => {
    try {
      await action(route)
    } catch {
      failed = true
      await route.abort('failed').catch(() => {})
    }
  }
  const sendHandler = observe(async route => {
    const request = route.request()
    if (request.method() !== 'POST') return route.continue()
    if (++posts > 1) throw new Error('unexpected-second-post')
    clientId = request.postDataJSON()?.client_message_id
    sendTrace = request.headers().traceparent
    if (!UUID.test(clientId) || !TRACEPARENT.test(sendTrace)) throw new Error('bad-send-identity')
    const response = await route.fetch({ maxRedirects: 0, maxRetries: 0 })
    if (response.status() !== 201) throw new Error('message-not-committed')
    messageId = (await response.json()).id
    if (!UUID.test(messageId)) throw new Error('bad-message-id')
    await route.abort('failed')
  })
  const deliveryHandler = observe(async route => {
    const request = route.request()
    const id = new URL(request.url()).pathname.slice(deliveryPath.length)
    if (request.method() !== 'GET' || !messageId || id !== clientId) return route.continue()
    if (++lookups > 2) throw new Error('unexpected-receipt-request')
    const response = await route.fetch({ maxRedirects: 0, maxRetries: 0 })
    if (response.status() !== 200 || (await response.json()).message_id !== messageId) {
      throw new Error('bad-delivery-receipt')
    }
    if (lookups === 1) return route.abort('failed')
    retryTrace = request.headers().traceparent
    if (!TRACEPARENT.test(retryTrace)) throw new Error('bad-retry-trace')
    await route.fulfill({ response })
  })
  await page.route(matchSend, sendHandler)
  await page.route(matchDelivery, deliveryHandler)

  async function waitFor(value) {
    await expect.poll(() => failed || Boolean(value()), { timeout: 25000 }).toBe(true)
    if (failed) throw new Error('confirmation-fault-failed')
  }
  function assertStable() {
    expect({ posts, lookups, failed }).toEqual({ posts: 1, lookups: 2, failed: false })
  }
  return {
    async committed() {
      await waitFor(() => messageId)
      return { messageId, clientId, traceparent: sendTrace }
    },
    async recovered() {
      await waitFor(() => retryTrace)
      assertStable()
      return { traceparent: retryTrace }
    },
    assertStable,
    async cleanup() {
      await page.unroute(matchSend, sendHandler)
      await page.unroute(matchDelivery, deliveryHandler)
    },
  }
}
