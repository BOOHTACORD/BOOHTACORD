import { expect, test, type Page } from '@playwright/test'
import { changeSession, openProfile, routeKick, setVoiceChannel, setupKickTest, type KickTestContext } from './member_popover_kick_support'

let context: KickTestContext

const PRIMARY = 'Отключить от голоса'
const CHECK = 'Проверить состояние'
const RETRY = 'Повторить отключение'

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 3440, height: 1235 })
  context = await setupKickTest(page)
  await page.goto('/tests/member_popover/fixture.html')
})

// Exercises every activation path that reaches the primary command: a forced real mouse click,
// keyboard Enter after a focus attempt, and a synthetic click event dispatched on the element.
async function attemptPrimary(page: Page): Promise<void> {
  const kick = page.getByRole('button', { name: PRIMARY })
  await kick.click({ force: true, timeout: 3000 }).catch(() => {})
  await kick.focus().catch(() => {})
  await page.keyboard.press('Enter')
  const handle = await kick.elementHandle()
  await page.evaluate((element) => { element?.dispatchEvent(new MouseEvent('click', { bubbles: true })) }, handle)
  await page.waitForTimeout(250)
}

test('the primary command stays inert behind a 409 until present proof enables a deliberate retry', async ({ page }) => {
  await routeKick(page, context, (route) => route.fulfill({ status: 409, json: { error: { message: 'Состояние изменилось.' } } }))
  await openProfile(page)
  await page.getByRole('button', { name: PRIMARY }).click()
  await expect(page.getByRole('alert')).toContainText('Данные изменились')
  await expect(page.getByRole('button', { name: PRIMARY })).toBeDisabled()
  await attemptPrimary(page)
  expect(context.kickPosts()).toBe(1)
  expect(context.confirmations()).toHaveLength(1)
  await expect(page.getByRole('alert')).toContainText('Данные изменились')
  await page.getByRole('button', { name: CHECK }).click()
  await expect(page.getByText('Участник по-прежнему в голосовом канале.')).toBeVisible()
  await page.getByRole('button', { name: RETRY }).click()
  expect(context.confirmations()).toHaveLength(2)
  expect(context.kickPosts()).toBe(2)
})

test('the primary stays inert while a state check is in flight', async ({ page }) => {
  await routeKick(page, context, (route) => route.fulfill({ status: 409, json: { error: { message: 'Состояние изменилось.' } } }))
  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  await page.route('**/voice/participants', async (route) => {
    await held
    await route.fulfill({ json: { channels: [{ channel_id: 'qa-voice', participants: [{ account_id: 'qa-owner', display_name: 'owner', microphone_muted: false, screen_sharing: false }] }] } })
  })
  await openProfile(page)
  await page.getByRole('button', { name: PRIMARY }).click()
  await expect(page.getByRole('alert')).toContainText('Данные изменились')
  await page.getByRole('button', { name: CHECK }).click()
  await expect(page.getByRole('button', { name: CHECK })).toBeDisabled()
  await attemptPrimary(page)
  expect(context.kickPosts()).toBe(1)
  expect(context.confirmations()).toHaveLength(1)
  release()
  await expect(page.getByText('Участник по-прежнему в голосовом канале.')).toBeVisible()
})

test('an absent target keeps the primary inert and reports the roster truthfully', async ({ page }) => {
  await routeKick(page, context, (route) => route.abort('failed'))
  context.rosterTargetPresent(false)
  await openProfile(page)
  await page.getByRole('button', { name: PRIMARY }).click()
  await expect(page.getByRole('alert')).toContainText('Не удалось подтвердить результат действия')
  await page.getByRole('button', { name: CHECK }).click()
  await expect(page.getByText('Участник не найден в текущем голосовом канале.')).toBeVisible()
  await expect(page.getByRole('button', { name: RETRY })).toHaveCount(0)
  await expect(page.getByRole('button', { name: PRIMARY })).toBeDisabled()
  await attemptPrimary(page)
  expect(context.kickPosts()).toBe(1)
  expect(context.confirmations()).toHaveLength(1)
})

test('a room the snapshot did not return is unavailable, never proof of absence', async ({ page }) => {
  await routeKick(page, context, (route) => route.abort('failed'))
  context.rosterRoomMissing()
  await openProfile(page)
  await page.getByRole('button', { name: PRIMARY }).click()
  await expect(page.getByRole('alert')).toContainText('Не удалось подтвердить результат действия')
  await page.getByRole('button', { name: CHECK }).click()
  await expect(page.getByText('Не удалось проверить состояние голосового канала.')).toBeVisible()
  await expect(page.getByText('Участник не найден в текущем голосовом канале.')).toHaveCount(0)
  await expect(page.getByRole('button', { name: RETRY })).toHaveCount(0)
  await expect(page.getByRole('button', { name: PRIMARY })).toBeDisabled()
  await expect(page.getByRole('button', { name: CHECK })).toBeVisible()
  await attemptPrimary(page)
  expect(context.kickPosts()).toBe(1)
  expect(context.confirmations()).toHaveLength(1)
})

test('an unconfirmed outcome keeps the primary inert until a check resolves it', async ({ page }) => {
  await routeKick(page, context, (route) => route.abort('failed'))
  await openProfile(page)
  await page.getByRole('button', { name: PRIMARY }).click()
  await expect(page.getByRole('alert')).toContainText('Не удалось подтвердить результат действия')
  await expect(page.getByRole('button', { name: PRIMARY })).toBeDisabled()
  await attemptPrimary(page)
  expect(context.kickPosts()).toBe(1)
  expect(context.confirmations()).toHaveLength(1)
  expect(context.rosterGets()).toBe(0)
})

test('an unavailable check keeps the primary inert but the command re-checkable', async ({ page }) => {
  await routeKick(page, context, (route) => route.abort('failed'))
  context.rosterUnavailable()
  await openProfile(page)
  await page.getByRole('button', { name: PRIMARY }).click()
  await expect(page.getByRole('alert')).toContainText('Не удалось подтвердить результат действия')
  await page.getByRole('button', { name: CHECK }).click()
  await expect(page.getByText('Не удалось проверить состояние голосового канала.')).toBeVisible()
  await expect(page.getByRole('button', { name: PRIMARY })).toBeDisabled()
  await expect(page.getByRole('button', { name: CHECK })).toBeVisible()
  await attemptPrimary(page)
  expect(context.kickPosts()).toBe(1)
  expect(context.rosterGets()).toBe(1)
})

test('a changed participant session invalidates the present proof and blocks blind replay', async ({ page }) => {
  await routeKick(page, context, (route) => route.fulfill({ status: 409, json: { error: { message: 'Состояние изменилось.' } } }))
  await openProfile(page)
  await page.getByRole('button', { name: PRIMARY }).click()
  await expect(page.getByRole('alert')).toContainText('Данные изменились')
  await page.getByRole('button', { name: CHECK }).click()
  await expect(page.getByText('Участник по-прежнему в голосовом канале.')).toBeVisible()
  await expect(page.getByRole('button', { name: RETRY })).toBeVisible()
  await changeSession(page, 'qa-owner', 'qa-session-owner-2')
  await expect(page.getByRole('button', { name: RETRY })).toHaveCount(0)
  await expect(page.getByRole('button', { name: PRIMARY })).toBeDisabled()
  await attemptPrimary(page)
  expect(context.kickPosts()).toBe(1)
  expect(context.confirmations()).toHaveLength(1)
  await page.getByRole('button', { name: CHECK }).click()
  await expect(page.getByText('Участник по-прежнему в голосовом канале.')).toBeVisible()
  await page.getByRole('button', { name: RETRY }).click()
  expect(context.confirmations()).toHaveLength(2)
  expect(context.kickPosts()).toBe(2)
})

test('a missing participant session blocks the command until the identity returns', async ({ page }) => {
  await routeKick(page, context, (route) => route.fulfill({ status: 200, json: { revoked_leases: 1 } }))
  await openProfile(page)
  await changeSession(page, 'qa-owner', '')
  const kick = page.getByRole('button', { name: PRIMARY })
  await expect(kick).toBeDisabled()
  await attemptPrimary(page)
  expect(context.kickPosts()).toBe(0)
  expect(context.confirmations()).toHaveLength(0)
  await changeSession(page, 'qa-owner', 'qa-session-owner-9')
  await expect(kick).toBeEnabled()
  await kick.click()
  expect(context.confirmations()).toHaveLength(1)
  expect(context.kickPosts()).toBe(1)
  await expect(page.getByText('Доступ участника к голосовому каналу отозван.')).toBeVisible()
})

test('a missing voice channel blocks the command until the room is known', async ({ page }) => {
  await routeKick(page, context, (route) => route.fulfill({ status: 200, json: { revoked_leases: 1 } }))
  await openProfile(page)
  await setVoiceChannel(page, '')
  const kick = page.getByRole('button', { name: PRIMARY })
  await expect(kick).toBeDisabled()
  await attemptPrimary(page)
  expect(context.kickPosts()).toBe(0)
  expect(context.confirmations()).toHaveLength(0)
  await setVoiceChannel(page, 'qa-voice')
  await expect(kick).toBeEnabled()
  await kick.click()
  expect(context.confirmations()).toHaveLength(1)
  expect(context.kickPosts()).toBe(1)
  await expect(page.getByText('Доступ участника к голосовому каналу отозван.')).toBeVisible()
})