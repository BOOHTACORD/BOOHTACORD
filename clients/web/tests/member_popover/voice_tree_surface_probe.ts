import { type Locator, type Page, type Route } from '@playwright/test'
import { changeSession, warmMember } from './roster_menu_support'

// Spec-side probes for the mounted-boundary voice-tree leaf. Pure by construction — type-only
// Playwright imports plus the pure roster helpers — so the Node test loader never pulls the
// fixture's Vite-env-dependent chain into discovery.
export { changeSession }
export const setupTreeSurfaceTest = async (page: Page): Promise<void> => {
  await page.route('**/members/qa-*', async (route: Route) => { const name = route.request().url().split('/qa-')[1]; await route.fulfill({ json: { user_id: `qa-${name}`, login: name, display_name: name, role: 'MEMBER', presence: 'online' } }) })
  await page.goto('/tests/member_popover/voice_tree_surface_fixture.html')
  await warmMember(page, 'qa-member')
}
/** The same fixture with the member profile unavailable and the directory never warmed: the row
 * stays a real roster row, but its identity stays unverified — the menu's restricted set and the
 * popover's honest fallback are the only surfaces that may render for it. */
export const setupTreeSurfaceTestUnverified = async (page: Page): Promise<void> => {
  await page.route('**/members/qa-*', async (route: Route) => { const name = route.request().url().split('/qa-')[1]; if (name === 'member') { await route.fulfill({ status: 503, json: { error: { message: 'Профиль временно недоступен.' } } }); return } await route.fulfill({ json: { user_id: `qa-${name}`, login: name, display_name: name, role: 'MEMBER', presence: 'online' } }) })
  await page.goto('/tests/member_popover/voice_tree_surface_fixture.html')
}
/** The root's view state the fixture drives: a direct message and/or an open panel unmount the
 * persistent surface; the view must survive a surface session untouched. */
export interface SurfaceView { dm: boolean; panel: string }
export const surfaceView = (page: Page): Promise<SurfaceView | undefined> => page.evaluate(() => (window as unknown as { __qaView?: () => SurfaceView }).__qaView?.())
export const surfaceTreeTrigger = (page: Page, name: string): Locator => page.locator('.sidebar').getByRole('button', { name: `Действия участника ${name}`, exact: true })
export const surfaceTreeName = (page: Page, name: string): Locator => page.locator('.sidebar').getByRole('button', { name: `Профиль: ${name}`, exact: true })
export const membersPanel = (page: Page): Locator => page.getByTestId('members-panel')
export const profileDialog = (page: Page): Locator => page.getByRole('dialog', { name: 'Профиль участника' })
/** The member row itself: right-clicking its avatar corner exercises the row's contextmenu path
 * without depending on any child control's enabled state. */
export const surfaceMemberRow = (page: Page, name: string): Locator => page.locator('.sidebar .voice-member-row', { hasText: name })
export const categorySurfaceMenu = (page: Page): Locator => page.locator('.category-context-menu')
export const drawerScrim = (page: Page): Locator => page.locator('.drawer-scrim')
export const surfaceInert = (page: Page, id: string): Promise<boolean> => page.locator(`#${id}`).evaluate((element) => (element as HTMLElement).inert)
export const selectDirectMessageView = (page: Page): Promise<void> => page.evaluate(() => (window as unknown as { __qaSelectDirectMessage?: () => void }).__qaSelectDirectMessage?.())
export const openPanelView = (page: Page, panel: 'admin' | 'audio' | 'profile' | 'search'): Promise<void> => page.evaluate((value) => (window as unknown as { __qaOpenPanel?: (panel: string) => void }).__qaOpenPanel?.(value), panel)
export const toggleNavDrawer = (page: Page): Promise<void> => page.evaluate(() => (window as unknown as { __qaToggleNav?: () => void }).__qaToggleNav?.())
export const holdReveal = (page: Page): Promise<void> => page.evaluate(() => (window as unknown as { __qaHoldReveal?: () => void }).__qaHoldReveal?.())
export const releaseReveal = (page: Page): Promise<void> => page.evaluate(() => (window as unknown as { __qaReleaseReveal?: () => void }).__qaReleaseReveal?.())
export const voiceLeaving = (page: Page): Promise<void> => page.evaluate(() => (window as unknown as { __qaVoiceLeaving?: () => void }).__qaVoiceLeaving?.())
export const dmEvents = (page: Page): Promise<{ type: string; userID: string }[]> => page.evaluate(() => (window as unknown as { __qaDmEvents?: { type: string; userID: string }[] }).__qaDmEvents ?? [])
export const switchSurfaceRoom = (page: Page, id: string, name: string): Promise<void> => page.evaluate(({ channelId, channelName }) => (window as unknown as { __qaSwitchRoom?: (id: string, name: string) => void }).__qaSwitchRoom?.(channelId, channelName), { channelId: id, channelName: name })
export const switchSurfaceRoomKeepRoster = (page: Page, id: string, name: string): Promise<void> => page.evaluate(({ channelId, channelName }) => (window as unknown as { __qaSwitchRoomKeepRoster?: (id: string, name: string) => void }).__qaSwitchRoomKeepRoster?.(channelId, channelName), { channelId: id, channelName: name })
export const voiceLeavingKeepRoster = (page: Page): Promise<void> => page.evaluate(() => (window as unknown as { __qaVoiceLeavingKeepRoster?: () => void }).__qaVoiceLeavingKeepRoster?.())
export const setSurfaceActor = (page: Page, accountId: string | undefined): Promise<void> => page.evaluate((value) => (window as unknown as { __qaSetAccountID?: (accountId: string | undefined) => void }).__qaSetAccountID?.(value), accountId)
/** Dispatches the tree menu entry and then the profile entry of one participant within a single
 * task — the same settle window — so the second claim supersedes the first exactly like a rapid
 * double entry; the optional removal lands in the same task, before either hand-off re-admits. */
export const rapidTreeMenuThenProfile = (page: Page, name: string, removeAccountId?: string): Promise<void> => page.evaluate(({ menuLabel, profileLabel, remove }) => {
  const trigger = (label: string): void => { document.querySelector<HTMLButtonElement>(`.sidebar button[aria-label="${label}"]`)?.click() }
  trigger(menuLabel); trigger(profileLabel)
  if (remove) (window as unknown as { __qaRemoveParticipant?: (id: string) => void }).__qaRemoveParticipant?.(remove)
}, { menuLabel: `Действия участника ${name}`, profileLabel: `Профиль: ${name}`, remove: removeAccountId })