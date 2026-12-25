import { type Page, type Route } from '@playwright/test'

const KICK_ROUTE = '**/admin/accounts/qa-*/voice-kick'
const MEMBER_ROUTE = '**/members/qa-*'

export interface RosterMenuTestContext {
  kickPosts(): number
  kickRequests(): string[]
  confirmations(): string[]
  acceptConfirmation(value: boolean): void
  holdNextKick(): void
  rejectNextKick(): void
  releaseKick(): void
  memberRequests(): number
}

export interface RosterMenuSetup { profile?: 'ok' | 'missing'; query?: string }

/** Loads the mounted-panel roster fixture with the kick confirmation owner's dialog and POST
 * routed, plus the existing profile owner route the identity verification reads. */
export async function setupRosterMenuTest(page: Page, setup: RosterMenuSetup = {}): Promise<RosterMenuTestContext> {
  const confirmations: string[] = []
  const kickRequests: string[] = []
  let accept = true
  let kickPosts = 0
  let memberRequests = 0
  let holdNext = false
  let rejectNext = false
  let release: (() => void) | null = null
  page.on('dialog', (dialog) => { confirmations.push(dialog.message()); void (accept ? dialog.accept() : dialog.dismiss()) })
  await page.route(KICK_ROUTE, async (route: Route) => {
    kickPosts += 1
    kickRequests.push(route.request().url())
    if (holdNext) { holdNext = false; await new Promise<void>((resolve) => { release = resolve }) }
    // A definite retryable rejection (503), matching the kick owner's failure classification path.
    if (rejectNext) { rejectNext = false; await route.fulfill({ status: 503, json: { error: { message: 'Голосовой сервис временно недоступен.' } } }); return }
    await route.fulfill({ status: 200, json: { revoked_leases: 1 } })
  })
  await page.route(MEMBER_ROUTE, async (route: Route) => {
    memberRequests += 1
    if (setup.profile === 'missing') { await route.fulfill({ status: 503, json: { error: { message: 'Профиль временно недоступен.' } } }); return }
    const name = route.request().url().split('/qa-')[1]
    await route.fulfill({ json: { user_id: `qa-${name}`, login: name, display_name: name, role: 'MEMBER', presence: 'online' } })
  })
  await page.goto(`/tests/member_popover/roster_menu_fixture.html${setup.query ?? ''}`)
  return {
    kickPosts: () => kickPosts,
    kickRequests: () => [...kickRequests],
    confirmations: () => confirmations,
    acceptConfirmation: (value: boolean) => { accept = value },
    holdNextKick: () => { holdNext = true },
    rejectNextKick: () => { rejectNext = true },
    releaseKick: () => { release?.(); release = null },
    memberRequests: () => memberRequests,
  }
}

/** The row's real profile trigger (LMB entry) and the trailing menu trigger of one roster row.
 * The trigger is scoped to the members panel: the participant-card entries (packet 5) carry the
 * same accessible label for the same target, so a page-wide query is ambiguous where both mount. */
export function rowButton(page: Page, name: string) { return page.getByRole('button', { name: new RegExp(`^Профиль: ${name} ·`) }) }
export function rowTrigger(page: Page, name: string) { return page.getByTestId('members-panel').getByRole('button', { name: `Действия участника ${name}`, exact: true }) }

/** Opens the roster menu through the pointer anchor, the keyboard anchor or the trailing trigger. */
export async function openRosterMenu(page: Page, name: string, via: 'contextmenu' | 'keyboard' | 'trigger' = 'trigger'): Promise<void> {
  if (via === 'contextmenu') await rowButton(page, name).click({ button: 'right' })
  else if (via === 'keyboard') { await rowButton(page, name).focus(); await page.keyboard.press('Shift+F10') }
  else await rowTrigger(page, name).click()
}

export function menu(page: Page) { return page.getByTestId('participant-menu') }
export function itemNamed(page: Page, name: string) { return page.getByRole('menuitem', { name }) }
export function controlNamed(page: Page, name: string) { return page.getByRole('button', { name }) }
export function percentOutput(page: Page) { return page.getByRole('group', { name: 'Звук только для меня' }).locator('output') }
export function rosterFeedback(page: Page) { return page.getByTestId('roster-kick-feedback') }
/** The feedback block's participant identity line: the attempt is always attributed to one named participant. */
export function rosterKickTarget(page: Page) { return page.getByTestId('roster-kick-target') }

export interface QaVolumeEvent { action: string; accountId: string; volume: number; admitted: boolean }
export interface QaDmEvent { type: string; userID: string }

export async function volumeEvents(page: Page): Promise<QaVolumeEvent[]> {
  return page.evaluate(() => (window as unknown as { __qaVolumeEvents?: QaVolumeEvent[] }).__qaVolumeEvents ?? [])
}
export async function dmEvents(page: Page): Promise<QaDmEvent[]> {
  return page.evaluate(() => (window as unknown as { __qaDmEvents?: QaDmEvent[] }).__qaDmEvents ?? [])
}
export async function roster(page: Page): Promise<{ id: string; accountId: string; volume: number }[]> {
  return page.evaluate(() => (window as unknown as { __qaRoster?: () => { id: string; accountId: string; volume: number }[] }).__qaRoster?.() ?? [])
}
export async function setRole(page: Page, role: 'MEMBER' | 'ADMINISTRATOR'): Promise<void> {
  await page.evaluate((value) => (window as unknown as { __qaSetRole?: (role: 'MEMBER' | 'ADMINISTRATOR') => void }).__qaSetRole?.(value), role)
}
export async function removeParticipant(page: Page, accountId: string): Promise<void> {
  await page.evaluate((value) => (window as unknown as { __qaRemoveParticipant?: (accountId: string) => void }).__qaRemoveParticipant?.(value), accountId)
}
export async function changeSession(page: Page, accountId: string, sessionId: string): Promise<void> {
  await page.evaluate(({ accountId, sessionId }) => (window as unknown as { __qaChangeSession?: (accountId: string, sessionId: string) => void }).__qaChangeSession?.(accountId, sessionId), { accountId, sessionId })
}
export async function switchChannel(page: Page, id: string, name: string): Promise<void> {
  await page.evaluate(({ channelId, channelName }) => (window as unknown as { __qaSwitchChannel?: (id: string, name: string) => void }).__qaSwitchChannel?.(channelId, channelName), { channelId: id, channelName: name })
}
export async function warmMember(page: Page, accountId: string): Promise<void> {
  await page.evaluate(async (value) => { await (window as unknown as { __qaWarmMember?: (accountId: string) => Promise<void> }).__qaWarmMember?.(value) }, accountId)
}