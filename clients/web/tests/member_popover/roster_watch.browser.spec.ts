import { expect, test } from '@playwright/test'
import { itemNamed, menu, openRosterMenu, setRole } from './roster_menu_support'
import { setCards, setViewPanel, setupRosterWatchTest, viewPanel, watchEvents } from './roster_watch_support'

// The watch command through the existing screen owner (issue #963 U09 B packet 4): the exactly-once
// hand-off with the viewer media refs, the honest absence without a real source, the cross-view
// owner readiness, the entry equivalence under any role and the preserved participant-card preview.
// The world-drift refusals (replaced source, reused-id session, room and actor switches) live in
// roster_watch_drift.browser.spec.ts — split for the 120-line bound; every case and assertion is
// unchanged.
const LOCAL_CARD = { accountId: 'qa-self', hasAudio: false, id: 'qa-self:screen', isLocal: true, participantId: 'qa-self-session', participantName: 'Ваш экран' }
const WATCHED = { id: 'qa-member:screen', video: 'VIDEO', audio: 'AUDIO' }

test.describe('voice roster menu — watch screen through the existing screen owner', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('the menu watches the participant screen exactly once with the viewer media refs', async ({ page }) => {
    await setupRosterWatchTest(page)
    await openRosterMenu(page, 'member')
    await expect(itemNamed(page, 'Смотреть экран')).toBeVisible()
    await itemNamed(page, 'Смотреть экран').click()
    await expect(menu(page)).toHaveCount(0)
    expect(await watchEvents(page)).toEqual([WATCHED])
  })

  test('keeps the command honest without a real source and never offers the local preview', async ({ page }) => {
    await setupRosterWatchTest(page)
    await openRosterMenu(page, 'member')
    await expect(itemNamed(page, 'Смотреть экран')).toBeVisible()
    await page.keyboard.press('Escape')
    await setCards(page, [])
    await openRosterMenu(page, 'member')
    await expect(itemNamed(page, 'Смотреть экран')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await setCards(page, [LOCAL_CARD])
    await openRosterMenu(page, 'member')
    await expect(itemNamed(page, 'Смотреть экран')).toHaveCount(0)
  })

  test('offers no watch command while the active view owns no screen viewer owner', async ({ page }) => {
    // Issue #963 U09 B cross-view follow-up: the connection keeps its live cards while an open
    // panel view unmounts the pane's real viewer owner — the menu must offer nothing that could
    // only silently no-op, and the view must stay exactly where the user put it.
    await setupRosterWatchTest(page)
    await setViewPanel(page, 'admin')
    await openRosterMenu(page, 'member')
    await expect(itemNamed(page, 'Открыть профиль')).toBeVisible()
    await expect(itemNamed(page, 'Смотреть экран')).toHaveCount(0)
    expect(await watchEvents(page)).toHaveLength(0)
    expect(await viewPanel(page)).toBe('admin')
  })

  test('offers the watch command again through the real viewer once the view returns', async ({ page }) => {
    await setupRosterWatchTest(page)
    await setViewPanel(page, 'admin')
    await openRosterMenu(page, 'member')
    await expect(itemNamed(page, 'Смотреть экран')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await setViewPanel(page, 'none')
    await openRosterMenu(page, 'member')
    await expect(itemNamed(page, 'Смотреть экран')).toBeVisible()
    await itemNamed(page, 'Смотреть экран').click()
    expect(await watchEvents(page)).toEqual([WATCHED])
  })

  test('drops the open menu watch command the moment the owner leaves and dispatches nothing', async ({ page }) => {
    await setupRosterWatchTest(page)
    await openRosterMenu(page, 'member')
    await expect(itemNamed(page, 'Смотреть экран')).toBeVisible()
    await setViewPanel(page, 'admin')
    await expect(itemNamed(page, 'Смотреть экран')).toHaveCount(0)
    expect(await watchEvents(page)).toHaveLength(0)
    expect(await viewPanel(page)).toBe('admin')
  })

  test('keyboard and contextmenu entries reach the same single command under any role', async ({ page }) => {
    await setupRosterWatchTest(page)
    await openRosterMenu(page, 'member', 'keyboard')
    await itemNamed(page, 'Смотреть экран').click()
    expect(await watchEvents(page)).toHaveLength(1)
    await setRole(page, 'MEMBER')
    await openRosterMenu(page, 'member', 'contextmenu')
    await expect(itemNamed(page, 'Смотреть экран')).toBeVisible()
    await itemNamed(page, 'Смотреть экран').click()
    expect(await watchEvents(page)).toHaveLength(2)
  })

  test('preserves the existing participant-card screen preview and its select', async ({ page }) => {
    await setupRosterWatchTest(page)
    const trigger = page.getByTestId('voice-nearby-toggle')
    if (await trigger.isVisible()) await trigger.click()
    const preview = page.getByTestId('participant-screen-preview')
    await expect(preview).toBeVisible()
    await preview.click()
    expect(await watchEvents(page)).toEqual([WATCHED])
  })
})