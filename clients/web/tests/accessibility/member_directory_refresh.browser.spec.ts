import { expect, test } from '@playwright/test'
import { tabTo } from './action_button_fixture'
import { assertRingFullyVisible } from './edge_contract_fixture'
import { accountsBody, memberAccount, mountMemberShell, visibleSaveLabel } from './member_save_fixture'

// The directory header refresh on the real members shell: the explicit Обновить control renders
// through the shared secondary ActionButton with the busy pair 'Обновляем…'. Its admission is a
// separate synchronous gate beside the owner's loading flag, so the mandatory post-mutation
// internal reads stay unguarded while two actual same-task clicks issue exactly one additional
// GET; a 503 keeps the filtered list and search draft intact until an explicit retry, and the
// focus return mirrors the save/reset pattern when the rendered disabled gate drops the focus.

const member = (accountID: string, login: string, displayName: string) => memberAccount({ account_id: accountID, login, display_name: displayName })
const first = member('aaaaaaaa-0000-4000-8000-000000000001', 'member1', 'Первый участник')
const second = member('bbbbbbbb-0000-4000-8000-000000000002', 'member2', 'Второй участник')
const third = member('cccccccc-0000-4000-8000-000000000003', 'member3', 'Третий участник')

test('the explicit member refresh admits one GET through same-task duplicate clicks, keeps the filtered list through 503 and retries explicitly', async ({ page }) => {
  let reads = 0
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/accounts?*', async route => {
    reads++
    if (reads === 1) await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([first, second]) })
    else if (reads === 2) { await held; await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'FIXTURE_503', message: 'Fixture HTTP 503' } }) }) }
    else await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([first, second, third]) })
  })
  await mountMemberShell(page)
  const refresh = page.locator('.admin-section-heading button.action-button--secondary')
  await expect(refresh).toHaveClass(/action-button--secondary/)
  const search = page.getByPlaceholder('Поиск по имени или логину')
  await expect(page.getByText('Показано: 2 из 2 загруженных', { exact: true })).toBeVisible()
  await search.fill('member1')
  await expect(page.getByText('Показано: 1 из 2 загруженных', { exact: true })).toBeVisible()
  const idleBox = await refresh.boundingBox()
  await refresh.focus()
  // Two actual clicks in one task before the rendered busy prop can flush, then one dispatch once
  // the rendered busy gate is live: the explicit command is admitted exactly once through both.
  await refresh.evaluate(element => { element.click(); element.click() })
  await refresh.dispatchEvent('click')
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await expect(visibleSaveLabel(refresh)).toHaveText('Обновляем…')
  const busyBox = await refresh.boundingBox()
  expect(Math.abs(busyBox!.width - idleBox!.width), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  expect(Math.abs(busyBox!.height - idleBox!.height), 'the busy swap keeps the control box').toBeLessThanOrEqual(1)
  expect(reads, 'the same-task duplicates admit exactly one additional GET').toBe(2)
  release()
  await expect(page.locator('.admin-directory [role=alert]')).toContainText('Fixture HTTP 503')
  await expect(refresh).not.toHaveAttribute('aria-busy')
  await expect(visibleSaveLabel(refresh)).toHaveText('Обновить')
  await expect(refresh).toBeEnabled()
  await expect(refresh).toBeFocused()
  await expect(search).toHaveValue('member1')
  await expect(page.getByText('Показано: 1 из 2 загруженных', { exact: true })).toBeVisible()
  await refresh.click()
  await expect(page.getByText('Показано: 1 из 3 загруженных', { exact: true })).toBeVisible()
  await expect(search).toHaveValue('member1')
  await expect(page.locator('.admin-directory .admin-error')).toHaveCount(0)
  expect(reads, 'the explicit retry issues exactly the third GET').toBe(3)
})

test('the refreshed member header control keeps whole rings, edges and label fit at root 200 percent', async ({ page }) => {
  await page.route('**/api/v1/admin/accounts?*', route => route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([first, second]) }))
  for (const [width, height] of [[393, 852], [320, 640]] as const) {
    await mountMemberShell(page, { width, height, scale: 2 })
    const refresh = page.locator('.admin-section-heading button.action-button--secondary')
    await expect(refresh).toHaveClass(/action-button--secondary/)
    const excess = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!
      return [root.scrollWidth - root.clientWidth, panel.scrollWidth - panel.clientWidth]
    })
    expect(excess[0], `${width}px no horizontal document overflow`).toBeLessThanOrEqual(1)
    expect(excess[1], `${width}px no horizontal scroller overflow`).toBeLessThanOrEqual(1)
    const tag = `member-refresh-${width}x${height}-200`
    await tabTo(page, refresh, tag)
    await expect(refresh).toBeFocused()
    await assertRingFullyVisible(refresh, tag)
    expect(await refresh.evaluate(element => {
      const box = element.getBoundingClientRect()
      const range = document.createRange(); range.selectNodeContents(element)
      // The heading control keeps the foundation min-height floor (a px token that does not scale
      // with root text); the mobile cards' 44px touch floor belongs to their own surface rule.
      return box.height >= parseFloat(getComputedStyle(element).minHeight) && [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1)
    }), `${tag} the control keeps its full size and the visible label stays inside its box`).toBe(true)
    await expect(visibleSaveLabel(refresh)).toHaveText('Обновить')
    expect(await visibleSaveLabel(refresh).evaluate(element => element.getClientRects().length), `${tag}: the visible label stays on one line at large text`).toBe(1)
    const box = await refresh.evaluate(element => { const rect = element.getBoundingClientRect(); return { left: rect.left, right: rect.right } })
    expect(box.left, `${width}px the control left edge stays inside the viewport`).toBeGreaterThanOrEqual(0)
    expect(box.right, `${width}px the control right edge stays inside the viewport`).toBeLessThanOrEqual(width)
  }
})