import { expect, test, type Page } from '@playwright/test'
import { changeSession, openProfile, routeKick, setAccountID, setVoiceChannel, setupKickTest, type KickTestContext } from './member_popover_kick_support'

let context: KickTestContext

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 3440, height: 1235 })
  context = await setupKickTest(page)
  await page.goto('/tests/member_popover/fixture.html')
})

async function holdOneKickThenSucceed(page: Page): Promise<() => void> {
  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  let phase = 'held'
  await routeKick(page, context, async (route) => {
    if (phase === 'held') { await held; await route.fulfill({ status: 503, json: { error: { message: 'Голосовой сервис временно недоступен.' } } }); return }
    await route.fulfill({ status: 200, json: { revoked_leases: 1 } })
  })
  await openProfile(page)
  await page.getByRole('button', { name: 'Отключить от голоса' }).click()
  await expect(page.getByRole('button', { name: 'Отключить от голоса' })).toBeDisabled()
  return () => { phase = 'done'; release() }
}

test('an account change while the kick is held discards the late result; a fresh kick confirms again', async ({ page }) => {
  const finish = await holdOneKickThenSucceed(page)
  await setAccountID(page, 'qa-other')
  finish()
  await page.waitForTimeout(300)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByText('Доступ участника к голосовому каналу отозван.')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'owner', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Написать сообщение' })).toBeVisible()
  await expect(page.getByRole('slider')).toBeVisible()
  const kick = page.getByRole('button', { name: 'Отключить от голоса' })
  await expect(kick).toBeEnabled()
  expect(context.kickPosts()).toBe(1)
  expect(context.profileGets()).toBe(1)
  await kick.click()
  expect(context.confirmations()).toHaveLength(2)
  expect(context.kickPosts()).toBe(2)
  await expect(page.getByText('Доступ участника к голосовому каналу отозван.')).toBeVisible()
})

test('a missing account blocks the command even for an administrator until identity returns', async ({ page }) => {
  const finish = await holdOneKickThenSucceed(page)
  await setAccountID(page, undefined)
  finish()
  await page.waitForTimeout(300)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'owner', exact: true })).toBeVisible()
  const kick = page.getByRole('button', { name: 'Отключить от голоса' })
  await expect(kick).toBeDisabled()
  await kick.click({ force: true, timeout: 3000 }).catch(() => {})
  await page.keyboard.press('Enter')
  await page.waitForTimeout(250)
  expect(context.kickPosts()).toBe(1)
  expect(context.confirmations()).toHaveLength(1)
  await setAccountID(page, 'qa-self')
  await expect(kick).toBeEnabled()
  await kick.click()
  expect(context.confirmations()).toHaveLength(2)
  await expect(page.getByText('Доступ участника к голосовому каналу отозван.')).toBeVisible()
  expect(context.kickPosts()).toBe(2)
})

test('a voice-channel change with the same target discards the late result of the old room', async ({ page }) => {
  const finish = await holdOneKickThenSucceed(page)
  await setVoiceChannel(page, 'qa-voice-2')
  finish()
  await page.waitForTimeout(300)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'owner', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Отключить от голоса' })).toBeEnabled()
  expect(context.kickPosts()).toBe(1)
  expect(context.profileGets()).toBe(1)
  await page.getByRole('button', { name: 'Отключить от голоса' }).click()
  expect(context.confirmations()).toHaveLength(2)
  await expect(page.getByText('Доступ участника к голосовому каналу отозван.')).toBeVisible()
  expect(context.kickPosts()).toBe(2)
})

test('a same-target rejoin with a new session requires a fresh confirmation for the new attempt', async ({ page }) => {
  const finish = await holdOneKickThenSucceed(page)
  await changeSession(page, 'qa-owner', 'qa-session-owner-2')
  finish()
  await page.waitForTimeout(300)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'owner', exact: true })).toBeVisible()
  expect(context.kickPosts()).toBe(1)
  expect(context.profileGets()).toBe(1)
  await page.getByRole('button', { name: 'Отключить от голоса' }).click()
  expect(context.confirmations()).toHaveLength(2)
  expect(context.confirmations()[1]).toBe('Отключить участника от голосового канала?')
  await expect(page.getByText('Доступ участника к голосовому каналу отозван.')).toBeVisible()
  expect(context.kickPosts()).toBe(2)
})

test('an account change retires the previous actor\'s settled failure and its retry with it', async ({ page }) => {
  await routeKick(page, context, (route) => route.fulfill({ status: 503, json: { error: { message: 'Голосовой сервис временно недоступен.' } } }))
  await openProfile(page)
  await page.getByRole('button', { name: 'Отключить от голоса' }).click()
  await expect(page.getByRole('alert')).toContainText('Сервис временно не отвечает')
  await expect(page.getByRole('button', { name: 'Повторить отключение' })).toBeVisible()
  await setAccountID(page, 'qa-other')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Повторить отключение' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Отключить от голоса' })).toBeVisible()
  expect(context.kickPosts()).toBe(1)
  expect(context.profileGets()).toBe(1)
  await page.getByRole('button', { name: 'Отключить от голоса' }).click()
  expect(context.confirmations()).toHaveLength(2)
  expect(context.kickPosts()).toBe(2)
})