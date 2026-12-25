import { fileURLToPath } from 'node:url'
import { type Locator, type Page, expect, test } from '@playwright/test'
import { menu, rowButton, rowTrigger, setupRosterMenuTest } from './roster_menu_support'
import { setupTreeDrawerTest } from './voice_tree_drawer_probe'

// Issue #963 U09 B roster row layout follow-up: at 390 the always-visible 44px ellipsis trigger
// touched the row's trailing mic icon (.out/issue-963-packet-6-drawer/tree-drawer-390-menu.png).
// The real rows' live geometry (boxes + hit tests, never a hardcoded row) must keep the two controls
// separated and operable on fresh 390 touch, wide hover/focus and 2x text, with a long name, no
// overflow, visible identity/status, intact LMB/keyboard entry and unreserved self/account-less rows.
const SHOTS = '../../../../.out/issue-963-packet-6-roster/'
const LONG_NAME = 'длинное-имя-участника-для-геометрии-ряда'

async function expectSeparatedRow(trigger: Locator): Promise<void> {
  const geometry = await trigger.evaluate((element) => {
    const row = element.closest('li')!
    const card = row.querySelector<HTMLElement>('.member-card')!
    const name = card.querySelector<HTMLElement>('.member-name')!
    const status = card.querySelector<HTMLElement>('.voice-person-state')!
    const panel = document.querySelector<HTMLElement>('[data-testid="members-panel"]')!
    const box = (el: Element): DOMRect => el.getBoundingClientRect()
    const hit = (el: Element): boolean => { const r = box(el); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t !== null && (t === el || el.contains(t)) }
    const triggerBox = box(element), nameBox = box(name), statusBox = box(status), cardBox = box(card)
    return {
      triggerWidth: triggerBox.width, triggerHeight: triggerBox.height, gap: triggerBox.left - statusBox.right,
      triggerHit: hit(element), statusHit: hit(status),
      nameInsideCard: nameBox.left >= cardBox.left - 0.5 && nameBox.right <= cardBox.right + 0.5,
      statusInsideCard: statusBox.right <= cardBox.right + 0.5,
      panelOverflow: panel.scrollWidth - panel.clientWidth, cardOverflow: card.scrollWidth - card.clientWidth,
    }
  })
  expect(geometry.triggerWidth).toBeCloseTo(44, 0)
  expect(geometry.triggerHeight).toBeCloseTo(44, 0)
  expect(geometry.gap).toBeGreaterThanOrEqual(2)
  expect(geometry.triggerHit).toBe(true)
  expect(geometry.statusHit).toBe(true)
  expect(geometry.nameInsideCard).toBe(true)
  expect(geometry.statusInsideCard).toBe(true)
  expect(geometry.panelOverflow).toBeLessThanOrEqual(1)
  expect(geometry.cardOverflow).toBeLessThanOrEqual(1)
}
async function renameMember(page: Page, name: string): Promise<void> {
  await page.evaluate((value) => { (window as unknown as { __qaSetName?: (id: string, name: string) => void }).__qaSetName?.('qa-member', value) }, name)
  await expect(rowTrigger(page, name)).toBeAttached()
}
/** A preserved row keeps no trigger and no reserved zone: the status icon stays on the card's plain trailing edge. */
async function expectUnreservedTrailing(row: Locator): Promise<void> {
  const geometry = await row.locator('.voice-person-state').evaluate((status) => {
    const card = status.closest('.member-card') as HTMLElement
    return { gap: card.getBoundingClientRect().right - status.getBoundingClientRect().right, triggers: status.closest('li')?.querySelectorAll('.member-menu-trigger').length ?? 0 }
  })
  expect(geometry.triggers).toBe(0)
  expect(geometry.gap).toBeLessThanOrEqual(10)
}

test.describe('roster row menu geometry — fresh 390 touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  for (const scale of [100, 200] as const) {
    test(`separation and every entry hold at root ${scale}`, async ({ page }) => {
      await setupRosterMenuTest(page, scale === 200 ? { query: '?scale=200' } : {})
      await expect(rowTrigger(page, 'member')).toHaveCSS('opacity', '1')
      await expectSeparatedRow(rowTrigger(page, 'member'))
      await rowTrigger(page, 'member').tap()
      await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником member')
      await page.keyboard.press('Escape')
      await rowButton(page, 'member').tap()
      await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
      await page.keyboard.press('Escape')
      await rowButton(page, 'member').focus()
      await page.keyboard.press('Shift+F10')
      await expect(menu(page)).toBeVisible()
      await page.keyboard.press('Escape')
      await renameMember(page, LONG_NAME)
      await expectSeparatedRow(rowTrigger(page, LONG_NAME))
      await expectUnreservedTrailing(page.locator('.member-self'))
      await page.screenshot({ path: fileURLToPath(new URL(SHOTS + `roster-row-390-root${scale}.png`, import.meta.url)) })
    })
  }
})

test.describe('roster row menu geometry — wide hover/focus', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  for (const scale of [100, 200] as const) {
    test(`separation and every entry hold at root ${scale}`, async ({ page }) => {
      await setupRosterMenuTest(page, scale === 200 ? { query: '?scale=200' } : {})
      await expect(rowTrigger(page, 'member')).toHaveCSS('opacity', '0')
      await rowButton(page, 'member').hover()
      await expect(rowTrigger(page, 'member')).toHaveCSS('opacity', '1')
      await expectSeparatedRow(rowTrigger(page, 'member'))
      await renameMember(page, LONG_NAME)
      await rowButton(page, LONG_NAME).hover()
      await expect(rowTrigger(page, LONG_NAME)).toHaveCSS('opacity', '1')
      await expectSeparatedRow(rowTrigger(page, LONG_NAME))
      await page.screenshot({ path: fileURLToPath(new URL(SHOTS + `roster-row-wide-root${scale}.png`, import.meta.url)) })
      await rowTrigger(page, LONG_NAME).click()
      await expect(menu(page)).toHaveAttribute('aria-label', `Действия с участником ${LONG_NAME}`)
      await page.keyboard.press('Escape')
      await rowButton(page, LONG_NAME).click()
      await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
      await page.keyboard.press('Escape')
      await rowButton(page, LONG_NAME).focus()
      await page.keyboard.press('Shift+F10')
      await expect(menu(page)).toBeVisible()
    })
  }
})
test.describe('roster row layout — account-less row on the real drawer chain', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('the unavailable row keeps no trigger and no reserved trailing zone', async ({ page }) => {
    await setupTreeDrawerTest(page)
    await page.locator('.workspace-header-toggle--members').click()
    await expect(page.getByTestId('members-panel')).toHaveClass(/is-open/)
    const guest = page.getByTestId('members-panel').locator('.member-list > li', { hasText: 'гость' })
    await expect(guest.locator('.member-menu-trigger')).toHaveCount(0)
    await expectUnreservedTrailing(guest)
  })
})