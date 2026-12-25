import { type Page, type Route } from '@playwright/test'

const KICK_ROUTE = '**/admin/accounts/qa-*/voice-kick'

export interface QaMenuEvent { type: string; detail?: Record<string, unknown> }

export interface MenuTestContext {
  kickPosts(): number
  confirmations(): string[]
  acceptConfirmation(value: boolean): void
  holdNextKick(): void
  releaseKick(): void
}

/** Loads the participant-menu fixture with the kick confirmation owner's dialog and POST routed. */
export async function setupMenuTest(page: Page, query = ''): Promise<MenuTestContext> {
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
  await page.goto(`/tests/member_popover/participant_menu_fixture.html${query}`)
  // The menu teleports to body, so it renders in the app's Inter face, which swaps in with
  // font-display: swap. Measuring geometry before the swap lands races fallback vs final text
  // metrics (scroll reveals drift by the metric delta); force the face to settle first so
  // placement and scroll arithmetic run against one stable metric set.
  await page.evaluate(async () => { await document.fonts.load('1em Inter'); await document.fonts.ready })
  return {
    kickPosts: () => kickPosts,
    confirmations: () => confirmations,
    acceptConfirmation: (value: boolean) => { accept = value },
    holdNextKick: () => { holdNext = true },
    releaseKick: () => { release?.(); release = null },
  }
}

/** Opens the menu through the pointer anchor, the keyboard anchor or the visible trailing trigger. */
export async function openMenu(page: Page, via: 'contextmenu' | 'keyboard' | 'trigger' = 'trigger'): Promise<void> {
  if (via === 'contextmenu') await page.getByTestId('member-row').click({ button: 'right' })
  else if (via === 'keyboard') { await page.getByTestId('member-row').focus(); await page.keyboard.press('Shift+F10') }
  else await page.getByTestId('member-menu-trigger').click()
}

export function menu(page: Page) { return page.getByTestId('participant-menu') }
export function itemNamed(page: Page, name: string) { return page.getByRole('menuitem', { name }) }
export function controlNamed(page: Page, name: string) { return page.getByRole('button', { name }) }
export function percentOutput(page: Page) { return page.getByRole('group', { name: 'Звук только для меня' }).locator('output') }

export async function menuEvents(page: Page): Promise<QaMenuEvent[]> {
  return page.evaluate(() => (window as unknown as { __qaMenu?: { events: QaMenuEvent[] } }).__qaMenu?.events ?? [])
}

export async function clearMenuEvents(page: Page): Promise<void> {
  await page.evaluate(() => { (window as unknown as { __qaMenu?: { events: unknown[] } }).__qaMenu?.events.splice(0) })
}

/** True while the live focus sits inside the open menu surface. */
export async function focusInsideMenu(page: Page): Promise<boolean> {
  return page.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="participant-menu"]')))
}

/** Mutates one authority field and clicks the action in the same task, so the dispatch
 * revalidation gate races the mutation exactly as a live owner handoff would. */
export async function mutateAuthorityAndClick(page: Page, path: string, value: unknown, action: string): Promise<void> {
  await page.evaluate(({ path, value, action }) => {
    const hooks = window as unknown as { __qaMenu: { authority: Record<string, unknown> } }
    const keys = path.split('.')
    let node = hooks.__qaMenu.authority
    for (const key of keys.slice(0, -1)) node = node[key] as Record<string, unknown>
    node[keys[keys.length - 1]] = value
    ;(document.querySelector(`[data-menu-action="${action}"]`) as HTMLButtonElement | null)?.click()
  }, { path, value, action })
}