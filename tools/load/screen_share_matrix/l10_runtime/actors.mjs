import assert from 'node:assert/strict'
import { api, channel, expect, login, origin } from '../../../qa/client_lifecycle/request.mjs'
import { connected } from '../../../qa/critical_client_acceptance/media_connected.mjs'

assert.equal(origin, 'https://localhost:4810')

const RTC_OBSERVER = () => {
  window.__qaPeers = []
  window.RTCPeerConnection = new Proxy(window.RTCPeerConnection, {
    construct(target, args) {
      const peer = Reflect.construct(target, args)
      window.__qaPeers.push(peer)
      return peer
    },
  })
}

const readRoster = async (page, roomId) => {
  const { status, body } = await api(page, '/voice/participants')
  if (status !== 200) return null
  return body.channels.find(entry => entry.channel_id === roomId)?.participants ?? null
}

export async function openActorPages(browser, actors, beforeLogin = async () => {}) {
  const pages = []
  const contexts = []
  try {
    for (const [index, actor] of actors.entries()) {
      const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } })
      contexts.push(context)
      const page = await context.newPage()
      await page.addInitScript(RTC_OBSERVER)
      await beforeLogin(page, index)
      await login(page, actor.Login, actor.Password)
      pages.push(page)
      console.log('stage=owned-browser-context count=' + (index + 1))
    }
  } catch (error) {
    await Promise.allSettled(contexts.map(context => context.close()))
    console.error(JSON.stringify({ stage: 'owned-browser-setup', error: error.name }))
    throw error
  }
  return pages
}

export async function joinActor(page, roomId, readinessTimeout) {
  await channel(page, 'LoadVoice0', roomId)
  await page.getByRole('button', { name: 'Без микрофона', exact: true }).click()
  if (readinessTimeout) {
    await expect.poll(() => page.evaluate(() => {
      const state = document.querySelector('[data-testid="voice-dock"] .voice-status')?.textContent?.trim()
      return state === 'Голос подключён' && window.__qaPeers.some(peer => peer.connectionState === 'connected')
    }), { timeout: readinessTimeout }).toBe(true)
  } else {
    await connected(page)
  }
  console.log('stage=owned-browser-joined')
}

export async function checkActorRoster(page, roomId, accountIds) {
  const expected = new Set(accountIds)
  console.log('stage=owned-browser-roster-start')
  if (expected.size === 0) {
    await expect.poll(async () => (await readRoster(page, roomId))?.length, { timeout: 20000 }).toBe(0)
    console.log('stage=owned-browser-room-empty')
    return
  }
  await expect.poll(async () => {
    const participants = await readRoster(page, roomId)
    return participants?.length === expected.size &&
      new Set(participants.map(participant => participant.account_id)).size === expected.size &&
      participants.every(participant => expected.has(participant.account_id))
  }, { timeout: 20000 }).toBe(true)
  const peerConnected = await page.evaluate(() =>
    window.__qaPeers.some(peer => peer.connectionState === 'connected'))
  assert.ok(peerConnected, 'stage=owned-browser-peer-not-connected')
  console.log(JSON.stringify({ stage: 'owned-browser-roster', serverRoster: expected.size }))
}

export async function leaveActor(page) {
  await page.getByTestId('voice-dock').getByRole('button', { name: 'Выйти из голосового канала', exact: true }).click()
  console.log('stage=owned-browser-left')
}