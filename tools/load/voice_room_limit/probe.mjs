// Private JSON stdin entrypoint: owned loopback-only voice room-limit lab (#665).
import assert from 'node:assert/strict'
import { chromium, expect, api, channel, login, origin } from '../../qa/client_lifecycle/request.mjs'
import { openActor } from '../voice_deployment/open_actor.mjs'
import { connected } from '../../qa/critical_client_acceptance/media_connected.mjs'

const ROOM = 'LoadVoice0'
const LIMIT = 20
const observePeers = () => {
  window.__qaPeers = []
  window.RTCPeerConnection = new Proxy(window.RTCPeerConnection, {
    construct(target, args) {
      const peer = Reflect.construct(target, args)
      window.__qaPeers.push(peer)
      return peer
    },
  })
}

let stage = 'manifest'
let browser
let receipt
try {
  assert.ok(process.env.QA_PRIVATE_PIPE === '1' && origin === 'https://localhost:4810'
    && !process.stdout.isTTY, 'private loopback pipe required')
  let text = ''
  for await (const chunk of process.stdin) text += chunk
  const manifest = JSON.parse(text)
  const accounts = manifest.accounts
  assert.ok(Array.isArray(accounts) && accounts.length === 21, 'exactly 21 accounts required')
  for (const account of accounts) assert.ok(account?.Login && account?.ID && account?.Password)
  assert.equal(new Set(accounts.map(account => account.ID)).size, 21)
  assert.equal(new Set(accounts.map(account => account.Login)).size, 21)
  const roomId = manifest.roomId
  assert.ok(typeof roomId === 'string' && roomId)

  stage = 'launch'
  browser = await chromium.launch({ headless: true, args: ['--allow-loopback-in-peer-connection'] })

  stage = 'baseline'
  const listeners = []
  for (let ordinal = 1; ordinal <= LIMIT; ordinal += 1) {
    listeners.push(await openActor(browser, accounts[ordinal - 1], ROOM, roomId, false, ordinal, undefined, () => {}))
  }
  const roster = async () => {
    const result = await api(listeners[0], '/voice/participants')
    assert.equal(result.status, 200)
    const room = result.body.channels?.find(entry => entry.channel_id === roomId)
    assert.ok(room)
    return room.participants.map(entry => entry.account_id)
  }
  const isSet = (ids, expected) => ids.length === expected.size && new Set(ids).size === ids.length && ids.every(id => expected.has(id))
  const baselineIds = new Set(accounts.slice(0, LIMIT).map(account => account.ID))
  await expect.poll(async () => isSet(await roster(), baselineIds), { timeout: 30000 }).toBe(true)

  stage = 'admission'
  const candidate = accounts[LIMIT]
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await page.addInitScript(observePeers)
  const waitLease = () => page.waitForResponse(response => {
    const url = new URL(response.url())
    return response.request().method() === 'POST' && url.origin === origin && url.pathname === `/api/v1/voice/channels/${roomId}/leases`
  }, { timeout: 25000 })
  await login(page, candidate.Login, candidate.Password)
  await channel(page, ROOM, roomId)
  const join = page.getByRole('button', { name: 'Без микрофона', exact: true })
  const [admission] = await Promise.all([waitLease(), join.click()])
  const admissionStatus = admission.status()
  if (admissionStatus === 409) assert.equal((await admission.json())?.error?.code, 'VOICE_ROOM_FULL')
  else assert.equal(admissionStatus, 201)

  if (admissionStatus === 201) {
    stage = 'admitted-media'
    await connected(page)
    stage = 'admitted-roster'
    const admitted = new Set(baselineIds).add(candidate.ID)
    await expect.poll(async () => isSet(await roster(), admitted), { timeout: 30000 }).toBe(true)
    receipt = { baseline: 20, admissionStatus: 201, peak: 21, outcome: 'OVER_LIMIT_ADMITTED' }
  } else {
    stage = 'denied-ui'
    await expect(page.locator('.voice-prejoin').getByRole('alert')).toHaveText('В голосовом канале уже 20 участников.')
    stage = 'denied-roster'
    await expect.poll(async () => isSet(await roster(), baselineIds), { timeout: 30000 }).toBe(true)
    stage = 'leave'
    await listeners[0].locator('.voice-room-controls').getByRole('button', { name: 'Выйти из голосового канала', exact: true }).click()
    const departed = new Set([...baselineIds].filter(id => id !== accounts[0].ID))
    await expect.poll(async () => isSet(await roster(), departed), { timeout: 30000 }).toBe(true)
    stage = 'retry'
    const [retry] = await Promise.all([waitLease(), join.click()])
    assert.equal(retry.status(), 201)
    await connected(page)
    const recovered = new Set(departed).add(candidate.ID)
    await expect.poll(async () => isSet(await roster(), recovered), { timeout: 30000 }).toBe(true)
    receipt = { baseline: 20, admissionStatus: 409, code: 'VOICE_ROOM_FULL', afterDenied: 20, afterLeave: 19, afterRetry: 20, recoveryStatus: 201, outcome: 'ROOM_LIMIT_RECOVERED' }
  }
  process.stdout.write(JSON.stringify(receipt) + '\n')
} catch {
  process.stderr.write(stage + '\n')
  process.exitCode = 1
} finally {
  await browser?.close().catch(() => {})
}
