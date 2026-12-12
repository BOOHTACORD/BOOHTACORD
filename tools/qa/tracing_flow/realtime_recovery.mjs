import { readFileSync } from 'node:fs'
import { chromium, expect, api, channel, login, origin, status } from '../client_lifecycle/request.mjs'
import { watchRecovery } from './recovery_socket.mjs'
import { tempoBarriers } from './tempo_outage/tempo_barriers.mjs'

let stage = 'origin'
let browser
try {
  if (process.env.QA_PRIVATE_PIPE !== '1' || process.stdout.isTTY || origin !== 'https://localhost:4810') {
    throw new Error('private-loopback-only')
  }
  stage = 'input'
  const { password, markers, outage, telemetryLimit, unsampled } = JSON.parse(readFileSync(0, 'utf8'))
  if (!password || markers.length !== 3 || new Set(markers).size !== 3) throw new Error('bad-input')
  const barriers = tempoBarriers(process.env.QA_TEMPO_SYNC)
  stage = 'login'
  browser = await chromium.launch({ headless: true })
  const options = { ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } }
  const admin = await (await browser.newContext(options)).newPage()
  const member = await (await browser.newContext(options)).newPage()
  const socket = await watchRecovery(admin, unsampled ? null : telemetryLimit ? 429 : outage ? 503 : 202)
  await login(admin, 'qa_admin', password)
  await login(member, 'qa_member_01', password)
  const identities = await Promise.all([admin, member].map(page => api(page, '/me', 'GET')))
  for (const result of identities) status(result, 200)
  const [receiver, actor] = identities.map(result => result.body.account_id)
  if (!actor || !receiver || actor === receiver) throw new Error('distinct-accounts')
  stage = 'setup'
  const category = await api(admin, '/admin/categories', 'POST', { name: 'ReplayLab' })
  status(category, 201)
  const created = await api(admin, `/admin/categories/${category.body.id}/channels`, 'POST', { name: 'Text', kind: 'TEXT' })
  status(created, 201)
  const id = created.body.id
  for (const page of [admin, member]) {
    await page.reload()
    await expect(page.getByTestId('app-shell')).toBeVisible()
    await channel(page, 'Text', id)
    await expect(page.getByRole('heading', { name: 'Text', exact: true })).toBeVisible()
  }
  await socket.ready()
  const history = admin.getByRole('log')
  const visible = marker => history.getByText(marker, { exact: true })
  const sent = []
  async function send(marker) {
    await member.getByRole('textbox', { name: 'Сообщение' }).fill(marker)
    const [response] = await Promise.all([
      member.waitForResponse(r => r.url() === origin + '/api/v1/channels/' + id + '/messages' && r.request().method() === 'POST'),
      member.getByRole('button', { name: 'Отправить сообщение', exact: true }).click(),
    ])
    expect(response.status()).toBe(201)
    const message = await response.json()
    expect(message.body).toBe(marker)
    expect(message.author_id).toBe(actor)
    sent.push(message.id)
    return message.id
  }
  stage = 'baseline'
  await socket.received(await send(markers[0]))
  await expect(visible(markers[0])).toBeVisible()
  let navigated = false
  admin.on('framenavigated', frame => { if (frame === admin.mainFrame()) navigated = true })
  let waitForRetries, waitForHealth, limit
  if (telemetryLimit) {
    stage = 'rate-limit'
    const { observeRetries } = await import('./telemetry_limit/retry_probe.mjs')
    const { reachTelemetryLimit } = await import('./telemetry_limit/reach_limit.mjs')
    const { watchHealth } = await import('./telemetry_limit/export_health.mjs')
    waitForRetries = observeRetries(admin)
    waitForHealth = watchHealth(admin)
    limit = await reachTelemetryLimit(admin)
  }
  stage = 'tempo-pause'
  await barriers?.cut()
  const sessionChecks = process.env.QA_SESSION_CHECK_WITNESS === '1'
    ? (await import('./session_check/observe.mjs')).observeSessionChecks(admin)
    : null
  stage = 'disconnect'
  await socket.cut()
  stage = 'offline-send'
  const missing = await send(markers[1])
  await expect(visible(markers[1])).toHaveCount(0)
  stage = 'replay'
  await socket.restore(missing)
  await expect(visible(markers[1])).toBeVisible({ timeout: 15000 })
  stage = 'live-send'
  await socket.received(await send(markers[2]))
  await expect(visible(markers[2])).toBeVisible()
  stage = 'export'
  const recovery = await socket.receipt()
  let samplingControl
  if (unsampled) {
    stage = 'sampling-control'
    const { samplingControlTrace } = await import('./sampling/control_trace.mjs')
    samplingControl = await samplingControlTrace(admin)
    // Cover a complete five-second browser exporter interval.
    await new Promise(resolve => setTimeout(resolve, 6000))
    socket.assertNoExports()
  }
  let rateLimit
  if (telemetryLimit) {
    stage = 'retry-limit'
    const retries = await waitForRetries(recovery.traceparent)
    const health = await waitForHealth(retries.lastStarted + retries.retryAfter.at(-1) * 1000 - 1000)
    retries.assertBounded()
    rateLimit = { limit, attempts: retries.attempts, intervals: retries.intervals, health }
  }
  stage = 'tempo-restore'
  await barriers?.accepted()
  for (const marker of markers) await expect(visible(marker)).toHaveCount(1)
  expect(navigated).toBe(false)
  expect(new Set(sent).size).toBe(3)
  stage = 'session-check-export'
  const checks = await sessionChecks?.()
  process.stdout.write(JSON.stringify({ actor, receiver, sent, recovery, rateLimit, samplingControl, sessionChecks: checks }))
} catch (error) {
  process.stderr.write(/^rate-status-[0-9]{1,3}$/.test(error?.message) ? error.message : stage)
  process.exitCode = 1
} finally {
  await browser?.close().catch(() => {})
}
