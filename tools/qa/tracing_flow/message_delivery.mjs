import { readFileSync } from 'node:fs'
import { chromium, expect, api, channel, login, openNavigation, origin, status } from '../client_lifecycle/request.mjs'

let stage = 'origin'
let browser
const traceparent = (response) => {
  const value = response.request().headers().traceparent || ''
  if (!/^[0-9a-f]{2}-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$/i.test(value)) throw new Error('bad-traceparent')
  return value
}
try {
  if (process.env.QA_PRIVATE_PIPE !== '1' || origin !== 'https://localhost:4810') throw new Error('bad-origin')
  stage = 'stdin'
  const { password, text, dm } = JSON.parse(readFileSync(0, 'utf8'))
  if ([password, text, dm].some(value => typeof value !== 'string' || value.length === 0)) throw new Error('bad-stdin')
  stage = 'launch'
  browser = await chromium.launch({ headless: true, timeout: 30000, args: ['--allow-loopback-in-peer-connection'] })
  const contextOptions = { ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } }
  const admin = await (await browser.newContext(contextOptions)).newPage()
  const member = await (await browser.newContext(contextOptions)).newPage()
  admin.setDefaultTimeout(22000)
  member.setDefaultTimeout(22000)
  const deliveries = new Set()
  admin.on('websocket', socket => socket.on('framereceived', ({ payload }) => {
    try {
      const event = JSON.parse(payload.toString())
      if (event.payload?.message_id) deliveries.add(event.kind + ':' + event.payload.message_id)
    } catch { /* Non-JSON frames cannot satisfy the delivery check. */ }
  }))
  stage = 'login'
  async function signIn(page, name) {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url() === origin + '/api/v1/auth/login' && r.request().method() === 'POST'),
      login(page, name, password),
    ])
    expect(response.status()).toBe(204)
    return traceparent(response)
  }
  const logins = [await signIn(admin, 'qa_admin'), await signIn(member, 'qa_member_01')]
  const accepted = []
  member.on('response', (r) => {
    if (r.url() === origin + '/api/v1/telemetry/traces' && r.status() === 202 && accepted.length < 24) {
      const body = r.request().postDataBuffer()
      if (body) accepted.push(body)
    }
  })
  stage = 'identities'
  const adminMe = await api(admin, '/me', 'GET')
  const memberMe = await api(member, '/me', 'GET')
  status(adminMe, 200)
  status(memberMe, 200)
  const receiver = adminMe.body.account_id
  const actor = memberMe.body.account_id
  const memberName = memberMe.body.display_name
  if (!receiver || !actor || !memberName || actor === receiver) throw new Error('invalid principals')
  stage = 'channel-setup'
  const category = await api(admin, '/admin/categories', 'POST', { name: 'DeliveryLab' })
  status(category, 201)
  const textChannel = await api(admin, `/admin/categories/${category.body.id}/channels`, 'POST', { name: 'Text', kind: 'TEXT' })
  status(textChannel, 201)
  for (const page of [admin, member]) {
    await page.reload()
    await expect(page.getByTestId('app-shell')).toBeVisible()
    await channel(page, 'Text', textChannel.body.id)
  }
  stage = 'text-send'
  async function send(marker, path) {
    await member.getByRole('textbox', { name: 'Сообщение' }).fill(marker)
    const [response] = await Promise.all([
      member.waitForResponse(r => r.request().method() === 'POST' && path.test(r.url().slice(origin.length)) && r.url().startsWith(origin + '/')),
      member.getByRole('button', { name: 'Отправить сообщение', exact: true }).click(),
    ])
    expect(response.status()).toBe(201)
    return [(await response.json()).id, traceparent(response)]
  }
  const [textID, textTrace] = await send(text, new RegExp('^/api/v1/channels/' + textChannel.body.id + '/messages$'))
  stage = 'text-live'
  await expect(admin.getByRole('log').getByText(text, { exact: true })).toBeVisible()
  await expect.poll(() => deliveries.has('message.created:' + textID)).toBe(true)
  stage = 'dm-open'
  await openNavigation(member)
  await member.getByRole('button', { name: 'Личные', exact: true }).click()
  const dmNav = member.getByRole('navigation', { name: 'Личные сообщения' })
  await expect(dmNav).toBeVisible()
  await dmNav.getByRole('button', { name: 'Начать диалог', exact: true }).click()
  const dmStarter = member.getByRole('dialog', { name: 'Новый личный диалог' })
  await expect(dmStarter.getByRole('button', { name: 'qa_admin', exact: true })).toBeVisible()
  await dmStarter.getByRole('button', { name: 'qa_admin', exact: true }).click()
  await expect(member.getByRole('heading', { name: 'qa_admin', exact: true })).toBeVisible()
  await expect(member.getByText('Сообщений пока нет.', { exact: true })).toBeVisible()
  stage = 'dm-admin-open'
  await admin.reload()
  await expect(admin.getByTestId('app-shell')).toBeVisible()
  await openNavigation(admin)
  await admin.getByRole('button', { name: 'Личные', exact: true }).click()
  const adminDmList = admin.getByRole('navigation', { name: 'Личные сообщения' }).locator('.channel-button').filter({ hasText: memberName })
  await expect(adminDmList.first()).toBeVisible()
  await adminDmList.first().click()
  await expect(admin.getByRole('heading', { name: memberName, exact: true })).toBeVisible()
  await expect(admin.getByText('Сообщений пока нет.', { exact: true })).toBeVisible()
  stage = 'dm-send'
  const [dmID, dmTrace] = await send(dm, /^\/api\/v1\/direct-messages\/[0-9a-f-]{36}\/messages$/)
  stage = 'dm-live'
  await expect(admin.getByRole('log').getByText(dm, { exact: true })).toBeVisible()
  await expect.poll(() => deliveries.has('direct_message.message_created:' + dmID)).toBe(true)
  stage = 'relay'
  for (const value of [textTrace, dmTrace]) {
    const [, traceID, spanID] = value.split('-')
    await expect.poll(() => accepted.some((body) => body.includes(Buffer.from(traceID, 'hex')) && body.includes(Buffer.from(spanID, 'hex'))), { timeout: 50000 }).toBe(true)
  }
  if (process.stdout.isTTY) throw new Error('private pipe required')
  process.stdout.write(`${JSON.stringify({ actor, receiver, logins, textID, dmID, text: textTrace, dm: dmTrace })}\n`)
} catch {
  process.stderr.write(`${stage}\n`)
  process.exitCode = 1
} finally {
  await browser?.close().catch(() => {})
}
