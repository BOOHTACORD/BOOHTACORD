// Voice deployment one-listener reconnect: owned-signal-socket watch, a single-socket cut and
// bounded recovery proof on the isolated localhost listener page. Fixed errors only; socket
// URLs, credentials, IDs, SDP and page payloads are never printed or returned.
import { sampleVoice } from './audio.mjs'

const ISOLATED_ORIGIN = 'https://localhost:4810'
const RECOVERY_TIMEOUT_MS = 30000
const ADVANCE_TIMEOUT_MS = 10000
const POLL_INTERVAL_MS = 250
const DOCK_STATUS = 'Голос подключён'
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
function fail(message) { throw new Error(message) }

export async function installVoiceSocketWatch(page) {
  await page.addInitScript(() => {
    const ownedPaths = ['/qa-sfu/rtc', '/qa-sfu/rtc/v1']
    const sockets = []
    window.__qaVoiceSockets = sockets
    const NativeWebSocket = window.WebSocket
    const isOwned = raw => {
      try {
        const parsed = new URL(String(raw))
        return parsed.protocol === 'wss:' && parsed.host === 'localhost:4810' && ownedPaths.includes(parsed.pathname)
      } catch {
        return false
      }
    }
    window.WebSocket = class extends NativeWebSocket {
      constructor(url, protocols) {
        super(url, protocols)
        if (isOwned(String(url))) sockets.push(this)
      }
    }
  })
}

export async function reconnectVoice(page, onCut) {
  if (new URL(page.url()).origin !== ISOLATED_ORIGIN) fail('reconnect-wrong-origin')
  const state = await page.evaluate(() => {
    const socketLog = window.__qaVoiceSockets
    const peerList = window.__qaPeers
    if (!Array.isArray(socketLog) || !Array.isArray(peerList)) return { failure: 'watch' }
    const active = socketLog.filter(socket => socket.readyState === WebSocket.OPEN)
    const connected = peerList.filter(peer => peer.connectionState === 'connected')
    if (active.length !== 1) return { failure: 'signal' }
    if (connected.length === 0) return { failure: 'peers' }
    window.__qaReconnect = { socketLog, active, connected, timeOrigin: performance.timeOrigin }
    window.__qaReconnect.sockets = socketLog.slice()
    window.__qaReconnect.peers = peerList.slice()
    return { failure: null }
  })
  if (state.failure === 'watch') fail('reconnect-watch-missing')
  if (state.failure === 'signal') fail('reconnect-old-signal')
  if (state.failure === 'peers') fail('reconnect-no-original-peer')
  const cutAt = performance.now()
  await page.evaluate(() => {
    const stash = window.__qaReconnect
    stash.active.forEach(socket => socket.close(4000))
    stash.connected.forEach(peer => peer.close())
  })
  onCut()
  let recovered = false
  const deadline = performance.now() + RECOVERY_TIMEOUT_MS
  while (performance.now() < deadline && !recovered) {
    recovered = await page.evaluate(expected => {
      const stash = window.__qaReconnect
      if (window.__qaVoiceSockets !== stash.socketLog || performance.timeOrigin !== stash.timeOrigin) return false
      const oldClosed = stash.active.every(socket => socket.readyState === 3) &&
        stash.connected.every(peer => peer.connectionState === 'closed')
      const newSocket = stash.socketLog.some(socket => !stash.sockets.includes(socket) && socket.readyState === 1)
      const newPeer = (window.__qaPeers || []).some(peer => !stash.peers.includes(peer) && peer.connectionState === 'connected')
      const dock = document.querySelector('.voice-status')
      return oldClosed && newSocket && newPeer && dock?.textContent?.trim() === expected
    }, DOCK_STATUS)
    if (!recovered) await sleep(POLL_INTERVAL_MS)
  }
  if (!recovered) fail('reconnect-replacement-timeout')
  const recoveryMs = Math.round(performance.now() - cutAt)
  const first = await sampleVoice(page, true)
  let advanced = false
  const advanceDeadline = performance.now() + ADVANCE_TIMEOUT_MS
  while (performance.now() < advanceDeadline && !advanced) {
    await sleep(POLL_INTERVAL_MS)
    const second = await sampleVoice(page, true)
    if (second.packetsSent !== first.packetsSent) fail('reconnect-listener-publishing')
    advanced = second.packetsReceived > first.packetsReceived && second.samplesReceived > first.samplesReceived &&
      second.audioEnergy > first.audioEnergy
  }
  if (!advanced) fail('reconnect-audio-timeout')
  // Upper bound at the first positive sample pair, including the polling interval.
  const audioConfirmedMs = Math.round(performance.now() - cutAt)
  const continuity = await page.evaluate(expected => window.__qaReconnect.timeOrigin === performance.timeOrigin &&
    document.querySelector('.voice-status')?.textContent?.trim() === expected, DOCK_STATUS)
  if (!continuity) fail('reconnect-document-changed')
  return { reconnectMs: recoveryMs, audioConfirmedMs, audioResumed: continuity }
}
