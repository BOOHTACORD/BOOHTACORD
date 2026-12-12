import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { observeArrival } from './readback.mjs'
import { chromium, expect, api, channel, login, origin, status } from '../../client_lifecycle/request.mjs'

let stage = 'origin'
let browser
let timer
let arrival
try {
  if (process.env.QA_PRIVATE_PIPE !== '1' || origin !== 'https://localhost:4810' || process.stdout.isTTY) throw new Error('bad-env')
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
  arrival = observeArrival(member)
  for (const page of [admin, member]) page.setDefaultTimeout(22000)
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
  const waitFor = async (check, timeout) => {
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
      if (await check()) return
      await new Promise(resolve => setTimeout(resolve, 500))
    }
    throw new Error('timeout')
  }
  stage = 'login'
  await login(admin, 'qa_admin', password)
  await login(member, 'qa_member_01', password)
  stage = 'channel-setup'
  const category = await api(admin, '/admin/categories', 'POST', { name: 'VoiceLab' })
  status(category, 201)
  status(await api(admin, `/admin/categories/${category.body.id}/channels`, 'POST', { name: 'Text', kind: 'TEXT' }), 201)
  const sourceLab = await api(admin, `/admin/categories/${category.body.id}/channels`, 'POST', { name: 'Source Lab', kind: 'VOICE' })
  status(sourceLab, 201)
  const afkLab = await api(admin, `/admin/categories/${category.body.id}/channels`, 'POST', { name: 'AFK Lab', kind: 'VOICE' })
  status(afkLab, 201)
  stage = 'identities'
  const adminMe = await api(admin, '/me', 'GET')
  const memberMe = await api(member, '/me', 'GET')
  status(adminMe, 200)
  status(memberMe, 200)
  const actor = adminMe.body.account_id
  const target = memberMe.body.account_id
  if (!actor || !target || actor === target) throw new Error('invalid principals')
  for (const [role, page] of [['admin', admin], ['member', member]]) {
    stage = role + '-channel'
    await page.reload()
    await expect(page.getByTestId('app-shell')).toBeVisible()
    stage = role + '-join'
    await channel(page, 'Source Lab', sourceLab.body.id)
    await page.getByRole('button', { name: 'Без микрофона', exact: true }).click()
    stage = role + '-connected'
    await expect(page.getByTestId('voice-dock').locator('.voice-status')).toHaveText('Голос подключён', { timeout: 22000 })
    await expect(page.getByTestId('voice-dock').locator('.voice-dock-subtitle')).toHaveAttribute('title', 'Source Lab', { timeout: 22000 })
    await waitFor(() => connected(page), 22000)
  }
  const screenshots = process.env.QA_AFK_SCREENSHOTS
  if (screenshots) await member.getByTestId('voice-dock').screenshot({ path: join(screenshots, 'source.png') })
  const originalPeers = await member.evaluate(() => window.__qaPeers.length)
  arrival.configure(afkLab.body.id)
  stage = 'guild-settings'
  const guild = await api(admin, '/admin/guild-settings', 'GET')
  status(guild, 200)
  stage = 'patch-afk'
  const afkPatch = { expected_revision: guild.body.revision, afk_channel_id: afkLab.body.id, afk_timeout_seconds: 60 }
  status(await api(admin, '/admin/guild-settings', 'PATCH', afkPatch), 200)
  stage = 'afk-migration'
  let position = 120
  timer = setInterval(() => { position = position === 120 ? 420 : 120; admin.mouse.move(position, 180).catch(() => {}) }, 4500)
  try {
    await waitFor(async () => {
      const migrated = await member.evaluate(count => window.__qaPeers.slice(0, count).every(peer => peer.connectionState !== 'connected') && window.__qaPeers.slice(count).some(peer => peer.connectionState === 'connected'), originalPeers)
      return migrated && await connected(admin)
    }, 150000)
  } finally {
    clearInterval(timer)
  }
  stage = 'verify'
  await expect(member.getByTestId('voice-dock').locator('.voice-dock-subtitle')).toHaveAttribute('title', 'AFK Lab', { timeout: 22000 })
  await expect(admin.getByTestId('voice-dock').locator('.voice-dock-subtitle')).toHaveAttribute('title', 'Source Lab', { timeout: 22000 })
  await expect(member.getByTestId('voice-dock').locator('.voice-status')).toHaveText('Голос подключён')
  await expect(member.getByTestId('voice-dock').getByRole('button', { name: 'Микрофон выключен в AFK-канале', exact: true })).toBeDisabled()
  if (!(await connected(admin))) throw new Error('admin-lost')
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  if (![actor, target, sourceLab.body.id, afkLab.body.id].every(value => uuid.test(value))) throw new Error('bad-identifiers')
  if (screenshots) await member.getByTestId('voice-dock').screenshot({ path: join(screenshots, 'afk.png') })
  stage = 'destination-trace'
  await waitFor(() => Boolean(arrival.accepted()), 22000)
  process.stdout.write(JSON.stringify({ actor, target, source: sourceLab.body.id, destination: afkLab.body.id, traceparent: arrival.accepted() }))
} catch {
  console.error(arrival ? stage + '-' + arrival.diagnostic() : stage)
  process.exitCode = 1
} finally {
  if (timer) clearInterval(timer)
  if (browser) await browser.close()
}
