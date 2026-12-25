import { expect, test } from '@playwright/test'
import { assertLabelParity } from './guild_settings_fixture'
import { assertRingFullyVisible, edgePaint } from './edge_contract_fixture'
import { accountsBody, memberAccount, mountMemberShell, visibleSaveLabel } from './member_save_fixture'
import { contrastRatio, tabTo } from './action_button_fixture'

// The members filter reset on the real admin shell: the 'Сбросить фильтры' control appears only
// while the search/role/status drafts are active, renders through the shared secondary
// ActionButton and stays a purely local command — clearing all three drafts, updating the visible
// rows and removing itself without one additional request. Because the activated trigger
// disappears with the filters, Enter, Space and pointer activations all return focus to the real
// search input, and only when focus stayed on the removed trigger or body: an unrelated focus is
// never stolen. The edge pass measures the active control at 393x852 and 320x640 root text 200%.

const first = memberAccount({ account_id: 'aaaaaaaa-0000-4000-8000-000000000001', login: 'member1', display_name: 'Первый участник' })
const second = memberAccount({ account_id: 'bbbbbbbb-0000-4000-8000-000000000002', login: 'member2', display_name: 'Второй участник' })

test('the filter reset clears all three drafts locally, removes itself and returns focus to the search input', async ({ page }) => {
  let reads = 0
  await page.route('**/api/v1/admin/accounts?*', async route => { reads++; await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([first, second]) }) })
  await mountMemberShell(page)
  const search = page.getByRole('searchbox', { name: 'Поиск участников' })
  const role = page.getByRole('combobox', { name: 'Фильтр по роли' })
  const status = page.getByRole('combobox', { name: 'Фильтр по статусу' })
  const reset = page.getByRole('button', { name: 'Сбросить фильтры', exact: true })
  await expect(page.getByText('Показано: 2 из 2 загруженных', { exact: true })).toBeVisible()
  await search.fill('member1')
  await role.selectOption('ADMINISTRATOR')
  await status.selectOption('BLOCKED')
  await expect(page.getByText('По текущим фильтрам участников нет.')).toBeVisible()
  await expect(reset).toHaveCount(1)
  await expect(reset).toHaveClass(/action-button--secondary/)
  await assertLabelParity(reset, 'member filter reset')
  await reset.focus()
  await page.keyboard.press('Enter')
  await expect(reset).toHaveCount(0)
  await expect(search).toHaveValue('')
  await expect(role).toHaveValue('ALL')
  await expect(status).toHaveValue('ALL')
  await expect(page.getByText('Показано: 2 из 2 загруженных', { exact: true })).toBeVisible()
  await expect(search).toBeFocused()
  await search.fill('member2')
  await role.selectOption('ADMINISTRATOR')
  await status.selectOption('BLOCKED')
  await reset.focus()
  await page.keyboard.press('Space')
  await expect(reset).toHaveCount(0)
  await expect(search).toHaveValue('')
  await expect(search).toBeFocused()
  await search.fill('member1')
  await role.selectOption('MEMBER')
  await status.selectOption('ACTIVE')
  await expect(page.getByText('Показано: 1 из 2 загруженных', { exact: true })).toBeVisible()
  await reset.click()
  await expect(reset).toHaveCount(0)
  await expect(search).toHaveValue('')
  await expect(role).toHaveValue('ALL')
  await expect(status).toHaveValue('ALL')
  await expect(page.getByText('Показано: 2 из 2 загруженных', { exact: true })).toBeVisible()
  await expect(search).toBeFocused()
  await search.fill('member1')
  await role.selectOption('ADMINISTRATOR')
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await reset.evaluate(element => (element as HTMLButtonElement).click())
  await expect(reset).toHaveCount(0)
  expect(await page.evaluate(() => document.activeElement === document.body), 'an unfocused reset steals no focus').toBe(true)
  expect(reads, 'all four activations stay local: the initial GET is the only request').toBe(1)
})

test('the migrated filter reset keeps whole rings, qualifying edges and label fit at root 200 percent', async ({ page }) => {
  await page.route('**/api/v1/admin/accounts?*', route => route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([first]) }))
  for (const [width, height] of [[393, 852], [320, 640]] as const) {
    await mountMemberShell(page, { width, height, scale: 2 })
    await page.getByRole('searchbox', { name: 'Поиск участников' }).fill('member')
    const reset = page.getByRole('button', { name: 'Сбросить фильтры', exact: true })
    await expect(reset).toHaveCount(1)
    const excess = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!
      return [root.scrollWidth - root.clientWidth, panel.scrollWidth - panel.clientWidth]
    })
    expect(excess[0], `${width}px no horizontal document overflow`).toBeLessThanOrEqual(1)
    expect(excess[1], `${width}px no horizontal scroller overflow`).toBeLessThanOrEqual(1)
    const tag = `member-filter-reset-${width}x${height}-200`
    const normal = await edgePaint(reset)
    expect(contrastRatio(normal.foreground, normal.background), `${tag} the active label contrast qualifies`).toBeGreaterThanOrEqual(4.5)
    expect(Math.max(contrastRatio(normal.background, normal.parent), normal.borderVisible ? contrastRatio(normal.border, normal.parent) : 0), `${tag} the control edges qualify against the surface`).toBeGreaterThanOrEqual(3)
    await tabTo(page, reset, tag)
    await expect(reset).toBeFocused()
    await assertRingFullyVisible(reset, tag)
    const focused = await edgePaint(reset)
    expect(contrastRatio(focused.ring, focused.ringSurface), `${tag} the focus ring contrast qualifies`).toBeGreaterThanOrEqual(3)
    expect(await reset.evaluate(element => {
      const box = element.getBoundingClientRect()
      const range = document.createRange(); range.selectNodeContents(element)
      return box.height >= parseFloat(getComputedStyle(element).minHeight) && [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1)
    }), `${tag} the control keeps its full size and the visible label stays inside its box`).toBe(true)
    await expect(visibleSaveLabel(reset)).toHaveText('Сбросить фильтры')
    expect(await visibleSaveLabel(reset).evaluate(element => element.getClientRects().length), `${tag}: the visible label stays on one line at large text`).toBe(1)
    const edges = await reset.evaluate(element => { const rect = element.getBoundingClientRect(); return { left: rect.left, right: rect.right } })
    expect(edges.left, `${width}px the control left edge stays inside the viewport`).toBeGreaterThanOrEqual(0)
    expect(edges.right, `${width}px the control right edge stays inside the viewport`).toBeLessThanOrEqual(width)
    const gap = await reset.evaluate(element => {
      const results = element.closest('.admin-filter-results')!
      let node: HTMLElement | null = results.nextElementSibling as HTMLElement | null
      while (node && getComputedStyle(node).display === 'none') node = node.nextElementSibling as HTMLElement | null
      return node ? node.getBoundingClientRect().top - results.getBoundingClientRect().bottom : -1
    })
    expect(gap, `${width}px the next block keeps the directory gap below the results row`).toBeGreaterThanOrEqual(19)
  }
})