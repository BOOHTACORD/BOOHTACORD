import { expect, test } from '@playwright/test'
import { itemNamed, menu, percentOutput, roster, setRole, volumeEvents } from './roster_menu_support'
import { replaceSessionReusingSource, setCards, watchEvents } from './roster_watch_support'
import { cardName, closeDrawer, openCardMenu, setupVoiceCardMenuTest } from './voice_card_menu_support'

const REMOTE_CARD = { accountId: 'qa-member', hasAudio: true, id: 'qa-member:screen', participantId: 'qa-session-member', participantName: 'member' }
const WATCHED = { id: 'qa-member:screen', video: 'VIDEO', audio: 'AUDIO' }

async function setMenuSlider(page: import('@playwright/test').Page, value: string): Promise<void> {
  await menu(page).getByRole('slider').evaluate((element, next) => { element.value = next; element.dispatchEvent(new Event('input', { bubbles: true })) }, value)
}

test.describe('voice participant card menu — commands through the shared owner', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('volume from the card menu applies through the guarded owner and stays one percent everywhere', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    await openCardMenu(page, 'member')
    await expect(percentOutput(page)).toHaveText('100%')
    await setMenuSlider(page, '135')
    expect(await volumeEvents(page)).toEqual([{ action: 'set', accountId: 'qa-member', volume: 135, admitted: true }])
    expect((await roster(page)).find((row) => row.accountId === 'qa-member')?.volume).toBe(135)
    await expect(percentOutput(page)).toHaveText('135%')
    await page.keyboard.press('Escape')
    await closeDrawer(page)
    await cardName(page, 'member').click()
    await expect(page.getByTestId('member-popover').locator('output')).toHaveText('135%')
  })

  test('watch screen from the card menu reaches the existing screen owner exactly once', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    await openCardMenu(page, 'member')
    await itemNamed(page, 'Смотреть экран').click()
    await expect(menu(page)).toHaveCount(0)
    expect(await watchEvents(page)).toEqual([WATCHED])
  })

  test('the card preview click still watches and never opens the menu or the profile', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    await page.getByTestId('participant-screen-preview').click()
    expect(await watchEvents(page)).toEqual([WATCHED])
    await expect(menu(page)).toHaveCount(0)
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
  })

  test('a replaced session refuses the open card menu before any owner runs', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    await openCardMenu(page, 'member')
    await replaceSessionReusingSource(page, 'qa-member', 'qa-session-member-2')
    // The shared drift fence is session-bound for the session commands (the packet-1 model): a
    // replaced session must refuse the card menu's volume before the U17 owner ever sees it.
    await setMenuSlider(page, '135')
    await expect(page.getByRole('alert')).toContainText('Подключение участника изменилось')
    expect(await volumeEvents(page)).toHaveLength(0)
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    expect(await watchEvents(page)).toHaveLength(0)
  })

  test('the kick stays behind the administrator role and names the captured target', async ({ page }) => {
    const ctx = await setupVoiceCardMenuTest(page)
    await setRole(page, 'MEMBER')
    await openCardMenu(page, 'member')
    await expect(itemNamed(page, 'Отключить от голоса...')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await closeDrawer(page)
    await setRole(page, 'ADMINISTRATOR')
    await openCardMenu(page, 'member')
    await itemNamed(page, 'Отключить от голоса...').click()
    expect(ctx.confirmations()).toEqual(['Отключить участника member от голосового канала?'])
    expect(ctx.kickPosts()).toBe(1)
    await expect(page.getByTestId('roster-kick-feedback')).toBeVisible()
    await expect(page.getByTestId('roster-kick-target')).toContainText('member')
  })

  test('watch availability follows the real source set without inventing a source', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    await openCardMenu(page, 'member')
    await expect(itemNamed(page, 'Смотреть экран')).toBeVisible()
    await page.keyboard.press('Escape')
    await closeDrawer(page)
    await setCards(page, [])
    await openCardMenu(page, 'member')
    await expect(itemNamed(page, 'Смотреть экран')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await closeDrawer(page)
    await setCards(page, [REMOTE_CARD])
    await openCardMenu(page, 'member')
    await expect(itemNamed(page, 'Смотреть экран')).toBeVisible()
  })
})