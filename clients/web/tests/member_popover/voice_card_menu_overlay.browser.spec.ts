import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { itemNamed, menu, percentOutput, volumeEvents } from './roster_menu_support'
import { cardMenuTrigger, cardName, cardOf, closeDrawer, drawerOpen, menuControls, menuHitViolations, setupVoiceCardMenuTest } from './voice_card_menu_support'

const SHOTS = '../../../../.out/issue-963-packet-5-overlay/'

// Overlay hit leaf (packet-5 review correction): the control's center, safe-edge points and a safe
// inner grid must all resolve to the control or its descendant — any other topmost element is an
// overlay stealing a hit from the open menu. The shared hit grid lives in the pure support module;
// every assertion of this leaf is unchanged.

test.describe('card menu overlay — touch 390', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('every control keeps its center and safe edges to itself', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    await cardMenuTrigger(page, 'member').tap()
    await expect(menu(page)).toBeVisible()
    for (const name of Object.keys(menuControls) as (keyof typeof menuControls)[]) expect(await menuHitViolations(page, name), `${name} loses a hit to an overlay`).toEqual([])
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'card-touch-390-overlay.png', import.meta.url)) })
  })

  test('the first command, the slider and the last action answer their real taps in the narrow drawer', async ({ page }) => {
    const ctx = await setupVoiceCardMenuTest(page)
    await cardMenuTrigger(page, 'member').tap()
    await expect(menu(page)).toBeVisible()
    // The first command is tapped where the drawer's own toggle used to paint over it (x286–330).
    await itemNamed(page, 'Открыть профиль').tap({ position: { x: 199, y: 20 } })
    await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    await closeDrawer(page)
    await cardMenuTrigger(page, 'member').tap()
    await page.locator('[data-testid="participant-menu"] input[type="range"]').tap({ position: { x: 66, y: 8 } })
    const percent = Number(((await percentOutput(page).textContent()) ?? '').replace('%', ''))
    expect(percent, 'the tapped slider position moves the volume').not.toBe(100)
    expect((await volumeEvents(page)).at(-1)).toMatchObject({ action: 'set', volume: percent, admitted: true })
    await itemNamed(page, 'Отключить от голоса...').tap()
    expect(ctx.kickPosts()).toBe(1)
    expect(ctx.confirmations().length).toBeGreaterThan(0)
  })

  test('an outside tap still closes the open menu', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    await cardMenuTrigger(page, 'member').tap()
    await expect(menu(page)).toBeVisible()
    await page.getByTestId('outside-control').tap()
    await expect(menu(page)).toHaveCount(0)
  })

  test('the card avatar opens the profile and Escape leaves a usable trigger after the drawer closes', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    expect(await drawerOpen(page)).toBe(false)
    await cardOf(page, 'member').locator('.avatar.lg').tap()
    expect(await drawerOpen(page)).toBe(true)
    await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    // The decorative avatar can never hold focus; the return lands on the card's accessible
    // profile trigger (the name button) — the usable trigger for the very action the avatar took.
    await expect(cardName(page, 'member')).toBeFocused()
    await closeDrawer(page)
    expect(await drawerOpen(page)).toBe(false)
    expect(await cardName(page, 'member').evaluate((trigger) => {
      const r = trigger.getBoundingClientRect()
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      return top === trigger || trigger.contains(top)
    }), 'the focused trigger stays pointer-usable after the drawer closes').toBe(true)
  })

  test('Escape from the menu opened with the drawer closed returns focus to the card trigger', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    expect(await drawerOpen(page)).toBe(false)
    await cardMenuTrigger(page, 'member').tap()
    await expect(menu(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(cardMenuTrigger(page, 'member')).toBeFocused()
    await expect(cardMenuTrigger(page, 'member')).toBeVisible()
  })
})

test.describe('card menu overlay — root text 200%', () => {
  for (const [width, height] of [[1008, 900], [1440, 900]]) {
    test(`every control keeps its center and safe edges to itself at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await setupVoiceCardMenuTest(page)
      await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
      const trigger = page.getByTestId('voice-nearby-toggle')
      if (width === 1008) {
        await expect(trigger).toBeVisible()
        await trigger.click()
      }
      await cardMenuTrigger(page, 'member').click()
      await expect(menu(page)).toBeVisible()
      for (const name of Object.keys(menuControls) as (keyof typeof menuControls)[]) expect(await menuHitViolations(page, name), `${name} loses a hit to an overlay at root 200%`).toEqual([])
      await page.screenshot({ path: fileURLToPath(new URL(SHOTS + `menu-root200-${width}.png`, import.meta.url)) })
    })
  }
})