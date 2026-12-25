import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { changeSession, itemNamed, menu, percentOutput, roster, setRole, volumeEvents } from './roster_menu_support'
import { watchEvents } from './roster_watch_support'
import { openStripMenu, openViewerParticipants, setupViewerParticipantMenuTest, stripName } from './viewer_participant_menu_support'

const SHOTS = '../../../../.out/issue-963-packet-8-viewer/'
// The selected stream is qa-member:screen, so the watch hand-off is proven on the other account's
// screen — the very source the viewer has not selected yet, carried with the real media tags.
const WATCHED_OTHER = { id: 'qa-other:screen', video: 'VIDEO', audio: 'AUDIO' }

async function setMenuSlider(page: import('@playwright/test').Page, value: string): Promise<void> {
  await menu(page).getByRole('slider').evaluate((element, next) => { element.value = next; element.dispatchEvent(new Event('input', { bubbles: true })) }, value)
}

test.describe('viewer participant strip menu — commands through the shared owner', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('volume from the strip menu applies through the guarded owner and stays one percent everywhere', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    await openStripMenu(page, 'member')
    await expect(percentOutput(page)).toHaveText('100%')
    await setMenuSlider(page, '135')
    expect(await volumeEvents(page)).toEqual([{ action: 'set', accountId: 'qa-member', volume: 135, admitted: true }])
    expect((await roster(page)).find((row) => row.accountId === 'qa-member')?.volume).toBe(135)
    await expect(percentOutput(page)).toHaveText('135%')
    await page.keyboard.press('Escape')
    await stripName(page, 'member').click()
    await expect(page.getByTestId('member-popover').locator('output')).toHaveText('135%')
  })

  test('watch screen from the strip menu reaches the existing screen owner exactly once', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    await openStripMenu(page, 'other')
    await itemNamed(page, 'Смотреть экран').click()
    await expect(menu(page)).toHaveCount(0)
    expect(await watchEvents(page)).toEqual([WATCHED_OTHER])
  })

  test('a replaced session refuses the open strip menu before any owner runs', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    await openStripMenu(page, 'member')
    await changeSession(page, 'qa-member', 'qa-session-member-2')
    // The shared drift fence is session-bound for the session commands (the packet-1 model): a
    // replaced session must refuse the strip menu's volume before the U17 owner ever sees it.
    await setMenuSlider(page, '135')
    await expect(page.getByRole('alert')).toContainText('Подключение участника изменилось')
    expect(await volumeEvents(page)).toHaveLength(0)
    expect(await watchEvents(page)).toHaveLength(0)
  })

  test('the kick stays behind the administrator role and names the captured target', async ({ page }) => {
    const ctx = await setupViewerParticipantMenuTest(page)
    await setRole(page, 'MEMBER')
    await openViewerParticipants(page)
    await openStripMenu(page, 'member')
    await expect(itemNamed(page, 'Отключить от голоса...')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await setRole(page, 'ADMINISTRATOR')
    await openStripMenu(page, 'member')
    await itemNamed(page, 'Отключить от голоса...').click()
    expect(ctx.confirmations()).toEqual(['Отключить участника member от голосового канала?'])
    expect(ctx.kickPosts()).toBe(1)
    await expect(page.getByTestId('roster-kick-feedback')).toBeVisible()
    await expect(page.getByTestId('roster-kick-target')).toContainText('member')
  })

  test('the menu keeps its action groups reachable with scaled root text', async ({ page }) => {
    await setupViewerParticipantMenuTest(page, '?scale=200')
    await openViewerParticipants(page)
    await openStripMenu(page, 'member')
    await expect(menu(page)).toBeVisible()
    await expect(itemNamed(page, 'Открыть профиль')).toBeVisible()
    await expect(percentOutput(page)).toHaveText('100%')
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'viewer-text-200.png', import.meta.url)) })
  })
})