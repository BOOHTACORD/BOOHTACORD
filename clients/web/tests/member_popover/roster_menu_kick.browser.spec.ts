import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { itemNamed, menu, openRosterMenu, removeParticipant, rosterFeedback, rowButton, setupRosterMenuTest, volumeEvents, warmMember } from './roster_menu_support'

const SHOTS = '../../../../.out/issue-963-packet-3-voice-roster/'

test.describe('voice roster participant menu — kick command lifecycle', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('a held kick deduplicates, notes the scoped pending state and keeps unrelated commands usable', async ({ page }) => {
    const context = await setupRosterMenuTest(page)
    await warmMember(page, 'qa-member')
    context.holdNextKick()
    await openRosterMenu(page, 'member')
    await itemNamed(page, 'Отключить от голоса...').click()
    await expect(rosterFeedback(page).getByTestId('roster-kick-pending')).toBeVisible()
    expect(context.confirmations()).toEqual(['Отключить участника member от голосового канала?'])
    await openRosterMenu(page, 'member')
    await expect(itemNamed(page, 'Отключить от голоса...')).toHaveCount(0)
    await expect(menu(page).locator('.participant-menu-note')).toContainText('Отключаем участника…')
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'roster-kick-pending.png', import.meta.url)) })
    await itemNamed(page, 'Открыть профиль').click()
    await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
    context.releaseKick()
    await expect(rosterFeedback(page).getByTestId('roster-kick-status')).toHaveText('Доступ участника к голосовому каналу отозван.')
    expect(context.kickPosts()).toBe(1)
    expect(context.confirmations()).toHaveLength(1)
  })

  test('the kick confirmation is owned by the existing flow and Cancel changes nothing', async ({ page }) => {
    const context = await setupRosterMenuTest(page)
    await warmMember(page, 'qa-member')
    context.acceptConfirmation(false)
    await openRosterMenu(page, 'member')
    await itemNamed(page, 'Отключить от голоса...').click()
    await expect(menu(page)).toHaveCount(0)
    expect(context.confirmations()).toEqual(['Отключить участника member от голосового канала?'])
    expect(context.kickPosts()).toBe(0)
    await expect(rosterFeedback(page)).toHaveCount(0)
  })

  test('a target removed between opening and dispatch refuses the stale command for every group', async ({ page }) => {
    const context = await setupRosterMenuTest(page)
    await openRosterMenu(page, 'member')
    await page.evaluate(() => {
      ;(window as unknown as { __qaRemoveParticipant?: (accountId: string) => void }).__qaRemoveParticipant?.('qa-member')
      ;(document.querySelector('[data-menu-action="kick-voice"]') as HTMLButtonElement | null)?.click()
    })
    // The departed target voids every captured command at dispatch, and the surface that offered
    // them closes instead of keeping dead controls: no confirmation, POST or local volume escapes.
    expect(context.confirmations()).toHaveLength(0)
    expect(context.kickPosts()).toBe(0)
    await expect(volumeEvents(page)).resolves.toEqual([])
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    await removeParticipant(page, 'qa-owner')
    await expect(rowButton(page, 'owner')).toHaveCount(0)
  })

  test('a session change refuses the session-bound kick but keeps the valid identity command', async ({ page }) => {
    const context = await setupRosterMenuTest(page)
    await warmMember(page, 'qa-member')
    await openRosterMenu(page, 'member')
    await page.evaluate(() => {
      ;(window as unknown as { __qaChangeSession?: (accountId: string, sessionId: string) => void }).__qaChangeSession?.('qa-member', 'qa-session-9')
      ;(document.querySelector('[data-menu-action="kick-voice"]') as HTMLButtonElement | null)?.click()
    })
    await expect(page.getByRole('alert')).toContainText('Подключение участника изменилось')
    expect(context.confirmations()).toHaveLength(0)
    expect(context.kickPosts()).toBe(0)
    await itemNamed(page, 'Открыть профиль').click()
    await expect(page.getByRole('heading', { name: 'member', exact: true })).toBeVisible()
  })
})