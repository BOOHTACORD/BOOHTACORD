import { readFileSync } from 'node:fs'
import { rename, writeFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { api, channel, chromium, expect, login, origin, status } from '../../client_lifecycle/request.mjs'
import { watchExport } from '../account_privacy/hold_export.mjs'
import { watchResync } from './socket.mjs'

let stage = 'origin'
let browser, observer
try {
  const sync = process.env.QA_RESYNC_SYNC
  if (process.env.QA_PRIVATE_PIPE !== '1' || process.stdout.isTTY || origin !== 'https://localhost:4810' || !sync) {
    throw new Error('owned-loopback-only')
  }
  stage = 'inputs'
  const { password, markers } = JSON.parse(readFileSync(0, 'utf8'))
  if (!password || markers?.length !== 3 || new Set(markers).size !== 3) throw new Error('bad-input')
  stage = 'login'
  browser = await chromium.launch({ headless: true })
  const options = { ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } }
  const receiver = await (await browser.newContext(options)).newPage()
  const sender = await (await browser.newContext(options)).newPage()
  const socket = await watchResync(receiver)
  await Promise.all([login(receiver, 'qa_admin', password), login(sender, 'qa_member_01', password)])
  const identities = await Promise.all([sender, receiver].map(page => api(page, '/me', 'GET')))
  for (const result of identities) status(result, 200)
  const [actor, target] = identities.map(result => result.body.account_id)
  if (!actor || !target || actor === target) throw new Error('distinct-accounts')
  stage = 'setup'
  const category = await api(receiver, '/admin/categories', 'POST', { name: 'ResyncLab' })
  status(category, 201)
  const room = await api(receiver, '/admin/categories/' + category.body.id + '/channels', 'POST', { name: 'Text', kind: 'TEXT' })
  status(room, 201)
  const id = room.body.id
  for (const page of [receiver, sender]) {
    await page.reload()
    await expect(page.getByTestId('app-shell')).toBeVisible()
    await channel(page, 'Text', id)
  }
  const endpoint = '/api/v1/channels/' + id + '/messages'
  const matches = response => {
    const url = new URL(response.url())
    return url.origin === origin && url.pathname === endpoint
  }
  const visible = marker => receiver.getByRole('log').getByText(marker, { exact: true })
  async function send(marker) {
    await sender.getByRole('textbox', { name: 'Сообщение' }).fill(marker)
    const [response] = await Promise.all([
      sender.waitForResponse(r => matches(r) && r.request().method() === 'POST'),
      sender.getByRole('button', { name: 'Отправить сообщение', exact: true }).click(),
    ])
    expect(response.status()).toBe(201)
    const message = await response.json()
    expect(message.body).toBe(marker)
    expect(message.author_id).toBe(actor)
    return message.id
  }
  stage = 'baseline'
  observer = await watchExport(receiver)
  await socket.ready()
  const sent = [await send(markers[0])]
  const cursor = await socket.baseline(sent[0])
  await expect(visible(markers[0])).toHaveCount(1)
  stage = 'offline'
  const documentStart = await receiver.evaluate(() => performance.timeOrigin)
  await socket.cut()
  const missing = await send(markers[1])
  sent.push(missing)
  await expect(visible(markers[1])).toHaveCount(0)
  stage = 'cursor-expiry'
  const pendingCursor = join(sync, 'cursor.tmp')
  await writeFile(pendingCursor, [cursor, sent[0]].join(' '), { flag: 'wx' })
  await rename(pendingCursor, join(sync, 'cursor'))
  await expect.poll(async () => stat(join(sync, 'expired')).then(file => file.isFile(), () => false),
    { timeout: 24000 }).toBe(true)
  stage = 'resync'
  const [recovery] = await Promise.all([
    socket.restore(cursor, missing),
    receiver.waitForResponse(r => matches(r) && r.request().method() === 'GET' && r.status() === 200),
  ])
  await expect(visible(markers[1])).toHaveCount(1)
  stage = 'live'
  const finalMessage = await send(markers[2])
  sent.push(finalMessage)
  await socket.live(finalMessage)
  for (const marker of markers) await expect(visible(marker)).toHaveCount(1)
  expect(await receiver.evaluate(() => performance.timeOrigin)).toBe(documentStart)
  stage = 'telemetry'
  await observer.accepted(recovery.traceparent)
  process.stdout.write(JSON.stringify({ actor, receiver: target, sent, recovery }))
} catch {
  process.stderr.write(stage)
  process.exitCode = 1
} finally {
  await observer?.cleanup().catch(() => {})
  await browser?.close().catch(() => {})
}
