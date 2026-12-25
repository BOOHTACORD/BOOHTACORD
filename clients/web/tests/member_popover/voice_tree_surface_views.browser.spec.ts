import { expect, test } from '@playwright/test'
import { itemNamed, menu, removeParticipant } from './roster_menu_support'
import { drawerScrim, holdReveal, membersPanel, openPanelView, profileDialog, releaseReveal, selectDirectMessageView, setSurfaceActor, setupTreeSurfaceTest, setupTreeSurfaceTestUnverified, surfaceInert, surfaceTreeName, surfaceTreeTrigger, surfaceView, toggleNavDrawer } from './voice_tree_surface_probe'

// View-availability leaf (issue #963 U09 B packet 6 views): a direct message or an open panel
// unmounts the persistent members panel, but the voice tree stays visible and its rows stay real
// and authorized. The composition boundary presents the very same surface once — temporarily,
// reachable and single — for the tree's profile (LMB) and menu entries; the selected DM, an
// unsaved settings draft and the search session must all survive the surface session untouched.

test.describe('tree participant surface across active views', () => {
  test('DM narrow: the profile entry opens the popover and Escape restores the usable nav origin', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await setupTreeSurfaceTest(page)
    await selectDirectMessageView(page)
    await toggleNavDrawer(page)
    await expect(surfaceTreeName(page, 'member')).toBeEnabled()
    await surfaceTreeName(page, 'member').click()
    await expect(profileDialog(page)).toBeVisible()
    await expect(membersPanel(page)).toHaveClass(/is-open/)
    await page.keyboard.press('Escape')
    await expect(profileDialog(page)).toHaveCount(0)
    await expect(membersPanel(page)).toHaveCount(0)
    await expect(page.getByTestId('nav-sidebar')).toHaveClass(/is-open/)
    await expect(surfaceTreeName(page, 'member')).toBeFocused()
    expect(await surfaceView(page)).toEqual({ dm: true, panel: 'none' })
  })

  test('profile panel wide: the menu opens over the settings view and the unsaved draft survives', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await setupTreeSurfaceTest(page)
    await openPanelView(page, 'profile')
    await page.getByTestId('profile-draft').fill('Несохранённое имя')
    await surfaceTreeTrigger(page, 'member').click()
    await expect(menu(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(membersPanel(page)).toHaveCount(0)
    await expect(drawerScrim(page)).toHaveCount(0)
    await expect(page.getByTestId('profile-panel-stand-in')).toBeVisible()
    await expect(page.getByTestId('profile-draft')).toHaveValue('Несохранённое имя')
    expect(await surfaceView(page)).toEqual({ dm: false, panel: 'profile' })
  })

  test('DM wide: the temporary surface offers no watch command while no screen viewer owner exists', async ({ page }) => {
    // Issue #963 U09 B cross-view follow-up: the connection keeps its live cards while the DM owns
    // the view and no screen viewer owner is mounted — the presented surface must not offer a
    // watch command that could only silently no-op; the rest of the menu and the view stay real.
    await page.setViewportSize({ width: 1440, height: 900 })
    await setupTreeSurfaceTest(page)
    await selectDirectMessageView(page)
    await surfaceTreeTrigger(page, 'member').click()
    await expect(menu(page)).toBeVisible()
    await expect(itemNamed(page, 'Открыть профиль')).toBeVisible()
    await expect(itemNamed(page, 'Смотреть экран')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(membersPanel(page)).toHaveCount(0)
    expect(await surfaceView(page)).toEqual({ dm: true, panel: 'none' })
  })

  test('DM wide: an actor drift during the reveal refuses the hand-off and strands nothing', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await setupTreeSurfaceTest(page)
    await selectDirectMessageView(page)
    await holdReveal(page)
    await surfaceTreeTrigger(page, 'member').click()
    await expect(membersPanel(page)).toHaveClass(/is-open/)
    await setSurfaceActor(page, 'qa-other')
    await releaseReveal(page)
    await expect(menu(page)).toHaveCount(0)
    await expect(membersPanel(page)).toHaveCount(0)
    await expect(drawerScrim(page)).toHaveCount(0)
    expect(await surfaceView(page)).toEqual({ dm: true, panel: 'none' })
  })

  test('DM narrow: a target that leaves during the pending reveal refuses and the nav session survives', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await setupTreeSurfaceTest(page)
    await selectDirectMessageView(page)
    await toggleNavDrawer(page)
    await holdReveal(page)
    await surfaceTreeTrigger(page, 'member').click()
    await expect(membersPanel(page)).toHaveClass(/is-open/)
    await removeParticipant(page, 'qa-member')
    await releaseReveal(page)
    await expect(menu(page)).toHaveCount(0)
    await expect(membersPanel(page)).toHaveCount(0)
    await expect(page.getByTestId('nav-sidebar')).toHaveClass(/is-open/)
    await expect.poll(() => surfaceInert(page, 'nav-sidebar')).toBe(false)
    expect(await surfaceView(page)).toEqual({ dm: true, panel: 'none' })
  })

  test('DM wide: an unverified target gets the restricted menu and the popover falls back honestly', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await setupTreeSurfaceTestUnverified(page)
    await selectDirectMessageView(page)
    await surfaceTreeTrigger(page, 'member').click()
    await expect(menu(page)).toBeVisible()
    await expect(itemNamed(page, 'Открыть профиль')).toBeVisible()
    await expect(itemNamed(page, 'Написать сообщение')).toHaveCount(0)
    await itemNamed(page, 'Открыть профиль').click()
    await expect(profileDialog(page)).toBeVisible()
    await expect(profileDialog(page).getByText('Повторить загрузку профиля')).toBeVisible()
  })

  test('DM narrow: the self row and the account-less row stay entry-free and keep the fall-through', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await setupTreeSurfaceTest(page)
    await selectDirectMessageView(page)
    await toggleNavDrawer(page)
    await expect(page.locator('.sidebar').getByRole('button', { name: 'Профиль: Вы', exact: true })).toHaveCount(0)
    await expect(page.locator('.sidebar').getByRole('button', { name: 'Действия участника Вы', exact: true })).toHaveCount(0)
    await expect(surfaceTreeName(page, 'гость')).toBeDisabled()
    await expect(page.locator('.sidebar').getByRole('button', { name: 'Действия участника гость', exact: true })).toHaveCount(0)
    await page.locator('.sidebar .voice-member-row', { hasText: 'гость' }).click({ button: 'right', position: { x: 2, y: 8 } })
    await expect(page.locator('.category-context-menu')).toBeVisible()
    await expect(menu(page)).toHaveCount(0)
  })
})