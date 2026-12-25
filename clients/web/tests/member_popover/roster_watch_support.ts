import { type Page, type Route } from '@playwright/test'

/** One hand-off to the existing screen owner: the source id plus the real media element tags
 * ScreenViewer bound when it emitted the select event. */
export interface QaWatchEvent { id: string; video: string | null; audio: string | null }

interface RosterWatchWindow {
  __qaWatchEvents?: QaWatchEvent[]
  __qaSetCards?: (cards: unknown[]) => void
  __qaReusedSession?: (accountId: string, sessionId: string) => void
  __qaSwitchRoom?: (id: string, name: string) => void
  __qaSetAccountID?: (value: string | undefined) => void
  __qaSetPanel?: (panel: 'none' | 'admin' | 'audio' | 'profile') => void
  __qaPanel?: () => string
  __qaWarmMember?: (accountId: string) => Promise<void>
}

const MEMBER_ROUTE = '**/members/qa-*'

/** Loads the mounted roster+composition fixture with the existing profile owner route stubbed and
 * the target row's verified identity warmed, so the opening capture and the dispatch compare a
 * stable user id (the async directory lookup would otherwise read as identity drift). */
export async function setupRosterWatchTest(page: Page): Promise<void> {
  await page.route(MEMBER_ROUTE, async (route: Route) => {
    const name = route.request().url().split('/qa-')[1]
    await route.fulfill({ json: { user_id: `qa-${name}`, login: name, display_name: name, role: 'MEMBER', presence: 'online' } })
  })
  await page.goto('/tests/member_popover/roster_watch_fixture.html')
  await warmMember(page, 'qa-member')
}

/** Settles the existing identity owner's verification of one roster row before the menu opens. */
export async function warmMember(page: Page, accountId: string): Promise<void> {
  await page.evaluate(async (value) => { await (window as unknown as RosterWatchWindow).__qaWarmMember?.(value) }, accountId)
}

export async function watchEvents(page: Page): Promise<QaWatchEvent[]> {
  return page.evaluate(() => (window as unknown as RosterWatchWindow).__qaWatchEvents ?? [])
}
export async function setCards(page: Page, cards: unknown[]): Promise<void> {
  await page.evaluate((value) => (window as unknown as RosterWatchWindow).__qaSetCards?.(value), cards)
}
/** Replaces the row's session while the owner's card keeps the very same source id — the ID-reuse
 * drift a stale menu must never execute against a replacement session. */
export async function replaceSessionReusingSource(page: Page, accountId: string, sessionId: string): Promise<void> {
  await page.evaluate(({ accountId: account, sessionId: session }) => (window as unknown as RosterWatchWindow).__qaReusedSession?.(account, session), { accountId, sessionId })
}
export async function switchRoom(page: Page, id: string, name: string): Promise<void> {
  await page.evaluate(({ channelId, channelName }) => (window as unknown as RosterWatchWindow).__qaSwitchRoom?.(channelId, channelName), { channelId: id, channelName: name })
}
export async function setAccountID(page: Page, value: string | undefined): Promise<void> {
  await page.evaluate((account) => (window as unknown as RosterWatchWindow).__qaSetAccountID?.(account), value)
}
/** Moves the view WorkspaceMain renders: an open panel view unmounts the pane's real screen
 * viewer owner while the connection keeps its live cards — the cross-view watch-owner state. */
export async function setViewPanel(page: Page, panel: 'none' | 'admin' | 'audio' | 'profile'): Promise<void> {
  await page.evaluate((value) => (window as unknown as RosterWatchWindow).__qaSetPanel?.(value), panel)
}
/** The view state the specs read back: a refused or unavailable watch must leave it untouched. */
export async function viewPanel(page: Page): Promise<string> {
  return page.evaluate(() => (window as unknown as RosterWatchWindow).__qaPanel?.() ?? 'none')
}