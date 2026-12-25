import { expect, test } from '@playwright/test'
import { type Page } from '@playwright/test'
import { menu } from './roster_menu_support'
import { categorySurfaceMenu, drawerScrim, openPanelView, selectDirectMessageView, setupTreeSurfaceTest, surfaceMemberRow, surfaceTreeName, surfaceTreeTrigger, toggleNavDrawer } from './voice_tree_surface_probe'

// Mounted-surface availability leaf (issue #963 U09 B follow-up, packet 6 views): the tree's
// participant rows stay real and authorized in every view — a direct message or an open panel
// unmounts the persistent panel, but the composition boundary presents the very same surface once,
// temporarily and reachable, for the entries. The outdated total-absence expectations of the
// mounted-boundary leaf are replaced here only where the service now works; the entry-free rows
// keep the section's existing fall-through and the normal channel view keeps every entry valid.
// On narrow the closed mobile drawer hides the tree, so the rows are reached through the real
// composable's nav toggle, exactly the production mobile flow.
const membersPanel = (page: Page) => page.getByTestId('members-panel')
const navSidebar = (page: Page) => page.getByTestId('nav-sidebar')

test.describe('tree participant surface availability across active views', () => {
  test('DM narrow: the row contextmenu opens the participant surface and Escape restores the nav session', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await setupTreeSurfaceTest(page)
    await selectDirectMessageView(page)
    await toggleNavDrawer(page)
    await expect(navSidebar(page)).toHaveClass(/is-open/)
    await expect(surfaceTreeTrigger(page, 'member')).toBeVisible()
    await expect(surfaceTreeName(page, 'member')).toBeEnabled()
    await surfaceMemberRow(page, 'member').click({ button: 'right', position: { x: 2, y: 8 } })
    await expect(menu(page)).toBeVisible()
    await expect(categorySurfaceMenu(page)).toHaveCount(0)
    await expect(membersPanel(page)).toHaveClass(/is-open/)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(membersPanel(page)).toHaveCount(0)
    await expect(navSidebar(page)).toHaveClass(/is-open/)
  })

  test('DM wide: the entries are available and the menu opens on the temporary surface', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await setupTreeSurfaceTest(page)
    await selectDirectMessageView(page)
    await expect(surfaceTreeTrigger(page, 'member')).toBeVisible()
    await expect(surfaceTreeName(page, 'member')).toBeEnabled()
    await surfaceTreeTrigger(page, 'member').click()
    await expect(menu(page)).toBeVisible()
    await expect(membersPanel(page)).toHaveClass(/is-open/)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(membersPanel(page)).toHaveCount(0)
    await expect(drawerScrim(page)).toHaveCount(0)
  })

  test('admin panel wide: the entries stay available while the panel owns the view', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await setupTreeSurfaceTest(page)
    await openPanelView(page, 'admin')
    await expect(surfaceTreeTrigger(page, 'member')).toBeVisible()
    await expect(surfaceTreeName(page, 'member')).toBeEnabled()
    await surfaceTreeTrigger(page, 'member').click()
    await expect(menu(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('admin-panel-stand-in')).toBeVisible()
  })

  test('search narrow: the entries stay available while the search session owns the view', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await setupTreeSurfaceTest(page)
    await openPanelView(page, 'search')
    await toggleNavDrawer(page)
    await expect(surfaceTreeTrigger(page, 'member')).toBeVisible()
    await expect(surfaceTreeName(page, 'member')).toBeEnabled()
    await surfaceTreeTrigger(page, 'member').click()
    await expect(menu(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(page.getByTestId('search-aside-panel')).toBeVisible()
  })

  test('the normal channel view keeps every entry available and the menu opens', async ({ page }) => {
    await setupTreeSurfaceTest(page)
    await expect(surfaceTreeTrigger(page, 'member')).toBeVisible()
    await expect(surfaceTreeName(page, 'member')).toBeEnabled()
    await surfaceTreeTrigger(page, 'member').click()
    await expect(menu(page)).toBeVisible()
    await expect(membersPanel(page)).toHaveClass(/is-open/)
  })
})