import { type Locator, type Page, type Route } from '@playwright/test'
import type { TopologyChannel } from '../../src/channel/topology_client'
import { warmMember } from './roster_menu_support'

// Spec-side probes shared by the drawer focus and hand-off leaves. Pure by construction — type-only
// Playwright and topology imports, no production module — so the Node test loader never pulls the
// fixture's connection-side imports into discovery. The fixture keeps its own window hooks.
export const setupTreeDrawerTest = async (page: Page): Promise<void> => {
  await page.route('**/members/qa-*', async (route: Route) => { const name = route.request().url().split('/qa-')[1]; await route.fulfill({ json: { user_id: `qa-${name}`, login: name, display_name: name, role: 'MEMBER', presence: 'online' } }) })
  await page.goto('/tests/member_popover/voice_tree_drawer_fixture.html')
  await warmMember(page, 'qa-member')
}
export const treeTrigger = (page: Page, name: string): Locator => page.locator('.sidebar').getByRole('button', { name: `Действия участника ${name}`, exact: true })
export const treeName = (page: Page, name: string): Locator => page.locator('.sidebar').getByRole('button', { name: `Профиль: ${name}`, exact: true })
export const cardMenuTrigger = (page: Page, name: string): Locator => page.locator('#main-region').getByRole('button', { name: `Действия участника ${name}`, exact: true })
export const cardName = (page: Page, name: string): Locator => page.locator('#main-region').getByRole('button', { name: `Профиль: ${name}`, exact: true })
/** A usable origin: the trigger holds focus, sits outside any inert region, has a box and answers
 * a hit test at its center — the real post-hand-off state, never a hardcoded expectation. */
export const originUsable = (page: Page, trigger: Locator): Promise<boolean> => trigger.evaluate((el) => { const r = el.getBoundingClientRect(); const t = r.width && r.height ? document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) : null; return document.activeElement === el && !el.closest('[inert]') && t !== null && (t === el || el.contains(t)) })
export const selectRoom = (page: Page, id: string, kind: TopologyChannel['kind']): Promise<void> => page.evaluate(([roomId, roomKind]) => { (window as unknown as { __qaSelectRoom?: (id: string, kind: string) => void }).__qaSelectRoom?.(roomId, roomKind) }, [id, kind])