import { readFileSync } from 'node:fs'
import { chromium, expect, api, channel, login, origin, status } from '../../client_lifecycle/request.mjs'
import { runJourney } from './journey.mjs'

let stage = 'origin'
let browser
try {
  if (process.env.QA_PRIVATE_PIPE !== '1' || origin !== 'https://localhost:4810' || process.stdout.isTTY) {
    throw new Error('private-loopback-required')
  }
  stage = 'stdin'
  const { password } = JSON.parse(readFileSync(0, 'utf8'))
  if (typeof password !== 'string' || password.length === 0) throw new Error('bad-stdin')
  stage = 'launch'
  browser = await chromium.launch({ headless: true, timeout: 30000, args: ['--allow-loopback-in-peer-connection'] })
  const options = { ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } }
  const sender = await (await browser.newContext(options)).newPage()
  const receiver = await (await browser.newContext(options)).newPage()
  for (const page of [sender, receiver]) {
    page.setDefaultTimeout(22000)
    await page.addInitScript(() => {
      window.__qaPeers = []
      window.RTCPeerConnection = new Proxy(window.RTCPeerConnection, {
        construct(target, args) {
          const peer = Reflect.construct(target, args)
          window.__qaPeers.push(peer)
          return peer
        },
      })
    })
  }
  stage = 'login'
  await login(sender, 'qa_admin', password)
  await login(receiver, 'qa_member_01', password)
  stage = 'channel-setup'
  const category = await api(sender, '/admin/categories', 'POST', { name: 'AudioLab' })
  status(category, 201)
  const base = '/admin/categories/' + category.body.id + '/channels'
  status(await api(sender, base, 'POST', { name: 'Text', kind: 'TEXT' }), 201)
  const voice = await api(sender, base, 'POST', { name: 'AudioLab', kind: 'VOICE' })
  status(voice, 201)
  for (const [role, page] of [['sender', sender], ['receiver', receiver]]) {
    stage = role + '-channel'
    await page.reload()
    await expect(page.getByTestId('app-shell')).toBeVisible()
    await channel(page, 'AudioLab', voice.body.id)
    stage = role + '-join'
    await page.getByRole('button', { name: 'Без микрофона', exact: true }).click()
    await expect(page.getByTestId('voice-dock').locator('.voice-status')).toHaveText('Голос подключён')
    await expect.poll(() => page.evaluate(() => window.__qaPeers.some(peer => peer.connectionState === 'connected'))).toBe(true)
  }
  stage = 'screen-audio'
  const result = await runJourney(sender, receiver, value => { stage = value })
  stage = 'result'
  process.stdout.write(JSON.stringify(result))
} catch {
  process.stderr.write(stage)
  process.exitCode = 1
} finally {
  await browser?.close().catch(() => {})
}
