import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { itemNamed, menu } from './roster_menu_support'
import { watchEvents } from './roster_watch_support'
import { cardMenuTrigger, cardName, cardOf, drawerOpen, openCardMenu, setupVoiceCardMenuTest } from './voice_card_menu_support'

const SHOTS = '../../../../.out/issue-963-packet-5-card/'

test.describe('voice participant card menu — opening entries and reachability', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('the left click on the card name opens the real profile even with the drawer closed', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    expect(await drawerOpen(page)).toBe(false)
    await cardName(page, 'member').click()
    expect(await drawerOpen(page)).toBe(true)
    await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'member', exact: true })).toBeVisible()
    await expect(page.getByTestId('member-popover')).toHaveCount(1)
    await expect(menu(page)).toHaveCount(0)
  })

  test('right click opens the card menu for the same target without opening the profile', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    await openCardMenu(page, 'member', 'contextmenu')
    expect(await drawerOpen(page)).toBe(true)
    await expect(menu(page)).toBeVisible()
    await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником member')
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'card-menu-open.png', import.meta.url)) })
  })

  test('Shift+F10 opens the menu for the focused card name and Escape returns focus to it', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    await openCardMenu(page, 'member', 'keyboard')
    await expect(menu(page)).toBeVisible()
    await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником member')
    await expect(itemNamed(page, 'Открыть профиль')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(cardName(page, 'member')).toBeFocused()
  })

  test('the ContextMenu key opens the menu for the focused card trigger and Escape returns to it', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    await cardMenuTrigger(page, 'member').focus()
    await page.keyboard.press('ContextMenu')
    await expect(menu(page)).toBeVisible()
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(cardMenuTrigger(page, 'member')).toBeFocused()
  })

  test('the trailing trigger opens the menu exactly once with no profile or watch side effect', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    await openCardMenu(page, 'member')
    await expect(menu(page)).toHaveCount(1)
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    expect(await watchEvents(page)).toHaveLength(0)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(cardMenuTrigger(page, 'member')).toBeFocused()
  })

  test('the self card offers no entry and the account-less card stays safe', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    await expect(page.getByTestId('participant-card-menu-trigger')).toHaveCount(1)
    await expect(page.locator('.voice-participant-self').getByRole('button', { name: /Профиль/ })).toHaveCount(0)
    await expect(cardName(page, 'гость')).toBeDisabled()
    await cardOf(page, 'гость').click({ button: 'right' })
    await expect(menu(page)).toHaveCount(0)
    await page.locator('.voice-participant-self').click({ button: 'right' })
    await expect(menu(page)).toHaveCount(0)
  })

  test('the trigger reveals on card hover for a precise pointer', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    const trigger = cardMenuTrigger(page, 'member')
    await expect(trigger).toHaveCSS('opacity', '0')
    await cardOf(page, 'member').hover()
    await expect(trigger).toHaveCSS('opacity', '1')
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'card-hover-trigger.png', import.meta.url)) })
  })
})

test.describe('voice participant card menu — touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('the trigger stays visible for touch, tap opens the menu and an outside tap closes it', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    const trigger = cardMenuTrigger(page, 'member')
    await expect(trigger).toBeVisible()
    await expect(trigger).toHaveCSS('opacity', '1')
    await trigger.tap()
    expect(await drawerOpen(page)).toBe(true)
    await expect(menu(page)).toBeVisible()
    await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником member')
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'card-touch-390.png', import.meta.url)) })
    await page.getByTestId('outside-control').tap()
    await expect(menu(page)).toHaveCount(0)
  })
})