import { expect, test } from '@playwright/test'
import { openProfile, routeKick, setOwnerInVoice, setupKickTest, type KickTestContext } from './member_popover_kick_support'

let context: KickTestContext

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 3440, height: 1235 })
  context = await setupKickTest(page)
  await page.goto('/tests/member_popover/fixture.html')
})

test('a late kick result cannot touch a card closed and reopened in the meantime', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  await routeKick(page, context, async (route) => { await held; await route.fulfill({ status: 503, json: { error: { message: 'Голосовой сервис временно недоступен.' } } }) })
  await openProfile(page)
  await page.getByRole('button', { name: 'Отключить от голоса' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('member-popover')).toHaveCount(0)
  await openProfile(page, 'member')
  release()
  await page.waitForTimeout(300)
  await expect(page.getByRole('heading', { name: 'member', exact: true })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByText('Доступ участника к голосовому каналу отозван.')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Отключить от голоса' })).toBeVisible()
  expect(context.kickPosts()).toBe(1)
  expect(context.profileGets()).toBe(2)
})

test('losing voice eligibility retires the command and regains it only through a fresh confirmation', async ({ page }) => {
  await routeKick(page, context, (route) => route.fulfill({ status: 503, json: { error: { message: 'Голосовой сервис временно недоступен.' } } }))
  await openProfile(page)
  await page.getByRole('button', { name: 'Отключить от голоса' }).click()
  await expect(page.getByRole('button', { name: 'Повторить отключение' })).toBeVisible()
  await setOwnerInVoice(page, false)
  await expect(page.getByRole('button', { name: 'Повторить отключение' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Отключить от голоса' })).toHaveCount(0)
  await expect(page.getByRole('alert')).toContainText('Сервис временно не отвечает')
  await expect(page.getByRole('heading', { name: 'owner', exact: true })).toBeVisible()
  expect(context.kickPosts()).toBe(1)
  await setOwnerInVoice(page, true)
  await expect(page.getByRole('button', { name: 'Повторить отключение' })).toBeVisible()
  await page.getByRole('button', { name: 'Повторить отключение' }).click()
  expect(context.confirmations()).toHaveLength(2)
  expect(context.confirmations()[1]).toBe('Отключить участника от голосового канала?')
  expect(context.kickPosts()).toBe(2)
})