// Issue #965 U18 B packet 3 — the member kick presentation vocabulary on the real mounted
// surface: both entry owners (the profile card popover and the roster feedback block) render the
// same honest mapping of the existing typed command outcome. A settled line stays inside the HTTP
// contract (a revoked-lease response proves logical access revocation only, never a physical
// disconnect — ADR-005), a zero count never reads as a participant who already left, pending
// never reads as a settled outcome, and no line discloses a raw server error or secret.
import { expect, test, type Page } from '@playwright/test'
import { openProfile, routeKick, setupKickTest, type KickTestContext } from './member_popover_kick_support'
import { itemNamed, openRosterMenu, rosterFeedback, setupRosterMenuTest, warmMember } from './roster_menu_support'

const SETTLED = 'Доступ участника к голосовому каналу отозван.'
const ZERO = 'Активный доступ участника к голосовому каналу не найден.'
const card = (page: Page) => page.getByRole('dialog', { name: 'Профиль участника' })

// One routing owner per test: the profile-card cases run on the panel fixture with the kick
// support routes, the cross-owner case runs on the roster-menu fixture with its own routes — two
// setup owners on one page would double-handle the confirmation dialog.
async function setupPopoverTest(page: Page): Promise<KickTestContext> {
  await page.setViewportSize({ width: 3440, height: 1235 })
  const context = await setupKickTest(page)
  await page.goto('/tests/member_popover/fixture.html')
  return context
}

test('the profile card holds pending, then settles the logical-access line and never a physical disconnect', async ({ page }) => {
  const context = await setupPopoverTest(page)
  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  await routeKick(page, context, async (route) => { await held; await route.fulfill({ status: 200, json: { revoked_leases: 2 } }) })
  await openProfile(page)
  await page.getByRole('button', { name: 'Отключить от голоса' }).click()
  // The held attempt is an in-flight line, never a settled outcome.
  await expect(page.getByText('Отключаем участника…')).toHaveCount(1)
  await expect(page.getByText(SETTLED)).toHaveCount(0)
  release()
  await expect(page.getByText(SETTLED, { exact: true })).toBeVisible()
  // The settled line and the whole card speak the access vocabulary: no connection-level claim
  // and no physical-disconnect claim a lease count cannot prove.
  await expect(card(page).getByText(/подключени/i)).toHaveCount(0)
  await expect(card(page).getByText(/вышел|покинул|отключён/i)).toHaveCount(0)
  await expect(page.getByText('Подключение отозвано.')).toHaveCount(0)
  expect(context.kickPosts()).toBe(1)
})

test('a zero revoked-lease count reports no active access, never a participant who already left', async ({ page }) => {
  const context = await setupPopoverTest(page)
  await routeKick(page, context, (route) => route.fulfill({ status: 200, json: { revoked_leases: 0 } }))
  await openProfile(page)
  await page.getByRole('button', { name: 'Отключить от голоса' }).click()
  await expect(page.getByText(ZERO, { exact: true })).toBeVisible()
  await expect(page.getByText('Активное голосовое подключение не найдено.')).toHaveCount(0)
  await expect(card(page).getByText(/подключени/i)).toHaveCount(0)
  await expect(card(page).getByText(/вышел|покинул|отключён/i)).toHaveCount(0)
  expect(context.kickPosts()).toBe(1)
})

test('the roster feedback and the profile card settle the very same status line', async ({ page }) => {
  await page.setViewportSize({ width: 3440, height: 1235 })
  const roster = await setupRosterMenuTest(page)
  await warmMember(page, 'qa-member')
  await openRosterMenu(page, 'member')
  await itemNamed(page, 'Отключить от голоса...').click()
  const rosterStatus = rosterFeedback(page).getByTestId('roster-kick-status')
  await expect(rosterStatus).toHaveText(SETTLED)
  const rosterText = (await rosterStatus.textContent())?.trim()
  // The very same owner mapping settles the profile card entry for the same target.
  await openRosterMenu(page, 'member')
  await itemNamed(page, 'Открыть профиль').click()
  await expect(card(page)).toBeVisible()
  await page.getByRole('button', { name: 'Отключить от голоса' }).click()
  const cardStatus = card(page).locator('.member-popover-status[aria-live="polite"]')
  await expect(cardStatus).toHaveText(SETTLED)
  expect((await cardStatus.textContent())?.trim()).toBe(rosterText)
  expect(roster.kickPosts()).toBe(2)
})

test('a denied kick discloses the mapped refusal and never the raw server text', async ({ page }) => {
  const context = await setupPopoverTest(page)
  await routeKick(page, context, (route) => route.fulfill({ status: 403, json: { error: { message: 'secret-admin-token-403' } } }))
  await openProfile(page)
  await page.getByRole('button', { name: 'Отключить от голоса' }).click()
  await expect(page.getByRole('alert')).toContainText('Нет доступа к этому действию.')
  await expect(page.getByText('secret-admin-token-403')).toHaveCount(0)
  // A denial stops blind retries: the command retires with no recovery control offered.
  await expect(page.getByRole('button', { name: 'Повторить отключение' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Проверить состояние' })).toHaveCount(0)
  expect(context.kickPosts()).toBe(1)
})

test('an unconfirmed outcome offers the explicit state check and discloses no transport error', async ({ page }) => {
  const context = await setupPopoverTest(page)
  await routeKick(page, context, (route) => route.abort('failed'))
  await openProfile(page)
  await page.getByRole('button', { name: 'Отключить от голоса' }).click()
  await expect(page.getByRole('alert')).toContainText('Не удалось подтвердить результат действия. Проверьте текущее состояние перед повтором.')
  await expect(page.getByText(/failed to fetch|networkerror/i)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Повторить отключение' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Проверить состояние' })).toBeVisible()
  await page.getByRole('button', { name: 'Проверить состояние' }).click()
  expect(context.rosterGets()).toBe(1)
  expect(context.kickPosts()).toBe(1)
  await expect(page.getByText('Участник по-прежнему в голосовом канале.')).toBeVisible()
})