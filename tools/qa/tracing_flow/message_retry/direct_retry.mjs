import { readFileSync } from 'node:fs'
import { api, chromium, expect, login, openNavigation, origin, status } from '../../client_lifecycle/request.mjs'
import { loseMessageConfirmation } from './drop_responses.mjs'
import { delayOwnedDirectHint } from './owned_direct_hint.mjs'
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
  const delivered = observeMessageEvents(receiver, 'direct_message.message_created')
  const ownHint = await delayOwnedDirectHint(sender)
  stage = 'receiver-login'
  await login(receiver, 'qa_admin', password)
  stage = 'sender-login'
  await login(sender, 'qa_member_01', password)
  stage = 'identity'
  const me = async page => {
    const response = await api(page, '/me', 'GET')
    status(response, 200)
    return response.body
  }
  const [senderMe, receiverMe] = await Promise.all([me(sender), me(receiver)])
  const { account_id: actor, display_name: senderName } = senderMe
  const target = receiverMe.account_id
  if (!actor || !target || actor === target || !senderName) throw new Error('distinct-accounts')
  stage = 'dm-open'
  const [created] = await Promise.all([
    sender.waitForResponse(r => r.url() === origin + '/api/v1/direct-messages' && r.request().method() === 'POST'),
    (async () => {
      await openNavigation(sender)
      await sender.getByRole('button', { name: 'Личные', exact: true }).click()
      const dmNav = sender.getByRole('navigation', { name: 'Личные сообщения' })
      await expect(dmNav).toBeVisible()
      await dmNav.getByRole('button', { name: 'Начать диалог', exact: true }).click()
      const starter = sender.getByRole('dialog', { name: 'Новый личный диалог' })
      await expect(starter.getByRole('button', { name: 'qa_admin', exact: true })).toBeVisible()
      await starter.getByRole('button', { name: 'qa_admin', exact: true }).click()
    })(),
  ])
  expect(created.status()).toBe(201)
  const directID = (await created.json()).id
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(directID)) throw new Error('bad-direct-id')
  await expect(sender.getByRole('heading', { name: 'qa_admin', exact: true })).toBeVisible()
  stage = 'dm-receiver'
  await receiver.reload()
  await expect(receiver.getByTestId('app-shell')).toBeVisible()
  await openNavigation(receiver)
  await receiver.getByRole('button', { name: 'Личные', exact: true }).click()
  const dmList = receiver.getByRole('navigation', { name: 'Личные сообщения' })
    .locator('.channel-button').filter({ hasText: senderName })
  await expect(dmList.first()).toBeVisible()
  await dmList.first().click()
  await expect(receiver.getByRole('heading', { name: senderName, exact: true })).toBeVisible()
  const sentTrace = observeMessageExports(sender)
  const receivedTrace = observeMessageExports(receiver)
  fault = await loseMessageConfirmation(sender, directID, { direct: true })
  ownHint.arm(directID)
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
  stage = 'retry-click'
  await ownHint.observed(first.messageId)
  await retry.click()
  stage = 'retry-receipt'
  const recovery = await fault.recovered()
  for (const page of [sender, receiver]) {
    stage = page === sender ? 'sender-render' : 'receiver-render'
    const row = page.locator(`[data-message-id="${first.messageId}"]`)
    await expect(row.getByText(marker, { exact: true })).toHaveCount(1)
    await expect(page.getByRole('log').getByText(marker, { exact: true })).toHaveCount(1)
  }
  stage = 'retry-cleared'
  await expect(retry).toHaveCount(0)
  ownHint.release(first.messageId)

  stage = 'relay'
  const initial = await sentTrace(match => match.name === 'message.send' && match.trace === first.traceparent.split('-')[1])
  const replay = await sentTrace(match => match.name === 'message.send' && match.trace === recovery.traceparent.split('-')[1])
  const rendered = await receivedTrace(match => match.name === 'realtime.process' &&
    match.links.some(link => link.id === cause.span_id && link.trace === cause.trace_id))
  stage = 'late-owner-hint'
  await expect(sender.getByRole('log').getByText(marker, { exact: true })).toHaveCount(1)
  fault.assertStable()
  expect(delivered(first.messageId).count).toBe(1)
  process.stdout.write(JSON.stringify({ actor, target, first, recovery, initial, replay, rendered, cause, directID }))
} catch {
  process.stderr.write(stage)
  process.exitCode = 1
} finally {
  await fault?.cleanup().catch(() => {})
  await browser?.close().catch(() => {})
}
