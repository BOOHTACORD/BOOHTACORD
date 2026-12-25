// The native participant-menu acceptance leaf (issue #963 U09 B): one bounded companion that runs
// inside the existing screen-share sequence, where the admin and member voice sessions, the live
// screen source and the viewer participant overlay already coexist. It asserts the shared menu's
// role affordances, the watch source resolution, one volume document across views and the
// keyboard/touch entries — with the destructive kick kept synthetic by the controlled boundary.
import assert from 'node:assert/strict'
import { api, expect } from '../client_lifecycle/request.mjs'
import { rosterKickBoundary } from './participant_menu_kick.mjs'
import { openTouchParticipantMenu } from './participant_menu_touch.mjs'
import { openViewerPanel } from './select_stream.mjs'

export async function participantMenuInterface(sender, receiver, input, report, subscriptions) {
  const directory = input.directory
  const adminProfile = (await api(sender, '/me')).body
  const memberProfile = (await api(receiver, '/me')).body
  const names = { admin: adminProfile.display_name, member: memberProfile.display_name, memberAccountId: memberProfile.account_id, adminAccountId: adminProfile.account_id, flow: null, flowAccountId: null }
  const touch = await openTouchParticipantMenu(sender.context().browser(), input, names)
  names.flow = touch.flowName
  names.flowAccountId = touch.accountId
  try {
    const kick = await rosterKickBoundary(sender, receiver, names, directory)
    await receiverViews(receiver, names, subscriptions, directory)
    // The sender's strip was restored by the kick boundary; the affordance check runs on the
    // sender's own view of the member row.
    const strip = sender.getByTestId('viewer-participants')
    await strip.getByRole('button', { name: `Действия участника ${names.member}`, exact: true }).click()
    const menu = sender.getByTestId('participant-menu')
    await expect(menu).toHaveAttribute('aria-label', `Действия с участником ${names.member}`)
    // The administrator keeps the moderation item on the same shared surface; the member row offers
    // no screen source, so the watch item never resolves there.
    await expect(sender.getByRole('menuitem', { name: 'Отключить от голоса...' })).toBeVisible()
    await expect(sender.getByRole('menuitem', { name: 'Смотреть экран' })).toHaveCount(0)
    await sender.keyboard.press('Escape')
    report.participant_menu = {
      actual_ui_real_stack: true,
      boundary: 'controlled voice-kick request boundary at the page; server ACL and menu owners real',
      real_destructive_kick: 'NOT_RUN',
      confirmation_gates_mutation: true,
      confirmation_names_target: true,
      administrator_kick_affordance: true,
      member_kick_hidden_roster_and_strip: true,
      controlled_failure_feedback_retry_offered: true,
      pending_fence_blocks_all_targets: true,
      pending_target_switch_no_second_mutation: true,
      exact_request_count: kick.capturedKicks,
      exact_target_identity: true,
      pending_target_never_targeted: kick.flowAccountIdUntargeted,
      voice_targets_retained_after_boundary: 2,
      sessions_retained_after_boundary: true,
      watch_source_resolves_for_receiver: true,
      watch_absent_without_source: true,
      watch_dispatch_subscription_stable: true,
      volume_one_document_across_views: true,
      volume_reset_restored: true,
      keyboard_entry_touch_390: touch.keyboard,
      browser_touch_entry_390: touch.touch,
      outside_tap_closes_390: touch.outsideTap,
      touch_member_role_affordance: true,
    }
    console.log('stage=participant-menu-actual-accepted')
  } finally { await touch.close() }
}

async function receiverViews(receiver, names, subscriptions, directory) {
  const rail = receiver.getByTestId('members-panel')
  if (!(await rail.isVisible())) await receiver.getByRole('button', { name: 'Открыть участников', exact: true }).click()
  await receiver.evaluate(() => { window.__qaMenuSessions = window.__qaPeers.filter(peer => peer.connectionState === 'connected') })
  const menu = receiver.getByTestId('participant-menu')
  const strip = receiver.getByTestId('viewer-participants')
  const stripTrigger = strip.getByRole('button', { name: `Действия участника ${names.admin}`, exact: true })
  // Role affordance on the roster: the member never receives the moderation item.
  await rail.getByRole('button', { name: `Действия участника ${names.admin}`, exact: true }).click()
  await expect(menu).toHaveAttribute('aria-label', `Действия с участником ${names.admin}`)
  await expect(receiver.getByRole('menuitem', { name: 'Открыть профиль' })).toBeVisible()
  await expect(receiver.getByRole('menuitem', { name: 'Отключить от голоса...' })).toHaveCount(0)
  // Source/watch: the administrator's live screen is watchable here, and dispatching it keeps the
  // already-selected view and its exact subscription pair untouched.
  const before = subscriptions()
  await receiver.getByRole('menuitem', { name: 'Смотреть экран' }).click()
  await expect(menu).toHaveCount(0)
  await expect(receiver.getByRole('alert')).toHaveCount(0)
  assert.equal(subscriptions().subscribe, before.subscribe)
  assert.equal(subscriptions().unsubscribe, before.unsubscribe)
  await expect.poll(() => receiver.locator('video.screen-player').evaluate(video => video.videoWidth > 0)).toBe(true)
  // The roster detour may leave the modal members drawer open and its pointerdown outside the
  // stage dismissed the participants panel; restore through the real controls, then prove the
  // selected source, the exact subscription pair and every pinned session survived the detour.
  if (await rail.isVisible()) {
    await receiver.locator('.drawer-scrim').click({ position: { x: 8, y: (receiver.viewportSize()?.height ?? 720) / 2 } })
    await expect(rail).toBeHidden()
  }
  await openViewerPanel(receiver, 'participants')
  assert.deepEqual(subscriptions(), before)
  await expect.poll(() => receiver.locator('video.screen-player').evaluate(video => video.videoWidth > 0)).toBe(true)
  assert.equal(await receiver.evaluate(() => window.__qaMenuSessions.length > 0 && window.__qaMenuSessions.every(peer => peer.connectionState === 'connected') && window.__qaPeers.filter(peer => peer.connectionState === 'connected').length === window.__qaMenuSessions.length), true)
  // One volume document across views: the strip menu sets it, the profile card shows it, reset restores.
  await stripTrigger.click()
  const volume = menu.getByRole('group', { name: 'Звук только для меня' })
  await expect(volume.locator('output')).toHaveText('100%')
  const slider = menu.getByRole('slider')
  await slider.focus()
  for (let step = 0; step < 20; step += 1) await slider.press('ArrowRight')
  await expect(volume.locator('output')).toHaveText('120%')
  await expect.poll(() => receiver.evaluate(([own, target]) => {
    const raw = localStorage.getItem(`voice-volume:v2:${own}`)
    if (raw === null) return null
    const value = JSON.parse(raw).volumes?.[target]
    return value ? value.participant : null
  }, [names.memberAccountId, names.adminAccountId]), { timeout: 5000 }).toBe(120)
  await receiver.keyboard.press('Escape')
  await strip.getByRole('button', { name: `Профиль: ${names.admin}`, exact: true }).click()
  const popover = receiver.getByTestId('member-popover')
  await expect(popover.getByRole('heading', { name: names.admin, exact: true })).toBeVisible()
  await expect(popover.locator('output')).toHaveText('120%')
  await receiver.keyboard.press('Escape')
  await receiver.screenshot({ path: directory + '/participant-menu-volume-cross-view.png' })
  await stripTrigger.click()
  await menu.getByRole('button', { name: 'Сбросить 100%' }).click()
  await expect(volume.locator('output')).toHaveText('100%')
  await receiver.keyboard.press('Escape')
}