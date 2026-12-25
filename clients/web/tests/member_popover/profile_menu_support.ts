import { expect, type Page, type Route } from '@playwright/test'

// Pure spec-side support for the packet 7 profile-entry leaf (issue #963 U09 B): the directory
// owner's list and single-member routes plus the fixture hooks' typed readers. The fixture itself
// (Vite env) is never imported here — specs keep importing only this pure module.
const MEMBER_LIST_ROUTE = '**/members?limit=100'
const MEMBER_ROUTE = '**/members/qa-*'
const DIRECTORY_MEMBERS = [
  { user_id: 'qa-self', login: 'self', display_name: 'self', role: 'ADMINISTRATOR', presence: 'online' },
  { user_id: 'qa-directory', login: 'directory', display_name: 'directory', role: 'MEMBER', presence: 'online' },
]

/** Loads the mounted-panel profile-entry fixture with the directory owner's real routes. */
export async function setupProfileMenuTest(page: Page): Promise<void> {
  await page.route(MEMBER_LIST_ROUTE, async (route: Route) => { await route.fulfill({ json: { members: DIRECTORY_MEMBERS } }) })
  await page.route(MEMBER_ROUTE, async (route: Route) => {
    const name = route.request().url().split('/qa-')[1]
    await route.fulfill({ json: { user_id: `qa-${name}`, login: name, display_name: name, role: 'MEMBER', presence: 'online' } })
  })
  await page.goto('/tests/member_popover/profile_menu_fixture.html')
}

/** The row's real profile trigger (LMB entry) in either view — the roster row and the guild row
 * share the `Профиль: {name} · {status}` accessible-name contract and only one view is active. */
export function rowButton(page: Page, name: string) { return page.getByRole('button', { name: new RegExp(`^Профиль: ${name} ·`) }) }
export function popover(page: Page) { return page.getByTestId('member-popover') }
export function popoverTrigger(page: Page) { return page.getByTestId('member-popover-menu-trigger') }
export function menu(page: Page) { return page.getByTestId('participant-menu') }
export function itemNamed(page: Page, name: string) { return page.getByRole('menuitem', { name }) }
export function percentOutput(page: Page) { return page.getByRole('group', { name: 'Звук только для меня' }).locator('output') }

/** Opens the roster row's profile and waits for the loaded popover identity. */
export async function openRosterProfile(page: Page, name: string): Promise<void> {
  await rowButton(page, name).click()
  await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
}

/** Switches the panel to its guild directory view through the fixture hook and the real store. */
export async function showGuildRoster(page: Page): Promise<void> {
  await page.evaluate(async () => { await (window as unknown as { __qaShowGuildRoster?: () => Promise<void> }).__qaShowGuildRoster?.() })
  await expect(page.locator('.members-guild-roster')).toBeVisible()
}

/** Warms the existing directory owner's identity lookup before the menu opens, exactly like the
 * roster leaf does — the opening snapshot then carries the verified profile user id. */
export async function warmMember(page: Page, accountId: string): Promise<void> {
  await page.evaluate(async (value) => { await (window as unknown as { __qaWarmMember?: (accountId: string) => Promise<void> }).__qaWarmMember?.(value) }, accountId)
}

/** Holds the directory owner's single-member route for one account behind a delay, so the roster
 * composition's cold lookup lands after the menu opens — the real delayed-directory handshake on
 * the external boundary. Registered after `setupProfileMenuTest`, the later route wins the match. */
export async function holdDirectoryMember(page: Page, accountId: string, holdMs = 600): Promise<void> {
  const name = accountId.slice(3)
  await page.route(`**/members/${accountId}`, async (route: Route) => {
    await new Promise((resolve) => setTimeout(resolve, holdMs))
    await route.fulfill({ json: { user_id: accountId, login: name, display_name: name, role: 'MEMBER', presence: 'online' } })
  })
}

/** Switches the fixture root's actor binding mid-session — the real account-switch drift edge. */
export async function switchActor(page: Page, accountId: string): Promise<void> {
  await page.evaluate((value) => { (window as unknown as { __qaSwitchActor?: (accountId: string) => void }).__qaSwitchActor?.(value) }, accountId)
}

/** The menu's verification-pending note — the cold-directory handshake's waiting state. */
export function verificationNote(page: Page) { return page.getByTestId('participant-menu-verification') }

export interface QaVolumeEvent { action: string; accountId: string; volume: number; admitted: boolean }
export interface QaDmEvent { type: string; userID: string }

export async function volumeEvents(page: Page): Promise<QaVolumeEvent[]> {
  return page.evaluate(() => (window as unknown as { __qaVolumeEvents?: QaVolumeEvent[] }).__qaVolumeEvents ?? [])
}
export async function dmEvents(page: Page): Promise<QaDmEvent[]> {
  return page.evaluate(() => (window as unknown as { __qaDmEvents?: QaDmEvent[] }).__qaDmEvents ?? [])
}
export async function rosterVolume(page: Page): Promise<{ id: string; accountId: string; volume: number }[]> {
  return page.evaluate(() => (window as unknown as { __qaRoster?: () => { id: string; accountId: string; volume: number }[] }).__qaRoster?.() ?? [])
}