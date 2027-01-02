import { readFileSync } from 'node:fs'
import { chromium, expect, api, channel, login, origin, status } from '../../client_lifecycle/request.mjs'

import { observeTerminals } from './screen_export.mjs'
import { screenJourney } from './screen_journey.mjs'
import { watchVoice } from './voice_reconnect.mjs'

const recover = process.env.QA_VOICE_RECONNECT === '1'
const retryFirstFrame = process.env.QA_FIRST_FRAME_RETRY === '1'
let stage = 'origin'
let browser
try {
  if (process.env.QA_PRIVATE_PIPE !== '1' || origin !== 'https://localhost:4810') throw new Error('bad-origin')
  if (recover && retryFirstFrame) throw new Error('choose-one-fault')
  stage = 'stdin'
  const { password } = JSON.parse(readFileSync(0, 'utf8'))
  if (typeof password !== 'string' || password.length === 0) throw new Error('bad-stdin')
  stage = 'launch'
  browser = await chromium.launch({ headless: true, timeout: 30000, args: ['--allow-loopback-in-peer-connection'] })
  const contextOptions = { ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } }
  const adminContext = await browser.newContext(contextOptions)
  const memberContext = await browser.newContext(contextOptions)
  const admin = await adminContext.newPage()
  const member = await memberContext.newPage()
  admin.setDefaultTimeout(22000)
  member.setDefaultTimeout(22000)

  for (const page of [admin, member]) await page.addInitScript(() => {
    window.__qaPeers = []
    window.RTCPeerConnection = new Proxy(window.RTCPeerConnection, {
      construct(target, args) {
        const peer = Reflect.construct(target, args)
        window.__qaPeers.push(peer)
        return peer
      },
    })
  })
  const connected = page => page.evaluate(() => window.__qaPeers.some(peer => peer.connectionState === 'connected'))
  stage = 'login'
  await login(admin, 'qa_admin', password)
  await login(member, 'qa_member_01', password)
  stage = 'channel-setup'
  const category = await api(admin, '/admin/categories', 'POST', { name: 'VoiceLab' })
  status(category, 201)
  status(await api(admin, `/admin/categories/${category.body.id}/channels`, 'POST', { name: 'Text', kind: 'TEXT' }), 201)
  const voiceChannel = await api(admin, `/admin/categories/${category.body.id}/channels`, 'POST', { name: 'VoiceLab', kind: 'VOICE' })
  status(voiceChannel, 201)
  stage = 'identities'
  const adminMe = await api(admin, '/me', 'GET')
  const memberMe = await api(member, '/me', 'GET')
  status(adminMe, 200)
  status(memberMe, 200)
  const actor = adminMe.body.account_id
  const target = memberMe.body.account_id
  if (!actor || !target || actor === target) throw new Error('invalid principals')
  const reconnect = recover ? await watchVoice(member) : undefined
  const joins = []
  const exports = []
  for (const [role, page] of [['admin', admin], ['member', member]]) {
    stage = role + '-channel'
    await page.reload()
    await expect(page.getByTestId('app-shell')).toBeVisible()
    await channel(page, 'VoiceLab', voiceChannel.body.id)
    const requests = []
    const responses = []
    joins.push(requests)
    exports.push(observeTerminals(page, page === admin
      ? ['voice.join', 'screen.share.start', 'screen.share.stop'] : ['voice.join', 'screen.view', ...(recover ? ['voice.reconnect', 'screen.view.recovered'] : []), ...(retryFirstFrame ? ['screen.view.timeout'] : [])]))
    page.on('response', r => {
      const url = new URL(r.url())
      if (url.origin !== origin || r.request().method() !== 'POST') return
      if (/^\/api\/v1\/voice\/(channels\/[^/]+\/leases|leases\/[^/]+\/credential)$/.test(url.pathname)) {
        const h = r.request().headers()
        responses.push(r)
        requests.push({ media: h['x-app-media-session'], traceparent: h.traceparent, flow: h['x-app-flow'], visit: h['x-app-visit'],
          attempt: h['x-app-attempt'], status: r.status() })
      }
    })
    stage = role + '-join'
    await page.getByRole('button', { name: 'Без микрофона', exact: true }).click()
    stage = role + '-connected'
    await expect(page.getByTestId('voice-dock').locator('.voice-status')).toHaveText('Голос подключён', { timeout: 22000 })
    expect(responses).toHaveLength(2)
    const lease = (await responses[0].json()).id
    expect(responses[1].url()).toBe(origin + '/api/v1/voice/leases/' + lease + '/credential')
    requests[0].lease = lease.replaceAll('-', '').toLowerCase()
  }

  for (const page of [admin, member]) await expect.poll(() => connected(page), { timeout: 22000 }).toBe(true)
  stage = 'screen'
  const recoverViewer = reconnect && (async mark => {
    stage = 'initial-view-relay'
    await exports[1].beginRecovery()
    return reconnect(mark)
  })
  const result = await screenJourney(admin, member, value => { stage = value }, recoverViewer,
    retryFirstFrame ? () => exports[1].seen('screen.view.timeout') : undefined)
  stage = 'relay'
  if (Boolean(result.recovered) !== recover) throw new Error('unexpected recovery state')
  await Promise.all(exports.map(read => read()))
  for (const page of [admin, member]) expect(await connected(page)).toBe(true)
  const terminals = exports.map(read => read.snapshot())
  if (process.stdout.isTTY) throw new Error('private pipe required')
  process.stdout.write(JSON.stringify({ users: [actor, target], joins, terminals, ...result }))
} catch {
  process.stderr.write(stage)
  process.exitCode = 1
} finally {
  await browser?.close().catch(() => {})
}
