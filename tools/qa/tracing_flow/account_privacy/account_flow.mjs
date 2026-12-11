import { readFileSync } from 'node:fs'
import { api, channel, chromium, expect, login, origin, security, status } from '../../client_lifecycle/request.mjs'
import { watchExport } from './hold_export.mjs'

let stage = 'origin'
let browser, exports
try {
  if (process.env.QA_PRIVATE_PIPE !== '1' || process.stdout.isTTY || origin !== 'https://localhost:4810') {
    throw new Error('private-loopback-only')
  }
  const { password, markers } = JSON.parse(readFileSync(0, 'utf8'))
  if (!password || markers?.length !== 3 || new Set(markers).size !== 3) throw new Error('bad-input')
  stage = 'login-a'
  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await login(page, 'qa_admin', password)
  const me = async () => {
    const response = await api(page, '/me', 'GET')
    status(response, 200)
    return response.body.account_id
  }
  const firstUser = await me()
  stage = 'setup'
  const category = await api(page, '/admin/categories', 'POST', { name: 'AccountLab' })
  status(category, 201)
  const room = await api(page, `/admin/categories/${category.body.id}/channels`, 'POST', { name: 'Text', kind: 'TEXT' })
  status(room, 201)
  const id = room.body.id
  await page.reload()
  await expect(page.getByTestId('app-shell')).toBeVisible()
  await channel(page, 'Text', id)
  exports = await watchExport(page)

  async function send(marker, user) {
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
    await expect(page.getByRole('log').getByText(marker, { exact: true })).toHaveCount(1)
    return { key, id: msg.id, user }
  }

  stage = 'control-a'
  const first = await send(markers[0], firstUser)
  first.session = await exports.accepted(first.key)
  stage = 'hold-a'
  const held = await send(markers[1], firstUser)
  exports.arm(held.key)
  await security(page)
  await page.getByRole('button', { name: 'Выйти из аккаунта', exact: true }).click()
  const confirm = page.getByRole('dialog', { name: 'Подтвердите выход из аккаунта' })
    .getByRole('button', { name: 'Выйти', exact: true })
  await expect(confirm).toBeVisible()
  held.session = await exports.pending()
  expect(held.session).toBe(first.session)

  stage = 'logout-a'
  const timeOrigin = await page.evaluate(() => performance.timeOrigin)
  const [logout] = await Promise.all([
    page.waitForResponse(r => r.url() === origin + '/api/v1/auth/logout' && r.request().method() === 'POST'),
    confirm.click(),
  ])
  expect(logout.status()).toBe(204)
  await expect(page.locator('.authentication-page')).toBeVisible()
  const abortMs = await exports.aborted()
  expect(abortMs).toBeGreaterThanOrEqual(0)
  expect(abortMs).toBeLessThan(2800)

  stage = 'login-b'
  await page.getByLabel('Логин', { exact: true }).fill('qa_member_01')
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page.getByTestId('app-shell')).toBeVisible()
  const secondUser = await me()
  expect(secondUser).not.toBe(firstUser)
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin)
  await channel(page, 'Text', id)

  stage = 'control-b'
  const second = await send(markers[2], secondUser)
  second.session = await exports.accepted(second.key)
  expect(second.session).not.toBe(first.session)
  exports.assertNoReplay()
  process.stdout.write(JSON.stringify({ first, held, second, abortMs }))
} catch {
  process.stderr.write(stage)
  process.exitCode = 1
} finally {
  await exports?.cleanup().catch(() => {})
  await browser?.close().catch(() => {})
}
