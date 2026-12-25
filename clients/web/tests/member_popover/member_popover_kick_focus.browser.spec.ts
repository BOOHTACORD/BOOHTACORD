import { expect, test } from '@playwright/test'
import { openProfile, routeKick, setupKickTest, type KickTestContext } from './member_popover_kick_support'

let context: KickTestContext

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 3440, height: 1235 })
  context = await setupKickTest(page)
  await page.goto('/tests/member_popover/fixture.html')
})

test('a late failure never steals focus the user deliberately moved outside the card', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  await routeKick(page, context, async (route) => { await held; await route.fulfill({ status: 503, json: { error: { message: 'Голосовой сервис временно недоступен.' } } }) })
  await openProfile(page)
  const kick = page.getByRole('button', { name: 'Отключить от голоса' })
  await kick.focus()
  await page.keyboard.press('Enter')
  await expect(kick).toBeDisabled()
  await page.getByTestId('header-control').focus()
  release()
  await expect(page.getByRole('alert')).toContainText('Сервис временно не отвечает')
  await expect(page.getByRole('button', { name: 'Повторить отключение' })).toBeVisible()
  await expect(page.getByTestId('header-control')).toBeFocused()
  expect(context.kickPosts()).toBe(1)
  expect(context.profileGets()).toBe(1)
})

test('focus lost when the pending control is disabled is restored to the command control', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  await routeKick(page, context, async (route) => { await held; await route.fulfill({ status: 503, json: { error: { message: 'Голосовой сервис временно недоступен.' } } }) })
  await openProfile(page)
  const kick = page.getByRole('button', { name: 'Отключить от голоса' })
  await kick.focus()
  await page.keyboard.press('Enter')
  await expect(kick).toBeDisabled()
  release()
  await expect(page.getByRole('button', { name: 'Повторить отключение' })).toBeFocused()
  expect(context.kickPosts()).toBe(1)
})

test('after a state check the replacement retry control receives the restored focus', async ({ page }) => {
  await routeKick(page, context, (route) => route.abort('failed'))
  await openProfile(page)
  await page.getByRole('button', { name: 'Отключить от голоса' }).click()
  const check = page.getByRole('button', { name: 'Проверить состояние' })
  await expect(check).toBeFocused()
  await check.click()
  await expect(page.getByText('Участник по-прежнему в голосовом канале.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Повторить отключение' })).toBeFocused()
  expect(context.kickPosts()).toBe(1)
  expect(context.rosterGets()).toBe(1)
  expect(context.profileGets()).toBe(1)
})