import { type Page, type Route } from '@playwright/test'

const KICK_ROUTE = '**/admin/accounts/qa-*/voice-kick'
const MEMBER_ROUTE = '**/members/qa-*'

export interface QaKickContext {
  kickPosts(): number
  confirmations(): string[]
  acceptConfirmation(value: boolean): void
}

/** Loads the mounted card+roster fixture with the kick confirmation owner's dialog and POST
 * routed, plus the existing profile owner route the identity verification and the profile
 * popover read, and warms the target row so the fence compares a stable identity. */
export async function setupVoiceCardMenuTest(page: Page): Promise<QaKickContext> {
  const confirmations: string[] = []
  let accept = true
  let kickPosts = 0
  page.on('dialog', (dialog) => { confirmations.push(dialog.message()); void (accept ? dialog.accept() : dialog.dismiss()) })
  await page.route(KICK_ROUTE, async (route: Route) => { kickPosts += 1; await route.fulfill({ status: 200, json: { revoked_leases: 1 } }) })
  await page.route(MEMBER_ROUTE, async (route: Route) => {
    const name = route.request().url().split('/qa-')[1]
    await route.fulfill({ json: { user_id: `qa-${name}`, login: name, display_name: name, role: 'MEMBER', presence: 'online' } })
  })
  await page.goto('/tests/member_popover/voice_card_menu_fixture.html')
  await page.evaluate(async () => { await (window as unknown as { __qaWarmMember?: (id: string) => Promise<void> }).__qaWarmMember?.('qa-member') })
  const trigger = page.getByTestId('voice-nearby-toggle')
  if (await trigger.isVisible()) await trigger.click()
  return { kickPosts: () => kickPosts, confirmations: () => confirmations, acceptConfirmation: (value: boolean) => { accept = value } }
}

/** The card's real profile trigger (LMB entry) and its trailing menu trigger; the roster rows
 * carry different labels/testids, so these stay unambiguous inside the mounted pair. */
export function cardName(page: Page, name: string) { return page.getByRole('button', { name: `Профиль: ${name}`, exact: true }) }
export function cardMenuTrigger(page: Page, name: string) { return page.locator(`[data-testid="participant-card-menu-trigger"][aria-label="Действия участника ${name}"]`) }
export function cardOf(page: Page, name: string) { return page.locator('.participant', { hasText: name }) }

/** Opens the card menu through the pointer anchor, the keyboard anchor or the trailing trigger. */
export async function openCardMenu(page: Page, name: string, via: 'contextmenu' | 'keyboard' | 'trigger' = 'trigger'): Promise<void> {
  if (via === 'contextmenu') await cardName(page, name).click({ button: 'right' })
  else if (via === 'keyboard') { await cardName(page, name).focus(); await page.keyboard.press('Shift+F10') }
  else await cardMenuTrigger(page, name).click()
}

/** The members drawer's live open state, as the panel's own class reports it. */
export async function drawerOpen(page: Page): Promise<boolean> {
  return page.getByTestId('members-panel').evaluate((element) => element.classList.contains('is-open'))
}
/** The composition root can also close the drawer again, so a check can reset the fixture edge. */
export async function closeDrawer(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { __qaCloseDrawer?: () => void }).__qaCloseDrawer?.())
}
/** Renames the live member card the very way the roster fixture's __qaSetName does, so the
 * long-name geometry re-measures the real row (the additive fixture hook, packet-6 precedent). */
export async function renameCard(page: Page, name: string): Promise<void> {
  await page.evaluate((value) => (window as unknown as { __qaSetCardName?: (id: string, name: string) => void }).__qaSetCardName?.('qa-member', value), name)
}

// The open menu's control hit grid (the overlay leaf): every control's center, safe-edge points and
// an inner grid must all resolve to the control or its descendant — any other topmost element is an
// overlay stealing a hit from the open menu. A control clipped by the menu's own scrollport is
// scrolled into view inside that scrollport first; the rounded scrollport UX stays untouched.
export const menuControls = { profile: '[data-menu-action="open-profile"]', slider: '.participant-menu-volume input[type="range"]', reset: 'reset', kick: '[data-menu-action="kick-voice"]' }
const menuHitCheck = `((selector) => {
  const surface = document.querySelector('[data-testid="participant-menu"]')
  const el = selector === 'reset'
    ? [...surface.querySelectorAll('.participant-menu-volume button')].find((b) => b.textContent.includes('Сбросить'))
    : surface.querySelector(selector)
  if (!el) return ['missing control ' + selector]
  el.scrollIntoView({ block: 'nearest' })
  const r = el.getBoundingClientRect()
  const describe = (top) => top ? top.tagName + '.' + String(top.className?.baseVal ?? top.className).slice(0, 40) : 'null'
  const points = [[r.x + r.width / 2, r.y + r.height / 2]]
  for (const fx of [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95]) for (const fy of [0.2, 0.5, 0.8]) points.push([r.x + r.width * fx, r.y + r.height * fy])
  points.push([r.x + 4, r.y + r.height / 2], [r.right - 4, r.y + r.height / 2], [r.x + r.width / 2, r.y + 4], [r.x + r.width / 2, r.bottom - 4])
  const bad = []
  for (const [x, y] of points) {
    const top = document.elementFromPoint(x, y)
    if (top !== el && !el.contains(top)) bad.push('(' + Math.round(x) + ',' + Math.round(y) + ')→' + describe(top))
  }
  return bad.slice(0, 5)
})`
export async function menuHitViolations(page: Page, name: keyof typeof menuControls): Promise<string[]> {
  return page.evaluate(`(${menuHitCheck})(${JSON.stringify(menuControls[name])})`)
}