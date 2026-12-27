import { fileURLToPath } from 'node:url'
import { type Page, type Route, expect, test } from '@playwright/test'
import { itemNamed, menu, warmMember } from './roster_menu_support'
import { watchEvents } from './roster_watch_support'

const SHOTS = '../../../../.out/issue-963-packet-6-tree/'

/** Loads the mounted real-drawer-chain tree+roster+card fixture with the profile owner route stubbed
 * and the target row's verified identity warmed. The tree entries are scoped to the nav sidebar: the
 * participant cards mount beside it and carry the very same accessible labels for the same targets. */
async function setupTreeMenuTest(page: Page): Promise<void> {
  await page.route('**/members/qa-*', async (route: Route) => { const name = route.request().url().split('/qa-')[1]; await route.fulfill({ json: { user_id: `qa-${name}`, login: name, display_name: name, role: 'MEMBER', presence: 'online' } }) })
  await page.goto('/tests/member_popover/voice_tree_drawer_fixture.html')
  await warmMember(page, 'qa-member')
}
const treeName = (page: Page, name: string) => page.locator('.sidebar').getByRole('button', { name: `Профиль: ${name}`, exact: true })
const treeTrigger = (page: Page, name: string) => page.locator('.sidebar').getByRole('button', { name: `Действия участника ${name}`, exact: true })
const treeRow = (page: Page, name: string) => page.locator('.sidebar .voice-member-row', { hasText: name })
const drawerOpen = async (page: Page): Promise<boolean> => page.getByTestId('members-panel').evaluate((element) => element.classList.contains('is-open'))

test.describe('active voice-tree menu — opening entries and guards', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }) })

  test('the left click on the tree name opens the real profile even with the drawer closed', async ({ page }) => {
    await setupTreeMenuTest(page)
    expect(await drawerOpen(page)).toBe(false)
    await treeName(page, 'member').click()
    expect(await drawerOpen(page)).toBe(true)
    await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'member', exact: true })).toBeVisible()
    await expect(page.getByTestId('member-popover')).toHaveCount(1)
    await expect(menu(page)).toHaveCount(0)
  })

  test('right click on the tree row opens the menu for the same target without the profile', async ({ page }) => {
    await setupTreeMenuTest(page)
    await treeName(page, 'member').click({ button: 'right' })
    expect(await drawerOpen(page)).toBe(true)
    await expect(menu(page)).toBeVisible()
    await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником member')
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    await expect(page.locator('.category-context-menu')).toHaveCount(0)
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'tree-menu-open.png', import.meta.url)) })
  })

  test('Shift+F10 opens the menu for the focused tree name and Escape returns focus to it', async ({ page }) => {
    await setupTreeMenuTest(page)
    await treeName(page, 'member').focus()
    await page.keyboard.press('Shift+F10')
    await expect(menu(page)).toBeVisible()
    await expect(itemNamed(page, 'Открыть профиль')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(treeName(page, 'member')).toBeFocused()
  })

  test('the ContextMenu key opens the menu for the focused tree trigger and Escape returns to it', async ({ page }) => {
    await setupTreeMenuTest(page)
    await treeTrigger(page, 'member').focus()
    await page.keyboard.press('ContextMenu')
    await expect(menu(page)).toBeVisible()
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(treeTrigger(page, 'member')).toBeFocused()
  })

  test('the trailing trigger opens the menu exactly once with no profile or watch side effect', async ({ page }) => {
    await setupTreeMenuTest(page)
    await treeTrigger(page, 'member').click()
    await expect(menu(page)).toHaveCount(1)
    await expect(page.getByTestId('member-popover')).toHaveCount(0)
    expect(await watchEvents(page)).toHaveLength(0)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(treeTrigger(page, 'member')).toBeFocused()
  })

  test('the self row stays entry-free, the account-less row keeps a disabled profile and no menu', async ({ page }) => {
    await setupTreeMenuTest(page)
    const sidebar = page.locator('.sidebar')
    // The connected room has two entries. Another channel has a separate preview profile.
    await expect(sidebar.getByTestId('voice-member-rows').getByRole('button', { name: /^Профиль:/ })).toHaveCount(2)
    await expect(sidebar.locator('.voice-roster-preview').getByRole('button', { name: 'Профиль: покойный', exact: true })).toBeEnabled()
    await expect(sidebar.getByRole('button', { name: /^Профиль:/ })).toHaveCount(3)
    await expect(page.locator('.sidebar').getByRole('button', { name: 'Профиль: Вы' })).toHaveCount(0)
    await expect(page.locator('.sidebar').getByTestId('voice-tree-menu-trigger')).toHaveCount(1)
    await expect(treeName(page, 'гость')).toBeDisabled()
    // Unhandled rows keep the section's existing fall-through: the category menu answers, Escape closes it.
    await treeRow(page, 'гость').click({ button: 'right' })
    await expect(menu(page)).toHaveCount(0)
    await page.keyboard.press('Escape')
    await treeRow(page, 'Вы').click({ button: 'right' })
    await expect(menu(page)).toHaveCount(0)
  })

  test('the trigger reveals on row hover for a precise pointer', async ({ page }) => {
    await setupTreeMenuTest(page)
    const trigger = treeTrigger(page, 'member')
    await expect(trigger).toHaveCSS('opacity', '0')
    await treeRow(page, 'member').hover()
    await expect(trigger).toHaveCSS('opacity', '1')
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'tree-hover-trigger.png', import.meta.url)) })
  })
})

test.describe('active voice-tree menu — touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  // The aria-label and outside-tap close live in the entries and drawer-session leaves (same real chain).
  test('the trigger stays visible for touch and a tap opens the menu', async ({ page }) => {
    await setupTreeMenuTest(page)
    // The real drawer chain starts with the nav drawer closed: the touch entry opens it first.
    await page.locator('.workspace-header-toggle--nav').click()
    await expect(page.getByTestId('nav-sidebar')).toHaveClass(/is-open/)
    const trigger = treeTrigger(page, 'member')
    await expect(trigger).toBeVisible()
    await expect(trigger).toHaveCSS('opacity', '1')
    await trigger.tap()
    expect(await drawerOpen(page)).toBe(true)
    await expect(menu(page)).toBeVisible()
    await page.screenshot({ path: fileURLToPath(new URL(SHOTS + 'tree-touch-390.png', import.meta.url)) })
  })
})