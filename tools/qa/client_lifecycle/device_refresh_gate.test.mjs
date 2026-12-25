import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { DEVICE_REFRESH_BUSY_GATE, awaitDeviceRefreshIdle, deviceRefreshGateStage } from './device_refresh_gate.mjs'

// #952: the shared ActionButton hides the idle label (aria-hidden) while the owner refresh
// pipeline runs, so the idle CTA accessible name resolves to zero elements during the
// legitimate busy window. The lifecycle scenario observed intermittent
// "element(s) not found" failures on the idle-CTA check; it must synchronize on the
// rendered busy gate first instead of racing that window with a single assertion.

test('the busy gate selector matches the rendered busy refresh control', () => {
  assert.equal(DEVICE_REFRESH_BUSY_GATE, '.audio-device-refresh[aria-busy="true"]')
})

test('the idle wait is a bounded detached wait on the busy gate', async () => {
  const calls = []
  const page = { locator: selector => ({ waitFor: async options => { calls.push({ selector, options }) } }) }
  await awaitDeviceRefreshIdle(page, 15000)
  assert.deepEqual(calls, [{ selector: '.audio-device-refresh[aria-busy="true"]', options: { state: 'detached', timeout: 15000 } }])
})

test('a stuck pipeline rejects instead of settling silently', async () => {
  const page = { locator: () => ({ waitFor: async () => { throw new Error('Timeout 15000ms exceeded') } }) }
  await assert.rejects(() => awaitDeviceRefreshIdle(page, 15000), /Timeout 15000ms exceeded/)
})

test('the failure diagnostic reports bounded static stage counts only', async () => {
  const page = {
    locator: selector => {
      assert.ok(selector === DEVICE_REFRESH_BUSY_GATE || selector === '.state-error[role="alert"]', selector)
      return { count: async () => 1 }
    },
    getByRole: role => {
      assert.equal(role, 'status')
      return { filter: ({ hasText }) => { assert.equal(hasText, 'Переключаем микрофон'); return { count: async () => 0 } } }
    },
  }
  assert.equal(await deviceRefreshGateStage(page), 'busy=1 input-switching=0 catalogue-error=1')
})

test('the lifecycle scenario waits for the gate before the unchanged idle CTA assertion', async () => {
  const source = await readFile(new URL('./settings_hierarchy.mjs', import.meta.url), 'utf8')
  const gate = source.indexOf('awaitDeviceRefreshIdle(page)')
  const cta = source.indexOf("name: 'Обновить устройства'")
  assert.ok(gate >= 0, 'the scenario must call the busy-gate wait')
  assert.ok(cta >= 0, 'the idle CTA assertion must remain')
  assert.ok(gate < cta, 'the idle CTA assertion must not race the refresh busy window')
})