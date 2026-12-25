import { expect, test } from '@playwright/test'
import { openProfile, routeKick, setupKickTest, type KickTestContext } from './member_popover_kick_support'

let context: KickTestContext

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 3440, height: 1235 })
  context = await setupKickTest(page)
  await page.goto('/tests/member_popover/fixture.html')
})

test('a 503 kick failure keeps identity, DM and volume and retries only the kick with a fresh confirmation', async ({ page }) => {
  await routeKick(page, context, (route) => route.fulfill({ status: 503, json: { error: { message: 'Голосовой сервис временно недоступен.' } } }))
  await openProfile(page)
  expect(context.profileGets()).toBe(1)
  await page.getByRole('button', { name: 'Отключить от голоса' }).click()
  const alert = page.getByRole('alert')
  await expect(alert).toHaveCount(1)
  await expect(alert).toContainText('Сервис временно не отвечает')
  await expect(page.getByRole('heading', { name: 'owner', exact: true })).toBeVisible()
  await expect(page.getByText('@owner')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Написать сообщение' })).toBeVisible()
  await expect(page.getByRole('slider')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Повторить отключение' })).toBeFocused()
  expect(context.kickPosts()).toBe(1)
  expect(context.profileGets()).toBe(1)
  await page.getByRole('button', { name: 'Повторить отключение' }).click()
  expect(context.confirmations()).toEqual(['Отключить участника от голосового канала?', 'Отключить участника от голосового канала?'])
  await expect(alert).toContainText('Сервис временно не отвечает')
  await expect(page.getByRole('button', { name: 'Повторить отключение' })).toBeFocused()
  expect(context.kickPosts()).toBe(2)
  expect(context.profileGets()).toBe(1)
})

test('a dismissed confirmation sends nothing and a failure is never replayed automatically', async ({ page }) => {
  await routeKick(page, context, (route) => route.fulfill({ status: 503, json: { error: { message: 'Голосовой сервис временно недоступен.' } } }))
  await openProfile(page)
  context.acceptConfirmations(false)
  await page.getByRole('button', { name: 'Отключить от голоса' }).click()
  expect(context.kickPosts()).toBe(0)
  expect(context.confirmations()).toHaveLength(1)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Отключить от голоса' })).toBeVisible()
  context.acceptConfirmations(true)
  await page.getByRole('button', { name: 'Отключить от голоса' }).click()
  await expect(page.getByRole('alert')).toContainText('Сервис временно не отвечает')
  expect(context.kickPosts()).toBe(1)
  await page.waitForTimeout(400)
  expect(context.kickPosts()).toBe(1)
  expect(context.profileGets()).toBe(1)
})

test('a held kick blocks duplicate keyboard activation and announces pending once', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  await routeKick(page, context, async (route) => { await held; await route.fulfill({ status: 200, json: { revoked_leases: 1 } }) })
  await openProfile(page)
  const kick = page.getByRole('button', { name: 'Отключить от голоса' })
  await kick.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(kick).toBeDisabled()
  await expect(kick).toHaveAttribute('aria-busy', 'true')
  await expect(page.getByText('Отключаем участника…')).toHaveCount(1)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.evaluate(() => {
    const button = [...document.querySelectorAll<HTMLButtonElement>('.member-popover-actions button')].find((node) => node.textContent?.includes('Отключить'))
    button?.click()
    button?.click()
  })
  expect(context.kickPosts()).toBe(1)
  release()
  await expect(page.getByText('Доступ участника к голосовому каналу отозван.')).toBeVisible()
  await expect(kick).toBeEnabled()
  await expect(page.getByText('Отключаем участника…')).toHaveCount(0)
  expect(context.confirmations()).toHaveLength(1)
  expect(context.profileGets()).toBe(1)
})

test('success reports exactly what the HTTP contract promises, no more', async ({ page }) => {
  let leases = 1
  await routeKick(page, context, (route) => route.fulfill({ status: 200, json: { revoked_leases: leases } }))
  await openProfile(page)
  await page.getByRole('button', { name: 'Отключить от голоса' }).click()
  await expect(page.getByText('Доступ участника к голосовому каналу отозван.')).toBeVisible()
  leases = 0
  await page.getByRole('button', { name: 'Отключить от голоса' }).click()
  await expect(page.getByText('Активный доступ участника к голосовому каналу не найден.')).toBeVisible()
  expect(context.kickPosts()).toBe(2)
})