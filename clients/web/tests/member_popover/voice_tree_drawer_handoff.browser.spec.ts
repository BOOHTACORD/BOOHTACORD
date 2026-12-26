import { fileURLToPath } from 'node:url'
import { type Page, expect, test } from '@playwright/test'
import { itemNamed, menu, removeParticipant } from './roster_menu_support'
import { cardMenuTrigger, cardName, originUsable, selectRoom, setupTreeDrawerTest, treeName, treeTrigger } from './voice_tree_drawer_probe'

const SHOTS = '../../../../.out/issue-963-packet-6-followup/'

// Review-gate leaf (issue #963 packet 6 follow-up), real drawer chain: card and tree surfaces hand
// the session back to the SAME usable origin; a discarded wide session leaves no lingering transfer.
async function openNav(page: Page): Promise<void> {
  await page.locator('.workspace-header-toggle--nav').click()
  await expect(page.getByTestId('nav-sidebar')).toHaveClass(/is-open/)
}

test.describe('card surface origins — touch 390', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('the card menu trigger stays the usable focus origin after Escape', async ({ page }) => {
    await setupTreeDrawerTest(page)
    await page.getByTestId('voice-nearby-toggle').click()
    await cardMenuTrigger(page, 'member').tap()
    await expect(menu(page)).toBeVisible()
    await expect(itemNamed(page, 'Открыть профиль')).toBeFocused()
    await expect(page.getByTestId('members-panel')).toHaveClass(/is-open/)
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'card-drawer-390-menu.png', import.meta.url)) })
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(cardMenuTrigger(page, 'member')).toBeFocused()
    await expect.poll(() => originUsable(page, cardMenuTrigger(page, 'member'))).toBe(true)
    await expect(page.getByTestId('members-panel')).not.toHaveClass(/is-open/)
    await expect(page.getByTestId('nav-sidebar')).not.toHaveClass(/is-open/)
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'card-drawer-390-restored.png', import.meta.url)) })
  })

  test('the card name entry stays the usable focus origin after Escape', async ({ page }) => {
    await setupTreeDrawerTest(page)
    await page.getByTestId('voice-nearby-toggle').click()
    await cardName(page, 'member').click()
    await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'card-drawer-390-profile.png', import.meta.url)) })
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    await expect(cardName(page, 'member')).toBeFocused()
    await expect.poll(() => originUsable(page, cardName(page, 'member'))).toBe(true)
    await expect(page.getByTestId('members-panel')).not.toHaveClass(/is-open/)
  })

  test('the menu-to-profile dispatch returns Escape to the card menu trigger', async ({ page }) => {
    await setupTreeDrawerTest(page)
    await page.getByTestId('voice-nearby-toggle').click()
    await cardMenuTrigger(page, 'member').tap()
    await expect(menu(page)).toBeVisible()
    await itemNamed(page, 'Открыть профиль').click()
    await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    await expect(cardMenuTrigger(page, 'member')).toBeFocused()
    await expect.poll(() => originUsable(page, cardMenuTrigger(page, 'member'))).toBe(true)
    await expect(page.getByTestId('members-panel')).not.toHaveClass(/is-open/)
  })
})

test.describe('hand-off session guards — touch 390', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('an outside tap then a drawer close never refocus the old origin', async ({ page }) => {
    await setupTreeDrawerTest(page)
    await openNav(page)
    await treeTrigger(page, 'member').tap()
    await expect(menu(page)).toBeVisible()
    await page.getByTestId('outside-control').tap()
    await expect(menu(page)).toHaveCount(0)
    await page.locator('.drawer-scrim').click({ position: { x: 10, y: 300 } })
    await expect(page.getByTestId('members-panel')).not.toHaveClass(/is-open/)
    await expect(page.getByTestId('nav-sidebar')).not.toHaveClass(/is-open/)
    // The focus owner restores the header toggle — never the remembered origin of the closed surface.
    await expect(page.locator('.workspace-header-toggle--members')).toBeFocused()
  })

  test('a departed profile origin never receives focus from the discarded hand-off', async ({ page }) => {
    await setupTreeDrawerTest(page)
    await openNav(page)
    await treeName(page, 'member').click()
    await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
    // The profile keeps its (now disconnected) anchor — the reachable dead-origin Escape path.
    await removeParticipant(page, 'qa-member')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    // No silent restore onto the dead origin; the session stays as the user left it, closable.
    await expect(page.getByTestId('members-panel')).toHaveClass(/is-open/)
    await page.locator('.drawer-scrim').click({ position: { x: 10, y: 300 } })
    await expect(page.getByTestId('members-panel')).not.toHaveClass(/is-open/)
  })
})

test.describe('discarded wide session — 1440 non-modal', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('Escape then unrelated drawer cycles leave no lingering focus transfer', async ({ page }) => {
    await setupTreeDrawerTest(page)
    // A text selection drops voice-stage-wide: at >=1280 the scrim never shows, modalDrawer stays null.
    await selectRoom(page, 'qa-text', 'TEXT')
    await treeTrigger(page, 'member').click()
    await expect(menu(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(treeTrigger(page, 'member')).toBeFocused()
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'wide-text-session.png', import.meta.url)) })
    const members = page.locator('.workspace-header-toggle--members')
    await members.click()
    await expect(page.getByTestId('members-panel')).toHaveClass(/is-open/)
    await members.click()
    await expect(page.getByTestId('members-panel')).not.toHaveClass(/is-open/)
    await page.setViewportSize({ width: 390, height: 844 })
    await openNav(page)
    // Focus belongs to the nav panel's own entry; a lingering watcher would yank it to the stale trigger.
    expect(await page.evaluate(() => {
      const active = document.activeElement
      return active instanceof Element && active.closest('#nav-sidebar') !== null && active.getAttribute('aria-label') !== 'Действия участника member'
    })).toBe(true)
  })
})