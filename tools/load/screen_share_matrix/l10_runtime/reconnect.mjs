import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { connected } from '../../../qa/critical_client_acceptance/media_connected.mjs'
import { expect, origin } from '../../../qa/client_lifecycle/request.mjs'
import { sampleScreen } from './screens.mjs'

const requireWeb = createRequire(resolve(dirname(fileURLToPath(import.meta.url)), '../../../../clients/web/package.json'))
const { DisconnectReason, LeaveRequest_Action, SignalResponse } = requireWeb('@livekit/protocol')

// L10 owned-runtime reconnect fault for issue #665. Install observeReconnect on every page before joins, mark
// baselines after screen selection, then let verifyReconnect perform the one-per-run fault on the coordinator-selected
// non-publisher target: routed signaling is forwarded unchanged, control is observed without routing, and the fault
// only ever touches the disposable loopback path — remote origins are never targeted.
const SIGNAL_PATH = /^\/qa-sfu\/rtc(?:\/|$)/
const signalURL = url => url.origin === origin.replace(/^https/, 'wss') && SIGNAL_PATH.test(url.pathname)
const ADMISSION_PATH = /^\/api\/v1\/voice\/channels\/[^/]+\/leases$/
let injected = false

export async function observeReconnect(page, target) {
  assert.equal(origin, 'https://localhost:4810', 'l10-reconnect: the observer is restricted to the disposable loopback origin')
  let sockets = 0, admissions = 0, destination = null, marked = null, closed = false
  const onAdmission = request => {
    const url = new URL(request.url())
    if (url.origin === origin && request.method() === 'POST' && ADMISSION_PATH.test(url.pathname)) admissions += 1
  }
  const onSignal = socket => { if (signalURL(new URL(socket.url()))) sockets += 1 }
  if (target) {
    await page.routeWebSocket(signalURL, route => {
      route.connectToServer()
      if (!closed) { sockets += 1; destination = route }
    })
    page.on('request', onAdmission)
  } else {
    page.on('websocket', onSignal)
  }
  const injectReconnect = () => {
    assert.ok(!injected, 'l10-reconnect: duplicate reconnect injection rejected')
    assert.ok(destination, 'l10-reconnect: no routed signaling socket to act on')
    injected = true
    const signal = new SignalResponse({ message: { case: 'leave', value: { action: LeaveRequest_Action.RECONNECT, reason: DisconnectReason.STATE_MISMATCH } } })
    destination.send(Buffer.from(signal.toBinary()))
  }
  return {
    get sockets() { return sockets },
    get admissions() { return admissions },
    get baseline() { return marked },
    async markConnectedPeers() {
      assert.ok(!closed && marked === null, 'l10-reconnect: baseline requires an active unmarked witness')
      const total = await page.evaluate(() => {
        window.__qaL10OldPeers = (window.__qaPeers ?? []).filter(peer => peer.connectionState === 'connected')
        return window.__qaL10OldPeers.length
      })
      assert.ok(total > 0, 'l10-reconnect: no connected peers to mark before the fault')
      marked = { sockets, admissions, ...(await sampleScreen(page)) }
      return marked
    },
    peerStates: () => page.evaluate(() => {
      const all = window.__qaPeers ?? [], old = window.__qaL10OldPeers ?? []
      const count = (peers, state) => peers.filter(peer => peer.connectionState === state).length
      return { total: all.length, connected: count(all, 'connected'), closed: count(all, 'closed'), marked: old.length, markedClosed: count(old, 'closed'), markedConnected: count(old, 'connected'),
        newConnected: all.filter(peer => !old.includes(peer) && peer.connectionState === 'connected').length }
    }),
    sample: () => sampleScreen(page),
    connected: () => connected(page),
    selection: login => page.evaluate(expected => {
      const visible = node => node.getClientRects().length > 0
      const players = [...document.querySelectorAll('video.screen-player')].filter(visible)
      const selected = [...document.querySelectorAll('.screen-stage-label')].filter(visible).some(label => (label.textContent ?? '').includes(`Экран ${expected}`))
      return { selected, players: players.length, liveTracks: players.reduce((total, video) => total + [...(video.srcObject?.getVideoTracks() ?? [])].filter(track => track.readyState === 'live').length, 0) }
    }, login),
    close() { closed = true; page.off('request', onAdmission); page.off('websocket', onSignal); destination = null },
    ...(target ? { injectReconnect } : {}),
  }
}

export async function verifyReconnect(witness, control, publisherLogin) {
  assert.equal(origin, 'https://localhost:4810', 'l10-reconnect: the fault is restricted to the disposable loopback origin')
  assert.ok(witness && control && witness !== control && typeof witness.injectReconnect === 'function', 'l10-reconnect: distinct target and control witnesses are required')
  assert.ok(typeof publisherLogin === 'string' && publisherLogin !== '', 'l10-reconnect: the expected publisher login is required')
  assert.ok(witness.baseline && control.baseline && witness.baseline.sockets >= 1 && control.baseline.sockets >= 1, 'l10-reconnect: mark connected peers on both witnesses before the fault')
  assert.equal(witness.baseline.admissions, 1, 'l10-reconnect: expected one initial voice admission')
  const started = performance.now()
  const elapsed = () => Math.round(performance.now() - started)
  witness.injectReconnect()
  await expect.poll(() => witness.sockets, { timeout: 20000 }).toBe(witness.baseline.sockets + 1)
  console.log('stage=l10-reconnect-new-signal:sockets=' + witness.sockets + ';elapsedMs=' + elapsed())
  const replaced = peers => peers.marked > 0 && peers.markedClosed === peers.marked && peers.newConnected >= 1
  await expect.poll(async () => replaced(await witness.peerStates()), { timeout: 25000 }).toBe(true)
  console.log('stage=l10-reconnect-transport-replaced:elapsedMs=' + elapsed())
  await witness.connected()
  console.log('stage=l10-reconnect-voice-connected:elapsedMs=' + elapsed())
  const firstReplacementSample = await witness.sample()
  await expect.poll(async () => {
    const frames = await witness.sample()
    return frames.decoded > firstReplacementSample.decoded && frames.rendered > firstReplacementSample.rendered
  }, { timeout: 20000 }).toBe(true)
  const frames = await witness.sample()
  console.log('stage=l10-reconnect-frames:decoded=' + frames.decoded + ';rendered=' + frames.rendered + ';elapsedMs=' + elapsed())
  const selection = await witness.selection(publisherLogin)
  assert.ok(selection.selected && selection.players === 1 && selection.liveTracks === 1, 'l10-reconnect: the prior selection did not recover as exactly one live player')
  console.log('stage=l10-reconnect-selection:players=' + selection.players + ';liveTracks=' + selection.liveTracks + ';elapsedMs=' + elapsed())
  assert.equal(witness.sockets, witness.baseline.sockets + 1, 'l10-reconnect: the target opened more than one replacement signaling socket')
  assert.equal(witness.admissions, witness.baseline.admissions, 'l10-reconnect: a new voice admission was requested during the reconnect')
  assert.equal(control.sockets, control.baseline.sockets, 'l10-reconnect: control signaling regressed')
  const controlPeers = await control.peerStates()
  assert.ok(controlPeers.marked > 0 && controlPeers.markedConnected === controlPeers.marked && controlPeers.newConnected === 0,
    'l10-reconnect: control peers did not stay connected on the original transport')
  await expect.poll(async () => {
    const frames = await control.sample()
    return frames.decoded > control.baseline.decoded && frames.rendered > control.baseline.rendered
  }, { timeout: 15000 }).toBe(true)
  console.log('stage=l10-reconnect-control-unchanged:sockets=' + control.sockets + ';elapsedMs=' + elapsed())
  const receipt = { oneOwnedReconnect: true, restoredSelection: true, unchangedControl: true, reusedViewerLease: true,
    oneLiveVideoTrack: true, closedOldViewerPeers: true, recoveryMs: elapsed(), targetSockets: witness.sockets,
    targetAdmissions: witness.admissions, controlSockets: control.sockets }
  console.log(JSON.stringify(receipt))
  return receipt
}