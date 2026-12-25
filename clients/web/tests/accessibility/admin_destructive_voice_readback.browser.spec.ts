import { expect, test, type Page } from '@playwright/test'
import { busyStateOf, dangerRetryOf, holdGate, mountDestructiveReadback, serverTopology, visibleLabelOf, hasSharedClassOf } from './admin_destructive_readback_fixture'

// Issue #952 packet-3e9 (VOICE close): the «Проверить состояние» control of a closed pending voice
// channel joins the accepted shared readback admission. It is a shared secondary ActionButton with
// the reserved «Проверяем…» pair; during a held explicit GET it is disabled and truthfully busy and
// the same-task duplicate is refused. The check is purely a topology GET — the phase-inspection
// endpoint stays an independent single GET and zero close-admission POSTs are issued — and after the
// readback the pending control remains for the still-closed channel.

const doubleClickRetry = (page: Page) => page.evaluate(() => {
  const retry = document.querySelector('.admin-topology-danger form.admin-topology-form > button[type="button"]')!
  retry.click(); retry.click()
})

test('the voice pending check is a held shared control that issues a topology GET, never a mutation', async ({ page }) => {
  let reads = 0, inspects = 0
  const mutations: string[] = []
  const gate = holdGate()
  await page.route('**/api/v1/admin/voice-channels/*/closure', async route => {
    inspects++
    await route.fulfill({ json: { phase: 'revoke_pending', admission_closed: true, pending_revocations: 1, room_empty: null, checked_at: new Date().toISOString() } })
  })
  await page.route('**/api/v1/admin/voice-channels/*/close-admission', async route => {
    mutations.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`)
    await route.fulfill({ status: 503, body: '' })
  })
  await page.route('**/api/v1/channels', async route => {
    reads++
    gate.fire(); await gate.held
    await route.fulfill({ json: serverTopology(8, 'VOICE', true) })
  })
  await mountDestructiveReadback(page, { kind: 'VOICE', admissionClosed: true })
  const retry = dangerRetryOf(page)
  await expect(retry).toBeVisible()
  expect(await visibleLabelOf(retry), 'the pending control keeps its original label').toBe('Проверить состояние')
  expect(await hasSharedClassOf(retry), 'the pending control renders through the shared secondary ActionButton').toBe(true)
  expect(inspects, 'the phase inspection endpoint is its own independent GET').toBe(1)
  await retry.focus()
  await doubleClickRetry(page)
  await gate.started
  expect(reads, 'the refused same-task duplicate issues exactly one topology GET').toBe(1)
  expect(await busyStateOf(retry), 'the held GET holds the control disabled and busy').toEqual({ disabled: true, busy: 'true' })
  expect(await visibleLabelOf(retry), 'the busy control swaps to the reserved label').toBe('Проверяем…')
  expect(mutations, 'the topology check never issues a close-admission mutation').toHaveLength(0)
  gate.release()
  await expect(retry).toBeVisible()
  await expect(retry).toBeEnabled()
  expect(reads, 'the readback settled with exactly one topology GET').toBe(1)
  expect(mutations, 'still zero close-admission mutations after the readback').toHaveLength(0)
})