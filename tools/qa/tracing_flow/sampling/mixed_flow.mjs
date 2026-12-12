import { readFileSync } from 'node:fs'
import { api, channel, chromium, expect, login, origin, status } from '../../client_lifecycle/request.mjs'
import { observeMessageEvents, observeMessageExports } from '../message_retry/observations.mjs'

const TRACEPARENT = /^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

let stage = 'origin'
let browser
try {
  if (process.env.QA_PRIVATE_PIPE !== '1' || process.stdout.isTTY || origin !== 'https://localhost:4810') {
    throw new Error('private-loopback-only')
  }
  stage = 'input'
  const { password, markers } = JSON.parse(readFileSync(0, 'utf8'))
  if (!password || !Array.isArray(markers) || markers.length !== 32 || new Set(markers).size !== 32 ||
    markers.some(value => typeof value !== 'string' || !/^[0-9a-f]{36}$/.test(value))) throw new Error('bad-input')
  stage = 'login'
  browser = await chromium.launch({ headless: true })
  const options = { ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } }
  const receiver = await (await browser.newContext(options)).newPage()
  const sender = await (await browser.newContext(options)).newPage()
  const delivered = observeMessageEvents(receiver)
  await login(receiver, 'qa_admin', password)
  await login(sender, 'qa_member_01', password)
  const who = async page => {
    const response = await api(page, '/me', 'GET')
    status(response, 200)
    return response.body.account_id
  }
  const [actor, target] = await Promise.all([who(sender), who(receiver)])
  if (!actor || !target || actor === target) throw new Error('distinct-accounts')
  stage = 'setup'
  const category = await api(receiver, '/admin/categories', 'POST', { name: 'SamplingLab' })
  status(category, 201)
  const room = await api(receiver, `/admin/categories/${category.body.id}/channels`, 'POST', { name: 'Text', kind: 'TEXT' })
  status(room, 201)
  const id = room.body.id
  for (const page of [receiver, sender]) {
    await page.reload()
    await expect(page.getByTestId('app-shell')).toBeVisible()
    await channel(page, 'Text', id)
  }
  const sentTrace = observeMessageExports(sender)
  stage = 'send'
  const messages = []
  let sampled = 0, unsampled = 0
  for (const marker of markers) {
    if (sampled >= 6 && unsampled >= 6) break
    stage = 'send'
    await sender.getByRole('textbox', { name: 'Сообщение' }).fill(marker)
    const [response] = await Promise.all([
      sender.waitForResponse(r => r.url() === `${origin}/api/v1/channels/${id}/messages` && r.request().method() === 'POST'),
      sender.getByRole('button', { name: 'Отправить сообщение', exact: true }).click(),
    ])
    expect(response.status()).toBe(201)
    const message = await response.json()
    if (!UUID.test(message.id) || message.body !== marker || message.author_id !== actor) throw new Error('bad-message')
    const traceparent = response.request().headers().traceparent
    if (!TRACEPARENT.test(traceparent)) throw new Error('bad-traceparent')
    await expect(sender.locator(`[data-message-id="${message.id}"]`).getByText(marker, { exact: true })).toHaveCount(1)
    stage = 'receiver-render'
    await expect(receiver.getByRole('log').getByText(marker, { exact: true })).toHaveCount(1)
    await expect.poll(() => delivered(message.id)?.count, { timeout: 15000 }).toBe(1)
    const [, trace, , flag] = traceparent.split('-')
    let terminal = null
    if (flag === '01') {
      // Await each sampled terminal before the next send so the export queue stays drained.
      stage = 'sampled-relay'
      terminal = await sentTrace(match => match.name === 'message.send' && match.trace === trace)
      sampled++
    } else {
      unsampled++
    }
    messages.push({ id: message.id, traceparent, terminal })
  }
  stage = 'sampling'
  const traces = messages.map(item => item.traceparent.split('-')[1])
  if (sampled < 6 || unsampled < 6) throw new Error('insufficient-mixed-sample')
  if (new Set(messages.map(item => item.id)).size !== messages.length) throw new Error('duplicate-message-id')
  if (new Set(traces).size !== traces.length) throw new Error('duplicate-trace-id')
  process.stdout.write(JSON.stringify({ actor, target, messages }))
} catch {
  process.stderr.write(stage)
  process.exitCode = 1
} finally {
  await browser?.close().catch(() => {})
}
