import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, expect, api, channel, login, origin, status } from '../../client_lifecycle/request.mjs'
let stage = 'origin'
let browser
try {
  if (process.env.QA_PRIVATE_PIPE !== '1' || origin !== 'https://localhost:4810' || process.stdout.isTTY) throw new Error('refused')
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
      construct(target, args) { const peer = Reflect.construct(target, args); window.__qaPeers.push(peer); return peer },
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
  status(adminMe, 200)
  const { account_id: actor, display_name: adminDisplayName } = adminMe.body
  if (!actor || !adminDisplayName) throw new Error('invalid-principals')
  for (const [role, page] of [['admin', admin], ['member', member]]) {
    stage = role + '-channel'
    await page.reload()
    await expect(page.getByTestId('app-shell')).toBeVisible()
    await channel(page, 'VoiceLab', voiceChannel.body.id)
    stage = role + '-join'
    await page.getByRole('button', { name: 'Без микрофона', exact: true }).click()
    stage = role + '-connected'
    await expect(page.getByTestId('voice-dock').locator('.voice-status')).toHaveText('Голос подключён', { timeout: 22000 })
    await expect.poll(() => connected(page), { timeout: 22000 }).toBe(true)
  }
  const remoteCard = member.getByTestId('participant-card').filter({ has: member.getByText(adminDisplayName, { exact: true }) })
  const selfCard = admin.locator('.participant-self')
  const snapshots = process.env.QA_DEAFEN_SNAPSHOTS
  stage = 'baseline-roster'
  await expect(remoteCard.getByRole('img', { name: 'Микрофон выключен' })).toBeVisible()
  const deafenRequests = [], otlpBodies = []
  admin.on('request', request => {
    if (request.method() === 'PUT' && /\/api\/v1\/voice\/leases\/[^/]+\/deafen\/v1$/.test(new URL(request.url()).pathname)) deafenRequests.push(request)
  })
  admin.on('response', response => {
    if (response.url() === origin + '/api/v1/telemetry/traces' && response.status() === 202 && otlpBodies.length < 48) {
      const body = response.request().postDataBuffer()
      if (body) otlpBodies.push(body)
    }
  })
  for (const page of [admin, member]) await page.evaluate(() => { window.__qaJoinedPeers = window.__qaPeers.filter(peer => peer.connectionState === 'connected') })
  if (snapshots) await remoteCard.screenshot({ path: join(snapshots, 'microphone-muted.png') })
  stage = 'deafen-on'
  await admin.getByTestId('voice-dock').getByRole('button', { name: 'Выключить удалённый звук', exact: true }).click()
  await expect.poll(() => deafenRequests.length, { timeout: 22000 }).toBe(1)
  const on = deafenRequests[0]
  expect((await on.response())?.status()).toBe(204)
  expect(JSON.parse(on.postData())).toEqual({ deafened: true })
  await expect(remoteCard.getByRole('img', { name: 'Не слышит участников' })).toBeVisible()
  await expect(remoteCard.getByRole('img', { name: 'Микрофон выключен' })).toHaveCount(0)
  await expect(selfCard.getByRole('img', { name: 'Не слышит участников' })).toBeVisible()
  await expect(admin.getByTestId('voice-dock').getByRole('button', { name: /микрофон/i })).toBeDisabled()
  if (snapshots) await remoteCard.screenshot({ path: join(snapshots, 'deafened.png') })
  stage = 'deafen-off'
  await admin.getByTestId('voice-dock').getByRole('button', { name: 'Включить удалённый звук', exact: true }).click()
  await expect.poll(() => deafenRequests.length, { timeout: 22000 }).toBe(2)
  const off = deafenRequests[1]
  expect((await off.response())?.status()).toBe(204)
  expect(JSON.parse(off.postData())).toEqual({ deafened: false })
  await expect(remoteCard.getByRole('img', { name: 'Микрофон выключен' })).toBeVisible()
  await expect(remoteCard.getByRole('img', { name: 'Не слышит участников' })).toHaveCount(0)
  await expect(selfCard.getByRole('img', { name: 'Микрофон выключен' })).toBeVisible()
  stage = 'deafen-verify'
  for (const page of [admin, member]) expect(await page.evaluate(() => window.__qaJoinedPeers.length > 0 && window.__qaJoinedPeers.every(peer => peer.connectionState === 'connected'))).toBe(true)
  expect(new URL(off.url()).pathname).toBe(new URL(on.url()).pathname)
  const attempts = [{ traceparent: on.headers()['traceparent'], status: 204, enabled: true }, { traceparent: off.headers()['traceparent'], status: 204, enabled: false }]
  expect(attempts[0].traceparent && attempts[1].traceparent && attempts[0].traceparent !== attempts[1].traceparent).toBe(true)
  stage = 'otlp'
  const traceIds = attempts.map(attempt => attempt.traceparent.split('-')[1])
  await expect.poll(() => traceIds.every(id => otlpBodies.some(body => body.includes(Buffer.from(id, 'hex')))), { timeout: 30000 }).toBe(true)
  stage = 'result'
  console.log(JSON.stringify({ actor, attempts }))
} catch {
  console.error(stage)
  process.exitCode = 1
} finally {
  await browser?.close().catch(() => {})
}
