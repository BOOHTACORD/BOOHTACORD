import assert from 'node:assert/strict'
import { api, expect, origin, status } from '../client_lifecycle/request.mjs'
import { healthy, bodyFocus, mediaControl } from '../push_to_talk/setup.mjs'
import { audio } from '../push_to_talk/observe.mjs'
import { backendRoster } from './outages.mjs'

const HOLD_MS = 120_000
const READBACK_TIMEOUT_MS = 60_000
const VOICE_KEY = 'v'

async function verifyPtt(sender, receiver, report, stage) {
  await bodyFocus(sender)
  await sender.keyboard.down(VOICE_KEY)
  try {
    await audio(sender, receiver, true, report, stage)
  } finally {
    await sender.keyboard.up(VOICE_KEY)
  }
}

export async function maintenance(h, input, report) {
  assert.equal(origin, 'https://localhost:4910')
  const { sender, receiver, room } = h
  const pages = [sender, receiver]
  const sessions = await Promise.all(pages.map(page => api(page, '/auth/session')))
  for (const session of sessions) status(session, 200)
  const ids = sessions.map(session => session.body.account_id)
  assert.ok(ids.every(id => typeof id === 'string' && id.length > 0) && ids[0] !== ids[1],
    'two independent authenticated accounts required')

  let admissionClosed = false
  let sfuStopped = false
  try {
    await verifyPtt(sender, receiver, report, 'maintenance-before')
    await mediaControl(input, '/maintenance-enable')
    admissionClosed = true
    for (const page of pages) {
      await expect(page.locator('.maintenance-banner').filter({ hasText: 'Идёт обновление' }))
        .toBeVisible({ timeout: READBACK_TIMEOUT_MS })
    }

    await mediaControl(input, '/stop-sfu')
    sfuStopped = true
    const started = performance.now()
    while (performance.now() - started < HOLD_MS) {
      await sender.waitForTimeout(Math.min(15_000, HOLD_MS - (performance.now() - started)))
    }
    const observedSeconds = (performance.now() - started) / 1000
    await mediaControl(input, '/start-sfu')
    sfuStopped = false

    const blocked = await api(receiver, '/voice/channels/' + encodeURIComponent(room) + '/leases',
      'POST', { transfer: false })
    status(blocked, 503)
    assert.equal(blocked.body?.error?.code, 'MAINTENANCE')

    await mediaControl(input, '/maintenance-disable')
    admissionClosed = false
    for (const page of pages) {
      await healthy(page)
      await expect.poll(() => backendRoster(page, room, ids), { timeout: READBACK_TIMEOUT_MS }).toBe(true)
      await expect(page.locator('.maintenance-banner')).toHaveCount(0, { timeout: READBACK_TIMEOUT_MS })
      await expect(page.getByTestId('connection-status')).toHaveCount(0, { timeout: READBACK_TIMEOUT_MS })
      await expect(page.getByTestId('voice-participants').getByTestId('participant-card')).toHaveCount(2)
      await expect(page.getByTestId('voice-dock').locator('.voice-dock-subtitle')).toContainText('PTT Voice')
    }
    await verifyPtt(sender, receiver, report, 'maintenance-restored')
    await sender.screenshot({path:input.directory+'/maintenance-restored.png'})
    report.push({
      name: 'maintenance-503', admissionStatus: 503, admissionCode: 'MAINTENANCE',
      original_room: true, exact_roster: true, participant_count: 2, fresh_workspace: true,
      observed_seconds: observedSeconds,
    })
  } finally {
    try {
      if (sfuStopped) await mediaControl(input, '/start-sfu')
    } finally {
      if (admissionClosed) await mediaControl(input, '/maintenance-disable')
    }
  }
}
