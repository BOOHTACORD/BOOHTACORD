import { readFileSync } from 'node:fs'
import { chromium, expect, api, channel, login, origin, status } from '../client_lifecycle/request.mjs'

let stage = 'origin'
let browser
try {
  if (process.env.QA_PRIVATE_PIPE !== '1' || origin !== 'https://localhost:4810') throw new Error('bad-origin')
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
  const targetName = memberMe.body.display_name
  stage = 'rbac-denied'
  const denied = await api(member, `/admin/accounts/${actor}/voice-kick`, 'POST', {})
  status(denied, 403)

  for (const [role, page] of [['admin', admin], ['member', member]]) {
    stage = role + '-channel'
    await page.reload()
    await expect(page.getByTestId('app-shell')).toBeVisible()
    await channel(page, 'VoiceLab', voiceChannel.body.id)
    stage = role + '-join'
    await page.getByRole('button', { name: 'Без микрофона', exact: true }).click()
    stage = role + '-connected'
    await expect(page.getByTestId('voice-dock').locator('.voice-status')).toHaveText('Голос подключён', { timeout: 22000 })
  }

  for (const page of [admin, member]) await expect.poll(() => connected(page), { timeout: 22000 }).toBe(true)
  stage = 'members-panel'
  const openMembers = admin.getByRole('button', { name: 'Открыть участников', exact: true })
  if (!(await admin.getByTestId('members-panel').isVisible())) await openMembers.click()
  await admin.locator('.members-voice-roster .member-card', { hasText: targetName }).first().click()
  stage = 'kick'
  const confirmText = 'Отключить участника от голосового канала?'
  admin.on('dialog', async (dialog) => {
    try {
      if (dialog.type() === 'confirm' && dialog.message() === confirmText) await dialog.accept()
      else await dialog.dismiss()
    } catch {}
  })
  const accepted = []
  admin.on('response', r => {
    if (r.url() === origin + '/api/v1/telemetry/traces' && r.status() === 202 && accepted.length < 24) {
      const body = r.request().postDataBuffer()
      if (body) accepted.push(body)
    }
  })
  const kickResponse = admin.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url() === origin + `/api/v1/admin/accounts/${target}/voice-kick`,
    { timeout: 40000 },
  )
  const [response] = await Promise.all([
    kickResponse,
    admin.getByTestId('member-popover').getByRole('button', { name: 'Отключить от голоса', exact: true }).click(),
  ])
  expect(response.status()).toBe(200)
  const kickBody = await response.json()
  expect(kickBody.revoked_leases).toBe(1)
  stage = 'traceparent'
  const headers = response.request().headers()
  const traceparent = headers['traceparent'] || headers['Traceparent'] || ''
  if (!/^[0-9a-f]{2}-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$/i.test(traceparent)) throw new Error('bad-traceparent')
  stage = 'verify-kick'
  await expect(member.getByTestId('voice-dock')).not.toHaveClass(/connected/, { timeout: 40000 })
  await expect(admin.getByTestId('voice-dock')).toBeVisible({ timeout: 22000 })
  await expect(admin.getByTestId('voice-dock').locator('.voice-status')).toHaveText('Голос подключён', { timeout: 22000 })

  await expect.poll(() => connected(member), { timeout: 10000 }).toBe(false)
  expect(await connected(admin)).toBe(true)
  stage = 'relay'
  const [, traceID, spanID] = traceparent.split('-')
  await expect.poll(() => accepted.some(body => body.includes(Buffer.from(traceID, 'hex')) &&
    body.includes(Buffer.from(spanID, 'hex'))), { timeout: 50000 }).toBe(true)
  if (process.stdout.isTTY) throw new Error('private pipe required')
  process.stdout.write(`${JSON.stringify({ traceparent, actor, target, denied: 403, revoked: 1, disconnected: true })}\n`)
} catch {
  process.stderr.write(`${stage}\n`)
  process.exitCode = 1
} finally {
  await browser?.close().catch(() => {})
}
