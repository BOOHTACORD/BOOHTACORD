import { expect, test } from '@playwright/test'
import { changeSession, controlNamed, itemNamed, menu, openRosterMenu, rosterFeedback, setRole, setupRosterMenuTest, warmMember } from './roster_menu_support'

// The in-flight kick attempt is scoped to the row it was dispatched from, never to the mutable
// menu selection: opening another participant's menu may not void, re-scope or replay it.
test.describe('voice roster participant menu — kick attempt scoping', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('a held kick survives opening another menu; its rejection and retry never cross targets', async ({ page }) => {
    const context = await setupRosterMenuTest(page)
    await warmMember(page, 'qa-member')
    await warmMember(page, 'qa-owner')
    context.holdNextKick()
    context.rejectNextKick()
    await openRosterMenu(page, 'member')
    await itemNamed(page, 'Отключить от голоса...').click()
    await expect(rosterFeedback(page).getByTestId('roster-kick-pending')).toBeVisible()
    // Opening the other participant's menu must not touch the in-flight attempt, and the pending
    // attempt still blocks a duplicate dispatch for every other target.
    await openRosterMenu(page, 'owner')
    await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником owner')
    await expect(itemNamed(page, 'Открыть профиль')).toBeVisible()
    await expect(menu(page).locator('.participant-menu-note')).toContainText('Отключаем участника…')
    expect(context.kickPosts()).toBe(1)
    // The rejection lands on the original target even though another menu is open.
    context.releaseKick()
    await expect(rosterFeedback(page).locator('.roster-kick-failure')).toContainText('Сервис временно не отвечает')
    expect(context.kickPosts()).toBe(1)
    // The retry belongs to the original verified target only: one confirmation, one POST, right account.
    await page.keyboard.press('Escape')
    await controlNamed(page, 'Повторить отключение').click()
    await expect(rosterFeedback(page).getByTestId('roster-kick-status')).toHaveText('Доступ участника к голосовому каналу отозван.')
    expect(context.confirmations()).toHaveLength(2)
    expect(context.kickPosts()).toBe(2)
    expect(context.kickRequests().every((url) => url.includes('/admin/accounts/qa-member/voice-kick'))).toBe(true)
  })

  test('role revocation during a held kick leaves the attempt scoped to its own target', async ({ page }) => {
    const context = await setupRosterMenuTest(page)
    await warmMember(page, 'qa-member')
    await warmMember(page, 'qa-owner')
    context.holdNextKick()
    await openRosterMenu(page, 'member')
    await itemNamed(page, 'Отключить от голоса...').click()
    await expect(rosterFeedback(page).getByTestId('roster-kick-pending')).toBeVisible()
    await openRosterMenu(page, 'owner')
    await setRole(page, 'MEMBER')
    // The attempt is scoped to its target row, not to the menu selection or the live actor role.
    await expect(rosterFeedback(page).getByTestId('roster-kick-pending')).toBeVisible()
    context.releaseKick()
    await expect(rosterFeedback(page).getByTestId('roster-kick-status')).toHaveText('Доступ участника к голосовому каналу отозван.')
    expect(context.kickPosts()).toBe(1)
    // With the role revoked, every reopened menu keeps the kick command withdrawn.
    await page.keyboard.press('Escape')
    await openRosterMenu(page, 'member')
    await expect(itemNamed(page, 'Отключить от голоса...')).toHaveCount(0)
    await expect(itemNamed(page, 'Открыть профиль')).toBeVisible()
  })

  test('a session replacement voids the late result; a fresh dispatch rebinds to the live session', async ({ page }) => {
    const context = await setupRosterMenuTest(page)
    await warmMember(page, 'qa-member')
    await warmMember(page, 'qa-owner')
    context.holdNextKick()
    await openRosterMenu(page, 'member')
    await itemNamed(page, 'Отключить от голоса...').click()
    await expect(rosterFeedback(page).getByTestId('roster-kick-pending')).toBeVisible()
    await openRosterMenu(page, 'owner')
    await changeSession(page, 'qa-member', 'qa-session-9')
    context.releaseKick()
    // The replaced session voids the attempt: no late result may land on the new session.
    await expect(rosterFeedback(page)).toHaveCount(0)
    await page.keyboard.press('Escape')
    await openRosterMenu(page, 'member')
    await itemNamed(page, 'Отключить от голоса...').click()
    await expect(rosterFeedback(page).getByTestId('roster-kick-status')).toHaveText('Доступ участника к голосовому каналу отозван.')
    expect(context.kickPosts()).toBe(2)
    expect(context.kickRequests().every((url) => url.includes('/admin/accounts/qa-member/voice-kick'))).toBe(true)
    expect(context.confirmations()).toHaveLength(2)
  })
})