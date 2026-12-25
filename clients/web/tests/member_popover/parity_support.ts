import { type Locator, type Page, type Route } from '@playwright/test'
import { menu } from './roster_menu_support'
import { drawerOpen } from './voice_card_menu_support'
import { warmMember } from './roster_watch_support'
import { membersDrawerToggle, openViewerParticipants, viewerStrip } from './viewer_participant_menu_support'

const KICK_ROUTE = '**/admin/accounts/qa-*/voice-kick'
const MEMBER_ROUTE = '**/members/qa-*'
const AVATAR_ROUTE = /\/api\/v1\/members\/qa-[^/]+\/avatar(?:\?.*)?$/
const AVATAR_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#278b82"/><circle cx="20" cy="14" r="7" fill="#f4f5fa"/><path d="M7 39c1-9 6-14 13-14s12 5 13 14" fill="#f4f5fa"/></svg>'

export type ParitySurface = 'tree' | 'list' | 'card' | 'viewer'
export const SURFACES: readonly ParitySurface[] = ['tree', 'list', 'card', 'viewer']

export interface ParityTestContext {
  kickPosts(): number
  confirmations(): string[]
  acceptConfirmation(value: boolean): void
  holdNextKick(): void
  releaseKick(): void
}

/** Loads the mounted parity fixture with the kick confirmation owner's dialog and POST routed
 * (hold/release feeds the duplicate-write fence), the existing profile owner route the identity
 * verification and the profile popover read, and the row-avatar route the seeded author directory
 * fetches; it warms the account-carrying rows so the drift fence compares a stable identity. */
export async function setupParityTest(page: Page): Promise<ParityTestContext> {
  const confirmations: string[] = []
  let accept = true
  let kickPosts = 0
  let holdNext = false
  let release: (() => void) | null = null
  page.on('dialog', (dialog) => { confirmations.push(dialog.message()); void (accept ? dialog.accept() : dialog.dismiss()) })
  await page.route(KICK_ROUTE, async (route: Route) => {
    kickPosts += 1
    if (holdNext) { holdNext = false; await new Promise<void>((resolve) => { release = resolve }) }
    await route.fulfill({ status: 200, json: { revoked_leases: 1 } })
  })
  await page.route(AVATAR_ROUTE, async (route: Route) => { await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: AVATAR_SVG }) })
  await page.route(MEMBER_ROUTE, async (route: Route) => {
    const name = route.request().url().split('/qa-')[1]
    await route.fulfill({ json: { user_id: `qa-${name}`, login: name, display_name: name, role: 'MEMBER', presence: 'online' } })
  })
  // A same-URL reload keeps the drawer composable's window.history.state, so clearing the view key before boot keeps every load a fresh closed-drawer world.
  await page.addInitScript(() => { try { window.history.replaceState({}, '') } catch { /* a fresh document has no state to clear */ } })
  await page.goto('/tests/member_popover/parity_participant_fixture.html')
  await warmMember(page, 'qa-member')
  await warmMember(page, 'qa-other')
  return { kickPosts: () => kickPosts, confirmations: () => confirmations, acceptConfirmation: (value: boolean) => { accept = value }, holdNextKick: () => { holdNext = true }, releaseKick: () => { release?.(); release = null } }
}

/** Reloads the fixture for per-iteration isolation: the registered routes stay across the navigation and the warmed identities settle again. */
export async function reloadParity(page: Page): Promise<void> {
  await page.goto('/tests/member_popover/parity_participant_fixture.html')
  await warmMember(page, 'qa-member')
  await warmMember(page, 'qa-other')
}

// The surface's own scope: every surface carries the same accessible labels for the same target,
// so a page-wide query would be ambiguous inside the mounted four-surface pair.
const surfaceScope = (page: Page, surface: ParitySurface, name = ''): Locator =>
  surface === 'tree' ? page.locator('.sidebar')
    : surface === 'list' ? page.getByTestId('members-panel')
      : surface === 'card' ? page.locator('.participant', { hasText: name })
        : viewerStrip(page)

/** The surface's real profile trigger (LMB entry) and trailing menu trigger. */
export function surfaceName(page: Page, surface: ParitySurface, name: string): Locator {
  return surface === 'list'
    ? page.getByTestId('members-panel').getByRole('button', { name: new RegExp(`^Профиль: ${name} ·`) })
    : surfaceScope(page, surface, name).getByRole('button', { name: `Профиль: ${name}`, exact: true })
}
export function surfaceTrigger(page: Page, surface: ParitySurface, name: string): Locator {
  return surfaceScope(page, surface, name).getByRole('button', { name: `Действия участника ${name}`, exact: true })
}

/** The production path that opens the members drawer without a participant entry — the header
 * toggle — so the list rows are reachable; the drawer state is read, never copied. */
export async function openMembersDrawer(page: Page): Promise<void> {
  if (!(await drawerOpen(page))) await membersDrawerToggle(page).click()
}
export async function selectScreen(page: Page, id: string | null): Promise<void> {
  await page.evaluate((value) => (window as unknown as { __qaSelectScreen?: (id: string | null) => void }).__qaSelectScreen?.(value), id)
}
/** Brings the surface's entries into view the way the real view does: the list needs its drawer,
 * the viewer needs the selected stream and its participants panel; tree and card are always there. */
export async function prepareSurface(page: Page, surface: ParitySurface, screenId = 'qa-member:screen'): Promise<void> {
  if (surface === 'list') await openMembersDrawer(page)
  if (surface === 'viewer') { await selectScreen(page, screenId); await openViewerParticipants(page) }
}

/** Drives the surface's real entry with an actual browser event: the trailing trigger press, the
 * right click on the profile trigger, or Shift+F10 on the focused trigger. No entry is proxied. */
export async function openSurfaceMenu(page: Page, surface: ParitySurface, name: string, via: 'trigger' | 'contextmenu' | 'keyboard' = 'trigger', screenId = 'qa-member:screen'): Promise<void> {
  await prepareSurface(page, surface, screenId)
  if (via === 'trigger') await surfaceTrigger(page, surface, name).click()
  else if (via === 'contextmenu') await surfaceName(page, surface, name).click({ button: 'right' })
  else { await surfaceName(page, surface, name).focus(); await page.keyboard.press('Shift+F10') }
}
export async function openSurfaceProfile(page: Page, surface: ParitySurface, name: string): Promise<void> {
  await prepareSurface(page, surface)
  await surfaceName(page, surface, name).click()
}

/** Drives the open menu's real volume slider with an actual input event, the way the U17
 * controls emit it. */
export async function setMenuSlider(page: Page, value: string): Promise<void> {
  await menu(page).getByRole('slider').evaluate((element, next) => { element.value = next; element.dispatchEvent(new Event('input', { bubbles: true })) }, value)
}

export interface ResolvedCommandSet { items: string[]; volume: boolean }
/** The open menu's exactly resolved command set as rendered: the menuitem labels in DOM order and
 * the volume form group's presence — the convergence comparator across surfaces. */
export async function commandSet(page: Page): Promise<ResolvedCommandSet | null> {
  return page.evaluate(() => {
    const surface = document.querySelector('[data-testid="participant-menu"]')
    if (!surface) return null
    return { items: [...surface.querySelectorAll('[role="menuitem"]')].map((element) => element.textContent?.trim() ?? ''), volume: Boolean(surface.querySelector('.participant-menu-volume')) }
  })
}