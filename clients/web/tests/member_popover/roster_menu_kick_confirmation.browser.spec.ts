import { expect, test } from '@playwright/test'
import { controlNamed, itemNamed, menu, openRosterMenu, rosterFeedback, setupRosterMenuTest, warmMember } from './roster_menu_support'

// Issue #963 packet-3 follow-up: the roster confirmation names the exactly captured target, so a
// kick dispatched from one participant's menu can never be confirmed or retried as another
// participant's — even when the selected menu belongs to that other participant. Each interleave
// is applied synchronously inside the dispatch gap, and every settled/absent anchor is the next
// rendered interaction (no timing sleeps), matching the established baseline pattern.
const NAMED_MEMBER = 'Отключить участника member от голосового канала?'
const NAMED_OWNER = 'Отключить участника owner от голосового канала?'

test.describe('voice roster participant menu — named kick confirmation', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('the confirmation names the kicked participant even while another menu is selected', async ({ page }) => {
    const context = await setupRosterMenuTest(page)
    await warmMember(page, 'qa-member')
    await warmMember(page, 'qa-owner')
    const routed = page.waitForResponse((response) => response.url().includes('/voice-kick'))
    await openRosterMenu(page, 'member')
    // The kick dispatch and the other participant's menu opening share one task: the confirmation
    // must still name the captured target (member), never the selected menu target (owner).
    await page.evaluate(() => {
      ;(document.querySelector('[data-menu-action="kick-voice"]') as HTMLButtonElement | null)?.click()
      ;(document.querySelector('button[aria-label="Действия участника owner"]') as HTMLButtonElement | null)?.click()
    })
    await routed
    await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником owner')
    await expect(rosterFeedback(page).getByTestId('roster-kick-status')).toHaveText('Доступ участника к голосовому каналу отозван.')
    expect(context.confirmations()).toEqual([NAMED_MEMBER])
    expect(context.kickPosts()).toBe(1)
    expect(context.kickRequests().every((url) => url.includes('/admin/accounts/qa-member/voice-kick'))).toBe(true)
  })

  test('denying the named confirmation preserves state and never kicks the selected participant', async ({ page }) => {
    const context = await setupRosterMenuTest(page)
    await warmMember(page, 'qa-member')
    await warmMember(page, 'qa-owner')
    context.acceptConfirmation(false)
    await openRosterMenu(page, 'member')
    await page.evaluate(() => {
      ;(document.querySelector('[data-menu-action="kick-voice"]') as HTMLButtonElement | null)?.click()
      ;(document.querySelector('button[aria-label="Действия участника owner"]') as HTMLButtonElement | null)?.click()
    })
    // The dismissal is handled before the renderer can process the next interaction, so the
    // profile open below anchors the settled state without a timing sleep.
    await itemNamed(page, 'Открыть профиль').click()
    await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
    expect(context.confirmations()).toEqual([NAMED_MEMBER])
    expect(context.kickPosts()).toBe(0)
    await expect(rosterFeedback(page)).toHaveCount(0)
    // The roster stays fully usable: the selected participant is kicked only through its own
    // explicit named confirmation, never as a side effect of the denied attempt.
    await page.keyboard.press('Escape')
    context.acceptConfirmation(true)
    await openRosterMenu(page, 'owner')
    await itemNamed(page, 'Отключить от голоса...').click()
    await expect(rosterFeedback(page).getByTestId('roster-kick-status')).toHaveText('Доступ участника к голосовому каналу отозван.')
    expect(context.confirmations()).toEqual([NAMED_MEMBER, NAMED_OWNER])
    expect(context.kickPosts()).toBe(1)
    expect(context.kickRequests().every((url) => url.includes('/admin/accounts/qa-owner/voice-kick'))).toBe(true)
  })

  test('the retry confirmation keeps the same named captured target', async ({ page }) => {
    const context = await setupRosterMenuTest(page)
    await warmMember(page, 'qa-member')
    context.rejectNextKick()
    await openRosterMenu(page, 'member')
    await itemNamed(page, 'Отключить от голоса...').click()
    await expect(rosterFeedback(page).locator('.roster-kick-failure')).toContainText('Сервис временно не отвечает')
    await controlNamed(page, 'Повторить отключение').click()
    await expect(rosterFeedback(page).getByTestId('roster-kick-status')).toHaveText('Доступ участника к голосовому каналу отозван.')
    expect(context.confirmations()).toEqual([NAMED_MEMBER, NAMED_MEMBER])
    expect(context.kickPosts()).toBe(2)
    expect(context.kickRequests().every((url) => url.includes('/admin/accounts/qa-member/voice-kick'))).toBe(true)
  })
})