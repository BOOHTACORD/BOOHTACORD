import { expect } from '../../client_lifecycle/request.mjs'
import { batchContainsSpan, parseTraceparent } from './private_trace.mjs'

// Observation hold for account-privacy checks: intercepts only POST https://localhost:4810/api/v1/telemetry/traces,
// holds the first batch matching the armed trace, and never forwards a matching package.
const ORIGIN = 'https://localhost:4810'
const TRACE_PATH = '/api/v1/telemetry/traces'
const TRACE_MATCH = (url) => url.origin === ORIGIN && url.pathname === TRACE_PATH
const HOLD_WAIT_MS = 35000, ABORT_WAIT_MS = 10000, ACCEPT_WAIT_MS = 35000
const MAX_BODY = 262144, MAX_ACCEPTED = 32

export async function watchExport(page) {
  let armed = null
  let heldRoute = null
  let heldRequest = null
  let replays = 0, heldAt, failedAt
  const ledger = []
  let resolveHold, resolveAbort
  const holdSignal = new Promise((resolve) => { resolveHold = resolve })
  const abortSignal = new Promise((resolve) => { resolveAbort = resolve })
  const onFailed = (request) => {
    if (request === heldRequest) { failedAt = Date.now(); resolveAbort(request) }
  }
  async function onRoute(route) {
    const request = route.request()
    try {
      if (request.method() === 'POST' && armed) {
        const body = request.postDataBuffer()
        if (body && body.length <= MAX_BODY && batchContainsSpan(body, armed.trace, armed.span)) {
          if (heldRequest) {
            replays += 1
            await route.abort().catch(() => {})
          } else {
            heldRoute = route
            heldRequest = request
            heldAt = Date.now()
            resolveHold(request)
          }
          return
        }
      }
    } catch { /* Undecodable batches cannot prove a match; let them continue. */ }
    await route.continue().catch(() => {})
  }
  function onResponse(response) {
    try {
      const request = response.request()
      if (request.method() !== 'POST') return
      const url = new URL(request.url())
      if (url.origin !== ORIGIN || url.pathname !== TRACE_PATH) return
      if (response.status() !== 202) return
      const body = request.postDataBuffer()
      if (!body || body.length > MAX_BODY || ledger.length >= MAX_ACCEPTED) return
      ledger.push({ body, session: request.headers()['x-telemetry-session'] })
    } catch { /* A dropped observation can only fail validation later; never throw into the page. */ }
  }
  page.on('response', onResponse)
  page.on('requestfailed', onFailed)
  await page.route(TRACE_MATCH, onRoute)
  function arm(traceparent) { armed = parseTraceparent(traceparent) }
  function assertNoReplay() { expect(replays, 'armed trace replayed after the first export').toBe(0) }
  async function pending() {
    const held = await bounded(holdSignal, HOLD_WAIT_MS)
    expect(held, 'no matching OTLP export was held').toBeTruthy()
    return held.headers()['x-telemetry-session']
  }
  async function aborted() {
    expect(heldRequest, 'nothing held to observe').toBeTruthy()
    const failed = await bounded(abortSignal, ABORT_WAIT_MS)
    expect(failed, 'browser did not cancel the held export').toBe(heldRequest)
    return failedAt - heldAt
  }
  async function accepted(traceparent) {
    const { trace, span } = parseTraceparent(traceparent)
    const deadline = Date.now() + ACCEPT_WAIT_MS
    for (;;) {
      const hit = ledger.find(({ body }) => batchContainsSpan(body, trace, span))
      if (hit) {
        expect(hit.session, 'accepted batch lacked x-telemetry-session').toBeTruthy()
        return hit.session
      }
      if (Date.now() >= deadline) throw new Error('no-accepted-batch')
      await sleep(200)
    }
  }
  async function cleanup() {
    try {
      await page.unroute(TRACE_MATCH, onRoute)
      page.off('response', onResponse)
      page.off('requestfailed', onFailed)
    } finally {
      const route = heldRoute
      heldRoute = null
      if (route) await route.abort().catch(() => {})
    }
  }
  return { arm, pending, aborted, accepted, assertNoReplay, cleanup }
}

async function bounded(signal, ms) {
  let timer
  const expiry = new Promise((resolve) => { timer = setTimeout(() => resolve(null), ms) })
  try { return await Promise.race([signal, expiry]) } finally { clearTimeout(timer) }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
