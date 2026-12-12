import { readFileSync } from 'node:fs'
import { api, channel, chromium, expect, login, origin, status } from '../../client_lifecycle/request.mjs'
import { watchExport } from '../account_privacy/hold_export.mjs'

let stage = 'origin'
let browser
const observers = []
try {
  if (process.env.QA_PRIVATE_PIPE !== '1' || process.stdout.isTTY || origin !== 'https://localhost:4810') {
    throw new Error('private-loopback-only')
  }
  stage = 'stdin'
  const { password, markers } = JSON.parse(readFileSync(0, 'utf8'))
  if (!password || !Array.isArray(markers) || markers.length !== 2 || new Set(markers).size !== 2 ||
    markers.some(value => typeof value !== 'string' || !value)) throw new Error('bad-input')
  stage = 'launch'
  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } })
  stage = 'login'
  const pageA = await context.newPage()
  await login(pageA, 'qa_admin', password)
  const me = async (page) => {
    const response = await api(page, '/me', 'GET')
    status(response, 200)
    return response.body.account_id
  }
  const user = await me(pageA)
  stage = 'setup'
  const category = await api(pageA, '/admin/categories', 'POST', { name: 'TabsLab' })
  status(category, 201)
  const room = await api(pageA, `/admin/categories/${category.body.id}/channels`, 'POST', { name: 'Text', kind: 'TEXT' })
  status(room, 201)
  const id = room.body.id
  await pageA.reload()
  await expect(pageA.getByTestId('app-shell')).toBeVisible()
  await channel(pageA, 'Text', id)
  stage = 'open-b'
  const pageB = await context.newPage()
  await pageB.goto(origin)
  await expect(pageB.getByTestId('app-shell')).toBeVisible()
  expect(await me(pageB)).toBe(user)
  await channel(pageB, 'Text', id)
  stage = 'watch'
  const observerA = await watchExport(pageA)
  const observerB = await watchExport(pageB)
  observers.push(observerA, observerB)
  stage = 'send'
  async function send(page, marker) {
    await page.getByRole('textbox', { name: 'Сообщение' }).fill(marker)
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url() === `${origin}/api/v1/channels/${id}/messages` && r.request().method() === 'POST'),
      page.getByRole('button', { name: 'Отправить сообщение', exact: true }).click(),
    ])
    expect(response.status()).toBe(201)
    const msg = await response.json()
    expect(msg.author_id).toBe(user)
    expect(msg.body).toBe(marker)
    const key = response.request().headers().traceparent
    if (!/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/.test(key)) throw new Error('sampled-trace-required')
    return { key, id: msg.id }
  }
  const [a, b] = await Promise.all([send(pageA, markers[0]), send(pageB, markers[1])])
  expect(a.key).not.toBe(b.key)
  expect(a.id).not.toBe(b.id)
  stage = 'render'
  for (const page of [pageA, pageB]) {
    for (const marker of markers) {
      await expect(page.getByRole('log').getByText(marker, { exact: true })).toHaveCount(1)
    }
  }
  stage = 'trace'
  const [sessionA, sessionB] = await Promise.all([observerA.accepted(a.key), observerB.accepted(b.key)])
  expect(sessionA, 'empty telemetry session').toBeTruthy()
  expect(sessionA).toBe(sessionB)
  process.stdout.write(JSON.stringify({
    first: { key: a.key, id: a.id, user, session: sessionA },
    second: { key: b.key, id: b.id, user, session: sessionB },
  }))
} catch {
  process.stderr.write(stage + '\n')
  process.exitCode = 1
} finally {
  for (const observer of observers) await observer.cleanup().catch(() => {})
  await browser?.close().catch(() => {})
}
