import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { cardMenuTrigger, cardOf, closeDrawer, renameCard, setupVoiceCardMenuTest } from './voice_card_menu_support'
import { LONG_NAME, expectNameZoneClear, nameZoneFacts } from './voice_card_name_probe'

// Issue #963 U09 B card-name hit-zone follow-up (packet-6 card-layout correction): the packet-6
// probe checked the name button's center only. Measuring the whole hit area on the real card
// (.out/issue-963-packet-6-card-name/NAME-ZONE-BEFORE-MEASURED.txt) proved the trailing trigger
// floats over the name's rendered glyphs and its own ellipsis: 6 glyphs (root 100) / 4 (root 200)
// intersect the 40x40 trigger box at every width and scale, the name's CSS ellipsis renders
// entirely under the trigger at 200% and half under it at 100% (the 6px sliver cannot hold the
// 12.8/20.5px glyph), elementFromPoint hands the trigger 5-7 samples of the name button's own hit
// area, and a real tap on a rendered name glyph opened the menu instead of the profile at both
// 200% conditions. Eligible rows now reserve the trigger's footprint (the roster-row precedent),
// so this leaf pins the fixed contract: no glyph and no ellipsis renders under the trigger, every
// rendered glyph point answers the name, the trailing-most glyph opens the profile with a real
// tap/click, the trigger stays a separate menu entry, and the rows without a trigger (self,
// account-less) plus the U17 overlay contract stay unchanged. No style change without this proof.
const SHOTS = '../../../../.out/issue-963-packet-6-card-name/'

test.describe('card name zone — fresh 390 touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  for (const scale of [100, 200] as const) {
    test(`the name keeps its glyphs and the entries stay separate at root ${scale}`, async ({ page }) => {
      await setupVoiceCardMenuTest(page)
      if (scale === 200) await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
      await renameCard(page, LONG_NAME)
      await expect(cardMenuTrigger(page, LONG_NAME)).toBeAttached()
      await expect(cardMenuTrigger(page, LONG_NAME)).toHaveCSS('opacity', '1')
      // The unobscured real card with the long name, before any menu or profile invocation.
      await cardOf(page, LONG_NAME).screenshot({ path: fileURLToPath(new URL(SHOTS + `card-name-390-root${scale}.png`, import.meta.url)) })
      const facts = await nameZoneFacts(page)
      expectNameZoneClear(facts)
      await page.touchscreen.tap(facts.targetX, facts.targetY)
      await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
      await expect(page.getByTestId('participant-menu')).toHaveCount(0)
      await page.keyboard.press('Escape')
      await closeDrawer(page)
      await cardMenuTrigger(page, LONG_NAME).tap()
      await expect(page.getByTestId('participant-menu')).toHaveAttribute('aria-label', `Действия с участником ${LONG_NAME}`)
      await page.keyboard.press('Escape')
      await closeDrawer(page)
    })
  }
})

test.describe('card name zone — 1440 wide hover', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  for (const scale of [100, 200] as const) {
    test(`the hover-revealed trigger still leaves the whole name operable at root ${scale}`, async ({ page }) => {
      await setupVoiceCardMenuTest(page)
      if (scale === 200) await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
      await renameCard(page, LONG_NAME)
      await expect(cardMenuTrigger(page, LONG_NAME)).toBeAttached()
      const card = cardOf(page, LONG_NAME); const trigger = cardMenuTrigger(page, LONG_NAME)
      await expect(trigger).toHaveCSS('opacity', '0')
      // The unobscured real card with the long name in its resting state, before any invocation.
      await card.screenshot({ path: fileURLToPath(new URL(SHOTS + `card-name-wide-root${scale}.png`, import.meta.url)) })
      await card.hover()
      await expect(trigger).toHaveCSS('opacity', '1')
      await expect(card.locator('.participant-volume summary')).toHaveCSS('opacity', '1')
      const facts = await nameZoneFacts(page)
      expectNameZoneClear(facts)
      await page.mouse.click(facts.targetX, facts.targetY)
      await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
      await expect(page.getByTestId('participant-menu')).toHaveCount(0)
      await page.keyboard.press('Escape')
      await closeDrawer(page)
      await card.hover()
      await trigger.click()
      await expect(page.getByTestId('participant-menu')).toHaveAttribute('aria-label', `Действия с участником ${LONG_NAME}`)
      await page.keyboard.press('Escape')
      await closeDrawer(page)
    })
  }
})

test.describe('card name zone — rows without a trigger', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('the account-less and self rows keep the plain unreserved trailing edge', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    await expect(page.getByTestId('participant-card-menu-trigger')).toHaveCount(1)
    for (const row of [cardOf(page, 'гость'), page.locator('.voice-participant-self')]) {
      await expect(row.locator('.participant-card-menu-trigger')).toHaveCount(0)
      expect(await row.locator('.participant-name').evaluate((el) => getComputedStyle(el).paddingRight),
        'a row without the trigger reserves nothing').toBe('0px')
    }
  })
})