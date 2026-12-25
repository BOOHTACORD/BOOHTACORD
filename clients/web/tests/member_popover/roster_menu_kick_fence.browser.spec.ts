import { expect, test } from '@playwright/test'
import { changeSession, controlNamed, itemNamed, menu, openRosterMenu, rosterFeedback, rosterKickTarget, setupRosterMenuTest, switchChannel, warmMember } from './roster_menu_support'

// Issue #963 packet-3 follow-up: the roster feedback identifies the participant its attempt
// belongs to, and a dispatch, retry or recheck whose captured actor/role/room/target/session
// drifted never reaches the confirmation or the kick POST — not even through a replaced
// session. Each drift is applied synchronously inside the dispatch gap (no timing sleeps);
// the absence assertions anchor on the next rendered interaction.
test.describe('voice roster participant menu — kick identity fence', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('an actor change in the dispatch gap refuses the command; a fresh explicit reopen still kicks', async ({ page }) => {
    const context = await setupRosterMenuTest(page)
    await warmMember(page, 'qa-member')
    await openRosterMenu(page, 'member')
    await page.evaluate(() => {
      ;(document.querySelector('[data-menu-action="kick-voice"]') as HTMLButtonElement | null)?.click()
      ;(window as unknown as { __qaSetAccountID?: (value: string) => void }).__qaSetAccountID?.('qa-other')
    })
    await openRosterMenu(page, 'member')
    await expect(menu(page)).toBeVisible()
    expect(context.confirmations()).toHaveLength(0)
    expect(context.kickPosts()).toBe(0)
    await expect(rosterFeedback(page)).toHaveCount(0)
    await itemNamed(page, 'Отключить от голоса...').click()
    await expect(rosterFeedback(page).getByTestId('roster-kick-status')).toHaveText('Доступ участника к голосовому каналу отозван.')
    expect(context.confirmations()).toHaveLength(1)
    expect(context.kickPosts()).toBe(1)
    expect(context.kickRequests().every((url) => url.includes('/admin/accounts/qa-member/voice-kick'))).toBe(true)
  })

  test('a session replaced in the dispatch gap refuses the command instead of kicking the replacement', async ({ page }) => {
    const context = await setupRosterMenuTest(page)
    await warmMember(page, 'qa-member')
    await openRosterMenu(page, 'member')
    await page.evaluate(() => {
      ;(document.querySelector('[data-menu-action="kick-voice"]') as HTMLButtonElement | null)?.click()
      ;(window as unknown as { __qaChangeSession?: (accountId: string, sessionId: string) => void }).__qaChangeSession?.('qa-member', 'qa-session-9')
    })
    await openRosterMenu(page, 'member')
    await expect(menu(page)).toBeVisible()
    expect(context.confirmations()).toHaveLength(0)
    expect(context.kickPosts()).toBe(0)
    await expect(rosterFeedback(page)).toHaveCount(0)
  })

  test('a settled rejection voids when the session is replaced; a fresh reopen rebinds to the live session', async ({ page }) => {
    const context = await setupRosterMenuTest(page)
    await warmMember(page, 'qa-member')
    context.rejectNextKick()
    await openRosterMenu(page, 'member')
    await itemNamed(page, 'Отключить от голоса...').click()
    await expect(rosterFeedback(page).locator('.roster-kick-failure')).toContainText('Сервис временно не отвечает')
    await changeSession(page, 'qa-member', 'qa-session-9')
    // The replaced session voids the settled attempt: no retry stays bound to a session that no longer exists.
    await expect(rosterFeedback(page)).toHaveCount(0)
    expect(context.kickPosts()).toBe(1)
    expect(context.confirmations()).toHaveLength(1)
    await openRosterMenu(page, 'member')
    await itemNamed(page, 'Отключить от голоса...').click()
    await expect(rosterFeedback(page).getByTestId('roster-kick-status')).toHaveText('Доступ участника к голосовому каналу отозван.')
    expect(context.kickPosts()).toBe(2)
    expect(context.kickRequests().every((url) => url.includes('/admin/accounts/qa-member/voice-kick'))).toBe(true)
  })

  test('a settled rejection voids when the actor moves to another room', async ({ page }) => {
    const context = await setupRosterMenuTest(page)
    await warmMember(page, 'qa-member')
    context.rejectNextKick()
    await openRosterMenu(page, 'member')
    await itemNamed(page, 'Отключить от голоса...').click()
    await expect(rosterFeedback(page).locator('.roster-kick-failure')).toContainText('Сервис временно не отвечает')
    await switchChannel(page, 'qa-voice-2', 'Канал №2')
    await expect(rosterFeedback(page)).toHaveCount(0)
    expect(context.kickPosts()).toBe(1)
    expect(context.confirmations()).toHaveLength(1)
  })

  test('a held rejection keeps its feedback identified to its own participant while another menu is open', async ({ page }) => {
    const context = await setupRosterMenuTest(page)
    await warmMember(page, 'qa-member')
    await warmMember(page, 'qa-owner')
    context.holdNextKick()
    context.rejectNextKick()
    await openRosterMenu(page, 'member')
    await itemNamed(page, 'Отключить от голоса...').click()
    await expect(rosterFeedback(page).getByTestId('roster-kick-pending')).toContainText('member')
    await expect(rosterKickTarget(page)).toHaveText('Участник: member')
    await openRosterMenu(page, 'owner')
    await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником owner')
    context.releaseKick()
    await expect(rosterFeedback(page).locator('.roster-kick-failure')).toContainText('Сервис временно не отвечает')
    await expect(rosterKickTarget(page)).toHaveText('Участник: member')
    await page.keyboard.press('Escape')
    await controlNamed(page, 'Повторить отключение').click()
    await expect(rosterFeedback(page).getByTestId('roster-kick-status')).toHaveText('Доступ участника к голосовому каналу отозван.')
    expect(context.kickPosts()).toBe(2)
    expect(context.kickRequests().every((url) => url.includes('/admin/accounts/qa-member/voice-kick'))).toBe(true)
  })
})