import { type Page, type Route } from '@playwright/test'

const KICK_ROUTE = '**/admin/accounts/qa-*/voice-kick'
const MEMBER_ROUTE = '**/members/qa-*'
const AVATAR_ROUTE = /\/api\/v1\/members\/qa-[^/]+\/avatar(?:\?.*)?$/
const AVATAR_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#278b82"/><circle cx="20" cy="14" r="7" fill="#f4f5fa"/><path d="M7 39c1-9 6-14 13-14s12 5 13 14" fill="#f4f5fa"/></svg>'

export interface QaKickContext {
  kickPosts(): number
  confirmations(): string[]
  acceptConfirmation(value: boolean): void
}

/** Loads the mounted viewer+panel fixture with the kick confirmation owner's dialog and POST
 * routed, the existing profile owner route the identity verification and the profile popover read,
 * and the strip's avatar route the seeded author directory fetches, and warms the target row so
 * the drift fence compares a stable identity. The optional query drives the 200% root-text case. */
export async function setupViewerParticipantMenuTest(page: Page, query = ''): Promise<QaKickContext> {
  const confirmations: string[] = []
  let accept = true
  let kickPosts = 0
  page.on('dialog', (dialog) => { confirmations.push(dialog.message()); void (accept ? dialog.accept() : dialog.dismiss()) })
  await page.route(KICK_ROUTE, async (route: Route) => { kickPosts += 1; await route.fulfill({ status: 200, json: { revoked_leases: 1 } }) })
  await page.route(AVATAR_ROUTE, async (route: Route) => { await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: AVATAR_SVG }) })
  await page.route(MEMBER_ROUTE, async (route: Route) => {
    const name = route.request().url().split('/qa-')[1]
    await route.fulfill({ json: { user_id: `qa-${name}`, login: name, display_name: name, role: 'MEMBER', presence: 'online', avatar_url: '/avatar', profile_revision: 2 } })
  })
  await page.goto(`/tests/member_popover/viewer_participant_menu_fixture.html${query}`)
  // Both account-carrying rows settle their verified identity before any menu opens, so the drift
  // fence compares a stable user id for whichever target a check drives (the async directory lookup
  // would otherwise read as identity drift on the un-warmed row).
  await page.evaluate(async () => {
    const warm = (window as unknown as { __qaWarmMember?: (id: string) => Promise<void> }).__qaWarmMember
    await warm?.('qa-member')
    await warm?.('qa-other')
  })
  return { kickPosts: () => kickPosts, confirmations: () => confirmations, acceptConfirmation: (value: boolean) => { accept = value } }
}

/** Opens the viewer's participants panel — the real path to the strip inside the viewer stage:
 * the toggle carries the live roster + audience counts and reveals the collapsible panel. */
export async function openViewerParticipants(page: Page): Promise<void> {
  await page.locator('.screen-viewer-panel-toggles').getByRole('button', { name: /^Участники/ }).click()
}

/** The strip's real profile trigger (LMB entry) and trailing menu trigger, scoped to the viewer
 * strip: the members-panel roster rows carry the same accessible labels for the same target, so
 * these stay unambiguous inside the mounted viewer+panel pair. */
export function viewerStrip(page: Page) { return page.getByTestId('viewer-participants') }
export function stripName(page: Page, name: string) { return viewerStrip(page).getByRole('button', { name: `Профиль: ${name}`, exact: true }) }
export function stripMenuTrigger(page: Page, name: string) { return viewerStrip(page).getByRole('button', { name: `Действия участника ${name}`, exact: true }) }

/** Opens the strip menu through the pointer anchor, the keyboard anchor or the trailing trigger. */
export async function openStripMenu(page: Page, name: string, via: 'contextmenu' | 'keyboard' | 'trigger' = 'trigger'): Promise<void> {
  if (via === 'contextmenu') await stripName(page, name).click({ button: 'right' })
  else if (via === 'keyboard') { await stripName(page, name).focus(); await page.keyboard.press('Shift+F10') }
  else await stripMenuTrigger(page, name).click()
}

/** The real drawer session owner's header toggle — the production path that opens the members
 * drawer without going through a participant entry, so a check can compare the two openings. */
export function membersDrawerToggle(page: Page) { return page.locator('.workspace-header-toggle--members') }

/** The document's current focus target by tag and accessible label, so a focus assertion can name
 * the real element instead of a hardcoded expectation. */
export async function activeElement(page: Page): Promise<{ tag: string; label: string }> {
  return page.evaluate(() => { const element = document.activeElement; return { tag: element?.tagName ?? '', label: element?.getAttribute('aria-label') ?? element?.textContent?.trim().slice(0, 40) ?? '' } })
}

/** The stage's real browser fullscreen state — the viewer's own fullscreen control target. */
export async function stageFullscreen(page: Page): Promise<boolean> {
  return page.evaluate(() => document.fullscreenElement?.classList.contains('screen-stage') ?? false)
}

/** The strip trigger located by DOM (the row's testid): getByRole cannot see an inert subtree, so
 * the inert-region checks need a locator that still resolves inside the inert main region. */
export function stripTriggerDom(page: Page, name: string) {
  return viewerStrip(page).locator('.voice-viewer-participant', { hasText: name }).getByTestId('viewer-participant-menu-trigger')
}

/** The strip trigger's inert state under an open drawer session: the inert main owns the surface,
 * so a hidden trigger would still be a focusable dead control — this reads the real inert edge. */
export async function stripTriggerInert(page: Page, name: string): Promise<boolean> {
  return stripTriggerDom(page, name).evaluate((element) => element.closest('[inert]') !== null)
}

/** Takes the connection's room away — the boundary's room admission must refuse every entry. */
export async function leaveRoom(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { __qaLeaveRoom?: () => void }).__qaLeaveRoom?.())
}

/** Renames a roster row through the live owner, so the strip's name overflow re-measures the very
 * name it presents — the scaled-text check drives a name that actually truncates to its ellipsis. */
export async function renameParticipant(page: Page, accountId: string, name: string): Promise<void> {
  await page.evaluate(([id, value]) => (window as unknown as { __qaSetName?: (accountId: string, name: string) => void }).__qaSetName?.(id, value), [accountId, name])
}

/** The strip name button by its stable roster index: the accessible label carries the live name, so
 * a renamed row is still located by the same index the overflow tooltip and aria-describedby use. */
export function stripNameAt(page: Page, index: number) { return viewerStrip(page).locator(`[data-roster-name="participant-${index}"]`) }