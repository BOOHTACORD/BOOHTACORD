import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { api, channel, expect, openNavigation, status } from './request.mjs'
import { createMutationTracker } from './mutation_diagnostic.mjs'

export async function memberProfile(page, report, directory) {
  const trigger = page.locator('.members-guild-roster .member-card').filter({ hasText: 'qa_member' })
  await trigger.click()
  const profile = page.getByTestId('member-popover')
  await expect(profile.getByRole('heading', { name: 'qa_member', exact: true })).toBeVisible()
  await expect(profile.getByRole('button', { name: 'Отключить от голоса', exact: true })).toHaveCount(0)
  await page.screenshot({ path: directory + '/member-profile-text.png' })
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await trigger.click()
  await profile.getByRole('button', { name: 'Написать сообщение', exact: true }).click()
  await expect(page.locator('.direct-message-conversation')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'qa_member', exact: true })).toBeVisible()
  await expect(profile).toHaveCount(0)
  await openNavigation(page)
  await page.getByRole('button', { name: 'Каналы', exact: true }).click()
  await channel(page, 'Text')
  report.member_profile = { actual_member_api: true, keyboard_close_focus_return: true, contextual_dm_open: true, non_voice_admin_kick_hidden: true }
  console.log('stage=member-profile-text-dm-accepted')
}

// #962 gate helpers (pure, covered by member_profile.test.mjs): the no-mutation gate counts product
// API mutation methods (the OTel trace export is never a product mutation); the tracker separates
// only validated connection-only screen telemetry. The storage digest stays key-sorted.
export function isApiMutation(method, url) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return false
  let pathname
  try { pathname = new URL(url).pathname } catch { return false }
  return pathname.startsWith('/api/') && pathname !== '/api/v1/telemetry/traces'
}

export function volumeStorageDigest(pairs) {
  return createHash('sha256').update(JSON.stringify(Object.fromEntries([...pairs].sort((a, b) => (a[0] < b[0] ? -1 : 1))))).digest('hex')
}

const connectedPeers = (page) => page.evaluate(() => window.__qaPeers.some((peer) => peer.connectionState === 'connected'))

// #962 deliberate local gain flow on the real family: keyboard-selected 135, mute, reopen-restore, reset.
// Every step stays local to the acting account; assertions pin control state, rendered percent and the
// per-target persisted document through the real stack — no audio generation and no audibility claim.
async function localParticipantVolume({ page, otherPage, trigger, profile, other, own, directory, name }) {
  const slider = profile.getByRole('slider', { name: `Громкость участника ${other.display_name}` })
  const output = profile.locator('output')
  const muted = () => profile.getByRole('button', { name: 'Приглушить для меня' })
  const restored = () => profile.getByRole('button', { name: 'Вернуть звук' })
  const stored = (participant, lastNonZero) => expect.poll(() => page.evaluate(([key, self, target]) => {
    const raw = localStorage.getItem(key)
    if (raw === null) return null
    const doc = JSON.parse(raw)
    const volumes = doc.volumes ?? {}
    const value = volumes[target]
    return { version: doc.version, legacy: doc.legacy, entries: Object.keys(volumes).length, selfKeyed: Object.prototype.hasOwnProperty.call(volumes, self), projected: value ? { participant: value.participant, lastNonZero: value.lastNonZero, screen: value.screen } : null }
  }, [`voice-volume:v2:${own}`, own, other.account_id]), { timeout: 5000 }).toEqual({ version: 2, legacy: true, entries: 1, selfKeyed: false, projected: { participant, lastNonZero, screen: 100 } })
  const rail = page.getByTestId('members-panel'); if (!(await rail.isVisible())) await page.getByRole('button', { name: 'Открыть участников', exact: true }).click()
  await trigger.click(); await slider.focus()
  for (let step = 0; step < 35; step += 1) await slider.press('ArrowRight')
  await expect(slider).toHaveValue('135'); await expect(slider).toHaveAttribute('aria-valuetext', '135 процентов'); await expect(output).toHaveText('135%')
  await stored(135, 135)
  await page.screenshot({ path: `${directory}/member-profile-voice-${name}-135.png` })
  await muted().click()
  await expect(slider).toHaveValue('0'); await expect(output).toHaveText('0%'); await expect(muted()).toHaveCount(0); await expect(restored()).toBeVisible()
  await stored(0, 135)
  assert.equal(await connectedPeers(otherPage), true, 'local mute must not drop the other transport session')
  await page.screenshot({ path: `${directory}/member-profile-voice-${name}-muted.png` })
  await page.keyboard.press('Escape'); await expect(trigger).toBeFocused()
  await trigger.click()
  await expect(slider).toHaveValue('0'); await expect(restored()).toBeVisible()
  await restored().click()
  await expect(slider).toHaveValue('135'); await expect(output).toHaveText('135%'); await expect(restored()).toHaveCount(0); await expect(muted()).toBeVisible()
  await stored(135, 135)
  await page.screenshot({ path: `${directory}/member-profile-voice-${name}-restored.png` })
  await profile.getByRole('button', { name: 'Сбросить 100%' }).click()
  await expect(slider).toHaveValue('100'); await expect(output).toHaveText('100%')
  await stored(100, 100)
  await page.screenshot({ path: `${directory}/member-profile-voice-${name}-reset.png` })
  await page.keyboard.press('Escape')
  if (await page.locator('.drawer-scrim').isVisible()) await page.locator('.drawer-scrim').click({ position: { x: 4, y: 4 } })
}

export async function voiceMemberProfile(admin, member, input, report) {
  const adminProfile = await api(admin, '/me'), memberProfile = await api(member, '/me')
  const mutations = createMutationTracker([admin, member], isApiMutation)
  for (const [page, other, administrator] of [[admin, memberProfile.body, true], [member, adminProfile.body, false]]) {
    const otherPage = page === admin ? member : admin
    const otherKeys = () => otherPage.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('voice-volume:')).sort().map((key) => [key, localStorage.getItem(key)]))
    const otherBefore = volumeStorageDigest(await otherKeys()), capturesBefore = await page.evaluate(() => window.__qaCaptureRequests)
    const rail = page.getByTestId('members-panel')
    if (!(await rail.isVisible())) await page.getByRole('button', { name: 'Открыть участников', exact: true }).click()
    const trigger = rail.locator('.members-voice-roster .member-card').filter({ hasText: other.display_name })
    await trigger.click()
    const profile = page.getByTestId('member-popover')
    await expect(profile.getByRole('heading', { name: other.display_name, exact: true })).toBeVisible()
    const slider = profile.getByRole('slider')
    await slider.focus(); await slider.press('ArrowRight')
    await expect(slider).toHaveValue('101')
    await expect(profile.locator('output')).toHaveText('101%')
    await expect(profile.getByRole('button', { name: 'Отключить от голоса', exact: true })).toHaveCount(Number(administrator))
    if (!administrator) status(await api(page, `/admin/accounts/${other.account_id}/voice-kick`, 'POST'), 403)
    await page.screenshot({ path: input.directory + `/member-profile-voice-${administrator ? 'admin' : 'member'}.png` })
    await page.keyboard.press('Escape'); await expect(trigger).toBeFocused()
    // Restore mixer state; the modal drawer stays open and is dismissed after the local-volume sequence.
    await trigger.click(); await slider.focus(); await slider.press('ArrowLeft'); await expect(slider).toHaveValue('100')
    await page.keyboard.press('Escape')
    assert.equal(await page.evaluate(() => window.__qaPeers.some(p => p.connectionState === 'connected')), true)
    const mutationBefore = mutations.countOf(page)
    await localParticipantVolume({ page, otherPage, trigger, profile, other, own: (page === admin ? adminProfile : memberProfile).body.account_id, directory: input.directory, name: administrator ? 'admin' : 'member' })
    assert.equal(await connectedPeers(otherPage), true, 'both transport sessions retained independently')
    assert.equal(volumeStorageDigest(await otherKeys()), otherBefore, 'other account volume storage untouched')
    assert.equal(await page.evaluate(() => window.__qaCaptureRequests), capturesBefore, 'screen capture requests untouched')
    assert.equal(mutations.countOf(page), mutationBefore, `local volume flow added no API mutations; before=${mutationBefore} after=${mutations.countOf(page)} families=${JSON.stringify(mutations.summary(page, mutationBefore))} connection_telemetry_excluded=${mutations.telemetryOf(page)}`)
  }
  Object.assign(report.member_profile, { actual_sfu_participant_volume: true, admin_action_scoped_to_voice: true, member_kick_api_denied: true, same_transport_retained: true, local_participant_volume_135: true, local_participant_mute_restore_reset: true, local_participant_storage_scoped: true, local_participant_other_account_untouched: true, local_participant_screen_untouched: true, local_participant_sessions_independent: true, local_participant_no_api_mutations: true })
  console.log('stage=member-profile-voice-acl-accepted')
  console.log('stage=member-profile-voice-local-volume-accepted', `connection_telemetry_excluded=${JSON.stringify({ admin: mutations.telemetryOf(admin), member: mutations.telemetryOf(member) })}`)
}
