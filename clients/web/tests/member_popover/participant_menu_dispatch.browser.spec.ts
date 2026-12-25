import { expect, test } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { clearMenuEvents, itemNamed, menu, menuEvents, mutateAuthorityAndClick, openMenu, percentOutput, setupMenuTest, type MenuTestContext } from './participant_menu_support'

let context: MenuTestContext

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  context = await setupMenuTest(page)
})

test('identity commands reach their owners with the verified captured target', async ({ page }) => {
  await openMenu(page)
  await itemNamed(page, 'Открыть профиль').click()
  await expect(menu(page)).toHaveCount(0)
  expect(await menuEvents(page)).toEqual([{ type: 'open-profile', detail: { accountID: 'qa-target', userID: 'qa-user-1', sessionID: 'qa-session-1', channelID: 'qa-voice-1' } }])
  await clearMenuEvents(page)
  await openMenu(page)
  await itemNamed(page, 'Написать сообщение').click()
  expect(await menuEvents(page)).toEqual([{ type: 'open-dm', detail: { userID: 'qa-user-1' } }])
  await clearMenuEvents(page)
  await openMenu(page)
  await itemNamed(page, 'Смотреть экран').click()
  expect(await menuEvents(page)).toEqual([{ type: 'watch-screen', detail: { sourceIDs: ['qa-stream-1'] } }])
})

test('volume commands reach the owner and move the single percent through the real U17 controls', async ({ page }) => {
  await openMenu(page)
  await page.getByRole('slider').focus()
  await page.keyboard.press('ArrowRight')
  await expect(percentOutput(page)).toHaveText('101%')
  await expect(menu(page)).toBeVisible()
  await page.getByRole('button', { name: 'Приглушить для меня' }).click()
  await expect(percentOutput(page)).toHaveText('0%')
  await page.getByRole('button', { name: 'Вернуть звук' }).click()
  await expect(percentOutput(page)).toHaveText('101%')
  await page.getByRole('button', { name: 'Сбросить 100%' }).click()
  await expect(percentOutput(page)).toHaveText('100%')
  expect((await menuEvents(page)).map((event) => event.type)).toEqual(['set-volume', 'set-volume', 'restore-volume', 'reset-volume'])
})

test('a target shift between opening and dispatch refuses the stale command with a scoped error', async ({ page }) => {
  await openMenu(page)
  await mutateAuthorityAndClick(page, 'target.accountID', 'qa-neighbor', 'open-profile')
  await expect(menu(page)).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('Участник изменился')
  expect(await menuEvents(page)).toHaveLength(0)
  await page.screenshot({ path: fileURLToPath(new URL('../../../../.out/issue-963-packet-2-menu/menu-refusal-alert.png', import.meta.url)) })
})

test('a role revocation between opening and dispatch refuses the kick before any confirmation', async ({ page }) => {
  await openMenu(page)
  await mutateAuthorityAndClick(page, 'actor.role', 'MEMBER', 'kick-voice')
  await expect(page.getByRole('alert')).toContainText('Полномочия изменились')
  expect(context.confirmations()).toHaveLength(0)
  expect(context.kickPosts()).toBe(0)
})

test('a session change between opening and dispatch refuses the session-bound command', async ({ page }) => {
  await openMenu(page)
  await mutateAuthorityAndClick(page, 'target.sessionID', 'qa-session-2', 'kick-voice')
  await expect(page.getByRole('alert')).toContainText('Подключение участника изменилось')
  expect(context.confirmations()).toHaveLength(0)
})

test('a replaced screen source between opening and dispatch refuses the watch command', async ({ page }) => {
  await openMenu(page)
  await mutateAuthorityAndClick(page, 'screens', [], 'watch-screen')
  await expect(page.getByRole('alert')).toContainText('Источник экрана изменился')
  expect(await menuEvents(page)).toHaveLength(0)
})

test('the kick confirmation is owned by the existing flow and Cancel changes nothing', async ({ page }) => {
  context.acceptConfirmation(false)
  await openMenu(page)
  await itemNamed(page, 'Отключить от голоса...').click()
  await expect(menu(page)).toHaveCount(0)
  expect(context.confirmations()).toEqual(['Отключить участника от голосового канала?'])
  expect(context.kickPosts()).toBe(0)
  await expect(page.getByTestId('kick-status')).toHaveCount(0)
})

test('a pending kick excludes duplicates, hides the entry while scoped pending and settles once', async ({ page }) => {
  context.holdNextKick()
  await openMenu(page)
  await itemNamed(page, 'Отключить от голоса...').click()
  await expect(page.getByTestId('kick-pending')).toBeVisible()
  await openMenu(page)
  await expect(itemNamed(page, 'Отключить от голоса...')).toHaveCount(0)
  await expect(menu(page).locator('.participant-menu-note')).toContainText('Отключаем участника…')
  await page.screenshot({ path: fileURLToPath(new URL('../../../../.out/issue-963-packet-2-menu/menu-pending.png', import.meta.url)) })
  context.releaseKick()
  await expect(page.getByTestId('kick-status')).toContainText('Доступ участника к голосовому каналу отозван.')
  await expect(page.getByTestId('kick-pending')).toHaveCount(0)
  expect(context.confirmations()).toHaveLength(1)
  expect(context.kickPosts()).toBe(1)
})

test('a repeated same-task activation dispatches the kick exactly once', async ({ page }) => {
  await openMenu(page)
  // The duplicate clicks race the dialog acceptance and the routed POST against the same task,
  // so the exactly-once outcome is only asserted after the request is provably routed and the
  // attempt has settled — the earlier synchronous compare could sample before the route turn.
  const routed = page.waitForResponse((response) => response.url().includes('/voice-kick'))
  await page.evaluate(() => {
    const kick = document.querySelector('[data-menu-action="kick-voice"]') as HTMLButtonElement | null
    kick?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    kick?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await routed
  await expect(page.getByTestId('kick-status')).toContainText('Доступ участника к голосовому каналу отозван.')
  expect(context.confirmations()).toHaveLength(1)
  expect(context.kickPosts()).toBe(1)
})