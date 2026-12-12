import { readFileSync } from 'node:fs'
import { rename, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { watchCursorExports } from './exports.mjs'
import { holdReadCursor, messageId } from './hold.mjs'
import { api, channel, chromium, expect, login, origin, status } from '../../client_lifecycle/request.mjs'
const TRACEPARENT = /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
let stage = 'origin'
let browser
try {
  const sync = process.env.QA_CURSOR_SYNC
  if (origin !== 'https://localhost:4810' || process.env.QA_PRIVATE_PIPE !== '1' || process.stdout.isTTY || !sync) throw new Error('owned-loopback-only')
  stage = 'input'
  const { password, markers } = JSON.parse(readFileSync(0, 'utf8'))
  if (!password || markers?.length !== 3 || new Set(markers).size !== 3 || markers.some(marker => !/^[0-9a-f]{36}$/.test(marker))) throw new Error('bad-input')
  stage = 'login'
  browser = await chromium.launch({ headless: true })
  const options = { ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } }
  const sender = await (await browser.newContext(options)).newPage()
  const member = await (await browser.newContext(options)).newPage()
  await login(sender, 'qa_admin', password)
  await login(member, 'qa_member_01', password)
  const identities = await Promise.all([sender, member].map(page => api(page, '/me', 'GET')))
  for (const result of identities) status(result, 200)
  const [writer, reader] = identities.map(result => result.body.account_id)
  if (!writer || !reader || writer === reader) throw new Error('distinct-accounts')
  stage = 'setup'
  const category = await api(sender, '/admin/categories', 'POST', { name: 'ReadCursorRaceLab' })
  status(category, 201)
  const room = await api(sender, '/admin/categories/' + category.body.id + '/channels', 'POST', { name: 'Text', kind: 'TEXT' })
  status(room, 201)
  const id = room.body.id
  await sender.reload()
  await channel(sender, 'Text', id)
  const endpoint = origin + '/api/v1/channels/' + id + '/messages'
  async function send(marker) {
    await sender.getByRole('textbox', { name: 'Сообщение' }).fill(marker)
    const [response] = await Promise.all([
      sender.waitForResponse(r => r.url() === endpoint && r.request().method() === 'POST'),
      sender.getByRole('button', { name: 'Отправить сообщение', exact: true }).click(),
    ])
    expect(response.status()).toBe(201)
    const message = await response.json()
    expect(message.body).toBe(marker)
    expect(message.author_id).toBe(writer)
    if (!UUID.test(message.id) || !TRACEPARENT.test(response.request().headers().traceparent ?? '')) throw new Error('invalid-receipt')
    await expect(sender.getByRole('log').getByText(marker, { exact: true })).toHaveCount(1)
    return message.id
  }
  stage = 'baseline'
  const baseline = await send(markers[0])
  stage = 'member-open'
  const cursorUrl = origin + '/api/v1/channels/' + id + '/read-cursor'
  const confirmExport = watchCursorExports(member)
  const cursor = []
  const requested = []
  member.on('request', request => {
    if (request.method() === 'PUT' && request.url() === cursorUrl) requested.push(messageId(request))
  })
  member.on('response', async response => {
    const request = response.request()
    if (request.method() !== 'PUT' || response.url() !== cursorUrl) return
    const payload = await response.json().catch(() => null)
    cursor.push({ messageId: messageId(request), status: response.status(), traceparent: request.headers().traceparent ?? null, bodyId: payload?.message_id ?? null, code: payload?.error?.code ?? null })
  })
  const control = await holdReadCursor(member, cursorUrl, baseline)
  await member.reload()
  await expect(member.getByTestId('app-shell')).toBeVisible()
  await channel(member, 'Text', id)
  await expect(member.getByRole('log').getByText(markers[0], { exact: true })).toHaveCount(1)
  await expect.poll(() => cursor.some(event => event.messageId === baseline && event.status === 200 && event.bodyId === baseline), { timeout: 15000 }).toBe(true)
  stage = 'candidate'
  control.armed = true
  const candidateId = await send(markers[1])
  await expect(member.getByRole('log').getByText(markers[1], { exact: true })).toHaveCount(1)
  await expect.poll(() => control.request?.messageId, { timeout: 15000 }).toBe(candidateId)
  stage = 'delete-race'
  const removed = await api(sender, '/channels/' + id + '/messages/' + candidateId, 'DELETE')
  if (![200, 204].includes(removed.status)) throw new Error('delete-failed')
  control.release()
  stage = 'cursor-404'
  const rejectedTraceparent = control.request.traceparent
  await expect.poll(() => control.reply?.status ?? null, { timeout: 15000 }).not.toBeNull()
  if (control.reply.status !== 404 || control.reply.code !== 'NOT_FOUND') {
    stage += '-status-' + control.reply.status
    throw new Error('unexpected-cursor-reply')
  }
  stage = 'cursor-sync'
  const pending = join(sync, 'after404.json.tmp')
  await writeFile(pending, JSON.stringify({ channel: id, reader, baseline, deleted: candidateId }), { flag: 'wx' })
  await rename(pending, join(sync, 'after404.json'))
  await expect.poll(async () => stat(join(sync, 'db-verified')).then(file => file.isFile(), () => false), { timeout: 30000 }).toBe(true)
  stage = 'newer-message'
  const newer = await send(markers[2])
  await expect(member.getByRole('log').getByText(markers[2], { exact: true })).toHaveCount(1)
  await expect.poll(() => cursor.some(event => event.messageId === newer && event.status === 200 && event.bodyId === newer), { timeout: 75000 }).toBe(true)
  stage = 'final'
  if (requested.filter(messageId => messageId === candidateId).length !== 1) throw new Error('deleted-cursor-retry')
  const baselineAttempt = cursor.find(event => event.messageId === baseline && event.status === 200)
  const nextAttempt = cursor.find(event => event.messageId === newer && event.status === 200)
  const attempts = [baselineAttempt, { status: 404, traceparent: rejectedTraceparent }, nextAttempt]
  stage = 'cursor-export'
  await confirmExport(attempts)
  process.stdout.write(JSON.stringify({ channel: id, reader, writer, baseline, deleted: candidateId, newer,
    attempts: attempts.map(({ status, traceparent }) => ({ status, traceparent })) }))
} catch {
  process.stderr.write(stage)
  process.exitCode = 1
} finally {
  await browser?.close().catch(() => {})
}
