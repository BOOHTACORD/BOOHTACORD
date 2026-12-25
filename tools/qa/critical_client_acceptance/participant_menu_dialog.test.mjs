// The native regression for the controlled kick boundary's guarded dialog capture (issue #963
// packet 14): the browser confirmation dialog is the one page interaction the boundary does not
// own directly, and packet 12's crash analysis found its unguarded void settle — plus a settle on
// a late-closed dialog — as a secondary unhandled-rejection source that crashes the run and masks
// the real first assertion. The capture owner records every message in order, keeps the settle
// guarded (a refused mutation still surfaces through the captured-request assertions), counts a
// lost settle without ever throwing, and takes the action as the boundary's explicit per-phase
// decision. No browser and no node_modules are required.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDialogCapture } from './participant_menu_dialog.mjs'

// A mock confirmation dialog: message() is the recorded text, and each settle attempt resolves or
// rejects like the real Playwright dialog once the page/target has moved on.
function createMockDialog(message, rejections = {}) {
  const state = { accepted: 0, dismissed: 0 }
  const settle = kind => {
    state[kind] += 1
    return rejections[kind] === undefined ? Promise.resolve() : Promise.reject(new Error(rejections[kind]))
  }
  return {
    message: () => message,
    accept: () => settle('accepted'),
    dismiss: () => settle('dismissed'),
    state: () => ({ ...state }),
  }
}

const tick = () => new Promise(resolve => setTimeout(resolve, 0))

test('records every dialog message in order and settles with the boundary default action', async () => {
  const dialogs = createDialogCapture()
  const firstMessage = 'Отключить участника Maria от голосового канала?'
  const secondMessage = 'Отключить участника Flow от голосового канала?'
  const first = createMockDialog(firstMessage)
  const second = createMockDialog(secondMessage)
  dialogs.onDialog(first)
  dialogs.onDialog(second)
  await tick()
  assert.deepEqual(dialogs.messages, [firstMessage, secondMessage])
  assert.deepEqual(first.state(), { accepted: 1, dismissed: 0 })
  assert.deepEqual(second.state(), { accepted: 1, dismissed: 0 })
  assert.equal(dialogs.settleLosses(), 0)
})

test('the explicit per-phase action decision selects dismiss and then accept', async () => {
  const dialogs = createDialogCapture()
  dialogs.setAction('dismiss')
  const denied = createMockDialog('Отключить участника?')
  dialogs.onDialog(denied)
  assert.deepEqual(denied.state(), { accepted: 0, dismissed: 1 })
  dialogs.setAction('accept')
  const confirmed = createMockDialog('Повторить отключение?')
  dialogs.onDialog(confirmed)
  assert.deepEqual(confirmed.state(), { accepted: 1, dismissed: 0 })
  assert.equal(dialogs.settleLosses(), 0)
})

test('a late-closed dialog settle is counted as a loss and never thrown', async () => {
  const dialogs = createDialogCapture()
  dialogs.setAction('dismiss')
  const dialog = createMockDialog('Отключить участника?', { dismissed: 'Target page, context or browser has been closed' })
  const result = dialogs.onDialog(dialog)
  assert.equal(result, undefined)
  await tick()
  assert.equal(dialogs.settleLosses(), 1)
  assert.deepEqual(dialog.state(), { accepted: 0, dismissed: 1 })
})

test('a lost settle never poisons the capture: later dialogs still settle and record', async () => {
  const dialogs = createDialogCapture()
  dialogs.setAction('dismiss')
  dialogs.onDialog(createMockDialog('Отключить участника?', { dismissed: 'Route is already handled!' }))
  await tick()
  dialogs.setAction('accept')
  const next = createMockDialog('Отключить участника другого?')
  dialogs.onDialog(next)
  await tick()
  assert.deepEqual(dialogs.messages, ['Отключить участника?', 'Отключить участника другого?'])
  assert.deepEqual(next.state(), { accepted: 1, dismissed: 0 })
  assert.equal(dialogs.settleLosses(), 1)
})