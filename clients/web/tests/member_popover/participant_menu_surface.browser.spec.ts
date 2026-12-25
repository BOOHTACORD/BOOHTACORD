import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { controlNamed, itemNamed, menu, menuEvents, openMenu, percentOutput, setupMenuTest, type MenuTestContext } from './participant_menu_support'

let context: MenuTestContext

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  context = await setupMenuTest(page)
})

test('opens from the pointer anchor with the resolved applicable set and the separate volume group', async ({ page }) => {
  await openMenu(page, 'contextmenu')
  await expect(menu(page)).toBeVisible()
  await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником owner')
  for (const name of ['Открыть профиль', 'Написать сообщение', 'Смотреть экран', 'Отключить от голоса...']) {
    await expect(itemNamed(page, name)).toBeVisible()
  }
  await expect(page.getByRole('group', { name: 'Звук только для меня' })).toBeVisible()
  await expect(page.getByRole('slider')).toBeVisible()
  await page.screenshot({ path: fileURLToPath(new URL('../../../../.out/issue-963-packet-2-menu/menu-1440-root100.png', import.meta.url)) })
})

test('opens from the keyboard anchor with focus on the first action', async ({ page }) => {
  await openMenu(page, 'keyboard')
  await expect(menu(page)).toBeVisible()
  await expect(itemNamed(page, 'Открыть профиль')).toBeFocused()
})

test('the visible trailing trigger opens the menu without firing the row profile action', async ({ page }) => {
  await openMenu(page, 'trigger')
  await expect(menu(page)).toBeVisible()
  const types = (await menuEvents(page)).map((event) => event.type)
  expect(types).not.toContain('row-click')
})

test('shows only the applicable commands for the current authority', async ({ page }) => {
  await page.evaluate(() => {
    const hooks = window as unknown as { __qaMenu: { authority: { actor: { role: string }; screens: unknown[]; target: { userID: string | null } } } }
    hooks.__qaMenu.authority.actor.role = 'MEMBER'
    hooks.__qaMenu.authority.screens = []
    hooks.__qaMenu.authority.target.userID = null
  })
  await openMenu(page, 'trigger')
  await expect(itemNamed(page, 'Открыть профиль')).toBeVisible()
  await expect(itemNamed(page, 'Написать сообщение')).toHaveCount(0)
  await expect(itemNamed(page, 'Смотреть экран')).toHaveCount(0)
  await expect(itemNamed(page, 'Отключить от голоса...')).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Звук только для меня' })).toBeVisible()
})

test('never opens an empty floating menu for the self target', async ({ page }) => {
  await page.evaluate(() => {
    const hooks = window as unknown as { __qaMenu: { authority: { target: { self: boolean } } } }
    hooks.__qaMenu.authority.target.self = true
  })
  await openMenu(page, 'trigger')
  await expect(menu(page)).toHaveCount(0)
})

test('the kick is destructive, separated behind the volume group and names the server effect', async ({ page }) => {
  await openMenu(page, 'trigger')
  await expect(controlNamed(page, 'Отключить от голоса...')).toHaveCount(0)
  const kick = itemNamed(page, 'Отключить от голоса...')
  await expect(kick).toHaveClass(/action-button--destructive/)
  await expect(page.getByRole('separator')).toHaveCount(1)
  const order = await page.evaluate(() => {
    const surface = document.querySelector('[data-testid="participant-menu"]')!
    const group = surface.querySelector('[role="group"]')!
    const separator = surface.querySelector('[role="separator"]')!
    const kick = surface.querySelector('[data-menu-action="kick-voice"]')!
    return Boolean(group.compareDocumentPosition(separator) & Node.DOCUMENT_POSITION_FOLLOWING)
      && Boolean(separator.compareDocumentPosition(kick) & Node.DOCUMENT_POSITION_FOLLOWING)
  })
  expect(order).toBe(true)
})

test('the volume form group shows one percent through the real U17 controls and is not a menu item', async ({ page }) => {
  await openMenu(page, 'trigger')
  await expect(percentOutput(page)).toHaveText('100%')
  await expect(page.getByRole('slider')).toHaveCount(1)
  await expect(page.getByRole('slider')).toHaveAttribute('aria-label', 'Громкость участника owner')
  const insideMenu = await page.getByRole('slider').evaluate((element) => Boolean(element.closest('[role="menu"]')))
  expect(insideMenu).toBe(false)
  const menuItemCount = await page.evaluate(() => document.querySelectorAll('[data-testid="participant-menu"] [role="menuitem"]').length)
  expect(menuItemCount).toBe(4)
})