import { readFileSync } from 'node:fs'
import { api, channel, chromium, expect, login, origin, status } from '../../client_lifecycle/request.mjs'
import { observeMessageExports } from '../message_retry/observations.mjs'
import { watchHintBurst } from './burst.mjs'

let stage = 'origin'
let browser, burst
try {
  if (origin !== 'https://localhost:4810' || process.env.QA_PRIVATE_PIPE !== '1' || process.stdout.isTTY) {
    throw new Error('owned-loopback-only')
  }
  const { password, markers } = JSON.parse(readFileSync(0, 'utf8'))
  if (!password || markers?.length !== 2 || new Set(markers).size !== 2) throw new Error('bad-input')
  stage = 'login'
  browser = await chromium.launch({ headless: true })
  const options = { ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } }
  const receiver = await (await browser.newContext(options)).newPage()
  const sender = await (await browser.newContext(options)).newPage()
  burst = await watchHintBurst(receiver)
  await Promise.all([login(receiver, 'qa_admin', password), login(sender, 'qa_member_01', password)])
  const identities = await Promise.all([sender, receiver].map(page => api(page, '/me', 'GET')))
  for (const result of identities) status(result, 200)
  const [actor, target] = identities.map(result => result.body.account_id)
  if (!actor || !target || actor === target) throw new Error('distinct-accounts')
  stage = 'setup'
  const category = await api(receiver, '/admin/categories', 'POST', { name: 'BurstLab' })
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
  const observed = observeMessageExports(receiver)
  const visible = marker => receiver.getByRole('log').getByText(marker, { exact: true })
  async function send(marker) {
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
    if (!/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/.test(traceparent)) throw new Error('invalid-traceparent')
    return { id: message.id, traceparent }
  }
  stage = 'burst'
  await burst.arm(id)
  const sent = [await send(markers[0]), await send(markers[1])]
  const { messages } = await burst.caught()
  expect(messages.map(item => item.id).sort()).toEqual(sent.map(item => item.id).sort())
  for (const marker of markers) await expect(visible(marker)).toHaveCount(0)
  stage = 'release'
  await burst.release()
  for (const marker of markers) await expect(visible(marker)).toHaveCount(1)
  stage = 'telemetry'
  const touchesBurst = candidate => candidate.name === 'realtime.process' &&
    candidate.links.some(link => messages.some(item => link.id === item.spanId && link.trace === item.traceId))
  const rendered = await observed(touchesBurst)
  expect(rendered.outcome).toBe('success')
  expect(rendered.links).toHaveLength(2)
  expect(messages.every(item =>
    rendered.links.some(link => link.id === item.spanId && link.trace === item.traceId)
  )).toBe(true)
  // Cover one additional five-second exporter interval for duplicate terminals.
  await new Promise(resolve => setTimeout(resolve, 6000))
  expect(await observed(touchesBurst)).toEqual(rendered)
  process.stdout.write(JSON.stringify({ actor, target, sent, messages, rendered }))
} catch {
  process.stderr.write(stage)
  process.exitCode = 1
} finally {
  try { await burst?.cleanup() } catch { /* The browser still owns final cleanup. */ }
  await browser?.close().catch(() => {})
}
