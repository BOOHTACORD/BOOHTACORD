// The native participant-menu kick boundary (issue #963 U09 B): the roster surface on the actual
// administrator session, driven through the one controlled request boundary that keeps the
// destructive mutation synthetic. Every captured POST is classified by the pure boundary helper;
// the server ACL, the shared menu, the #956 confirmation owner and the attempt fence stay real.
// Three native owners keep the run honest: the held-response lifecycle
// (participant_menu_hold.mjs) observes every capture settled before the route leaves, the dialog
// capture guards the confirmation settle, and the sanitized observations with their fail-closed
// verdict and evidence report (participant_menu_observation.mjs) gate every loss channel.
import assert from 'node:assert/strict'
import { expect } from '../client_lifecycle/request.mjs'
import { kickRequestTarget } from './participant_menu_boundary.mjs'
import { createDialogCapture } from './participant_menu_dialog.mjs'
import { createHoldLifecycle } from './participant_menu_hold.mjs'
import { createKickObservations, captureMenuSurface, captureFeedbackSurface, reportKickBoundaryEvidence, verdictKickBoundary } from './participant_menu_observation.mjs'
import { restoreKickStage } from './participant_menu_restore.mjs'

const KICK_ROUTE = '**/api/v1/admin/accounts/*/voice-kick'
const FAILURE_MESSAGE = 'Сервис временно не отвечает'

export async function rosterKickBoundary(a, receiver, names, directory) {
  const captured = []
  const dialogs = createDialogCapture()
  const hold = createHoldLifecycle()
  const obs = createKickObservations()
  a.on('dialog', dialogs.onDialog)
  await a.route(KICK_ROUTE, route => {
    captured.push(route.request().url())
    // The boundary never stubs a successful kick: every settled attempt is the same definite
    // rejection, so no synthetic success can ever be reported as a real destructive mutation.
    return hold.capture(() => route.fulfill({ status: 503, json: { error: { message: 'Голосовой сервис временно недоступен.' } } }))
  })
  const rail = a.getByTestId('members-panel')
  if (!(await rail.isVisible())) await a.getByRole('button', { name: 'Открыть участников', exact: true }).click()
  const trigger = name => rail.getByRole('button', { name: `Действия участника ${name}`, exact: true })
  const menu = a.getByTestId('participant-menu')
  const kick = a.getByRole('menuitem', { name: 'Отключить от голоса...' })
  const feedback = a.getByTestId('roster-kick-feedback')
  let primary = null, heldFeedback = null, memberReopen = null, secondTarget = null, removed = null
  try {
    // The existing confirmation owner gates the mutation: dismissing it changes nothing at all.
    dialogs.setAction('dismiss')
    await trigger(names.member).click()
    await expect(menu).toHaveAttribute('aria-label', `Действия с участником ${names.member}`)
    await expect(kick).toBeVisible()
    await kick.click()
    await expect(menu).toHaveCount(0)
    await expect.poll(() => dialogs.messages.length).toBe(1)
    assert.equal(dialogs.messages[0], `Отключить участника ${names.member} от голосового канала?`)
    assert.equal(captured.length, 0)
    await expect(feedback).toHaveCount(0)
    console.log('stage=roster-kick-confirm-dismissed')
    // A definite rejection (503) lands the honest failure feedback and the deliberate retry.
    hold.setPhase('reject'); dialogs.setAction('accept')
    await trigger(names.member).click()
    await kick.click()
    await expect.poll(() => captured.length).toBe(1)
    assert.equal(kickRequestTarget('POST', captured[0]), names.memberAccountId)
    await expect(feedback).toBeVisible()
    await expect(feedback.getByTestId('roster-kick-target')).toContainText(names.member)
    await expect(feedback).toContainText(FAILURE_MESSAGE)
    await expect(feedback.getByRole('button', { name: 'Повторить отключение' })).toBeVisible()
    await a.screenshot({ path: directory + '/participant-menu-controlled-kick-failure.png' })
    console.log('stage=roster-kick-reject-feedback')
    // A held attempt fences every other target: no second mutation entry anywhere in the room.
    hold.setPhase('hold')
    await trigger(names.member).click()
    await kick.click()
    await expect.poll(() => captured.length).toBe(2)
    // The held attempt's own feedback is observed scoped to the one captured target.
    heldFeedback = await captureFeedbackSurface(obs, 'command:kick-hold-dispatch', { feedback, expectedTarget: names.member })
    console.log('stage=roster-kick-held-captured')
    // First concrete pending action: the captured identity reopened while the attempt is still held.
    await trigger(names.member).click()
    memberReopen = await captureMenuSurface(obs, 'command:trigger-member-reopen', { menu, kick, expectedLabel: `Действия с участником ${names.member}` })
    await expect(menu.locator('.participant-menu-note')).toContainText('Отключаем участника…')
    await expect(kick).toHaveCount(0)
    await a.keyboard.press('Escape')
    // Second concrete pending action: the other participant's menu while the first is still held.
    await trigger(names.flow).click()
    secondTarget = await captureMenuSurface(obs, 'command:trigger-flow-open', { menu, kick, expectedLabel: `Действия с участником ${names.flow}` })
    await expect(kick).toHaveCount(0)
    await a.keyboard.press('Escape')
    assert.deepEqual(captured.map(url => kickRequestTarget('POST', url)), [names.memberAccountId, names.memberAccountId])
    console.log('stage=roster-kick-fence-verified')
    hold.release()
    await expect.poll(() => captured.length).toBe(2)
    // The held attempt settles as the same definite rejection before anything is reported: the
    // pending line clears and exactly the two captured posts remain — no duplicate, no success stub.
    await expect(feedback.getByTestId('roster-kick-pending')).toHaveCount(0)
    await expect(feedback.getByTestId('roster-kick-target')).toContainText(names.member)
    await expect(feedback).toContainText(FAILURE_MESSAGE)
    assert.deepEqual(captured.map(url => kickRequestTarget('POST', url)), [names.memberAccountId, names.memberAccountId])
    console.log('stage=roster-kick-held-settled')
    // The boundary never reached the server: the member keeps its live session; the roster holds member and flow.
    assert.equal(await receiver.evaluate(() => window.__qaPeers.some(peer => peer.connectionState === 'connected')), true)
    const voiceRows = a.locator('.members-voice-roster .member-card')
    await expect(voiceRows.filter({ hasText: names.member })).toHaveCount(1)
    await expect(voiceRows.filter({ hasText: names.flow })).toHaveCount(1)
    await a.screenshot({ path: directory + '/participant-menu-kick-fence.png' })
    await restoreKickStage(a, rail)
  } catch (error) {
    primary = error
  } finally {
    // Observe every held response before the route leaves — the hold lifecycle owns the ordering,
    // so a removal can never pre-settle the held POST — and report the evidence even on failure.
    hold.release()
    await hold.awaitSettlements()
    removed = 'removed'
    try { await a.unroute(KICK_ROUTE) } catch { removed = 'lost' }
    a.off('dialog', dialogs.onDialog)
    reportKickBoundaryEvidence({ hold, dialogs, removed, obs })
  }
  if (primary !== null) throw primary
  // The fail-closed verdict — held settle, route/dialog cleanup and every observation record —
  // and the sanitized evidence it returns are owned by participant_menu_observation.mjs.
  const observations = verdictKickBoundary({ hold, dialogs, removed, obs, heldFeedback, memberReopen, secondTarget })
  return { capturedKicks: captured.length, flowAccountIdUntargeted: !captured.some(url => kickRequestTarget('POST', url) === names.flowAccountId), observations }
}