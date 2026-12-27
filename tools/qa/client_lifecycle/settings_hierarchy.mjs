import assert from 'node:assert/strict'
import { api, expect, openNavigation } from './request.mjs'
import { clickFailureStage } from './click_diagnostic.mjs'
import { awaitDeviceRefreshIdle, deviceRefreshGateStage } from './device_refresh_gate.mjs'

// Owned disposable accounts and actual Go API. Never emits credentials or payloads.
export async function personalSettings(page, input, report) {
  const original = (await api(page, '/me')).body
  await openNavigation(page)
  await page.getByRole('button', { name: 'Открыть настройки профиля', exact: true }).click()
  console.log('stage=settings-profile-open')
  const name = page.getByRole('textbox', { name: 'Отображаемое имя', exact: true })
  const save = page.getByRole('button', { name: 'Сохранить профиль', exact: true })
  const cancel = page.getByRole('button', { name: 'Отменить', exact: true })
  await expect(save).toBeDisabled()
  console.log('stage=settings-profile-save-disabled')
  await name.fill('Synthetic discarded name')
  console.log('stage=settings-profile-draft-filled')
  try { await cancel.click() } catch (error) { console.log('stage=' + clickFailureStage(error)); throw error }
  console.log('stage=settings-profile-cancel-clicked')
  await expect(name).toHaveValue(original.display_name)
  console.log('stage=settings-profile-value-restored')
  assert.equal((await api(page, '/me')).body.display_name, original.display_name)
  console.log('stage=settings-profile-cancelled')
  await name.fill('Synthetic settings check'); await save.click()
  await expect(page.getByRole('status').filter({ hasText: 'Имя профиля сохранено.' })).toBeVisible()
  assert.equal((await api(page, '/me')).body.display_name, 'Synthetic settings check')
  console.log('stage=settings-profile-saved')
  await page.screenshot({ path: input.directory + '/settings-profile-saved.png' })
  await name.fill(original.display_name); await save.click()
  await expect(page.getByRole('status').filter({ hasText: 'Имя профиля сохранено.' })).toBeVisible()
  await expect(name).toHaveValue(original.display_name)
  assert.equal((await api(page, '/me')).body.display_name, original.display_name)
  console.log('stage=settings-profile-restored')
  await page.getByRole('tab', { name: 'Безопасность', exact: true }).click()
  await page.getByLabel('Новый пароль', { exact: true }).fill('SyntheticDiscardedOnly')
  await page.getByRole('button', { name: 'Отменить', exact: true }).click()
  await expect(page.getByLabel('Новый пароль', { exact: true })).toHaveValue('')
  await expect(page.getByRole('button', { name: 'Обновить пароль', exact: true })).toBeDisabled()
  console.log('stage=settings-security-cancelled')
  await page.screenshot({ path: input.directory + '/settings-security-cancelled.png' })
  await page.getByRole('tab', { name: 'Уведомления', exact: true }).click()
  await expect(page.getByText('Текст личных сообщений в уведомлениях не показывается.', { exact: true })).toBeVisible()
  console.log('stage=settings-notifications-visible')
  await page.screenshot({ path: input.directory + '/settings-notifications.png' })
  await page.getByRole('button', { name: 'Закрыть настройки', exact: true }).click()
  report.settings_hierarchy = { actual_profile_cancel_without_write: true, explicit_save_and_restore_confirmed_by_api: true,
    password_cancel_clears_draft: true, notification_privacy_visible: true }
  console.log('stage=settings-personal-api-accepted')
}

// The caller captures and verifies RTCPeerConnection identity before/after this navigation.
export async function liveAudioSettings(page, input, report) {
  await openNavigation(page)
  await page.getByRole('button', { name: 'Личные настройки', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Звук', exact: true }).click()
  const advanced = page.locator('.audio-advanced'), summary = advanced.locator(':scope > summary')
  await expect(advanced).not.toHaveAttribute('open', '')
  // The owner refresh pipeline legitimately holds the control busy while it runs and the shared
  // ActionButton hides the idle label, so synchronize on the rendered busy gate before the
  // unchanged idle-CTA check; a stuck pipeline fails here by name with bounded stage markers.
  try {
    await awaitDeviceRefreshIdle(page)
    await expect(page.getByRole('button', { name: 'Обновить устройства', exact: true })).toHaveCSS('opacity', '1')
  } catch (error) {
    console.log('stage=settings-live-audio-refresh-gate ' + await deviceRefreshGateStage(page).catch(() => 'markers=unavailable'))
    throw error
  }
  await page.screenshot({ path: input.directory + '/settings-audio-basic.png' })
  await summary.click()
  const echo = page.getByRole('switch', { name: /Подавление эха/ }), gain = page.getByRole('slider', { name: /Громкость микрофона/ })
  const echoValue = await echo.isChecked(), gainValue = await gain.inputValue()
  await summary.click(); await summary.click()
  assert.equal(await echo.isChecked(), echoValue)
  await expect(gain).toHaveValue(gainValue)
  await echo.scrollIntoViewIfNeeded()
  await expect(echo).toBeInViewport()
  await page.screenshot({ path: input.directory + '/settings-audio-advanced.png' })
  await page.getByRole('button', { name: 'Закрыть настройки аудио', exact: true }).click()
  Object.assign(report.settings_hierarchy, { advanced_keeps_control_values: true, actual_voice_settings_navigation: true, actual_advanced_controls_in_viewport: true })
  console.log('stage=settings-live-audio-accepted')
}
