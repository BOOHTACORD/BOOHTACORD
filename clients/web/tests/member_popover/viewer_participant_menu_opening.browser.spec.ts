import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { itemNamed, menu } from './roster_menu_support'
import { drawerOpen } from './voice_card_menu_support'
import { openStripMenu, openViewerParticipants, setupViewerParticipantMenuTest, stripMenuTrigger, stripName, viewerStrip } from './viewer_participant_menu_support'

const SHOTS = '../../../../.out/issue-963-packet-8-viewer/'

test.describe('viewer participant strip menu — opening entries and reachability', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('the viewer entry presents the selected stream, the real roster avatars and the audience', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await expect(page.locator('.screen-stage-label')).toContainText('Экран member')
    await openViewerParticipants(page)
    const strip = viewerStrip(page)
    await expect(strip).toBeVisible()
    await expect(strip.locator('.voice-viewer-participant-summary')).toContainText('4 в комнате')
    await expect(strip.locator('.voice-viewer-watcher-count')).toContainText('Зрители · 1')
    await expect(stripName(page, 'member')).toBeVisible()
    const avatar = strip.locator('.voice-viewer-participant-avatar img[src*="qa-member/avatar"]')
    await expect(avatar).toHaveCount(1)
    await expect.poll(async () => avatar.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    await expect(strip.locator('.voice-viewer-watching-indicator')).toHaveCount(1)
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'viewer-entry.png', import.meta.url)) })
  })

  test('the left click on the strip name opens the real profile even with the drawer closed', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    expect(await drawerOpen(page)).toBe(false)
    await stripName(page, 'member').click()
    expect(await drawerOpen(page)).toBe(true)
    await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'member', exact: true })).toBeVisible()
    await expect(page.getByTestId('member-popover')).toHaveCount(1)
    await expect(menu(page)).toHaveCount(0)
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'viewer-profile-open.png', import.meta.url)) })
  })

  test('right click opens the strip menu for the same target without opening the profile', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    await openStripMenu(page, 'member', 'contextmenu')
    expect(await drawerOpen(page)).toBe(true)
    await expect(menu(page)).toBeVisible()
    await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником member')
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'viewer-menu-open.png', import.meta.url)) })
  })

  test('Shift+F10 opens the menu for the focused strip name and Escape returns focus to it', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    await openStripMenu(page, 'member', 'keyboard')
    await expect(menu(page)).toBeVisible()
    await expect(itemNamed(page, 'Открыть профиль')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(stripName(page, 'member')).toBeFocused()
  })

  test('the ContextMenu key opens the menu for the focused strip trigger and Escape returns to it', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    await stripMenuTrigger(page, 'member').focus()
    await page.keyboard.press('ContextMenu')
    await expect(menu(page)).toBeVisible()
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(stripMenuTrigger(page, 'member')).toBeFocused()
  })

  test('the trailing trigger opens the menu exactly once with no profile side effect', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    await openStripMenu(page, 'member')
    await expect(menu(page)).toHaveCount(1)
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(stripMenuTrigger(page, 'member')).toBeFocused()
  })

  test('the self row offers no entry and the account-less row stays safe', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    const strip = viewerStrip(page)
    await expect(strip.getByTestId('viewer-participant-menu-trigger')).toHaveCount(2)
    await expect(stripName(page, 'гость')).toBeDisabled()
    await strip.locator('.voice-viewer-participant', { hasText: 'гость' }).click({ button: 'right' })
    await expect(menu(page)).toHaveCount(0)
    await strip.locator('.voice-viewer-participant-you').locator('xpath=ancestor::li[1]').click({ button: 'right' })
    await expect(menu(page)).toHaveCount(0)
  })

  test('the trigger reveals on strip row hover for a precise pointer', async ({ page }) => {
    await setupViewerParticipantMenuTest(page)
    await openViewerParticipants(page)
    const trigger = stripMenuTrigger(page, 'member')
    await expect(trigger).toHaveCSS('opacity', '0')
    await viewerStrip(page).locator('.voice-viewer-participant', { hasText: 'member' }).hover()
    await expect(trigger).toHaveCSS('opacity', '1')
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'viewer-hover-trigger.png', import.meta.url)) })
  })
})