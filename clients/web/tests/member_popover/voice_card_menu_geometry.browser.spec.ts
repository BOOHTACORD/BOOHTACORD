import { fileURLToPath } from 'node:url'
import { type Page, expect, test } from '@playwright/test'
import { menu } from './roster_menu_support'
import { cardMenuTrigger, setupVoiceCardMenuTest } from './voice_card_menu_support'

// Issue #963 U09 B card-layout review leaf: the packet-5 trailing trigger must keep the U17
// volume disclosure, the mic state and the name clear and operable on the real card — fresh
// 390 touch and 1440 wide, root 100/200, a long name, an open volume panel, a drawer cycle.
// Live geometry and hit tests only (the roster-row geometry precedent). No style changed:
// no control is masked anywhere (the receipt carries the measured table).
const SHOTS = '../../../../.out/issue-963-packet-6-card-layout/'; const LONG_NAME = 'длинное-имя-участника-для-геометрии-карточки'

interface CardFacts { triggerW: number; triggerH: number; summaryGap: number; iconCenterClear: boolean; triggerHit: boolean; summaryHit: boolean; nameHit: boolean; triggerOpacity: string; nameInsideCard: boolean; iconInsideCard: boolean; overflow: number; summaryBelowRowCenter: number; summaryCoversIconCenter: boolean; triggerLabel: string | null; summaryLabel: string | null }

/** Every layout fact of one real card, measured live: boxes, own-hit checks, opacities, overflow. */
async function cardFacts(page: Page, name: string): Promise<CardFacts> {
  return cardMenuTrigger(page, name).evaluate((trigger): CardFacts => {
    const card = trigger.closest('.participant') as HTMLElement
    const nameButton = card.querySelector('.participant-name-trigger') as HTMLElement
    const icon = card.querySelector('.voice-person-state-icon') as HTMLElement
    const summary = card.querySelector('.participant-volume summary') as HTMLElement
    const row = card.querySelector('.participant-card-name-row') as HTMLElement
    const hit = (el: Element): boolean => { const r = el.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t === el || el.contains(t) }
    const tb = trigger.getBoundingClientRect(), sb = summary.getBoundingClientRect(), ib = icon.getBoundingClientRect()
    const nb = nameButton.getBoundingClientRect(), cb = card.getBoundingClientRect(), rb = row.getBoundingClientRect()
    const icx = (ib.left + ib.right) / 2, icy = (ib.top + ib.bottom) / 2
    return { triggerW: tb.width, triggerH: tb.height, summaryGap: sb.left - tb.right, iconCenterClear: tb.right < icx,
      triggerHit: hit(trigger), summaryHit: hit(summary), nameHit: hit(nameButton), triggerOpacity: getComputedStyle(trigger).opacity,
      nameInsideCard: nb.left >= cb.left - 0.5 && nb.right <= cb.right + 0.5, iconInsideCard: ib.right <= cb.right + 0.5,
      overflow: card.scrollWidth - card.clientWidth, summaryBelowRowCenter: +((sb.top + sb.bottom) / 2 - (rb.top + rb.bottom) / 2).toFixed(1),
      summaryCoversIconCenter: sb.left <= icx && icx <= sb.right && sb.top <= icy && icy <= sb.bottom,
      triggerLabel: trigger.getAttribute('aria-label'), summaryLabel: summary.getAttribute('aria-label') }
  })
}

/** The trigger keeps the room-stage touch box and stays clear of the U17 disclosure and the
 * mic-state center; every neighbour answers its own hit; the controls keep distinct names. */
function expectClearCard(f: CardFacts): void {
  expect(f.triggerW).toBeCloseTo(40, 0); expect(f.triggerH).toBeCloseTo(40, 0)
  expect(f.summaryGap, 'the trigger stays clear of the U17 disclosure').toBeGreaterThanOrEqual(2)
  expect(f.iconCenterClear, 'the trigger never covers the mic-state center').toBe(true)
  expect(f.triggerHit && f.summaryHit && f.nameHit, 'trigger, disclosure and name answer their own hits').toBe(true)
  expect(f.nameInsideCard && f.iconInsideCard).toBe(true)
  expect(f.overflow).toBeLessThanOrEqual(1)
  expect(f.summaryLabel).toMatch(/^Настройки громкости /); expect(f.triggerLabel).toMatch(/^Действия участника /)
}

test.describe('card menu geometry — fresh 390 touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  for (const scale of [100, 200] as const) {
    test(`the trigger keeps every neighbour clear and the entry intact at root ${scale}`, async ({ page }) => {
      await setupVoiceCardMenuTest(page)
      if (scale === 200) await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
      expect((await cardFacts(page, 'member')).triggerOpacity).toBe('1')
      expectClearCard(await cardFacts(page, 'member'))
      await cardMenuTrigger(page, 'member').tap()
      await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником member')
      await page.keyboard.press('Escape')
      await page.screenshot({ path: fileURLToPath(new URL(SHOTS + `card-390-root${scale}.png`, import.meta.url)) })
    })
  }

  test('an open panel stays reachable and the trigger survives a drawer cycle', async ({ page }) => {
    await setupVoiceCardMenuTest(page)
    const card = page.locator('[data-testid="participant-card"]', { hasText: 'member' })
    await card.locator('summary[aria-label="Настройки громкости member"]').click()
    await expect(card.locator('.participant-volume[open]')).toHaveCount(1)
    expect((await cardFacts(page, 'member')).triggerHit, 'the trigger answers its center with the panel open').toBe(true)
    // The panel lives in the card's own scrollport (the accepted U17 design): its controls answer
    // their own hits once the card is scrolled to them.
    await card.evaluate((el) => { el.scrollTop = el.scrollHeight })
    const panel = await card.locator('.participant-volume-controls').evaluate((el) => {
      const hit = (selector: string): boolean => { const target = el.querySelector(selector) as HTMLElement; const r = target.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t === target || target.contains(t) }
      return { slider: hit('input[type="range"]'), mute: hit('.participant-volume-actions button') }
    })
    expect(panel).toEqual({ slider: true, mute: true })
    await card.locator('summary[aria-label="Настройки громкости member"]').click()
    await expect(card.locator('.participant-volume[open]')).toHaveCount(0)
    await cardMenuTrigger(page, 'member').tap()
    await expect(menu(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await page.evaluate(() => { (window as unknown as { __qaCloseDrawer?: () => void }).__qaCloseDrawer?.() })
    await expect(cardMenuTrigger(page, 'member')).toBeVisible()
    const after = await cardMenuTrigger(page, 'member').evaluate((el) => {
      const r = el.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return { hit: t === el || el.contains(t), inert: Boolean(el.closest('[inert]')) }
    })
    expect(after).toEqual({ hit: true, inert: false })
  })
})

test.describe('card menu geometry — wide hover/focus', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  for (const scale of [100, 200] as const) {
    test(`hover keeps the disclosure contract and every entry intact at root ${scale}`, async ({ page }) => {
      await setupVoiceCardMenuTest(page)
      if (scale === 200) await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
      const trigger = cardMenuTrigger(page, 'member'); const card = page.locator('[data-testid="participant-card"]', { hasText: 'member' })
      await expect(trigger).toHaveCSS('opacity', '0')
      await card.hover()
      await expect(trigger).toHaveCSS('opacity', '1')
      await expect(card.locator('.participant-volume summary')).toHaveCSS('opacity', '1')
      const facts = await cardFacts(page, 'member')
      expectClearCard(facts)
      // PR #621/#629: the U17 disclosure overlays the mic state on hover, 4px below the row center.
      expect(facts.summaryCoversIconCenter).toBe(true)
      expect(facts.summaryBelowRowCenter).toBeCloseTo(4, 1)
      await page.evaluate((value) => { (window as unknown as { __qaSetCardName?: (id: string, name: string) => void }).__qaSetCardName?.('qa-member', value) }, LONG_NAME)
      await expect(cardMenuTrigger(page, LONG_NAME)).toBeAttached()
      expectClearCard(await cardFacts(page, LONG_NAME))
      await cardMenuTrigger(page, LONG_NAME).click()
      await expect(menu(page)).toHaveAttribute('aria-label', `Действия с участником ${LONG_NAME}`)
      await page.keyboard.press('Escape')
      await page.screenshot({ path: fileURLToPath(new URL(SHOTS + `card-wide-root${scale}.png`, import.meta.url)) })
    })
  }
})