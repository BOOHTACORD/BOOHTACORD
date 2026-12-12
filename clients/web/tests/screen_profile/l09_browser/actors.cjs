const { chromium } = require('playwright')
const { AccessToken } = require('livekit-server-sdk')
const { setTimeout: sleep } = require('node:timers/promises')

const FIXTURE = '/tests/screen_profile/screen_matrix_l01.html'

async function until(check, label) {
  const deadline = performance.now() + 45000
  for (;;) {
    if (await check()) return
    if (performance.now() >= deadline) throw new Error('Timed out waiting for ' + label)
    await sleep(250)
  }
}

function installPeerProbe() {
  const Native = window.RTCPeerConnection
  window.l09PeerTransports = []
  window.RTCPeerConnection = class extends Native {
    constructor(...args) {
      super(...args)
      window.l09PeerTransports.push(this)
    }
  }
}

function createActors({ plan, room, hosts, domains }) {
  const members = [...plan.rooms[0].members]
  const publishers = new Set(plan.rooms[0].publishers)
  const selected = new Map(plan.subscriptions)
  const browsers = new Map()
  const contexts = []
  const pages = new Map()
  const page = member => pages.get(member)
  const screenSnapshot = member => page(member).evaluate(() => window.screenMatrixL01.snapshot())
  const voiceSnapshot = member => page(member).evaluate(() => window.screenMatrixL01.voice.snapshot())

  async function connect(member) {
    const role = domains[member]
    const context = await browsers.get(role).newContext()
    contexts.push(context)
    const tab = await context.newPage()
    pages.set(member, tab)
    await tab.addInitScript(installPeerProbe)
    await tab.goto(hosts[role].origin + FIXTURE)
    await tab.waitForFunction(() => !!window.screenMatrixL01)
    const token = new AccessToken('devkey', 'secret', { identity: member, ttl: '20m' })
    token.addGrant({ room, roomJoin: true, canPublish: publishers.has(member), canPublishData: false, canSubscribe: true })
    await tab.evaluate(options => window.screenMatrixL01.open(options), {
      url: hosts[role].origin.replace('http:', 'ws:'), token: await token.toJwt(),
      publishes: publishers.has(member), subscribeTo: selected.get(member),
    })
  }

  async function connectAll() {
    for (const [role, host] of Object.entries(hosts)) {
      browsers.set(role, await chromium.connect(host.playwright, { timeout: 15000 }))
    }
    for (let first = 0; first < members.length; first += 4) {
      await Promise.all(members.slice(first, first + 4).map(connect))
    }
    await Promise.all(members.map(member => until(async () => {
      const expected = members.filter(peer => peer !== member)
      const visibility = await page(member).evaluate(peers => window.screenMatrixL01.remoteVisibility(peers), expected)
      return visibility.matched && visibility.visibleRemote === expected.length
    }, member + ' room membership')))
  }

  const publishScreen = member => page(member).evaluate(() => window.screenMatrixL01.publish())

  async function selectScreens() {
    await Promise.all(members.map(async member => {
      await until(async () => (await screenSnapshot(member)).publicationDiscovered, member + ' declared screen source')
      await page(member).evaluate(() => window.screenMatrixL01.select())
      await until(async () => {
        const stats = await screenSnapshot(member)
        return stats.subscriptionActive && stats.identityMatch && stats.sourceMatch &&
          stats.inboundFramesDecoded > 0 && stats.presentedFrameCallbacks > 0
      }, member + ' assigned stream frames')
    }))
  }

  async function beginVoice(speaker) {
    await page(speaker).evaluate(() => window.screenMatrixL01.voice.publish())
    await Promise.all(members.filter(member => member !== speaker).map(async member => {
      await until(() => page(member).evaluate(identity => window.screenMatrixL01.voice.select(identity), speaker),
        member + ' designated synthetic voice')
      await until(async () => (await voiceSnapshot(member)).energy > 0, member + ' decoded synthetic voice')
    }))
  }

  async function close() {
    await Promise.allSettled([...pages.values()].map(tab => tab.evaluate(() => window.screenMatrixL01?.stop())))
    await Promise.allSettled(contexts.map(context => context.close()))
    await Promise.allSettled([...browsers.values()].map(browser => browser.close()))
  }

  return { members, publishers, page, screenSnapshot, voiceSnapshot, connectAll, publishScreen, selectScreens, beginVoice, close }
}

module.exports = { createActors }
