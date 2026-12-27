// Two independent browser contexts, synthetic audio only. Never log the signaling URL or tokens.
import { createRequire } from 'node:module'
import { createInterface } from 'node:readline'
import { dirname, join } from 'node:path'

const load = createRequire(new URL('../../../../clients/web/package.json', import.meta.url))
const { AccessToken } = load('livekit-server-sdk')
const { chromium } = load('playwright')
const sdk = join(dirname(load.resolve('livekit-client')), 'livekit-client.umd.js')

async function connect(browser, config, identity) {
  const grant = new AccessToken('localkey', config.secret, { identity, ttl: '2m' })
  grant.addGrant({ roomJoin: true, room: 'voice:fixture', canPublish: true, canSubscribe: true })
  const page = await browser.newPage()
  await page.addScriptTag({ path: sdk })
  await page.evaluate(async ({ url, token }) => {
    const { Room, RoomEvent, Track } = window.LivekitClient
    const room = new Room()
    const audio = new AudioContext()
    const destination = audio.createMediaStreamDestination()
    const oscillator = audio.createOscillator()
    oscillator.connect(destination)
    oscillator.start()
    await audio.resume()
    window.call = { room, audio, oscillator, failed: false, packets: 0, energy: 0 }
    for (const event of [RoomEvent.Reconnecting, RoomEvent.Disconnected, RoomEvent.ParticipantDisconnected,
                         RoomEvent.TrackUnsubscribed, RoomEvent.SignalReconnecting]) {
      if (event) room.on(event, () => { window.call.failed = true })
    }
    room.on(RoomEvent.TrackSubscribed, track => {
      if (track.kind === Track.Kind.Audio) {
        window.call.receiver = track.receiver
        document.body.append(track.attach())
      }
    })
    await room.connect(url, token)
    await room.localParticipant.publishTrack(destination.stream.getAudioTracks()[0],
                                             { source: Track.Source.Microphone })
  }, { url: config.url, token: await grant.toJwt() })
  return page
}

async function advancing(page) {
  return page.evaluate(async () => {
    const call = window.call
    if (call.failed || call.room.state !== 'connected') throw Error('Reconnect or disconnect')
    if (!call.receiver) return false
    const stats = await call.receiver.getStats()
    const row = [...stats.values()].find(s => s.type === 'inbound-rtp' && s.kind === 'audio')
    if (!row || row.packetsReceived <= call.packets || row.totalAudioEnergy <= call.energy) return false
    call.packets = row.packetsReceived
    call.energy = row.totalAudioEnergy
    return true
  })
}

const input = createInterface({ input: process.stdin })
const lines = input[Symbol.asyncIterator]()
const config = JSON.parse((await lines.next()).value)
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
try {
  const pages = await Promise.all(['caller', 'listener'].map(id => connect(browser, config, id)))
  const check = () => Promise.all(pages.map(advancing)).then(results => results.every(Boolean))
  const deadline = Date.now() + 20000
  while (!(await check())) {
    if (Date.now() > deadline) throw Error('No two-way audio')
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  console.log('READY')
  let done = false
  lines.next().then(result => { done = result.value === 'finish' })
  let samples = 0
  do {
    await new Promise(resolve => setTimeout(resolve, 500))
    if (!(await check())) throw Error('Audio stopped during switch')
    samples++
  } while (!done && Date.now() < deadline + 45000)
  if (!done || samples < 3) throw Error('Incomplete observation')
  console.log('PASS', samples)
} catch (error) {
  console.error('Local RTC continuity failure:', error.name)
  process.exitCode = 1
} finally {
  input.close()
  await browser.close()
}
