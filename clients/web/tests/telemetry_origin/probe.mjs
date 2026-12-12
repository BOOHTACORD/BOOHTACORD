import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { build } from 'vite'
import { A, B, originFixture } from './relay_fixture.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const entry = fileURLToPath(new URL('./browser_entry.ts', import.meta.url))

async function bundle() {
  const result = await build({
    root, configFile: false, envFile: false, logLevel: 'silent',
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/api/v1') },
    build: { write: false, lib: { entry, name: 'OriginTelemetryFixture', formats: ['iife'] } },
  })
  const output = (Array.isArray(result) ? result : [result]).flatMap(item => item.output)
  const script = output.find(chunk => chunk.type === 'chunk' && chunk.isEntry)?.code
  assert.ok(script, 'browser fixture bundle missing')
  return script
}

async function acceptedControl(page, binding) {
  return page.evaluate(async marker => {
    const probe = window.__originTelemetry
    probe.bind(marker)
    probe.enqueue()
    return probe.flush()
  }, binding)
}

let fixture, browser
let stage = 'bundle'
try {
  fixture = await originFixture(await bundle())
  stage = 'browser'
  browser = await chromium.launch({ headless: true, args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] })
  const page = await browser.newPage()
  stage = 'first-origin-control'
  await page.goto(fixture.a)
  assert.equal((await acceptedControl(page, A)).accepted, 1)
  stage = 'pending-first-origin'
  await page.evaluate(() => {
    window.__originTelemetry.enqueue()
    void window.__originTelemetry.flush()
  })
  await expect.poll(() => Boolean(fixture.pending()), { timeout: 2000 }).toBe(true)
  stage = 'navigate-and-flush'
  await page.goto(fixture.b, { timeout: 2500 })
  await expect.poll(() => fixture.pending()?.closedMs !== null, { timeout: 2000 }).toBe(true)
  assert.ok(fixture.pending().closedMs < 3000, 'old document closed before its exporter timeout')
  assert.equal((await acceptedControl(page, B)).accepted, 1)
  await delay(500)
  stage = 'requests'
  assert.deepEqual(fixture.posts.map(entry => entry.subject), ['a', 'a', 'b'])
  assert.ok(fixture.posts.every(entry => entry.cookieMatches && entry.bindingMatches && entry.bodyMatches && entry.protobuf))
  assert.equal(fixture.overflow(), false)
  await page.evaluate(() => window.__originTelemetry.shutdown())
  console.log(JSON.stringify({
    outcome: 'WEB_ORIGIN_ISOLATED', firstOriginAccepted: 1, firstOriginAborted: 1,
    secondOriginAccepted: 1, secondOriginReplayedOldBinding: false, crossOriginCookie: false,
    oldRequestClosedMs: fixture.pending().closedMs,
  }))
} catch {
  process.stderr.write('web-origin-failure=' + stage + '\n')
  process.exitCode = 1
} finally {
  await browser?.close()
  await fixture?.close()
}
