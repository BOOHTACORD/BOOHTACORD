import { readFileSync } from 'node:fs'
import { api, channel, chromium, expect, login, origin, status } from '../../client_lifecycle/request.mjs'
import { loseMessageConfirmation } from './drop_responses.mjs'
import { observeMessageEvents, observeMessageExports } from './observations.mjs'

let stage = 'origin'
let browser, fault
try {
  if (process.env.QA_PRIVATE_PIPE !== '1' || process.stdout.isTTY || origin !== 'https://localhost:4810') {
    throw new Error('private-loopback-only')
  }
  const { password, marker } = JSON.parse(readFileSync(0, 'utf8'))
  if (!password || !/^[0-9a-f]{36}$/.test(marker)) throw new Error('bad-input')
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
  const category = await api(receiver, '/admin/categories', 'POST', { name: 'RetryLab' })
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
  const receivedTrace = observeMessageExports(receiver)
  fault = await loseMessageConfirmation(sender, id)
  stage = 'send'
  await sender.getByRole('textbox', { name: 'Сообщение' }).fill(marker)
  await sender.getByRole('button', { name: 'Отправить сообщение', exact: true }).click()
  const first = await fault.committed()
  const retry = sender.getByRole('log').getByRole('button', { name: 'Повторить отправку', exact: true })
  stage = 'committed-response-lost'
  await expect(retry).toBeVisible({ timeout: 15000 })
  await expect(receiver.getByRole('log').getByText(marker, { exact: true })).toHaveCount(1)
  await expect.poll(() => delivered(first.messageId)?.count, { timeout: 15000 }).toBe(1)
  const cause = delivered(first.messageId).cause
  if (!/^[0-9a-f]{32}$/.test(cause?.trace_id) || !/^[0-9a-f]{16}$/.test(cause?.span_id)) {
    throw new Error('missing-receiver-cause')
  }
  stage = 'retry'
  await retry.click()
  const recovery = await fault.recovered()
  for (const page of [sender, receiver]) {
    const row = page.locator(`[data-message-id="${first.messageId}"]`)
    await expect(row.getByText(marker, { exact: true })).toHaveCount(1)
    await expect(page.getByRole('log').getByText(marker, { exact: true })).toHaveCount(1)
  }
  await expect(retry).toHaveCount(0)

  stage = 'relay'
  const initial = await sentTrace(match => match.name === 'message.send' && match.trace === first.traceparent.split('-')[1])
  const replay = await sentTrace(match => match.name === 'message.send' && match.trace === recovery.traceparent.split('-')[1])
  const rendered = await receivedTrace(match => match.name === 'realtime.process' &&
    match.links.some(link => link.id === cause.span_id && link.trace === cause.trace_id))
  fault.assertStable()
  expect(delivered(first.messageId).count).toBe(1)
  process.stdout.write(JSON.stringify({ actor, target, first, recovery, initial, replay, rendered, cause }))
} catch {
  process.stderr.write(stage)
  process.exitCode = 1
} finally {
  await fault?.cleanup().catch(() => {})
  await browser?.close().catch(() => {})
}
