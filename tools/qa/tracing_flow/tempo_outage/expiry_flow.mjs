import { readFileSync } from 'node:fs'
import { rename, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { api, channel, chromium, expect, login, origin, status } from '../../client_lifecycle/request.mjs'
import { observeUnavailableExports } from '../collector_outage/export_attempts.mjs'
import { observeMessageEvents, observeMessageExports } from '../message_retry/observations.mjs'

const TRACEPARENT = /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/

let stage = 'origin'
let browser
try {
  const sync = process.env.QA_TEMPO_EXPIRY_SYNC
  const collectorOutage = process.env.QA_OUTAGE_MODE === 'collector'
  if (origin !== 'https://localhost:4810' || process.env.QA_PRIVATE_PIPE !== '1' || process.stdout.isTTY || !sync) {
    throw new Error('owned-loopback-only')
  }
  stage = 'input'
  const { password, markers } = JSON.parse(readFileSync(0, 'utf8'))
  if (!password || markers?.length !== 4 || new Set(markers).size !== 4 ||
      markers.some(marker => !/^[0-9a-f]{36}$/.test(marker))) throw new Error('bad-input')

  async function barrier(name, acknowledgment, witness = '') {
    const pending = join(sync, name + '.tmp')
    await writeFile(pending, witness, { flag: 'wx' })
    await rename(pending, join(sync, name))
    await expect.poll(async () => stat(join(sync, acknowledgment)).then(file => file.isFile(), () => false),
      { timeout: 65000 }).toBe(true)
  }

  stage = 'login'
  browser = await chromium.launch({ headless: true })
  const options = { ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } }
  const receiver = await (await browser.newContext(options)).newPage()
  const sender = await (await browser.newContext(options)).newPage()
  const delivered = observeMessageEvents(receiver)
  await login(receiver, 'qa_admin', password)
  await login(sender, 'qa_member_01', password)
  const identities = await Promise.all([sender, receiver].map(page => api(page, '/me', 'GET')))
  for (const result of identities) status(result, 200)
  const [actor, target] = identities.map(result => result.body.account_id)
  if (!actor || !target || actor === target) throw new Error('distinct-accounts')
  stage = 'setup'
  const category = await api(receiver, '/admin/categories', 'POST', { name: 'TempoExpiryLab' })
  status(category, 201)
  const room = await api(receiver, '/admin/categories/' + category.body.id + '/channels', 'POST', { name: 'Text', kind: 'TEXT' })
  status(room, 201)
  const id = room.body.id
  for (const page of [receiver, sender]) {
    await page.reload()
    await expect(page.getByTestId('app-shell')).toBeVisible()
    await channel(page, 'Text', id)
  }
  const endpoint = origin + '/api/v1/channels/' + id + '/messages'
  const observed = observeMessageExports(sender)
  const unavailable = collectorOutage ? observeUnavailableExports(sender) : null
  async function send(marker, duringOutage = false) {
    await sender.getByRole('textbox', { name: 'Сообщение' }).fill(marker)
    const [response] = await Promise.all([
      sender.waitForResponse(r => r.url() === endpoint && r.request().method() === 'POST'),
      sender.getByRole('button', { name: 'Отправить сообщение', exact: true }).click(),
    ])
    expect(response.status()).toBe(201)
    const message = await response.json()
    expect(message.body).toBe(marker)
    expect(message.author_id).toBe(actor)
    const traceparent = response.request().headers().traceparent ?? ''
    if (!UUID.test(message.id) || !TRACEPARENT.test(traceparent)) throw new Error('invalid-receipt')
    for (const page of [sender, receiver]) {
      await expect(page.getByRole('log').getByText(marker, { exact: true })).toHaveCount(1)
    }
    await expect.poll(() => delivered(message.id)?.count, { timeout: 15000 }).toBe(1)
    const trace = traceparent.split('-')[1]
    const terminal = duringOutage && unavailable ? await unavailable(trace) :
      await observed(candidate => candidate.trace === trace && candidate.name === 'message.send' && candidate.outcome === 'success')
    return { id: message.id, traceparent, terminal }
  }

  stage = 'healthy-control'
  const messages = [await send(markers[0])]
  stage = 'pause'
  await barrier('cut', 'paused', JSON.stringify({ actor, target, first: messages[0] }))
  stage = 'early-message'
  messages.push(await send(markers[1], true))
  stage = 'early-expiry'
  await barrier('early', 'late-window', collectorOutage ? JSON.stringify(messages[1].terminal) : '')
  stage = 'late-message'
  messages.push(await send(markers[2], true))
  stage = 'late-expiry'
  await barrier('late', 'restored', collectorOutage ? JSON.stringify(messages[2].terminal) : '')
  stage = 'restored-control'
  messages.push(await send(markers[3]))
  expect(new Set(messages.map(item => item.id)).size).toBe(4)
  for (const item of messages) expect(delivered(item.id).count).toBe(1)
  process.stdout.write(JSON.stringify({ actor, target, messages }))
} catch {
  process.stderr.write(stage)
  process.exitCode = 1
} finally {
  await browser?.close().catch(() => {})
}
